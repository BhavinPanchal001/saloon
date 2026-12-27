export const BUSINESS_TIME_ZONE = 'Asia/Kuala_Lumpur';
const dateKeyFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

export function businessDateKey(value = new Date()) {
  if (value == null || value === '') return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dateKeyFormat.format(date);
}

export function withinBusinessDates(value, from, to) {
  if (!from && !to) return true;
  const day = businessDateKey(value);
  return Boolean(day && (!from || day >= from) && (!to || day <= to));
}

export function attendanceClock(value, { seconds = false, longDate = false } = {}) {
  const date = new Date(value);
  return {
    date: date.toLocaleDateString('en-GB', { timeZone: BUSINESS_TIME_ZONE, day: '2-digit', month: longDate ? 'long' : 'short', year: 'numeric' }),
    time: date.toLocaleTimeString('en-GB', { timeZone: BUSINESS_TIME_ZONE, hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: 'h23' }),
  };
}
