// Contract amounts are cents (fixed) or hundredths of a percent (rates).
// Keep the gross base unrounded until each deduction is determined.
export function salaryEstimate(rows, basis) {
  const units = row => {
    const [whole, cents = ''] = String(row?.amount || 0).split('.');
    return /^\d+$/.test(whole) && /^\d{0,2}$/.test(cents) ? BigInt(whole + cents.padEnd(2, '0')) : 0n;
  };
  const fixed = row => row.calculationType === 'fixed';
  const earnings = rows.filter(row => row.type === 'earning');
  const basic = units(earnings.find(row => fixed(row) && String(row.code).toUpperCase() === 'BASIC'));
  const scale = 10000n;
  const round = (amount, divisor) => (amount + divisor / 2n) / divisor;
  const lines = earnings.map(row => units(row) * (fixed(row) ? scale : basic));
  const base = basis === 'basic' ? basic * scale : lines.reduce((sum, amount) => sum + amount, 0n);
  const total = lines.reduce((sum, amount) => sum + round(amount, scale), 0n);
  const deductions = rows.filter(row => row.type === 'deduction').reduce((sum, row) =>
    sum + (fixed(row) ? units(row) : round(units(row) * base, scale * scale)), 0n);
  return { totalEarnings: Number(total) / 100, deductions: Number(deductions) / 100 };
}
