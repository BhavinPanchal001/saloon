const Decimal = require('decimal.js').clone({ precision: 48 });
const list = value => {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return []; }
  }
  return Array.isArray(value) ? value : [];
};
const assigned = (item, id) => Number(item?.staffId ?? item?.staff_id) === Number(id);

function creditedRevenue(lines, staffId) {
  let total = new Decimal(0);
  const issues = [], credits = [];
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
      ids.every(id => /^[1-9]\d*$/.test(String(id)) && Number.isSafeInteger(Number(id)));
    const allocated = effort.map(e => Number(e?.staffId ?? e?.staff_id));
    const validEffort = line.staff_effort == null || (
      effort.length === ids.length && new Set(allocated).size === ids.length &&
      allocated.every(id => selected.has(id)) &&
      effort.every(e => /^\d+(\.\d{1,2})?$/.test(String(e?.percentage))) &&
      effort.reduce((sum, e) => sum + Math.round(e.percentage * 100), 0) === 10000
    );
    if (!validIds || !validEffort) {
      issues.push(`Invalid staff allocation on bill line ${line.id}.`);
      continue;
    }
    const gross = new Decimal(line.price).mul(line.qty);
    const subtotal = new Decimal(line.Bill.subtotal);
    const discounted = subtotal.gt(0) ? gross.mul(Decimal.max(0, subtotal.minus(line.Bill.discount_amount || 0))).div(subtotal) : gross;
    const credit = assignment ? discounted.mul(assignment.percentage).div(100) : discounted.div(ids.length);
    total = total.plus(credit);
    credits.push({ lineId: line.id, billId: line.bill_id, amount: credit.toString() });
  }
  return { serviceRevenue: total.toFixed(2, Decimal.ROUND_HALF_UP), creditIssues: issues, credits };
}
module.exports = { creditedRevenue };
