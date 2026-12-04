/**
 * Dashboard Router — permission-gated (dashboard.view).
 */
const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const {
  getDashboardQueryValidator,
  getDashboardSummaryQueryValidator,
  getRevenueTrendQueryValidator,
} = require('../middleware/dashboardValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get(
  '/summary',
  authorizePermission('dashboard.view', 'hotel_revenue.view', 'reports.view', 'billing.view'),
  getDashboardSummaryQueryValidator,
  validate,
  dashboardController.getDashboardSummary
);

router.get(
  '/revenue-trend',
  authorizePermission('dashboard.view', 'hotel_revenue.view', 'reports.view', 'billing.view'),
  getRevenueTrendQueryValidator,
  validate,
  dashboardController.getRevenueTrend
);

router.get(
  '/',
  authorizePermission('dashboard.view'),
  getDashboardQueryValidator,
  validate,
  dashboardController.getDashboard
);

module.exports = router;
