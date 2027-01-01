const statuses = ['requested', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'];

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { appointmentStatus: status });
}

function optionalId(value) {
  if (value === '' || value == null) return null;
  check(['number', 'string'].includes(typeof value) && /^\d+$/.test(value) &&
    Number.isSafeInteger(Number(value)) && Number(value) > 0, 'Invalid selection.');
  return Number(value);
}

function clock(value) {
  const match = typeof value === 'string' && /^(\d{1,2}):([0-5]\d)\s*(am|pm)?$/i.exec(value.trim());
  if (!match) return null;
  let hour = Number(match[1]);
  if (match[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (match[3].toLowerCase() === 'pm' ? 12 : 0);
  } else if (hour > 23) return null;
  return String(hour).padStart(2, '0') + ':' + match[2];
}

function interval(date, start, end, duration) {
  const parsed = new Date(date + 'T00:00:00Z');
  check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date, 'Choose a valid appointment date.');
  const start_time = clock(start);
  check(start_time, 'Choose a valid start time.');
  let end_time = null;
  if (end) {
    end_time = clock(end);
    check(end_time && end_time > start_time, 'End time must be after the start on the appointment date.');
  } else if (duration) {
    const [h, m] = start_time.split(':').map(Number);
    const minutes = h * 60 + m + Number(duration);
    check(minutes < 1440, 'Choose an earlier start so the service ends on the appointment date.');
    end_time = String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
  }
  return { appointment_date: date, start_time, end_time };
}

function contact(name, phone, email = '') {
  check(typeof name === 'string' && name.trim() && name.trim().length <= 100, 'Enter a name of up to 100 characters.');
  check(typeof phone === 'string' && /^\+?[\d ()-]{1,20}$/.test(phone.trim()) &&
    phone.trim().length <= 20 && /^\d{7,15}$/.test(phone.replace(/\D/g, '')), 'Enter a valid phone number with 7 to 15 digits.');
  check(!email || (typeof email === 'string' && email.trim().length <= 150 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())), 'Enter a valid email address.');
  return { customer_name: name.trim(), customer_phone: phone.trim() };
}

// Existing rows use both 12-hour and 24-hour strings. Never rewrite them just to display a list.
function chronological(a, b) {
  return a.appointment_date.localeCompare(b.appointment_date) ||
    (clock(a.start_time) || '99:99').localeCompare(clock(b.start_time) || '99:99') || a.id - b.id;
}
module.exports = { check, statuses, optionalId, clock, interval, contact, chronological };
