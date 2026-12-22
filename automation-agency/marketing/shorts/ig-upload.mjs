// Posts one Reel to Instagram (Instagram API with Instagram Login).
// Usage: node ig-upload.mjs [file.mp4]  (no file = the next one in queue.json not yet posted)
// Needs env IG_TOKEN. Videos are served from https://onerishon-demo.pages.dev/shorts-v/<file>.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const G = 'https://graph.instagram.com/v21.0';
const token = process.env.IG_TOKEN;
if (!token) { console.log('Missing IG_TOKEN. Nothing posted.'); process.exit(1); }
const queue = JSON.parse(readFileSync(join(dir, 'queue.json'), 'utf8'));
const statePath = join(dir, 'ig-posted.json');
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
const want = process.argv[2];
const v = want ? queue.find(q => q.file === want) : queue.find(q => !state[q.file]);
if (!v) { console.log('Nothing to post.'); process.exit(0); }
if (state[v.file]) { console.log('Already posted:', v.file, state[v.file].permalink); process.exit(0); }
const call = async (path, params = {}, method = 'GET') => {
  const u = new URL(G + path); const body = new URLSearchParams({ ...params, access_token: token });
  const r = method === 'GET' ? await fetch(u + '?' + body) : await fetch(u, { method, body });
  const j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j;
};
const me = await call('/me', { fields: 'user_id,username' });
console.log('Instagram account:', me.username);
const url = 'https://onerishon-demo.pages.dev/shorts-v/' + v.file;
const head = await fetch(url, { method: 'HEAD', redirect: 'follow' });
if (!head.ok || !(head.headers.get('content-type') || '').includes('video')) { console.log('Video is not online yet:', url, head.status, head.headers.get('content-type')); process.exit(1); }
const caption = v.title.replace(/ #shorts$/, '') + '\n\n' + v.description.replace(/#shorts/g, '#reels');
const c = await call(`/${me.user_id}/media`, { media_type: 'REELS', video_url: url, caption, share_to_feed: 'true' }, 'POST');
let st = '';
for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 15000)); st = (await call('/' + c.id, { fields: 'status_code,status' })).status_code; console.log('processing:', st); if (st === 'FINISHED' || st === 'ERROR') break; }
if (st !== 'FINISHED') { console.log('Instagram did not finish processing the video.'); process.exit(1); }
const p = await call(`/${me.user_id}/media_publish`, { creation_id: c.id }, 'POST');
const info = await call('/' + p.id, { fields: 'permalink' });
state[v.file] = { id: p.id, permalink: info.permalink, at: new Date().toISOString() };
writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
console.log('POSTED', v.file, info.permalink);
