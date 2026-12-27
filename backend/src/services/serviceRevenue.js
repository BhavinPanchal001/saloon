const Decimal = require('decimal.js').clone({ precision: 48 });
const list = value => {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return []; }
  }
  return Array.isArray(value) ? value : [];
};
const validId = id => ['number','string'].includes(typeof id) && /^[1-9]\d*$/.test(String(id)) && Number.isSafeInteger(Number(id));
const assigned = (item, id) => Number(item?.staffId ?? item?.staff_id) === Number(id);

// Distribute whole sen by largest remainder. Staff ID resolves ties deterministically.
function commissionShare(line, ids, effort, discounted, staffId) {
  const pool = line.commission_type === 'fixed'
    ? new Decimal(line.commission_value).mul(line.qty) : discounted.mul(line.commission_value).div(100);
  const cents = pool.times(100).round();
  const shares = ids.map(id => {
    const part = effort.find(e => assigned(e, id));
    const raw = part ? cents.mul(part.percentage).div(100) : cents;
    return {id: Number(id), cents: raw.floor(), remainder: raw.mod(1)};
  });
  const extra = shares.reduce((left, part) => left.minus(part.cents), cents).toNumber();
  shares.sort((a,b) => b.remainder.cmp(a.remainder) || a.id - b.id);
  return shares.find((s,i) => {
    if (i < extra) s.cents = s.cents.plus(1);
    return s.id === Number(staffId);
  }).cents.div(100).toFixed(2);
}

function creditedRevenue(lines, staffId) {
  let total = new Decimal(0);
  const issues = [], credits = [], commissions = [], commissionIssues = [];
  for (const line of lines) {
    const effort = list(line.staff_effort), ids = list(line.staff_ids);
    const assignment = effort.find(item => assigned(item, staffId));
    const included = ids.some(id => Number(id) === Number(staffId));
    if (!assignment && !included) {
      if (list(line.included_services).some(s => list(s?.staffIds).some(id => Number(id) === Number(staffId)) ||
        list(s?.staffEffort).some(item => assigned(item, staffId)))) {
        issues.push(`Package line ${line.id} has service-level effort without a line allocation. Review bonus credit.`);
      }
      continue;
    }
    // Only legacy rows with no effort value qualify for an equal split.
    // Explicit effort must account for exactly the employees selected at POS.
    const selected = new Set(ids.map(Number));
    const validIds = ids.length > 0 && selected.size === ids.length &&
      ids.every(validId);
    const allocated = effort.map(e => Number(e?.staffId ?? e?.staff_id));
    const validEffort = line.staff_effort == null || (
      effort.length === ids.length && new Set(allocated).size === ids.length &&
      allocated.every(id => selected.has(id)) &&
      effort.every(e => validId(e?.staffId ?? e?.staff_id) && ['number','string'].includes(typeof e?.percentage) && /^\d+(\.\d{1,2})?$/.test(String(e?.percentage))) &&
      effort.reduce((sum, e) => sum + Math.round(e.percentage * 100), 0) === 10000
    );
    const commissioned = line.item_type === 'service' && line.commission_type != null;
    if (commissioned && (!validIds || !validEffort || !effort.length ||
        !['fixed','percentage'].includes(line.commission_type) || !(Number(line.commission_value) > 0) ||
        (line.commission_type === 'percentage' && Number(line.commission_value) > 100))) {
      commissionIssues.push(`Review service commission or employee shares on bill line ${line.id}.`);
      continue;
    }
    if (!validIds || !validEffort) {
      issues.push(`Invalid staff allocation on bill line ${line.id}.`);
      continue;
    }
    const gross = new Decimal(line.price).mul(line.qty);
    const subtotal = new Decimal(line.Bill.subtotal);
    const discounts = new Decimal(line.Bill.discount_amount || 0).plus(line.Bill.voucher_discount_amount || 0).plus(line.Bill.points_discount_amount || 0);
    const discounted = subtotal.gt(0) ? gross.mul(Decimal.max(0, subtotal.minus(discounts))).div(subtotal) : gross;
    const credit = assignment ? discounted.mul(assignment.percentage).div(100) : discounted.div(ids.length);
    if (commissioned) commissions.push({ lineId: line.id, billId: line.bill_id, service: line.item_name,
      type: line.commission_type, rate: line.commission_value, share: assignment?.percentage ?? 100,
      amount: commissionShare(line, ids, effort, discounted, staffId) });
    total = total.plus(credit);
    credits.push({ lineId: line.id, billId: line.bill_id, amount: credit.toString() });
  }
  return { commissions, commissionIssues, serviceRevenue: total.toFixed(2, Decimal.ROUND_HALF_UP), creditIssues: issues, credits };
}
module.exports = { creditedRevenue };
