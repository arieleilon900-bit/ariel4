// Test doubles: D1 on node:sqlite (real SQL, real schema), a WhatsApp outbox, a scripted model.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { CLINIC, AGENCY } from '../src/config.js';
import { israelToUtc } from '../src/time.js';

const MIG = new URL('../migrations/', import.meta.url);
const SCHEMA = readdirSync(MIG).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(new URL(f, MIG), 'utf8')).join('\n');

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, args.map(a => (a === undefined ? null : typeof a === 'boolean' ? Number(a) : a))); }
  async first() { const r = this.db.prepare(this.sql).get(...this.args); return r ? { ...r } : null; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.args).map(r => ({ ...r })) }; }
  async run() { const r = this.db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; }
}

export function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  return { raw: db, prepare: (sql) => new Stmt(db, sql), batch: async (stmts) => { const out = []; for (const s of stmts) out.push(await s.run()); return out; } };
}

export const OWNER = '972500000001';
export const TECH = '972500000099';
export const CUST = '972541111111';

// A clinic config for tests: the demo clinic, campaigns legally approved, a tech phone.
export function testClinic(over = {}) {
  const c = structuredClone(CLINIC);
  c.winback = { ...c.winback, legalApproved: true };
  c.reviewLink = 'https://g.page/r/test/review';
  c.guarantee = { ...c.guarantee, startDate: '2026-12-14' };
  return Object.assign(c, over);
}

// Israel local time → ms. at('2026-12-15', '10:00')
export const at = (day, hhmm) => israelToUtc(day, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));

export function makeTestCtx(over = {}) {
  const env = over.env || { DB: fakeD1(), OUTBOX: [] };
  return { env, clinic: over.clinic || testClinic(), agency: { ...AGENCY, techPhone: TECH }, now: over.now ?? at('2026-12-14', '10:00'), ...over, env };
}

export function scriptedClient(steps) {
  const calls = [];
  return {
    calls,
    messages: { create: async (params) => {
      calls.push(structuredClone(params));
      const step = steps.shift();
      assert.ok(step, 'model called more times than scripted');
      return { usage: { input_tokens: 9000, output_tokens: 400, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, ...(await step(params)) };
    } },
  };
}

let tu = 0;
export const toolUse = (name, input) => () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_' + (++tu), name, input }] });
export const say = (text, check) => (params) => { check?.(params); return { stop_reason: 'end_turn', content: [{ type: 'text', text }] }; };
export const lastToolResult = (params) => JSON.parse(params.messages.at(-1).content[0].content);
export const textMsg = (from, text, id) => ({ id: id || 'm' + Math.random(), from, name: 'שירה', type: 'text', channel: 'whatsapp', text, payload: '' });
export const tap = (from, payload, title = '') => ({ id: 'b' + Math.random(), from, name: '', type: 'button', channel: 'whatsapp', text: title, payload });
export const sentTo = (env, to) => env.OUTBOX.filter(m => m.to === to);
