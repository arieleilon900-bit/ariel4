// One customer message in, one reply out: the Claude tool loop, with cost logging.

import Anthropic from '@anthropic-ai/sdk';
import { buildSystemPrompt } from './prompt.js';
import { toolsFor, runTool } from './tools.js';
import { israelParts, DAY_HE } from './time.js';
import { logUsage } from './store.js';

export const DEFAULT_MODEL = 'claude-sonnet-5-5';
// USD per million tokens. Cache reads 0.1x input (Sonnet 5.5: 0.05x), 5-minute cache writes 1.25x.
const PRICES = {
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.10, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.20, cacheWrite: 5 },
};
const MAX_STEPS = 8;
export const FALLBACK_REPLY = 'תודה על ההודעה! אני בודקת ואחזור אלייך ממש בקרוב 🙏';

export function costMicros(model, u) {
  const P = PRICES[model] || PRICES[DEFAULT_MODEL];
  return Math.round((u.input_tokens || 0) * P.input + (u.output_tokens || 0) * P.output
    + (u.cache_read_input_tokens || 0) * P.cacheRead + (u.cache_creation_input_tokens || 0) * P.cacheWrite);
}

const promptCache = new WeakMap();
let fallbacksOff = false; // the API refused server-side fallbacks once: stop sending them

function contextLine(ctx) {
  const p = israelParts(ctx.now);
  const bits = [`היום יום ${DAY_HE[p.dow]} ${p.date}, השעה ${p.time}`];
  if (ctx.conv.name) bits.push(`שם: ${ctx.conv.name}`);
  else if (ctx.listName) bits.push(`לקוחה של הקליניקה, השם ברשימה: ${ctx.listName} (אפשר לקבוע על השם הזה, רק לוודא בקצרה)`);
  else if (ctx.profileName) bits.push(`השם בוואטסאפ: ${ctx.profileName}`);
  if (ctx.channel === 'instagram') bits.push('ערוץ: אינסטגרם. אין לנו את הטלפון שלה: לפני קביעת תור מבקשים מספר נייד ומעבירים אותו בשדה phone');
  return `[${bits.join('. ')}]`;
}

async function create(client, params) {
  if (!fallbacksOff && client.beta?.messages?.create && params.model !== 'claude-haiku-5-5') {
    try {
      return await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    } catch (e) {
      if (e?.status !== 400 || !/fallback/i.test(e?.message || '')) throw e;
      fallbacksOff = true;
    }
  }
  return client.messages.create(params);
}

// Returns { text, problem }. problem is set when the customer got the fallback reply.
export async function reply(ctx, userText, images = []) {
  const model = ctx.env.CLAUDE_MODEL || DEFAULT_MODEL;
  const client = ctx.client || new Anthropic({ apiKey: ctx.env.ANTHROPIC_API_KEY });
  if (!promptCache.has(ctx.clinic)) promptCache.set(ctx.clinic, { system: buildSystemPrompt(ctx.clinic), tools: toolsFor(ctx.clinic) });
  const { system, tools } = promptCache.get(ctx.clinic);

  // History is stored as text; merge same-role neighbours (a reminder followed by a bot reply).
  const history = [];
  for (const m of ctx.conv.messages) {
    const prev = history[history.length - 1];
    if (prev && prev.role === m.role) prev.content += '\n\n' + m.text;
    else history.push({ role: m.role, content: m.text });
  }
  const note = [contextLine(ctx), ctx.note].filter(Boolean).join('\n');
  const messages = [...history, { role: 'user', content: [...images, { type: 'text', text: `${note}\n${userText}` }] }];

  let text = '';
  let problem = null;
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await create(client, {
      model, max_tokens: 8000,
      thinking: { type: 'adaptive' },
      output_config: { effort: ctx.env.CLAUDE_EFFORT || 'medium' },
      cache_control: { type: 'ephemeral' },
      system, tools, messages,
    });
    if (res.usage) {
      const used = res.model || model;
      await logUsage(ctx.env, {
        phone: ctx.phone, model: used, input: res.usage.input_tokens || 0, output: res.usage.output_tokens || 0,
        cacheRead: res.usage.cache_read_input_tokens || 0, cacheWrite: res.usage.cache_creation_input_tokens || 0,
        costMicros: costMicros(used, res.usage),
      }, ctx.now);
    }
    if (res.stop_reason === 'refusal') { problem = `המודל סירב לענות (${res.stop_details?.category || 'ללא קטגוריה'})`; break; }
    if (res.stop_reason === 'max_tokens') { problem = 'התשובה נחתכה (max_tokens)'; break; }

    const blockText = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    const calls = res.content.filter(b => b.type === 'tool_use');
    messages.push({ role: 'assistant', content: res.content }); // thinking blocks go back unchanged
    if (res.stop_reason === 'pause_turn') continue;
    if (res.stop_reason !== 'tool_use' || !calls.length) {
      text = blockText;
      if (!text) problem = 'המודל החזיר תשובה ריקה';
      break;
    }
    const results = await Promise.all(calls.map(async c => {
      const out = await runTool(c.name, c.input, ctx);
      ctx.toolLog?.push({ name: c.name, input: c.input, out });
      return { type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out), ...(out?.error ? { is_error: true } : {}) };
    }));
    messages.push({ role: 'user', content: results });
    if (step === MAX_STEPS - 1) problem = 'הבוט נתקע בלולאת כלים';
  }

  text = text || FALLBACK_REPLY;
  ctx.conv.messages.push({ role: 'user', text: userText }, { role: 'assistant', text });
  return { text, problem };
}
