const test = require('node:test');
const assert = require('node:assert/strict');
const { clock, interval, contact, optionalId, chronological } = require('../src/utils/appointmentValues');
const date = '2027-02-28';

test('clock understands legacy noon, midnight, AM/PM and canonical values', () => {
  for (const [input, expected] of [['12:00 AM','00:00'], ['12:00 PM','12:00'], ['1:30 pm','13:30'], ['09:05','09:05']]) {
    assert.equal(clock(input), expected);
  }
  for (const value of ['27:99', '24:00', '12:60', '0:10 pm', '13:30 am', '1:2', '', '9:00foo']) {
    assert.equal(clock(value), null);
  }
});

test('real calendar days, duration and chronological end', () => {
  assert.equal(interval(date, '1:30 PM', '', 75).end_time, '14:45');
  assert.equal(interval('2028-02-29', '12:00 am').start_time, '00:00');
  for (const args of [['2027-02-29','10:00'], ['bad','00:00'], [date,'10:30','10:30'],
    [date,'15:30','11:45'], [date,'23:45',null,75], [date,'27:99']]) {
    assert.throws(() => interval(...args), { appointmentStatus: 400 });
  }
});

test('mixed-format rows sort by date, time and id', () => {
  const rows = ['1:30 PM','10:00','12:00 AM','16:00','2:30 PM','12:00 PM'].map((start_time,id) => ({start_time,id,appointment_date:date}));
  assert.deepEqual(rows.sort(chronological).map(a=>a.id), [2,1,5,0,4,3]);
});

test('optional selections use null and reject invalid numbers', () => {
  for (const value of [null,undefined,'']) assert.equal(optionalId(value), null);
  assert.equal(optionalId('2'),2);
  for (const value of ['0',false,-1,1.1,'abc']) assert.throws(() => optionalId(value), { appointmentStatus: 400 });
});

test('reject blank, malformed and overlong contact fields before any write', () => {
  assert.deepEqual(contact('  Test ', ' +60 123-456789 ', 'a@qa.example'), {customer_name:'Test',customer_phone:'+60 123-456789'});
  for (const inputs of [['  ','9012345678'],['Test','abc'],['Test','9'.repeat(23)],['Test','9012345678','wrong'],['Test','   ']]) {
    assert.throws(() => contact(...inputs), {appointmentStatus:400});
  }
});
