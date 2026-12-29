// Text-only ESC/POS receipt encoding. Keep image processing and HTTP clients out of the printer path.
const iconv = require('iconv-lite');

class ReceiptEncoder {
  constructor() { this.chunks = []; }
  command(...bytes) { this.chunks.push(Buffer.from(bytes)); return this; }
  font(family) {
    if (family !== 'a') throw new Error('Unsupported receipt font');
    return this.command(0x1b, 0x4d, 0);
  }
  align(alignment) {
    const value = { lt: 0, ct: 1, rt: 2 }[alignment];
    if (!Number.isInteger(value)) throw new Error('Unsupported receipt alignment');
    return this.command(0x1b, 0x61, value);
  }
  style(style) {
    if (!['b', 'normal'].includes(style)) throw new Error('Unsupported receipt style');
    // Bold on/off, italic off and underline off, matching the former text receipt output.
    return this.command(0x1b, 0x45, style === 'b' ? 1 : 0, 0x1b, 0x35, 0x1b, 0x2d, 0);
  }
  size(width, height) {
    if (![width, height].every(n => Number.isInteger(n) && n >= 0 && n <= 7)) throw new Error('Invalid receipt size');
    return this.command(0x1d, 0x21, width * 16 + height);
  }
  text(content) {
    // Preserve line breaks and printable GB18030 text, but never accept raw device commands from data.
    const safe = String(content ?? '').replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ');
    this.chunks.push(iconv.encode(safe + '\n', 'GB18030'));
    return this;
  }
  cut() { return this.command(0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0); }
  toBuffer() { return Buffer.concat(this.chunks); }
}

// The USB, serial and optional network adapters have the same callback contract.
// Treat a failed or timed-out write as uncertain, never automatically retry a receipt.
function adapterCall(device, method, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Printer ${method} timed out`)), timeoutMs);
    const done = error => { clearTimeout(timer); error ? reject(error) : resolve(); };
    try { device[method](...args, done); } catch (error) { done(error); }
  });
}

async function sendReceipt(device, render, timeoutMs = 15000) {
  let reason = 'print_error';
  let opening = false;
  let closing = false;
  try {
    const encoder = new ReceiptEncoder();
    render(encoder);
    const buffer = encoder.cut().toBuffer();
    reason = 'open_failed';
    opening = true;
    await adapterCall(device, 'open', [], timeoutMs);
    reason = 'print_error';
    await adapterCall(device, 'write', [buffer], timeoutMs);
    closing = true;
    await adapterCall(device, 'close', [], timeoutMs);
    return { success: true };
  } catch (error) {
    if (opening && !closing) {
      try { await adapterCall(device, 'close', [], timeoutMs); } catch (_) { /* keep original error */ }
    }
    return { success: false, reason, message: error.message || String(error) };
  }
}

module.exports = { ReceiptEncoder, sendReceipt };
