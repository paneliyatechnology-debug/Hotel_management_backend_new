/**
 * Stock inventory — permission-gated (inventory.view).
 */
const express = require('express');
const inventoryController = require('../controllers/inventoryController');
const {
  listItemsValidator,
  createItemValidator,
  updateItemValidator,
  getItemByIdValidator,
  deleteItemValidator,
  createVendorValidator,
  updateVendorValidator,
  deleteVendorValidator,
  createPurchaseOrderValidator,
  updatePurchaseOrderValidator,
} = require('../middleware/inventoryValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get('/overview', authorizePermission('inventory.view'), inventoryController.getOverview);

router.get(
  '/items',
  authorizePermission('inventory.view'),
  listItemsValidator,
  validate,
  inventoryController.getItems
);

router.get(
  '/items/:id',
  authorizePermission('inventory.view'),
  getItemByIdValidator,
  validate,
  inventoryController.getItemById
);

router.post(
  '/items',
  authorizePermission('inventory.view'),
  createItemValidator,
  validate,
  inventoryController.createItem
);

router.put(
  '/items/:id',
  authorizePermission('inventory.view'),
  updateItemValidator,
  validate,
  inventoryController.updateItem
);

router.delete(
  '/items/:id',
  authorizePermission('inventory.view'),
  deleteItemValidator,
  validate,
  inventoryController.deleteItem
);

router.get('/vendors', authorizePermission('inventory.view'), inventoryController.getVendors);

router.post(
  '/vendors',
  authorizePermission('inventory.view'),
  createVendorValidator,
  validate,
  inventoryController.createVendor
);

router.put(
  '/vendors/:id',
  authorizePermission('inventory.view'),
  updateVendorValidator,
  validate,
  inventoryController.updateVendor
);

router.delete(
  '/vendors/:id',
  authorizePermission('inventory.view'),
  deleteVendorValidator,
  validate,
  inventoryController.deleteVendor
);

router.get(
  '/purchase-orders',
  authorizePermission('inventory.view'),
  inventoryController.getPurchaseOrders
);

router.post(
  '/purchase-orders',
  authorizePermission('inventory.view'),
  createPurchaseOrderValidator,
  validate,
  inventoryController.createPurchaseOrder
);

router.put(
  '/purchase-orders/:id',
  authorizePermission('inventory.view'),
  updatePurchaseOrderValidator,
  validate,
  inventoryController.updatePurchaseOrder
);

module.exports = router;
