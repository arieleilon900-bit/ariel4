// The slot engine: which appointment times are really free. Pure functions, no I/O.
// The model never invents a time: it asks for slots, and booking re-checks the slot
// against the database in one atomic statement.

import { addDays, dowOf, israelToUtc, israelParts, toMinutes, holidayName, isErevHoliday, MIN, DAY } from './time.js';

export const serviceById = (clinic, id) => (clinic.services || []).find(s => s.id === id) || null;
export const providerById = (clinic, id) => (clinic.providers || []).find(p => p.id === id) || null;

export function providersFor(clinic, serviceId, providerId = null) {
  return (clinic.providers || []).filter(p => (!p.services || p.services.includes(serviceId)) && (!providerId || p.id === providerId));
}

// Find a service from free text ("רגליים", "laser_full_legs", "טיפול פנים").
export function matchService(clinic, text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const exact = serviceById(clinic, t);
  if (exact) return exact;
  const services = clinic.services || [];
  return services.find(s => s.name === t)
    || services.find(s => s.name.includes(t) || t.includes(s.name))
    || services.find(s => (s.aliases || []).some(a => t.includes(a) || a.includes(t)))
    || null;
}

// Working ranges [startMin, endMin] for a provider on a day, after holidays and erev chag.
export function workingRanges(clinic, provider, day) {
  if (holidayName(day, clinic.closedDates)) return [];
  if ((provider?.daysOff || []).includes(day)) return [];
  const dow = dowOf(day);
  // A provider with her own hours works only the days listed there.
  const src = provider?.hours ? provider.hours[dow] || [] : clinic.hours?.[dow];
  let ranges = (src || []).map(([a, b]) => [toMinutes(a), toMinutes(b)]).filter(([a, b]) => a !== null && b !== null && b > a);
  // A provider's own hours can't go outside the clinic's.
  if (provider?.hours && clinic.hours?.[dow]) {
    const clinicR = clinic.hours[dow].map(([a, b]) => [toMinutes(a), toMinutes(b)]);
    ranges = ranges.flatMap(([a, b]) => clinicR.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([x, y]) => y > x));
  }
  if (isErevHoliday(day, clinic.closedDates) && clinic.erevHolidayClose) {
    const close = toMinutes(clinic.erevHolidayClose);
    ranges = ranges.map(([a, b]) => [a, Math.min(b, close)]).filter(([a, b]) => b > a);
  }
  return ranges;
}

const overlaps = (busy, s, e) => (busy || []).some(b => s < b.end && e > b.start);

// Every free start for one service between two days (inclusive), all providers.
// busyByProvider: { [providerId]: [{start, end}] } (UTC ms, end includes the buffer)
// busyByResource: { [resource]: [{start, end}] }
// Returns [{ start, end, busyEnd, providerId }] sorted by time.
export function freeSlots({ clinic, service, fromDay, toDay, now, busyByProvider = {}, busyByResource = {}, providerId = null }) {
  const B = clinic.booking || {};
  const step = Math.max(5, B.slotStepMin || 15);
  const lead = (B.minLeadMin ?? 120) * MIN;
  const lastDay = addDays(israelParts(now).date, B.maxDaysAhead ?? 45);
  const dur = service.durationMin * MIN;
  const buffer = (service.bufferMin || 0) * MIN;
  const out = [];
  const end = toDay > lastDay ? lastDay : toDay;
  for (let day = fromDay; day <= end; day = addDays(day, 1)) {
    for (const p of providersFor(clinic, service.id, providerId)) {
      for (const [a, b] of workingRanges(clinic, p, day)) {
        for (let m = a; m + service.durationMin <= b; m += step) {
          const start = israelToUtc(day, m);
          if (start < now + lead) continue;
          const stop = start + dur;
          const busyEnd = stop + buffer;
          if (overlaps(busyByProvider[p.id], start, busyEnd)) continue;
          if (service.resource && overlaps(busyByResource[service.resource], start, busyEnd)) continue;
          out.push({ start, end: stop, busyEnd, providerId: p.id });
        }
      }
    }
  }
  return out.sort((x, y) => x.start - y.start || x.providerId.localeCompare(y.providerId));
}

export function partOfDay(ms) {
  const h = israelParts(ms).hour;
  return h < 12 ? 'morning' : h < 16 ? 'noon' : 'evening';
}

// From all free slots, a short spread to offer: the earliest ones and different days
// and times, so the customer sees a real choice ("Tuesday morning or Thursday evening").
// prefs: { day, fromDay, toDay, partOfDay, after: 'HH:MM', before: 'HH:MM', days: [0..6] }
export function pickOptions(slots, prefs = {}, max = 6) {
  let list = slots;
  if (prefs.day) list = list.filter(s => israelParts(s.start).date === prefs.day);
  if (prefs.partOfDay && prefs.partOfDay !== 'any') list = list.filter(s => partOfDay(s.start) === prefs.partOfDay);
  if (prefs.after) list = list.filter(s => israelParts(s.start).time >= prefs.after);
  if (prefs.before) list = list.filter(s => israelParts(s.end).time <= prefs.before);
  if (Array.isArray(prefs.days) && prefs.days.length) list = list.filter(s => prefs.days.includes(israelParts(s.start).dow));

  // One entry per start time (two providers free at 10:00 = one option).
  const byStart = new Map();
  for (const s of list) if (!byStart.has(s.start)) byStart.set(s.start, s);
  const unique = [...byStart.values()];
  if (unique.length <= max) return unique;

  const picked = [];
  const seen = new Set();
  const key = (s) => `${israelParts(s.start).date}|${partOfDay(s.start)}`;
  // Round 1: the first slot of each (day, part of day), earliest days first.
  for (const s of unique) {
    if (picked.length >= max) break;
    if (seen.has(key(s))) continue;
    seen.add(key(s));
    picked.push(s);
  }
  // Round 2: fill with the next earliest.
  for (const s of unique) {
    if (picked.length >= max) break;
    if (!picked.includes(s)) picked.push(s);
  }
  return picked.sort((a, b) => a.start - b.start);
}

// Is this exact start still free for this service? Returns the provider to book, or null.
export function slotAt(args, start) {
  const day = israelParts(start).date;
  const all = freeSlots({ ...args, fromDay: day, toDay: day });
  const preferred = args.providerId ? all.filter(s => s.providerId === args.providerId) : all;
  return preferred.find(s => s.start === start) || null;
}

// A price in words. Never more than what the config says.
export function priceText(service) {
  const p = service.price || {};
  if (service.priceMode === 'consult') return p.from ? `המחיר נקבע בייעוץ (החל מ-${p.from} ₪)` : 'המחיר נקבע בייעוץ';
  if (p.fixed === 0) return 'ללא עלות';
  if (p.fixed != null) return `${p.fixed} ₪`;
  if (p.from != null && p.to != null) return `${p.from}-${p.to} ₪, לפי האזור`;
  if (p.from != null) return `החל מ-${p.from} ₪`;
  return 'לפי בדיקה';
}

// Estimated value of an appointment, for the weekly report.
export function serviceValue(service) {
  const p = service?.price || {};
  if (p.fixed != null) return p.fixed;
  if (p.from != null && p.to != null) return Math.round((p.from + p.to) / 2);
  return p.from || 0;
}

export const DAY_MS = DAY;
