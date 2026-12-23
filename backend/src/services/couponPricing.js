const updateLock = require('../utils/updateLock');
const Decimal = require('decimal.js');
const Coupon = require('../models/Coupon');
const { localToday } = require('./contractTimeline');

function reject(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function priceCoupon(coupon, subtotal) {
  if (!coupon?.is_active) reject('Coupon is unavailable.');
  const today = localToday();
  if (coupon.valid_from && coupon.valid_from > today) reject('Coupon is not valid yet.');
  if (coupon.valid_until && coupon.valid_until < today) reject('Coupon has expired.');
  if (coupon.usage_limit != null && coupon.used_count >= coupon.usage_limit) reject('Coupon usage limit reached.');
  if (!Number.isFinite(Number(subtotal)) || Number(subtotal) <= 0) reject('Enter a positive subtotal.');
  const base = new Decimal(subtotal);
  if (base.lt(coupon.min_spend || 0)) reject('Minimum spend required: ' + coupon.min_spend);
  let discount = new Decimal(coupon.discount_value);
  if (discount.lte(0)) reject('Coupon must have a positive value.');
  if (coupon.discount_type === 'percent') {
    if (discount.gt(100)) reject('Coupon exceeds 100%.');
    discount = base.times(discount).div(100);
    if (Number(coupon.max_discount_amount) > 0) discount = Decimal.min(discount, coupon.max_discount_amount);
  }
  return Decimal.min(discount, base).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

// Check after checkout retry detection. The row stays locked until the sale commits.
async function reconcileCoupon({ id, code, amount, subtotal, previous, transaction }) {
  const original = previous?.coupon_id;
  if (id && Number(original) === Number(id)) {
    if (code !== previous.coupon_code || amount !== Number(previous.discount_amount)) {
      reject('Remove the original coupon before changing the discount.');
    }
    return;
  }
  if (id) {
    const coupon = await Coupon.findByPk(id, updateLock(transaction));
    if (!coupon || code !== coupon.code || priceCoupon(coupon, subtotal) !== amount) {
      reject('Coupon or subtotal changed. Apply the coupon again.');
    }
    await coupon.increment('used_count', { transaction });
  } else if (code) reject('Missing coupon ID.');
  if (original) {
    const old = await Coupon.findByPk(original, updateLock(transaction));
    if (old?.used_count > 0) await old.decrement('used_count', { transaction });
  }
}

module.exports = { priceCoupon, reconcileCoupon };
