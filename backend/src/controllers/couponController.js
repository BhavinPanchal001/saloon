const { Coupon } = require('../models');
const { UniqueConstraintError, ValidationError } = require('sequelize');
const { cleanCode, configuration, evaluateCoupon, invalid } = require('../services/couponRules');

function failure(res, error, action) {
  if (error instanceof UniqueConstraintError) return res.status(400).json({ success: false, message: 'Coupon code already exists.' });
  if (error.status) return res.status(error.status).json({ success: false, message: error.message });
  if (error instanceof ValidationError) return res.status(400).json({ success: false, message: 'Invalid coupon configuration.' });
  console.error('Error ' + action + ' coupon:', error);
  return res.status(500).json({ success: false, message: 'Failed to ' + action + ' coupon' });
}
function couponId(value) {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) invalid('Invalid coupon ID.');
  return Number(value);
}
const getCoupons = async (req, res) => {
  try {
    return res.json({ success: true, data: await Coupon.findAll({ order: [['created_at', 'DESC']] }) });
  } catch (error) { return failure(res, error, 'fetch'); }
};
const createCoupon = async (req, res) => {
  try {
    const data = configuration(req.body);
    if (await Coupon.findOne({ where: { code: data.code } })) invalid('Coupon code already exists.');
    const coupon = await Coupon.create(data);
    return res.status(201).json({ success: true, message: 'Coupon created successfully', data: coupon });
  } catch (error) { return failure(res, error, 'create'); }
};
const updateCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.findByPk(couponId(req.params.id));
    if (!coupon) invalid('Coupon not found', 404);
    const data = configuration(req.body, coupon);
    if (data.code && data.code !== coupon.code && await Coupon.findOne({ where: { code: data.code } })) invalid('Coupon code already exists.');
    await coupon.update(data);
    return res.json({ success: true, message: 'Coupon updated successfully', data: coupon });
  } catch (error) { return failure(res, error, 'update'); }
};
const deleteCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.findByPk(couponId(req.params.id));
    if (!coupon) invalid('Coupon not found', 404);
    await coupon.destroy();
    return res.json({ success: true, message: 'Coupon deleted successfully' });
  } catch (error) { return failure(res, error, 'delete'); }
};
const validateCoupon = async (req, res) => {
  try {
    const code = cleanCode(req.body.code);
    const coupon = await Coupon.findOne({ where: { code } });
    const data = evaluateCoupon(coupon, req.body.subtotal);
    return res.json({ success: true, message: 'Coupon applied successfully', data });
  } catch (error) { return failure(res, error, 'validate'); }
};
module.exports = { getCoupons, createCoupon, updateCoupon, deleteCoupon, validateCoupon };
