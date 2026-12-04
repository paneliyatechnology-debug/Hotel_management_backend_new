/**
 * JWT token utilities and HTTP-only cookie handlers.
 */
const jwt = require('jsonwebtoken');

const getAccessSecret = () =>
  process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET || 'super_hotel_jwt_secret_key_2026_modern_secure';

const getRefreshSecret = () =>
  process.env.JWT_REFRESH_SECRET ||
  (process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET || 'super_hotel_jwt_secret_key_2026_modern_secure') + '_refresh';

/**
 * Generate Access Token (Short-lived) with hotel_id and RBAC claims.
 * @param {number|string} id
 * @param {string} role
 * @param {number|null} [hotel_id]
 * @param {Object} [claims]
 * @param {number|null} [claims.role_id]
 * @param {string} [claims.role_name]
 * @param {string[]} [claims.permissions]
 * @param {number} [claims.permission_version]
 */
const generateAccessToken = (id, role, hotel_id = null, claims = {}) => {
  const payload = { id: String(id), role, token_type: 'ACCESS' };
  if (hotel_id !== undefined && hotel_id !== null && hotel_id !== '') {
    payload.hotel_id = Number(hotel_id);
  }
  if (claims.role_id !== undefined && claims.role_id !== null) {
    payload.role_id = Number(claims.role_id);
  }
  if (claims.role_name) {
    payload.role_name = String(claims.role_name);
  }
  if (Array.isArray(claims.permissions)) {
    payload.permissions = claims.permissions;
  }
  if (claims.permission_version !== undefined && claims.permission_version !== null) {
    payload.permission_version = Number(claims.permission_version) || 1;
  }
  return jwt.sign(payload, getAccessSecret(), {
    expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '1h',
  });
};

/**
 * Generate Refresh Token (Long-lived) with hotel_id
 */
const generateRefreshToken = (id, hotel_id = null) => {
  const payload = { id: String(id), token_type: 'REFRESH' };
  if (hotel_id !== undefined && hotel_id !== null && hotel_id !== '') {
    payload.hotel_id = Number(hotel_id);
  }
  return jwt.sign(payload, getRefreshSecret(), {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  });
};

/**
 * Verify Access Token
 */
const verifyAccessToken = (token) => {
  return jwt.verify(token, getAccessSecret());
};

/**
 * Verify Refresh Token
 */
const verifyRefreshToken = (token) => {
  return jwt.verify(token, getRefreshSecret());
};

/**
 * Set Access & Refresh Tokens in HTTP-Only Cookies
 */
const setAuthCookies = (res, accessToken, refreshToken) => {
  const isProd = process.env.NODE_ENV === 'production';

  const accessCookieOptions = {
    expires: new Date(Date.now() + 60 * 60 * 1000), // 1 Hour
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  };

  const refreshCookieOptions = {
    expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 Days
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  };

  res.cookie('accessToken', accessToken, accessCookieOptions);
  res.cookie('refreshToken', refreshToken, refreshCookieOptions);
};

/**
 * Clear Authentication Cookies
 */
const clearAuthCookies = (res) => {
  const isProd = process.env.NODE_ENV === 'production';
  const clearOptions = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    expires: new Date(0),
  };

  // Clear both naming styles used by clients and older cookies.
  res.cookie('accessToken', '', clearOptions);
  res.cookie('refreshToken', '', clearOptions);
  res.cookie('access_token', '', clearOptions);
  res.cookie('refresh_token', '', clearOptions);
};

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  setAuthCookies,
  clearAuthCookies,
};
