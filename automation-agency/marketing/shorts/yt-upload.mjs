// Uploads every video in queue.json that is not yet in uploaded.json to YouTube, scheduled at publishAt.
// Needs env: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN. Node 20+, no packages.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const queue = JSON.parse(readFileSync(join(dir, 'queue.json'), 'utf8'));
const donePath = join(dir, 'uploaded.json');
const done = existsSync(donePath) ? JSON.parse(readFileSync(donePath, 'utf8')) : {};
const { YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN } = process.env;
if (!YT_CLIENT_ID || !YT_CLIENT_SECRET || !YT_REFRESH_TOKEN) { console.log('Missing YouTube secrets. Nothing uploaded.'); process.exit(1); }

const tok = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: YT_CLIENT_ID, client_secret: YT_CLIENT_SECRET, refresh_token: YT_REFRESH_TOKEN, grant_type: 'refresh_token' }) }).then(r => r.json());
if (!tok.access_token) { console.log('Could not log in to YouTube:', tok.error, tok.error_description); process.exit(1); }
const auth = { Authorization: 'Bearer ' + tok.access_token };

let n = 0;
for (const v of queue) {
  if (done[v.file]) { console.log('already uploaded:', v.file); continue; }
  const path = join(dir, v.file);
  if (!existsSync(path)) { console.log('missing file:', v.file); continue; }
  const when = new Date(v.publishAt);
  const future = when.getTime() > Date.now() + 15 * 60 * 1000;
  const status = future ? { privacyStatus: 'private', publishAt: when.toISOString(), selfDeclaredMadeForKids: false } : { privacyStatus: 'public', selfDeclaredMadeForKids: false };
  const meta = { snippet: { title: v.title, description: v.description, categoryId: '22', tags: (v.description.match(/#\w+/g) || []).map(s => s.slice(1)) }, status };
  const size = statSync(path).size;
  const start = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(size) }, body: JSON.stringify(meta) });
  if (!start.ok) { console.log('upload start failed for', v.file, start.status, await start.text()); continue; }
  const loc = start.headers.get('location');
  const put = await fetch(loc, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(size) }, body: readFileSync(path) });
  const res = await put.json().catch(() => ({}));
  if (!put.ok || !res.id) { console.log('upload failed for', v.file, put.status, JSON.stringify(res).slice(0, 400)); continue; }
  done[v.file] = { id: res.id, url: 'https://youtube.com/shorts/' + res.id, publishAt: future ? when.toISOString() : 'now', status: res.status };
  console.log('uploaded', v.file, '->', done[v.file].url, future ? 'scheduled ' + v.publishAt : 'public now');
  if (res.status?.uploadStatus === 'rejected' || res.status?.privacyStatus === 'private' && !future) console.log('  note: YouTube kept it private (app not yet approved by Google)');
  n++;
}
writeFileSync(donePath, JSON.stringify(done, null, 2) + '\n');
console.log('done, uploaded', n);
