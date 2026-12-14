import { test } from 'node:test';
import assert from 'node:assert/strict';
import { israelToUtc, israelParts, parseLocal, localIso, canMessageNow, normalizePhone, heWhen, heMonths, holidayName, isErevHoliday, monthsBetween, parseDay } from '../src/time.js';

test('Israel time survives both daylight-saving switches', () => {
  // Winter (UTC+2) and summer (UTC+3)
  assert.equal(new Date(israelToUtc('2026-12-15', 600)).toISOString(), '2026-12-15T08:00:00.000Z');
  assert.equal(new Date(israelToUtc('2026-07-15', 600)).toISOString(), '2026-07-15T07:00:00.000Z');
  // The days around the switches (Israel: Friday before last Sunday of March; last Sunday of October)
  assert.equal(localIso(israelToUtc('2027-03-26', 9 * 60)), '2027-03-26T09:00');
  assert.equal(localIso(israelToUtc('2027-03-25', 9 * 60)), '2027-03-25T09:00');
  assert.equal(localIso(israelToUtc('2026-10-25', 9 * 60)), '2026-10-25T09:00');
  assert.equal(localIso(israelToUtc('2026-10-24', 23 * 60)), '2026-10-24T23:00');
  for (const d of ['2027-03-24', '2027-03-26', '2027-03-28', '2026-10-23', '2026-10-25', '2026-10-27']) {
    for (const m of [0, 8 * 60 + 15, 12 * 60, 19 * 60 + 45]) assert.equal(israelParts(israelToUtc(d, m)).time, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, d);
  }
  assert.equal(parseLocal('2026-12-15T10:30'), israelToUtc('2026-12-15', 630));
  assert.equal(parseLocal('2026-12-15 9:05'), israelToUtc('2026-12-15', 545));
  assert.equal(parseLocal('tomorrow'), null);
});

test('no proactive messages on Shabbat, holidays, erev chag afternoon or at night', () => {
  const at = (d, h) => israelToUtc(d, h * 60);
  assert.equal(canMessageNow(at('2026-12-15', 10)), true);   // Tuesday
  assert.equal(canMessageNow(at('2026-12-15', 8)), false);   // too early
  assert.equal(canMessageNow(at('2026-12-15', 20)), false);  // too late
  assert.equal(canMessageNow(at('2026-12-18', 11)), true);   // Friday morning
  assert.equal(canMessageNow(at('2026-12-18', 15)), false);  // Friday afternoon
  assert.equal(canMessageNow(at('2026-12-19', 12)), false);  // Shabbat
  assert.equal(holidayName('2027-04-22'), 'פסח');
  assert.equal(isErevHoliday('2027-04-21'), true);
  assert.equal(canMessageNow(at('2027-04-21', 15)), false);  // erev Pesach afternoon
  assert.equal(canMessageNow(at('2027-04-22', 11)), false);  // Pesach
  assert.equal(canMessageNow(at('2026-12-15', 11), { from: 9, to: 20 }, { '2026-12-15': 'חופשה' }), false);
});

test('phones from any format', () => {
  assert.equal(normalizePhone('054-123-4567'), '972541234567');
  assert.equal(normalizePhone('+972 54 123 4567'), '972541234567');
  assert.equal(normalizePhone('00972541234567'), '972541234567');
  assert.equal(normalizePhone('541234567'), '972541234567'); // Excel ate the 0
  assert.equal(normalizePhone('חסוי'), '');
  assert.equal(normalizePhone(''), '');
});

test('Hebrew wording', () => {
  const now = israelToUtc('2026-12-14', 600);
  assert.equal(heWhen(israelToUtc('2026-12-15', 630), now), 'מחר 15/12 ב-10:30');
  assert.equal(heWhen(israelToUtc('2026-12-17', 1080), now), 'יום חמישי 17/12 ב-18:00');
  assert.equal(heMonths(2), 'חודשיים');
  assert.equal(heMonths(5), '5 חודשים');
  assert.equal(heMonths(14), 'שנה');
  assert.equal(monthsBetween(parseDay('2026-08-10'), now), 4);
});
