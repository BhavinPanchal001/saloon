const test = require('node:test');
const assert = require('node:assert/strict');
const { hasFinalShiftReconciliation } = require('../src/services/shiftReportStatus');
const closed = { status: 'CLOSED', closed_at: '2026-12-28T10:00:00Z', expected_closing_cash: '12.34', actual_closing_cash: 0, variance: '-12.34' };
test('Final Z-report requires closed status and recorded reconciliation, not fabricated zero', () => {
  assert.equal(hasFinalShiftReconciliation(closed),true);
  for (const patch of [{status:'OPEN'},{closed_at:null},{closed_at:'invalid'},{actual_closing_cash:null},{variance:''},{expected_closing_cash:undefined},{variance:NaN}]) {
    assert.equal(hasFinalShiftReconciliation({...closed,...patch}),false);
  }
});
test('Genuinely counted zero cash and balanced zero variance are valid closed reconciliation', () => {
  assert.equal(hasFinalShiftReconciliation({...closed,expected_closing_cash:0,actual_closing_cash:'0.00',variance:0}),true);
});
