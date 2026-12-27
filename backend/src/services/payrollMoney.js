const Fraction = require('fraction.js');
const Decimal = require('decimal.js');

// Carry exact fractions through daily proration. Round only at the displayed line boundary.
function money(value) {
  if (!(value instanceof Fraction)) return new Decimal(value).toFixed(2, Decimal.ROUND_HALF_UP);
  const cents = (value.n * 200n + value.d) / (2n * value.d);
  return (value.s < 0n && cents ? '-' : '') + (cents / 100n) + '.' + String(cents % 100n).padStart(2, '0');
}
module.exports = { Fraction, money };
