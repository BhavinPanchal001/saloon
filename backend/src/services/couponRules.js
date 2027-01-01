const Decimal = require('decimal.js');
const { businessDate } = require('../utils/reportDates');

function invalid(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
function cleanCode(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().toUpperCase().length > 50)
    invalid('Coupon code must contain 1 to 50 characters.');
  return value.trim().toUpperCase();
}
function money(value, label, max = '99999999.99') {
  if (!['number', 'string'].includes(typeof value) || String(value).trim() === '') invalid(label + ' must be a valid non-negative amount.');
  if (typeof value === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())) invalid(label + ' must be a valid non-negative amount.');
  let decimal;
  try { decimal = new Decimal(typeof value === 'string' ? value.trim() : value); } catch { invalid(label + ' must be a valid non-negative amount.'); }
  if (!decimal.isFinite() || decimal.lt(0) || decimal.gt(max) || decimal.decimalPlaces() > 2)
    invalid(label + ' must be non-negative, within range, and have at most two decimal places.');
  return decimal;
}
function date(value, label) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid(label + ' must use YYYY-MM-DD.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || value < '1000-01-01')
    invalid(label + ' is invalid.');
  return value;
}
const fields = ['code','title','description','discount_type','discount_value','min_spend','max_discount_amount','valid_from','valid_until','usage_limit','is_active'];
function configuration(input, current = null) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Invalid coupon configuration.');
  if (current && input.is_active === false && Object.keys(input).length === 1) return { is_active: false };
  const data = { min_spend: 0, max_discount_amount: null, valid_from: null, valid_until: null, usage_limit: null, is_active: true };
  for (const key of fields) {
    if (current && current[key] !== undefined) data[key] = current[key];
    if (Object.prototype.hasOwnProperty.call(input, key)) data[key] = input[key];
  }
  data.code = cleanCode(data.code);
  if (!['percent','flat'].includes(data.discount_type)) invalid('Choose a valid discount type.');
  data.discount_value = money(data.discount_value, 'Discount value', data.discount_type === 'percent' ? '100' : undefined).toFixed(2);
  data.min_spend = money(data.min_spend == null || data.min_spend === '' ? 0 : data.min_spend, 'Minimum spend').toFixed(2);
  data.max_discount_amount = data.max_discount_amount == null || data.max_discount_amount === '' ? null : money(data.max_discount_amount, 'Maximum discount').toFixed(2);
  // Preserve the existing create behavior for an explicitly zero cap; zero-cap policy is separate.
  if (!current && data.max_discount_amount === '0.00') data.max_discount_amount = null;
  data.valid_from = date(data.valid_from, 'Valid from');
  data.valid_until = date(data.valid_until, 'Valid until');
  if (data.valid_from && data.valid_until && data.valid_from > data.valid_until) invalid('Valid from must not be after valid until.');
  if (data.usage_limit == null || data.usage_limit === '') data.usage_limit = null;
  else {
    if (!['number','string'].includes(typeof data.usage_limit) || !/^\d+$/.test(String(data.usage_limit)) ||
        !Number.isSafeInteger(Number(data.usage_limit)) || Number(data.usage_limit) < 1 || Number(data.usage_limit) > 2147483647)
      invalid('Usage limit must be a positive whole number.');
    data.usage_limit = Number(data.usage_limit);
  }
  if (typeof data.is_active !== 'boolean') invalid('Active must be true or false.');
  if (data.title != null && (typeof data.title !== 'string' || data.title.length > 100)) invalid('Title must be at most 100 characters.');
  if (data.description != null && typeof data.description !== 'string') invalid('Description must be text.');
  return data;
}

function evaluateCoupon(coupon, subtotal, now = new Date()) {
  const amount = money(subtotal, 'Subtotal');
  if (!coupon) invalid('Invalid coupon code', 404);
  if (!coupon.is_active) invalid('This coupon is inactive');
  const today = businessDate(now);
  if (coupon.valid_from && coupon.valid_from > today) invalid('Coupon is not valid yet (valid from ' + coupon.valid_from + ')');
  if (coupon.valid_until && coupon.valid_until < today) invalid('Coupon has expired');
  if (coupon.valid_from && coupon.valid_until && coupon.valid_from > coupon.valid_until) invalid('Coupon validity dates are invalid.');
  if (coupon.usage_limit != null && Number(coupon.used_count) >= Number(coupon.usage_limit)) invalid('Coupon usage limit reached');
  const minimum = money(coupon.min_spend ?? 0, 'Minimum spend');
  if (amount.lt(minimum)) invalid('Minimum spend of RM ' + minimum.toFixed(2) + ' required for this coupon');
  if (!['percent','flat'].includes(coupon.discount_type)) invalid('Invalid coupon discount type.');
  const value = money(coupon.discount_value, 'Discount value', coupon.discount_type === 'percent' ? '100' : undefined);
  let discount = coupon.discount_type === 'percent' ? amount.times(value).div(100) : value;
  if (coupon.max_discount_amount != null) {
    const cap = money(coupon.max_discount_amount, 'Maximum discount');
    // Honor a configured positive cap for both types, including flat coupons.
    // Maintain existing percent zero-cap behavior and do not define a new flat zero-cap policy.
    if (cap.gt(0) || (coupon.discount_type === 'percent' && Boolean(coupon.max_discount_amount))) discount = Decimal.min(discount, cap);
  }
  discount = Decimal.min(discount, amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return { coupon_id: coupon.id, code: coupon.code, discount_type: coupon.discount_type, discount_value: value.toFixed(2), discount_amount: discount.toNumber() };
}
module.exports = { invalid, cleanCode, money, configuration, evaluateCoupon };
