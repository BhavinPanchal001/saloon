const costs = require("../services/inventoryCostService");
const updateLock = require('../utils/updateLock');
const { sequelize, OutletInventory, StockIssue, OutletProductPrice, OutletServicePrice, OutletPackagePrice, Service, Package, Product, Outlet, Notification } = require('../models');
const AuditService = require('../services/auditService');

const LOW_STOCK_THRESHOLD = 5;
function scopedOutlet(req) {
  return ['admin','super_admin'].includes(req.user?.role) ? req.query.outletId : req.user.outlet_id;
}

// Get inventory for outlets (with optional outlet filter)
const getInventory = async (req, res) => {
  try {
    const outletId = scopedOutlet(req);
    const where = {};
    
    if (outletId && outletId !== 'undefined') {
      where.outlet_id = outletId;
    }

    const inventory = await OutletInventory.findAll({
      where,
      include: [
        {
          model: Product,
          attributes: ['id', 'item_name', 'barcode', 'unit_price', 'status', 'unit_master_id', 'purchase_unit', 'consumption_unit'],
          include: [{ association: 'unitMaster', required: false }]
        },
        { model: Outlet, attributes: ['id', 'name', 'code'] },
      ],
      order: [['created_at', 'DESC']],
    });

    return res.json(inventory);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Server error.' });
  }
};

// Issue product to outlet
const issueProduct = async (req, res) => {
  const transaction = await sequelize.transaction();
  
  try {
    const { outletId, productId, qty, sellingPrice } = req.body;
    const userId = req.admin?.id;

    // Validation
    if (!outletId || outletId === '') {
      await transaction.rollback();
      return res.status(400).json({ message: 'outletId is required.' });
    }
    if (!productId || productId === '') {
      await transaction.rollback();
      return res.status(400).json({ message: 'productId is required.' });
    }
    if (qty === undefined || qty === '' || qty === null) {
      await transaction.rollback();
      return res.status(400).json({ message: 'qty is required.' });
    }

    let parsedQty = Number(qty);
    if (!['number','string'].includes(typeof qty) || !Number.isFinite(parsedQty) || parsedQty <= 0) {
      await transaction.rollback();
      return res.status(400).json({ message: 'qty must be a positive number.' });
    }

    parsedQty = costs.positive(qty).toNumber();

    // Check product exists
    const product = (await costs.lockProducts([productId], transaction)).get(Number(productId));
    if (!product) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Product not found.' });
    }

    if (product.status !== "active") costs.invalid("Archived products cannot be issued.");

    // Check outlet exists
    const outlet = await Outlet.findByPk(outletId, { transaction });
    if (!outlet) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Outlet not found.' });
    }

    // Check central stock availability
    const currentCentralStock = parseFloat(product.central_stock);
    if (currentCentralStock < parsedQty) {
      await transaction.rollback();
      return res.status(400).json({ message: 'Not enough central stock available to issue.' });
    }

    const oldOutletInventory = await OutletInventory.findOne({ where: { outlet_id: outletId, product_id: productId }, transaction });
    const oldOutletInventoryValues = oldOutletInventory ? oldOutletInventory.toJSON() : null;
    // Create stock issue record
    const stockIssue = await StockIssue.create(
      {
        outlet_id: outletId,
        product_id: productId,
        qty: parsedQty,
        issued_by: userId,
      },
      { transaction }
    );

    await costs.transfer(product, outletId, parsedQty, stockIssue.id, transaction);
    const outletInventory = await OutletInventory.findOne({ where: { outlet_id: outletId, product_id: productId }, transaction });

    // Log the complete stock issue operation
    await AuditService.logStockIssue({
      outletInventoryId: outletInventory.id,
      oldValues: oldOutletInventoryValues,
      newValues: {
        id: outletInventory.id,
        outlet_id: outletId,
        product_id: productId,
        current_stock: outletInventory.current_stock
      },
      outlet_id: outletId,
      product_id: productId,
      quantityChange: parsedQty,
      stockIssueId: stockIssue.id,
      metadata: {
        outletName: outlet.name,
        productName: product.item_name,
        operation: 'stock_issue_complete'
      }
    }, req, transaction);

    if (sellingPrice !== undefined && sellingPrice !== '') {
      await writePrice(req, 'product', outletId, productId, sellingPrice, transaction, stockIssue.id);
    }

    // Keep notification and stock changes in the same transaction.
    let lowStockWarning = null;
    const updatedInventory = await OutletInventory.findOne({
      where: { outlet_id: outletId, product_id: productId }, transaction,
    });
    if (updatedInventory) {
      const finalStock = parseFloat(updatedInventory.current_stock);
      if (finalStock <= LOW_STOCK_THRESHOLD) {
        const isOutOfStock = finalStock <= 0;
        const notificationTitle = isOutOfStock
          ? 'Out of Stock'
          : 'Low Stock Alert';
        const secondary = product.consumption_unit === 'secondary' && product.unitMaster;
        const unit = secondary ? product.unitMaster.secondary_abbr : product.unitMaster?.primary_abbr || 'units';
        const displayStock = secondary ? costs.D(finalStock).times(product.unitMaster.conversion_ratio).toNumber() : finalStock;
        const notificationMessage = isOutOfStock
          ? `${product.item_name} is out of stock at ${outlet.name}`
          : `${product.item_name} is running low at ${outlet.name} (${displayStock} ${unit} remaining)`;

        await Notification.create({
          type: isOutOfStock ? 'alert' : 'warning',
          title: notificationTitle,
          message: notificationMessage,
          outlet_id: outletId,
          product_id: productId,
          read: false,
        }, { transaction });

        lowStockWarning = {
          productName: product.item_name,
          outletName: outlet.name,
          currentStock: finalStock,
          isOutOfStock,
        };
      }
    }

    await transaction.commit();
    return res.status(201).json({
      id: stockIssue.id,
      outletId: outlet.id,
      outletName: outlet.name,
      productId: product.id,
      itemName: product.item_name,
      qty: parsedQty,
      createdAt: stockIssue.created_at,
      lowStockWarning,
    });
  } catch (err) {
    if (!transaction.finished) await transaction.rollback();
    console.error(err);
    return res.status(err.status || 500).json({ message: err.status ? err.message : 'Server error.' });
  }
};

// Get stock issue history
const getStockIssues = async (req, res) => {
  try {
    const outletId = scopedOutlet(req);
    const { productId } = req.query;
    const where = {};
    
    if (outletId && outletId !== 'undefined') where.outlet_id = outletId;
    if (productId && productId !== 'undefined') where.product_id = productId;

    const issues = await StockIssue.findAll({
      where,
      include: [
        { model: Product, attributes: ['id', 'item_name'] },
        { model: Outlet, attributes: ['id', 'name', 'code'] },
      ],
      order: [['created_at', 'DESC']],
    });

    return res.json(issues);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Server error.' });
  }
};

// Keep the default product-only API for existing callers; the inventory page
// explicitly requests all three types.
const priceTypes = new Map([
  ['product', { model: OutletProductPrice, item: Product, key: 'product_id', fields: ['item_name', 'unit_price'] }],
  ['service', { model: OutletServicePrice, item: Service, key: 'service_id', fields: ['service_name', 'price'] }],
  ['package', { model: OutletPackagePrice, item: Package, key: 'package_id', fields: ['package_name', 'price'] }],
]);
function priceConfig(type) {
  if (!priceTypes.has(type)) costs.invalid('Choose a product, service or package.');
  return priceTypes.get(type);
}
function priceError(res, error) {
  if (!error.status) console.error(error);
  return res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to process outlet price.' });
}
const getOutletProductPrices = async (req, res) => {
  try {
    const { type = 'product', productId } = req.query;
    const outletId = scopedOutlet(req);
    const types = type === 'all' ? [...priceTypes.keys()] : [type];
    const groups = await Promise.all(types.map(async kind => {
      const { model, item, fields } = priceConfig(kind);
      const where = {};
      if (outletId && outletId !== 'undefined') where.outlet_id = outletId;
      if (kind === 'product' && productId) where.product_id = productId;
      const rows = await model.findAll({ where, include: [
        { model: item, attributes: ['id', 'status', ...fields] },
        { model: Outlet, attributes: ['id', 'name', 'code'] },
      ] });
      return rows.map(row => ({ ...row.toJSON(), type: kind }));
    }));
    return res.json(groups.flat());
  } catch (error) { return priceError(res, error); }
};
async function auditPrice(req, row, operation, oldValues, newValues, transaction, issueId) {
  const logged = await AuditService.logInventoryChange({
    ...AuditService.extractUserInfo(req), entityType: 'outlet_product_price',
    entityId: row.id, outletId: row.outlet_id, productId: row.product_id,
    operation, oldValues, newValues, transaction,
    referenceId: issueId || null, referenceType: issueId ? 'stock_issue' : null,
    metadata: { operation: issueId ? 'stock_issue' : 'manual_price_change' },
  });
  if (!logged) throw new Error('Price history could not be recorded.');
}
async function writePrice(req, type, outletId, itemId, value, transaction, issueId) {
  const { model, item, key } = priceConfig(type);
  if (![outletId,itemId].every(id => /^[1-9]\d*$/.test(String(id)) && Number.isSafeInteger(Number(id)))) costs.invalid('Choose an outlet and item.');
  const price = costs.numeric(value,'Outlet price',{places:2}).toFixed(2);
  if (!costs.D(value).eq(price) || costs.D(value).gt('99999999.99')) costs.invalid('Use a price up to 99999999.99 with at most two decimal places.');
  // Serialize upserts even when there is no current override.
  const selected = await item.findByPk(itemId, updateLock(transaction));
  if (selected?.status !== 'active') costs.invalid('Select an active item.');
  if (!await Outlet.findByPk(outletId, { transaction })) costs.invalid('Choose an existing outlet.');
  const where = { outlet_id: outletId, [key]: itemId };
  let row = await model.findOne({ where, ...updateLock(transaction) });
  const before = row ? {price: row.price} : null;
  if (row) await row.update({price},{transaction});
  else row = await model.create({...where,price},{transaction});
  if (type === 'product') await auditPrice(req,row,before ? 'UPDATE' : 'CREATE',before,{price},transaction,issueId);
  return row;
}
const saveOutletProductPrice = async (req,res) => {
  try {
    const {type='product',outletId,price} = req.body;
    const data = await sequelize.transaction(t => writePrice(req,type,outletId,req.body[type+'Id'],price,t));
    return res.json({success:true,data});
  } catch(error) { return priceError(res,error); }
};
const deleteOutletProductPrice = async (req,res) => {
  try {
    const {outletId,productId:itemId} = req.params;
    const {type='product'} = req.query;
    const {model,item,key} = priceConfig(type);
    await sequelize.transaction(async transaction => {
      await item.findByPk(itemId,updateLock(transaction));
      const row = await model.findOne({where:{outlet_id:outletId,[key]:itemId},...updateLock(transaction)});
      if (!row) throw Object.assign(new Error('Outlet price not found.'),{status:404});
      if (type === 'product') await auditPrice(req,row,'DELETE',{price:row.price},null,transaction);
      await row.destroy({transaction});
    });
    return res.json({message:'Outlet price deleted successfully.'});
  } catch(error) { return priceError(res,error); }
};

module.exports = {
  getInventory,
  issueProduct,
  getStockIssues,
  getOutletProductPrices,
  saveOutletProductPrice,
  deleteOutletProductPrice,
};
