import test from 'node:test';
import assert from 'node:assert/strict';
import { contactLines, receiptDetails, thermalAddressLines, thermalMetadata, wrapText } from '../../../shared/receipt.js';

const bill = {
  bill_number: 'GL-2026-OT1-0042',
  created_at: '2026-09-02T12:38:00',
  outlet_name: 'Outlet 1',
  served_by: 'Sarah, Jane',
  line_items: [
    { staff_assigned: 'Sarah' },
    { staffAssigned: 'Jane, Ali', includedServices: [{ staffName: 'Ali' }, { staffAssigned: 'Mei' }] },
  ],
};

test('receipt keeps registered contacts together and uses outlet details only as fallback', () => {
  const business = { address: 'Level 4, Example Plaza\nKuala Lumpur', phone: '12345', email: 'test@example.org' };
  const sale = { outlet: { address: 'Branch', phone: '100' } };
  assert.deepEqual(contactLines(business, sale), ['Level 4, Example Plaza Kuala Lumpur', 'Ph: 12345', 'Email: test@example.org']);
  assert.deepEqual(contactLines({}, sale), ['Branch', 'Ph: 100']);
  assert.deepEqual(contactLines({}), []);
});

test('multiline addresses reflow without losing content or changing saved settings', () => {
  const address = 'Unit B-12 (Level 3), Example Business Plaza,\r\n  123 Sample Road, Bangsar,\n\n59100 Kuala Lumpur, Malaysia';
  const business = { address };
  const [compact] = contactLines(business);
  assert.equal(compact, 'Unit B-12 (Level 3), Example Business Plaza, 123 Sample Road, Bangsar, 59100 Kuala Lumpur, Malaysia');
  assert.equal(business.address, address);
  assert.deepEqual(contactLines({ address: '   ' }, { outlet_address: address }), [compact]);
  for (const [width, count] of [[32, 3], [48, 2]]) {
    const rows = thermalAddressLines(compact, width);
    assert.equal(rows.length, count);
    assert.equal(rows.join(' '), compact);
  }
});

test('missing or invalid data does not produce fabricated staff or dates', () => {
  const rows = thermalMetadata({ createdAt: 'invalid' }, 32);
  assert.doesNotMatch(rows.join('\n'), /Served by|Invalid Date|undefined|null/);
});

for (const width of [32, 48]) {
  test(`${width} columns align bill/time and date/outlet with each staff name once`, () => {
    const rows = thermalMetadata(bill, width);
    assert.match(rows[0], /^Bill#: GL-2026-OT1-0042 +12:38 pm$/);
    assert.match(rows[1], /^Date: 02 Sept? 2026 +Outlet 1$/);
    assert.equal(rows[0].length, width);
    assert.equal(rows[1].length, width);
    assert.deepEqual(rows.filter(row => row.includes('Served by')), ['Served by: Sarah, Jane, Ali, Mei']);
    assert.equal(receiptDetails(bill).servedBy, 'Sarah, Jane, Ali, Mei');
  });

  test(`${width} columns wrap long addresses, emails and outlet names without clipping`, () => {
    const text = '3rd Floor, Building A, 123 Sample Street, Example City\nreservations-at-central-branch@example.org';
    const lines = wrapText(text, width);
    assert(lines.every(line => line.length <= width));
    assert.equal(lines.join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
    const outletName = 'Central Shopping Centre Second Floor West Wing';
    const rows = thermalMetadata({ ...bill, outletName }, width);
    assert(rows.every(row => row.length <= width));
    assert.match(rows[1], /2026 +Central/);
    assert(rows.join('').replace(/\s/g, '').includes(outletName.replace(/\s/g, '')));
  });
}
