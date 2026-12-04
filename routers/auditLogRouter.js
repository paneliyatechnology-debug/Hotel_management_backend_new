/**
 * Audit Log Router — permission-gated (reports.view | settings.view).
 */
const express = require('express');
const auditLogController = require('../controllers/auditLogController');
const {
  getAuditLogByIdValidator,
  getAuditLogsQueryValidator,
} = require('../middleware/auditLogValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get(
  '/',
  authorizePermission('reports.view', 'settings.view'),
  getAuditLogsQueryValidator,
  validate,
  auditLogController.getAuditLogs
);

router.get(
  '/:id',
  authorizePermission('reports.view', 'settings.view'),
  getAuditLogByIdValidator,
  validate,
  auditLogController.getAuditLogById
);

module.exports = router;
