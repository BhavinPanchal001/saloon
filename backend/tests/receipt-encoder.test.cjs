const { test } = require('node:test');
const assert = require('node:assert/strict');
const iconv = require('iconv-lite');
const { ReceiptEncoder, sendReceipt } = require('../src/utils/receiptEncoder');

test('receipt formatting emits the verified ESC/POS text, style, size, alignment and cut bytes', () => {
  const encoded = new ReceiptEncoder().font('a').align('ct').style('b').size(1, 1)
    .text('GLOWY').style('normal').size(0, 0).text('RM 123.45').align('lt').cut().toBuffer();
  assert.deepEqual(encoded, Buffer.from('1b4d001b61011b45011b351b2d001d2111474c4f57590a1b45001b351b2d001d2100524d203132332e34350a1b61000a0a0a1d5600', 'hex'));
});
test('receipt text preserves GB18030 names and intentional line breaks without accepting device commands', () => {
  const encoded = new ReceiptEncoder().text('中文 / café\r\nRM 1.00\x1b@\x1dV\x00').toBuffer();
  assert.equal(iconv.decode(encoded, 'GB18030'), '中文 / café\nRM 1.00 @ V \n');
  assert(!encoded.includes(0x1b));
  assert(!encoded.includes(0x1d));
});
function adapter(overrides = {}) {
  const calls = [];
  const device = {open(cb) { calls.push('open'); cb(); }, write(bytes, cb) { calls.push(['write', bytes]); cb(); }, close(cb) { calls.push('close'); cb(); }, ...overrides};
  return { calls, device };
}
test('receipt is reported successful only after one complete device write and close', async () => {
  const {calls, device} = adapter();
  assert.deepEqual(await sendReceipt(device, p => p.text('OK')), {success: true});
  assert.deepEqual(calls, ['open', ['write', Buffer.from('4f4b0a0a0a0a1d5600', 'hex')], 'close']);
});
test('open failure and synchronous device error are reported without write or retry', async () => {
  for (const open of [cb => cb(new Error('offline')), () => { throw new Error('offline'); }]) {
    const {calls, device} = adapter({open});
    assert.deepEqual(await sendReceipt(device, p => p.text('OK')), {success: false, reason: 'open_failed', message: 'offline'});
    assert.deepEqual(calls, ['close']);
  }
});
test('write and close errors are failures rather than false print success', async () => {
  for (const method of ['write','close']) {
    const {device} = adapter({[method](...args) { args.at(-1)(new Error('paper jam')); }});
    assert.deepEqual(await sendReceipt(device, p => p.text('OK')), {success: false, reason: 'print_error', message: 'paper jam'});
  }
});
test('a nonresponsive adapter is bounded and never retransmits a receipt', async () => {
  let writes = 0;
  const {device} = adapter({write() { writes++; }});
  const result = await sendReceipt(device, p => p.text('OK'), 10);
  assert.equal(result.success, false);
  assert.match(result.message, /write timed out/);
  assert.equal(writes, 1);
});

test('only local serial printer device names are permitted and regular files are never opened', () => {
  const {validSerialPort,serialDevicePath,openSerialStream} = require('../src/utils/printerPort');
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  assert.equal(serialDevicePath('COM10','win32'), '\\\\.\\COM10');
  assert.equal(serialDevicePath('\\\\.\\COM10','win32'), '\\\\.\\COM10');
  assert.equal(serialDevicePath('/dev/ttyUSB0','linux'), '/dev/ttyUSB0');
  for (const value of ['/etc/passwd','../../file','\\\\.\\PhysicalDrive0','/dev/null','COM1/file']) {
    assert.equal(validSerialPort(value), false);
    assert.throws(() => serialDevicePath(value, 'win32'));
    assert.throws(() => serialDevicePath(value, 'linux'));
  }
  if (process.platform !== 'win32') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipt-'));
    const file = path.join(dir, 'regular.txt');
    fs.writeFileSync(file, 'untouched');
    try {
      assert.throws(() => openSerialStream(file), /not a character device/);
      assert.equal(fs.readFileSync(file, 'utf8'), 'untouched');
    } finally { fs.rmSync(dir, {recursive: true, force: true}); }
  }
});
