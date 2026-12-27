const test = require('node:test');
const assert = require('node:assert/strict');
const { localToday, businessDateRange } = require('../src/services/contractTimeline');

test('Malaysia calendar date changes at 16:00 UTC including year and leap-month boundaries', async () => {
  const { businessDateKey, withinBusinessDates } = await import('../../src/utils/businessDate.js');
  for (const [instant, expected] of [
    ['2025-04-30T15:59:59.999Z', '2025-04-30'],
    ['2025-04-30T16:00:00.000Z', '2025-05-01'],
    ['2024-02-28T16:00:00.000Z', '2024-02-29'],
    ['2024-02-29T16:00:00.000Z', '2024-03-01'],
    ['2025-12-31T16:00:00.000Z', '2026-01-01'],
  ]) {
    assert.equal(localToday(new Date(instant)), expected);
    assert.equal(businessDateKey(instant), expected);
    assert.equal(withinBusinessDates(instant, expected, expected), true);
  }
});
test('Malaysia billing date filters accept the entire business day and exclude adjacent instants', async () => {
  const { withinBusinessDates } = await import('../../src/utils/businessDate.js');
  assert.equal(withinBusinessDates('2025-04-30T15:59:59.999Z','2025-05-01','2025-05-01'), false);
  assert.equal(withinBusinessDates('2025-04-30T16:00:00.000Z','2025-05-01','2025-05-01'), true);
  assert.equal(withinBusinessDates('2025-05-01T15:59:59.999Z','2025-05-01','2025-05-01'), true);
  assert.equal(withinBusinessDates('2025-05-01T16:00:00.000Z','2025-05-01','2025-05-01'), false);
  assert.equal(withinBusinessDates('bad','2025-05-01','2025-05-01'), false);
});
test('Malaysia shift history has an exclusive end and validates dates', () => {
  const range = businessDateRange('2025-05-01','2025-05-01');
  assert.equal(range.start.toISOString(),'2025-04-30T16:00:00.000Z');
  assert.equal(range.endExclusive.toISOString(),'2025-05-01T16:00:00.000Z');
  assert.deepEqual(businessDateRange(undefined,'2025-05-01'), {endExclusive:range.endExclusive});
  for (const dates of [['2025-05-02','2025-05-01'],['2025-02-30',''],['','x']]) {
    assert.throws(()=>businessDateRange(...dates), {status:400});
  }
});
test('Attendance live clock and photo overlay agree across Malaysia midnight', async () => {
  const { attendanceClock } = await import('../../src/utils/businessDate.js');
  const instant = '2025-04-30T16:00:01Z';
  assert.deepEqual(attendanceClock(instant,{longDate:true}), {date:'01 May 2025',time:'00:00'});
  assert.deepEqual(attendanceClock(instant,{seconds:true}), {date:'01 May 2025',time:'00:00:01'});
});
