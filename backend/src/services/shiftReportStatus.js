// A legitimate zero is recorded cash; null/missing values are not zero.
const recordedAmount = value => value != null && String(value).trim() !== '' && Number.isFinite(Number(value));
const hasFinalShiftReconciliation = shift => Boolean(
  shift?.status === 'CLOSED' && shift.closed_at && !Number.isNaN(Date.parse(shift.closed_at)) &&
  recordedAmount(shift.expected_closing_cash) && recordedAmount(shift.actual_closing_cash) && recordedAmount(shift.variance)
);
module.exports = { hasFinalShiftReconciliation };
