// Every 10 minutes (wrangler.toml). Each job decides for itself whether it's time, and
// claims once-a-day work in the `runs` table, so an extra or a late tick is harmless.

import { sendReminders, sendSameDay, morningList, unconfirmedList, afterVisits, askReviews } from './followups.js';
import { campaignTick, recallTick } from './campaigns.js';
import { weeklyReport } from './report.js';
import { expireOffers, flushFreedSlots } from './waitlist.js';
import { flushQueuedMissedCalls } from './missedcall.js';
import { cleanup, claimRun } from './store.js';
import { israelParts } from './time.js';
import { reportProblem } from './notify.js';
import { refreshInstagramToken } from './instagram.js';

export async function runCron(ctx) {
  const done = {};
  const job = async (name, fn) => {
    try { done[name] = await fn(); }
    catch (e) { done[name] = 'error'; await reportProblem(ctx, `משימה מתוזמנת נכשלה: ${name}`, e.stack || e.message); }
  };
  if (ctx.env.BOT_OFF === '1') return { off: true };
  await job('expireOffers', () => expireOffers(ctx));
  await job('freedSlots', () => flushFreedSlots(ctx));
  await job('reminders', () => sendReminders(ctx));
  await job('sameDay', () => sendSameDay(ctx));
  await job('morning', () => morningList(ctx));
  await job('unconfirmed', () => unconfirmedList(ctx));
  await job('afterVisits', () => afterVisits(ctx));
  await job('reviews', () => askReviews(ctx));
  await job('missedCalls', () => flushQueuedMissedCalls(ctx));
  await job('campaign', () => campaignTick(ctx));
  await job('recall', () => recallTick(ctx));
  await job('weekly', () => weeklyReport(ctx));
  const p = israelParts(ctx.now);
  if (p.hour === 3 && (await claimRun(ctx.env, `cleanup:${p.date}`, ctx.now))) await job('cleanup', () => cleanup(ctx.env, ctx.now));
  if (p.dow === 1 && p.hour === 4 && ctx.env.IG_TOKEN && (await claimRun(ctx.env, `igtoken:${p.date}`, ctx.now))) await job('igToken', () => refreshInstagramToken(ctx.env));
  return done;
}
