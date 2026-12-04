/**
 * Restaurant menu — permission-gated (restaurant.view).
 */
const express = require('express');
const restaurantController = require('../controllers/restaurantController');
const {
  overviewQueryValidator,
  listMenuItemsValidator,
  createMenuItemValidator,
  updateMenuItemValidator,
  getMenuItemByIdValidator,
  deleteMenuItemValidator,
} = require('../middleware/restaurantValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');
const { uploadRestaurantMenuImage } = require('../middleware/upload');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get(
  '/overview',
  authorizePermission('restaurant.view'),
  overviewQueryValidator,
  validate,
  restaurantController.getOverview
);

router.get('/categories', authorizePermission('restaurant.view'), restaurantController.getCategories);

router.get(
  '/menu-items',
  authorizePermission('restaurant.view'),
  listMenuItemsValidator,
  validate,
  restaurantController.getMenuItems
);

router.get(
  '/menu-items/:id',
  authorizePermission('restaurant.view'),
  getMenuItemByIdValidator,
  validate,
  restaurantController.getMenuItemById
);

router.post(
  '/menu-items',
  authorizePermission('restaurant.view'),
  uploadRestaurantMenuImage,
  createMenuItemValidator,
  validate,
  restaurantController.createMenuItem
);

router.put(
  '/menu-items/:id',
  authorizePermission('restaurant.view'),
  uploadRestaurantMenuImage,
  updateMenuItemValidator,
  validate,
  restaurantController.updateMenuItem
);

router.delete(
  '/menu-items/:id',
  authorizePermission('restaurant.view'),
  deleteMenuItemValidator,
  validate,
  restaurantController.deleteMenuItem
);

module.exports = router;
