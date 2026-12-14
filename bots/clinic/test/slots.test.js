import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeSlots, pickOptions, workingRanges, matchService, priceText, serviceById } from '../src/slots.js';
import { israelParts, localIso } from '../src/time.js';
import { testClinic, at } from './helpers.js';

const clinic = testClinic();
const facial = serviceById(clinic, 'facial');      // 60 min + 15 buffer, no machine
const legs = serviceById(clinic, 'laser_full_legs'); // 45 + 10, laser

test('slots respect hours, the lunch break, the buffer and the lead time', () => {
  const now = at('2026-12-14', '10:00'); // Monday 10:00
  const s = freeSlots({ clinic, service: facial, fromDay: '2026-12-14', toDay: '2026-12-14', now, providerId: 'michal' });
  const times = s.map(x => israelParts(x.start).time);
  assert.equal(times[0], '12:00');                       // 2 hours lead
  assert.ok(!times.includes('13:15'));                   // 13:15-14:15 crosses the break
  assert.ok(times.includes('13:00'));                    // ends 14:00 exactly
  assert.ok(times.includes('14:30'));
  assert.equal(times.at(-1), '19:00');                   // ends 20:00
  // An appointment 15:00-16:00 (+15 buffer) blocks starts from 14:00 up to 16:15
  const busy = { michal: [{ start: at('2026-12-14', '15:00'), end: at('2026-12-14', '16:15') }] };
  const t2 = freeSlots({ clinic, service: facial, fromDay: '2026-12-14', toDay: '2026-12-14', now, providerId: 'michal', busyByProvider: busy }).map(x => israelParts(x.start).time);
  assert.ok(!t2.includes('14:30') && !t2.includes('16:00'));
  assert.ok(t2.includes('16:15'));
  assert.ok(!t2.includes('14:00')); // 14:00 is in the break anyway
});

test('a provider works only her own hours, inside the clinic hours', () => {
  const dana = clinic.providers.find(p => p.id === 'dana');
  assert.deepEqual(workingRanges(clinic, dana, '2026-12-13'), [[14 * 60 + 30, 20 * 60]]); // Sunday: 14:00-20:00 ∩ clinic (break till 14:30)
  assert.deepEqual(workingRanges(clinic, dana, '2026-12-14'), []);                        // Monday: not working
  assert.deepEqual(workingRanges(clinic, clinic.providers[0], '2026-12-19'), []);         // Shabbat
});

test('holidays closed, erev chag ends early', () => {
  const p = clinic.providers[0];
  assert.deepEqual(workingRanges(clinic, p, '2027-04-22'), []);
  assert.deepEqual(workingRanges(clinic, p, '2027-04-21'), [[9 * 60, 13 * 60]]);
});

test('one laser machine: two providers can not both use it at the same time', () => {
  const now = at('2026-12-13', '06:00');
  const busyByResource = { laser: [{ start: at('2026-12-13', '16:00'), end: at('2026-12-13', '16:55') }] };
  const s = freeSlots({ clinic, service: legs, fromDay: '2026-12-13', toDay: '2026-12-13', now, busyByResource });
  assert.ok(!s.some(x => x.start < at('2026-12-13', '16:55') && x.busyEnd > at('2026-12-13', '16:00')));
  assert.ok(s.some(x => israelParts(x.start).time === '17:00')); // next step after the machine frees
});

test('options are spread over days and parts of the day, and honour wishes', () => {
  const now = at('2026-12-14', '08:00');
  const s = freeSlots({ clinic, service: facial, fromDay: '2026-12-14', toDay: '2026-12-24', now });
  const opts = pickOptions(s, {}, 6);
  assert.equal(opts.length, 6);
  assert.ok(new Set(opts.map(o => israelParts(o.start).date)).size >= 2);
  const evening = pickOptions(s, { partOfDay: 'evening' }, 6);
  assert.ok(evening.every(o => israelParts(o.start).hour >= 16));
  const thursday = pickOptions(s, { days: [4] }, 6);
  assert.ok(thursday.length && thursday.every(o => israelParts(o.start).dow === 4));
  const after = pickOptions(s, { after: '17:30', day: '2026-12-15' }, 6);
  assert.ok(after.every(o => israelParts(o.start).time >= '17:30' && israelParts(o.start).date === '2026-12-15'));
  assert.equal(new Set(opts.map(o => o.start)).size, opts.length); // two providers at 10:00 = one option
});

test('never beyond maxDaysAhead; matching services by words; price wording', () => {
  const now = at('2026-12-14', '08:00');
  const s = freeSlots({ clinic, service: facial, fromDay: '2026-12-14', toDay: '2027-06-01', now });
  assert.ok(localIso(s.at(-1).start) <= '2027-01-29T23:59');
  assert.equal(matchService(clinic, 'רגליים').id, 'laser_full_legs');
  assert.equal(matchService(clinic, 'טיפול פנים').id, 'facial');
  assert.equal(matchService(clinic, 'בית שחי').id, 'laser_small');
  assert.equal(priceText(facial), '380 ₪');
  assert.equal(priceText(serviceById(clinic, 'laser_full_body')), 'המחיר נקבע בייעוץ (החל מ-690 ₪)');
  assert.equal(priceText(serviceById(clinic, 'consult')), 'ללא עלות');
});

test('tool schemas use only shapes strict mode accepts (no type lists, enums match their type)', async () => {
  const { toolsFor } = await import('../src/tools.js');
  const { CLINIC } = await import('../src/config.js');
  const walk = (s, path) => {
    if (!s || typeof s !== 'object') return;
    assert.ok(!Array.isArray(s.type), `${path}: type list`);
    if (s.enum) for (const v of s.enum) assert.equal(typeof v, s.type === 'integer' ? 'number' : s.type, `${path}: enum ${v}`);
    for (const [k, v] of Object.entries(s)) if (v && typeof v === 'object') walk(v, `${path}.${k}`);
  };
  for (const c of [CLINIC, { ...CLINIC, providers: [CLINIC.providers[0]] }]) {
    const all = toolsFor(c);
    assert.ok(!/anyOf|"null"/.test(JSON.stringify(all)), 'no nullable fields: the API limits them across all strict tools');
    for (const t of all) {
      walk(t.input_schema, t.name);
      assert.deepEqual([...t.input_schema.required].sort(), Object.keys(t.input_schema.properties).sort(), `${t.name}: all fields required`);
    }
  }
});
