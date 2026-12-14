// When the clinic answers a customer herself (WhatsApp Business app / Instagram app), the bot
// goes quiet in that chat for handoff.pauseHours instead of talking over her.

import { getConv, saveConv } from './store.js';

const OWN_ECHO_MS = 45e3; // an echo this soon after the bot wrote is the bot's own message

export async function handleEcho(ctx, echo) {
  const conv = await getConv(ctx.env, echo.to);
  if (conv.botAt && ctx.now - conv.botAt < OWN_ECHO_MS) return false;
  const text = (echo.text || '').trim();
  if (text && conv.messages.slice(-6).some(m => m.role === 'assistant' && m.text.trim() === text)) return false;
  conv.humanUntil = ctx.now + (ctx.clinic.handoff?.pauseHours ?? 12) * 3600e3;
  if (text) conv.messages.push({ role: 'assistant', text: `[${ctx.clinic.ownerName || 'הקליניקה'} ענתה בעצמה:] ${text}` });
  if (conv.messages.length === 1) conv.messages.unshift({ role: 'user', text: '[פנתה לקליניקה]' });
  await saveConv(ctx.env, conv, ctx.now);
  return true;
}
