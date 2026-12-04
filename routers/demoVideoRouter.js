/**
 * Demo videos / Help Center — permission-gated (others.view / settings.update).
 */
const express = require('express');
const demoVideoController = require('../controllers/demoVideoController');
const {
  createDemoVideoValidator,
  updateDemoVideoValidator,
  getDemoVideoByIdValidator,
  deleteDemoVideoValidator,
} = require('../middleware/demoVideoValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');
const { uploadDemoVideoMedia } = require('../middleware/upload');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get('/', authorizePermission('help_center.view', 'others.view'), demoVideoController.getDemoVideos);

router.get(
  '/:id',
  authorizePermission('help_center.view', 'others.view'),
  getDemoVideoByIdValidator,
  validate,
  demoVideoController.getDemoVideoById
);

router.post(
  '/',
  authorizePermission('settings.update'),
  uploadDemoVideoMedia,
  createDemoVideoValidator,
  validate,
  demoVideoController.createDemoVideo
);

router.put(
  '/:id',
  authorizePermission('settings.update'),
  uploadDemoVideoMedia,
  updateDemoVideoValidator,
  validate,
  demoVideoController.updateDemoVideo
);

router.delete(
  '/:id',
  authorizePermission('settings.update'),
  deleteDemoVideoValidator,
  validate,
  demoVideoController.deleteDemoVideo
);

module.exports = router;
