const Decimal = require('decimal.js');
const { error } = require('./contractTimeline');
const { datesInMonth } = require('./salaryCalculation');
function schedule(advance) {
  const [year, month] = advance.first_month.split('-').map(Number);
  const cents = new Decimal(advance.amount).times(100).toNumber();
  const count = advance.installments;
  return Array.from({length: count}, (_, i) => ({
    month: new Date(Date.UTC(year, month - 1 + i, 1)).toISOString().slice(0, 7),
    amount: ((Math.floor(cents / count) + Number(i < cents % count)) / 100).toFixed(2),
    installment: i + 1, installments: count, advanceId: advance.id,
  }));
}
function advanceInput({firstMonth, amount, installments, reference}) {
  datesInMonth(firstMonth);
  if (!['string','number'].includes(typeof amount) || !/^\d{1,9}(\.\d{1,2})?$/.test(String(amount)) ||
      !Number.isInteger(installments) || installments < 1 || installments > 120 ||
      new Decimal(amount).times(100).lt(installments)) error('Enter a positive amount and 1–120 installments of at least RM 0.01 each.', 400);
  if (typeof reference !== 'string' || !reference.trim() || reference.trim().length > 100) error('Enter a unique advance reference.', 400);
  const data = { first_month: firstMonth, amount: new Decimal(amount).toFixed(2), installments, reference: reference.trim() };
  datesInMonth(schedule(data).at(-1).month);
  return data;
}
module.exports = { schedule, advanceInput };
