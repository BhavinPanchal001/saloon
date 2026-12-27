// Shared by the browser, ESC/POS printers and downloadable receipts.
export function receiptDetails(bill) {
  const items = bill.lineItems || bill.line_items || [];
  const names = [
    bill.servedBy || bill.served_by || bill.staffName,
    ...items.flatMap(item => {
      const included = item.includedServices || item.included_services;
      return Array.isArray(included) ? [item, ...included] : [item];
    })
      .map(item => item.staffAssigned || item.staff_assigned || item.staffName),
  ].flatMap(value => String(value || '').split(',')).map(name => name.trim()).filter(Boolean);
  const created = new Date(bill.createdAt ?? bill.created_at ?? NaN);
  const valid = !Number.isNaN(created.getTime());
  return {
    number: bill.billNumber || bill.bill_number || '--',
    outlet: bill.outletName || bill.outlet_name || bill.outlet?.name || bill.Outlet?.name || '--',
    date: valid ? created.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '--',
    time: valid ? created.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase() : '',
    servedBy: [...new Set(names)].join(', '),
  };
}

export function receiptContacts(business, bill = {}) {
  const outlet = bill.outlet || bill.Outlet || {};
  const phone = business.phone || outlet.phone || bill.outletPhone || bill.outlet_phone;
  const email = business.email || outlet.email || bill.outletEmail || bill.outlet_email;
  const tax = business.taxNumber || business.gstin;
  // Reflow saved address lines to the paper width without changing the stored address.
  const address = [business.address, outlet.address, bill.outletAddress, bill.outlet_address]
    .find(value => typeof value === 'string' && value.trim())
    ?.trim().replace(/\s+/g, ' ') || '';
  const lines = [
    phone && `Ph: ${phone}`,
    email && `Email: ${email}`,
    tax && `SST/Reg: ${tax}`,
  ].filter(Boolean);
  return { address, lines };
}

export function contactLines(business, bill) {
  const { address, lines } = receiptContacts(business, bill);
  return address ? [address, ...lines] : lines;
}

// ESC/POS Font B is narrower than Font A. Allow modest extra capacity on both roll sizes.
export function thermalAddressLines(address, width) {
  return wrapText(address, Math.floor(width * 1.2));
}

// Keep explicit line breaks and split long unbroken values such as email addresses.
export function wrapText(value, width) {
  if (width < 1) throw new RangeError('Receipt width must be positive');
  const lines = [];
  for (let line of String(value || '').split(/\r?\n/)) {
    line = line.trim();
    while (line.length > width) {
      const space = line.lastIndexOf(' ', width);
      const end = space > 0 ? space : width;
      lines.push(line.slice(0, end));
      line = line.slice(end).trimStart();
    }
    if (line) lines.push(line);
  }
  return lines;
}

export function receiptColumns(left, right, width) {
  // Keep the date intact even if a long outlet must continue on the next line.
  const leftWidth = Math.min(left.length, width - 1 - Math.min(right.length, Math.floor(width * 0.4)));
  const a = wrapText(left, leftWidth);
  const b = wrapText(right, width - leftWidth - 1);
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => {
    const start = a[i] || '';
    return start + (b[i] || '').padStart(width - start.length);
  });
}

export function thermalMetadata(bill, width) {
  const { number, time, date, outlet, servedBy } = receiptDetails(bill);
  const customer = bill.customer?.name || bill.customer_name || 'Walk-in Guest';
  const phone = bill.customer?.phone || bill.customer_phone;
  const billLabel = String(number).length + time.length + 8 <= width ? 'Bill#: ' : '#';
  return [
    ...receiptColumns(billLabel + number, time, width),
    ...receiptColumns(`Date: ${date}`, outlet, width),
    ...wrapText(`Customer: ${customer}`, width),
    ...(phone ? wrapText(`Phone: ${phone}`, width) : []),
    ...(servedBy ? wrapText(`Served by: ${servedBy}`, width) : []),
  ];
}
