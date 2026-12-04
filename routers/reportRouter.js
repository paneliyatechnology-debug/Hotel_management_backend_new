/**
 * Report Router — permission-gated (gst_reports.*).
 */
const express = require('express');
const reportController = require('../controllers/reportController');
const { getGstReportValidator, exportGstReportValidator } = require('../middleware/reportValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get(
  '/gst',
  authorizePermission('gst_reports.view'),
  getGstReportValidator,
  validate,
  reportController.getGstReport
);

router.get(
  '/gst/export',
  authorizePermission('gst_reports.export', 'gst_reports.view'),
  exportGstReportValidator,
  validate,
  reportController.exportGstReport
);

module.exports = router;
