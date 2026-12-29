const fs = require('node:fs');

// Accept only operating-system serial printer device names, never arbitrary file paths.
const windowsCom = /^(?:\\\\\.\\)?COM[1-9]\d{0,2}$/i;
const unixSerial = /^\/dev\/(?:rfcomm|ttyUSB|ttyACM|ttyS|ttyAMA)\d+$/;
function validSerialPort(value) {
  return typeof value === 'string' && (windowsCom.test(value) || unixSerial.test(value));
}
function serialDevicePath(value, platform = process.platform) {
  if (platform === 'win32' && typeof value === 'string' && windowsCom.test(value)) {
    return '\\\\.\\' + value.replace(/^\\\\\.\\/, '').toUpperCase();
  }
  if (platform !== 'win32' && typeof value === 'string' && unixSerial.test(value)) return value;
  throw new Error('Printer serial port must be a local COM or serial device name.');
}
function openSerialStream(devicePath) {
  // No creation or truncation of files. On Unix reject regular files and links even in /dev.
  const win = process.platform === 'win32';
  if (!win && !fs.lstatSync(devicePath).isCharacterDevice()) throw new Error('Printer port is not a character device.');
  const flags = fs.constants.O_WRONLY | (win ? 0 : (fs.constants.O_NOFOLLOW || 0));
  return fs.createWriteStream(devicePath, { flags, autoClose: true });
}
module.exports = { validSerialPort, serialDevicePath, openSerialStream };
