/**
 * Authentication and authorization middleware.
 * Enforces JWT authentication, Role-Based Access Control (RBAC),
 * and Multi-Tenant Hotel ID Isolation.
 */
const { verifyAccessToken, clearAuthCookies } = require('../utils/jwt');
const userModel = require('../models/userModel');
const hotelModel = require('../models/hotelModel');
const roleService = require('../services/roleService');
const { assertHotelActive } = require('../utils/hotelScope');
const { getRequestMeta } = require('../utils/requestMeta');
const { AppError } = require('../utils/response');
const { HTTP_STATUS, ROLE_CODES } = require('../constants');

/**
 * Load DB-driven role + permission claims onto a user object.
 * Permissions are always resolved server-side (never trusted from the client).
 * @param {Object} user
 * @returns {Promise<Object>}
 */
const attachRolePermissions = async (user) => {
  try {
    const access = await roleService.resolveUserAccess(user.role, user.hotel_id || null);
    return {
      ...user,
      role_id: access.role?.id || null,
      role_name: access.role?.name || user.role,
      permission_version: access.role?.permission_version || 1,
      permissions: Array.isArray(access.permissions) ? access.permissions : [],
    };
  } catch (_) {
    return {
      ...user,
      role_id: null,
      role_name: user.role,
      permission_version: 1,
      permissions: [],
    };
  }
};

/**
 * Extract target hotel ID from standard request locations:
 * - Route params: req.params.hotelId, req.params.hotel_id
 * - Query params: req.query.hotel_id, req.query.hotelId
 * - Request body: req.body.hotel_id, req.body.hotelId
 * - Request header: req.headers['x-hotel-id']
 * @param {import('express').Request} req
 * @returns {number|null}
 */
const extractTargetHotelId = (req) => {
  const rawId =
    req.params?.hotel_id ||
    req.query?.hotel_id ||
    req.body?.hotel_id ||
    req.headers?.['x-hotel-id'];

  if (rawId !== undefined && rawId !== null && rawId !== '') {
    const parsed = Number(rawId);
    return isNaN(parsed) ? null : parsed;
  }
  return null;
};

/**
 * Session Authenticator (HTTP-Only Cookie or Bearer Token)
 */
const authenticateUser = async (req, res, next) => {
  try {
    let accessToken = req.cookies?.access_token || req.cookies?.accessToken;

    if (!accessToken && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      accessToken = req.headers.authorization.split(' ')[1];
    }

    if (!accessToken) {
      throw new AppError(
        'Authentication required. No session access token found in cookie or header.',
        HTTP_STATUS.UNAUTHORIZED
      );
    }

    let decoded;
    try {
      decoded = verifyAccessToken(accessToken);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new AppError(
          'Session access token has expired. Please refresh your session.',
          HTTP_STATUS.UNAUTHORIZED
        );
      }
      throw new AppError(
        'Invalid session access token. Please login again.',
        HTTP_STATUS.UNAUTHORIZED
      );
    }

    const user = await userModel.findUserById(decoded.id);

    if (!user) {
      throw new AppError('User account not found.', HTTP_STATUS.UNAUTHORIZED);
    }

    // A disabled user cannot call any protected API, even with a valid token.
    if (userModel.isUserDisabled(user)) {
      throw new AppError(
        'Your account has been disabled. Please contact your hotel administrator.',
        HTTP_STATUS.FORBIDDEN
      );
    }

    // Verify account active state based on is_active, is_deleted, and deleted_at (status column dropped)
    if (
      user.is_active === false ||
      user.is_active === 0 ||
      Boolean(user.is_deleted) ||
      Boolean(user.deleted_at)
    ) {
      throw new AppError(
        'Your account has been deactivated or disabled.',
        HTTP_STATUS.FORBIDDEN
      );
    }

    // Deactivated hotel: block every protected API, clear auth cookies the same way logout does,
    // and tell the frontend to log out (force_logout).
    // Inactive or expired plan: block every protected API with code PLAN_INACTIVE / PLAN_EXPIRED,
    // but keep the session so the user can still see the renew message. Both cover an old access
    // token that was issued before the change.
    try {
      // Purchase is the renewal path, so an expired plan must not block that one route.
      await assertHotelActive(user, { checkPlan: req.allowExpiredPlan !== true });
    } catch (hotelErr) {
      if (hotelErr.forceLogout) {
        clearAuthCookies(res);
      }
      throw hotelErr;
    }

    // request_meta (caller address and browser) travels with the user so services can write audit logs.
    // Permissions are loaded from DB on every request so role updates apply without waiting for JWT expiry.
    const withPerms = await attachRolePermissions(user);
    req.user = { ...withPerms, request_meta: getRequestMeta(req) };
    req.hotel_id = user.hotel_id || decoded.hotel_id || null;

    // Do not accept hotel_id directly from client parameters or body; enforce token hotel_id
    if (user.role !== ROLE_CODES.SUPER_ADMIN && req.hotel_id) {
      if (req.query) {
        req.query.hotel_id = String(req.hotel_id);
      }
      if (req.body && typeof req.body === 'object') {
        req.body.hotel_id = req.hotel_id;
      }
    }

    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Role-Based Access Control (RBAC) & Tenant Hotel ID Isolation Guard
 * Validates role and ensures users with the same role cannot access another hotel's data.
 * @param {...string} roles - Permitted roles (e.g. HOTEL_ADMIN, RECEPTIONIST, etc.)
 */
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED));
    }

    // SUPER_ADMIN has global unrestricted access across all hotels
    if (req.user.role === ROLE_CODES.SUPER_ADMIN) {
      return next();
    }

    // Verify role permission
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied. Role '${req.user.role}' is not authorized for this operation.`,
          HTTP_STATUS.FORBIDDEN
        )
      );
    }

    // Non-super admin users must be bound to a hotel
    if (!req.user.hotel_id) {
      return next(
        new AppError(
          'Access denied. Your user account is not associated with any hotel.',
          HTTP_STATUS.FORBIDDEN
        )
      );
    }

    // Multi-tenant check: ensure user cannot access another hotel
    const targetHotelId = extractTargetHotelId(req);
    if (targetHotelId !== null) {
      if (Number(targetHotelId) !== Number(req.user.hotel_id)) {
        return next(
          new AppError(
            'Access denied. You do not have permission to access another hotel.',
            HTTP_STATUS.FORBIDDEN
          )
        );
      }
    }

    // Bind authenticated hotel ID to the request from token
    req.hotel_id = req.user.hotel_id;
    if (req.query) {
      req.query.hotel_id = String(req.user.hotel_id);
    }
    if (req.body && typeof req.body === 'object') {
      req.body.hotel_id = req.user.hotel_id;
    }
    next();
  };
};

/**
 * Standalone Tenant Isolation Guard
 * Ensures non-SUPER_ADMIN users cannot query, create, or modify data belonging to another hotel.
 */
const validateHotelAccess = (req, res, next) => {
  if (!req.user) {
    return next(new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED));
  }

  // SUPER_ADMIN has global platform access
  if (req.user.role === ROLE_CODES.SUPER_ADMIN) {
    return next();
  }

  if (!req.user.hotel_id) {
    return next(
      new AppError(
        'Access denied. Your user account is not associated with any hotel.',
        HTTP_STATUS.FORBIDDEN
      )
    );
  }

  const targetHotelId = extractTargetHotelId(req);
  if (targetHotelId !== null) {
    if (Number(targetHotelId) !== Number(req.user.hotel_id)) {
      return next(
        new AppError(
          'Access denied. You do not have permission to access another hotel.',
          HTTP_STATUS.FORBIDDEN
        )
      );
    }
  }

  req.hotel_id = req.user.hotel_id;
  next();
};

/**
 * Read a valid access token when one is sent, and continue when it is missing or invalid.
 * Used by the public plan list so a logged-in hotel can be recognized without blocking everyone else.
 */
const attachUserIfPresent = async (req, res, next) => {
  try {
    let accessToken = req.cookies?.access_token || req.cookies?.accessToken;
    if (!accessToken && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      accessToken = req.headers.authorization.split(' ')[1];
    }
    if (!accessToken) return next();

    let decoded;
    try {
      decoded = verifyAccessToken(accessToken);
    } catch {
      return next();
    }

    const user = await userModel.findUserById(decoded.id);
    if (
      !user
      || userModel.isUserDisabled(user)
      || user.is_active === false
      || user.is_active === 0
      || Boolean(user.is_deleted)
      || Boolean(user.deleted_at)
    ) {
      return next();
    }

    if (user.role !== ROLE_CODES.SUPER_ADMIN && user.hotel_id) {
      const hotel = await hotelModel.findHotelAccessState(user.hotel_id);
      if (!hotel || hotel.deleted_at || !hotel.is_active) {
        return next();
      }
    }

    req.user = { ...user, request_meta: getRequestMeta(req) };
    req.hotel_id = user.hotel_id || decoded.hotel_id || null;
    return next();
  } catch (err) {
    return next(err);
  }
};

/**
 * Place this before authenticateUser on the plan purchase route only.
 * The hotel must still be active. An inactive or ended plan does not block the call.
 */
const allowExpiredPlan = (req, res, next) => {
  req.allowExpiredPlan = true;
  next();
};

/**
 * Any authenticated hotel-scoped user (or SUPER_ADMIN).
 * Use this instead of string role allowlists; stack authorizePermission(...) for module access.
 */
const requireHotelStaff = () => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED));
    }

    if (req.user.role === ROLE_CODES.SUPER_ADMIN) {
      return next();
    }

    if (!req.user.hotel_id) {
      return next(
        new AppError(
          'Access denied. Your user account is not associated with any hotel.',
          HTTP_STATUS.FORBIDDEN
        )
      );
    }

    const targetHotelId = extractTargetHotelId(req);
    if (targetHotelId !== null && Number(targetHotelId) !== Number(req.user.hotel_id)) {
      return next(
        new AppError(
          'Access denied. You do not have permission to access another hotel.',
          HTTP_STATUS.FORBIDDEN
        )
      );
    }

    req.hotel_id = req.user.hotel_id;
    if (req.query) req.query.hotel_id = String(req.user.hotel_id);
    if (req.body && typeof req.body === 'object') req.body.hotel_id = req.user.hotel_id;
    return next();
  };
};

/**
 * Permission guard. Requires authenticateUser first.
 * SUPER_ADMIN always passes. Everyone else must have the permission code on req.user.permissions
 * (loaded from the database on every request — never trusted from the client).
 * @param {...string} requiredPermissions - One or more permission codes (OR logic)
 */
const authorizePermission = (...requiredPermissions) => {
  const required = requiredPermissions.map(String).filter(Boolean);
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED));
    }

    if (req.user.role === ROLE_CODES.SUPER_ADMIN) {
      return next();
    }

    const granted = Array.isArray(req.user.permissions) ? req.user.permissions : [];
    const ok = required.length === 0 || required.some((code) => granted.includes(code));
    if (!ok) {
      return next(
        new AppError(
          `Access denied. Missing permission: ${required.join(' or ')}.`,
          HTTP_STATUS.FORBIDDEN
        )
      );
    }
    return next();
  };
};

module.exports = {
  authenticateUser,
  attachUserIfPresent,
  allowExpiredPlan,
  requireRole,
  requireHotelStaff,
  authorizePermission,
  validateHotelAccess,
  extractTargetHotelId,
  attachRolePermissions,
};
