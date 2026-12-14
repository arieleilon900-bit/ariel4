// Israel time, done right: every appointment is stored as a real instant (UTC ms) and
// shown in Asia/Jerusalem. Daylight saving moves twice a year, so "Tuesday 10:00" is
// converted through Intl, never with a fixed +2/+3 offset.
// No I/O here: runs the same in the Worker and in `node --test`.

export const TZ = 'Asia/Jerusalem';
export const MIN = 60e3;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
});
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// { date: 'YYYY-MM-DD', time: 'HH:MM', hour, minute, dow } in Israel.
export function israelParts(ms) {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`,
    hour: Number(p.hour), minute: Number(p.minute), dow: WD[p.weekday],
  };
}

export const israelToday = (now = Date.now()) => israelParts(now).date;
export const israelHour = (now = Date.now()) => israelParts(now).hour;

export function parseDay(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(s + 'T00:00:00Z');
  return Number.isNaN(t) ? null : t;
}

export const fmtDay = (t) => new Date(t).toISOString().slice(0, 10);
export const addDays = (day, n) => fmtDay(parseDay(day) + n * DAY);
export const dowOf = (day) => new Date(parseDay(day)).getUTCDay(); // 0 = Sunday

export function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[1]) <= 24 && Number(m[2]) < 60 ? v : null;
}

export const fromMinutes = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// Israel local date + minutes from midnight → UTC ms. Handles both DST switches:
// we guess with the offset at that moment and correct once.
export function israelToUtc(day, minutes) {
  const base = parseDay(day);
  if (base === null) return null;
  const wanted = base + minutes * MIN; // as if Israel were UTC
  let guess = wanted - 2 * HOUR;
  for (let i = 0; i < 3; i++) {
    const p = israelParts(guess);
    const seen = parseDay(p.date) + (p.hour * 60 + p.minute) * MIN;
    const diff = wanted - seen;
    if (diff === 0) return guess;
    guess += diff;
  }
  return guess; // a time that doesn't exist (the skipped DST hour): nearest real instant
}

// "YYYY-MM-DDTHH:MM" (Israel) → UTC ms, or null.
export function parseLocal(s) {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const mins = toMinutes(m[2]);
  return mins === null ? null : israelToUtc(m[1], mins);
}

export const localIso = (ms) => { const p = israelParts(ms); return `${p.date}T${p.time}`; };

// ---------- Hebrew wording ----------
export const DAY_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// "יום שלישי 16/12 ב-10:30" (or "היום"/"מחר" when close).
export function heWhen(ms, now = Date.now()) {
  const p = israelParts(ms);
  const today = israelToday(now);
  const [, mo, d] = p.date.split('-');
  const rel = p.date === today ? 'היום' : p.date === addDays(today, 1) ? 'מחר' : `יום ${DAY_HE[p.dow]}`;
  return `${rel} ${Number(d)}/${Number(mo)} ב-${p.time}`;
}

export function heDate(day) {
  const [, mo, d] = day.split('-');
  return `יום ${DAY_HE[dowOf(day)]} ${Number(d)}/${Number(mo)}`;
}

// Whole months between two instants, for "עברו 4 חודשים".
export function monthsBetween(fromMs, toMs) {
  return Math.max(0, Math.floor((toMs - fromMs) / (30.44 * DAY)));
}

export function heMonths(n) {
  if (n <= 1) return 'חודש';
  if (n === 2) return 'חודשיים';
  if (n >= 12 && n < 24) return 'שנה';
  if (n >= 24) return n < 36 ? 'שנתיים' : `${Math.floor(n / 12)} שנים`;
  return `${n} חודשים`;
}

// ---------- holidays and Shabbat ----------
// Days Israeli clinics are closed (first day of a holiday, Yom Kippur, etc.).
// Extend per clinic with CLINIC.closedDates. Erev chag closes early (erevHolidayClose).
export const HOLIDAYS = {
  // 5786-5787
  '2026-04-02': 'פסח', '2026-04-08': 'שביעי של פסח', '2026-04-22': 'יום העצמאות', '2026-05-22': 'שבועות',
  '2026-09-12': 'ראש השנה', '2026-09-13': 'ראש השנה', '2026-09-21': 'יום כיפור', '2026-09-26': 'סוכות', '2026-10-03': 'שמחת תורה',
  // 5787-5788
  '2027-04-22': 'פסח', '2027-04-28': 'שביעי של פסח', '2027-05-12': 'יום העצמאות', '2027-06-11': 'שבועות',
  '2027-10-02': 'ראש השנה', '2027-10-03': 'ראש השנה', '2027-10-11': 'יום כיפור', '2027-10-16': 'סוכות', '2027-10-23': 'שמחת תורה',
  // 5788-5789
  '2028-04-11': 'פסח', '2028-04-17': 'שביעי של פסח', '2028-05-02': 'יום העצמאות', '2028-05-31': 'שבועות',
  '2028-09-21': 'ראש השנה', '2028-09-22': 'ראש השנה', '2028-09-30': 'יום כיפור', '2028-10-05': 'סוכות', '2028-10-12': 'שמחת תורה',
};

export function holidayName(day, extra = {}) {
  return extra[day] || HOLIDAYS[day] || null;
}

export const isErevHoliday = (day, extra = {}) => !!holidayName(addDays(day, 1), extra) && !holidayName(day, extra);

// May we start a conversation with a customer right now? Not on Shabbat (Friday from
// 14:00 until Saturday night), not on holidays or from 14:00 the day before, and only
// inside the daily window.
export function canMessageNow(now, window = { from: 9, to: 20 }, extraHolidays = {}) {
  const p = israelParts(now);
  if (p.hour < window.from || p.hour >= window.to) return false;
  if (p.dow === 6) return false;
  if (p.dow === 5 && p.hour >= 14) return false;
  if (holidayName(p.date, extraHolidays)) return false;
  if (isErevHoliday(p.date, extraHolidays) && p.hour >= 14) return false;
  return true;
}

// ---------- phones ----------
// Stored as digits with country code (9725XXXXXXXX). Accepts "+972 54-123-4567",
// "054-1234567", "972541234567", "00972...", "541234567" (leading 0 dropped in Excel).
export function normalizePhone(raw, country = '972') {
  const s = String(raw ?? '').trim();
  if (!s || /anonymous|restricted|unknown|private|חסוי/i.test(s)) return '';
  let d = s.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = country + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = country + d; // Excel ate the leading zero
  d = d.replace(/\D/g, '');
  return d.length >= 9 && d.length <= 15 ? d : '';
}

export const isIsraeliMobile = (phone) => /^9725\d{8}$/.test(phone);
export const localPhone = (phone) => (String(phone).startsWith('972') ? '0' + String(phone).slice(3) : '+' + phone);
