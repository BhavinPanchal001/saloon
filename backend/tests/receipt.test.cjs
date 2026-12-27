const test = require('node:test');
const assert = require('node:assert/strict');
const settings = require('../src/controllers/businessSettingsController');
const business = {
  name: 'Test Shop',
  address: 'Unit 123, Second Floor, Example Shopping Centre, Sample Road\n59100 Kuala Lumpur, Malaysia',
  phone: '123456',
  email: 'shop@example.org',
  terms: 'Custom refund policy.',
};
const bill = {
  billNumber: 'GL-2026-OT1-0042', createdAt: '2026-09-02T12:38:00', outletName: 'Outlet 1',
  lineItems: [{ itemName: 'Wash', staffAssigned: 'Sarah' }, { itemName: 'Cut', staffAssigned: 'Sarah, Jane' }],
};

test('receipt PDFs and WhatsApp use current business settings and a single staff summary', t => {
  t.mock.method(settings, 'getRuntimeBusinessInfo', () => business);
  const { generateInvoicePDFBuffer, generateThermalInvoicePDFBuffer } = require('../src/services/pdfService');
  const Provider = require('../src/services/whatsapp/BaseWhatsAppProvider');
  class TestProvider extends Provider {}
  const message = new TestProvider().buildBillReceiptText(bill);
  const pdfs = [
    generateInvoicePDFBuffer(bill),
    ...[32, 48].map(paperWidth => generateThermalInvoicePDFBuffer(bill, { paperWidth })),
  ];

  for (const text of [message, ...pdfs.map(pdf => pdf.toString('latin1'))]) {
    assert.match(text, /GL-2026-OT1-0042 +(?:Time: )?12:38 pm/);
    assert.match(text, /02 Sept? 2026 +.*Outlet 1/);
    assert.equal(text.match(/Served by/g)?.length, 1);
    assert.equal(text.match(/Sarah, Jane/g)?.length, 1);
    assert(text.includes('Unit 123'));
    assert(text.includes('Malaysia'));
    assert(text.includes('Ph: 123456'));
    assert(text.includes('Email: shop@example.org'));
  }
  for (const pdf of pdfs) {
    assert.match(pdf.toString('latin1'), /(?:5\.5|6\.5) Tf [^\n]+\(Custom refund policy\.\)/);
  }
});
