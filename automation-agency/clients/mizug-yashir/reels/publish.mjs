// מפרסם לבד את הרילס הבא של מיזוג ישיר באינסטגרם, כשהגיע הזמן שלו (publishAt ב-spec).
// רץ כל יום מ-GitHub Actions (.github/workflows/mizug-reels.yml). צריך סוד MIZUG_YASHIR_IG_TOKEN. בלי הסוד: לא עושה כלום.
// הסרטונים מוגשים מ-https://onerishon-demo.pages.dev/mizug-reels/<id>.mp4 (התיקייה automation-agency/demos/public/mizug-reels/).
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const token = process.env.IG_TOKEN;
if (!token) { console.log('אין MIZUG_YASHIR_IG_TOKEN עדיין. לא פורסם כלום.'); process.exit(0); }
const G = 'https://graph.instagram.com/v21.0';
const statePath = join(dir, 'posted.json');
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
const now = Date.now();
const due = readdirSync(join(dir, 'specs')).filter((f) => f.endsWith('.json') && f !== 'example.json')
  .map((f) => JSON.parse(readFileSync(join(dir, 'specs', f), 'utf8')))
  .filter((s) => !state[s.id] && s.publishAt && Date.parse(s.publishAt) <= now)
  .sort((a, b) => Date.parse(a.publishAt) - Date.parse(b.publishAt))[0];
if (!due) { console.log('אין רילס שהגיע הזמן שלו.'); process.exit(0); }
const call = async (path, params = {}, method = 'GET') => {
  const u = new URL(G + path); const body = new URLSearchParams({ ...params, access_token: token });
  const r = method === 'GET' ? await fetch(u + '?' + body) : await fetch(u, { method, body });
  const j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j;
};
const url = `https://onerishon-demo.pages.dev/mizug-reels/${due.id}.mp4`;
const head = await fetch(url, { method: 'HEAD', redirect: 'follow' });
if (!head.ok || !(head.headers.get('content-type') || '').includes('video')) { console.log('הסרטון עוד לא באוויר:', url, head.status); process.exit(1); }
const me = await call('/me', { fields: 'user_id,username' });
const c = await call(`/${me.user_id}/media`, { media_type: 'REELS', video_url: url, caption: due.caption, share_to_feed: 'true' }, 'POST');
let st = '';
for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 15000)); st = (await call('/' + c.id, { fields: 'status_code' })).status_code; if (st === 'FINISHED' || st === 'ERROR') break; }
if (st !== 'FINISHED') { console.log('אינסטגרם לא סיים לעבד את הסרטון:', st); process.exit(1); }
const p = await call(`/${me.user_id}/media_publish`, { creation_id: c.id }, 'POST');
const info = await call('/' + p.id, { fields: 'permalink' });
state[due.id] = { id: p.id, permalink: info.permalink, at: new Date().toISOString() };
writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
console.log('פורסם:', due.id, info.permalink, '@' + me.username);
