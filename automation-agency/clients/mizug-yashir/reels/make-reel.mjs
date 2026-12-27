// מכונת הרילס של מיזוג ישיר: קטעים גולמיים מהעבודה של אריאל ← רילס מוכן (1080x1920) עם פתיח, כתוביות בעברית וסיום עם וואטסאפ.
// שימוש: node make-reel.mjs specs/r01.json   (או: node make-reel.mjs --all  = כל מה שעוד לא נבנה)
// קלט: קובץ spec (ראו specs/example.json). הקטעים הגולמיים בתיקייה raw/ (לא נשמרים בגיט). פלט: out/<id>.mp4
// צריך ffmpeg ו-playwright (הכתוביות מצוירות בדפדפן, כדי שהעברית תצא נכונה מימין לשמאל).
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const dir = dirname(fileURLToPath(import.meta.url));
const W = 1080, H = 1920, FPS = 30;
const BRAND = { name: 'מיזוג ישיר', line: 'אריאל · טכנאי מזגנים · עצמאי מ-2005', area: 'הרצליה · השרון · צפון תל אביב', phone: '050-3404595' };
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', f]).toString()).streams;
const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const CSS = `*{margin:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;background:transparent;font-family:'Rubik','Noto Sans Hebrew','DejaVu Sans',sans-serif;direction:rtl}
.hook{position:absolute;top:210px;left:70px;right:70px;text-align:center}
.hook span{display:inline;background:#F4EFE7;color:#1E1C19;font-weight:700;font-size:76px;line-height:1.38;padding:6px 22px;box-decoration-break:clone;-webkit-box-decoration-break:clone;border-radius:14px}
.sub{position:absolute;bottom:430px;left:80px;right:80px;text-align:center}
.sub span{display:inline;background:rgba(30,28,25,.82);color:#fff;font-weight:500;font-size:58px;line-height:1.45;padding:6px 20px;box-decoration-break:clone;-webkit-box-decoration-break:clone;border-radius:12px}
.end{position:absolute;inset:0;background:#F4EFE7;color:#1E1C19;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 90px}
.end .n{font-size:118px;font-weight:700;letter-spacing:-1px}.end .l{font-size:46px;margin-top:18px;color:#6E675D}.end .a{font-size:44px;margin-top:10px;color:#6E675D}
.end .c{margin-top:90px;font-size:62px;font-weight:600;line-height:1.3}.end .p{margin-top:34px;background:#1E1C19;color:#F4EFE7;font-size:64px;font-weight:600;padding:22px 56px;border-radius:999px;direction:ltr}
.end .bar{width:120px;height:8px;background:#B4532E;border-radius:4px;margin-bottom:60px}
.slide{position:absolute;inset:0;background:#F4EFE7;color:#1E1C19;display:flex;flex-direction:column;justify-content:center;padding:0 96px}
.slide.dark{background:#1E1C19;color:#F4EFE7}.slide.dark .k{color:#E39B78}.slide.dark .b{color:#D8D0C4}
.slide .k{font-size:44px;font-weight:600;color:#B4532E;margin-bottom:36px;letter-spacing:.5px}
.slide .t{font-size:104px;font-weight:700;line-height:1.12;letter-spacing:-1px}
.slide .b{font-size:56px;line-height:1.45;margin-top:44px;color:#4A453E}
.slide .n{position:absolute;top:150px;right:96px;font-size:40px;color:#9A9286;font-weight:500}
.slide .stars{font-size:84px;color:#B4532E;letter-spacing:8px;margin-bottom:40px}
.slide .q{font-size:76px;font-weight:600;line-height:1.3}
.slide .who{font-size:46px;margin-top:48px;color:#6E675D}
.slide .src{position:absolute;bottom:200px;right:96px;left:96px;font-size:34px;color:#9A9286}
.slide .ph{width:520px;height:640px;object-fit:cover;border-radius:28px;margin:0 auto 70px;display:block}
.slide.c{text-align:center}`;

async function pngs(page, list) {
  for (const { file, html } of list) {
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700&display=block" rel="stylesheet"><style>${CSS}</style></head><body>${html}</body></html>`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: file, omitBackground: true });
  }
}

export async function build(specPath) {
  const spec = JSON.parse(readFileSync(specPath, 'utf8'));
  const tmp = join(dir, '.tmp', spec.id); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  mkdirSync(join(dir, 'out'), { recursive: true });
  const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: W, height: H } });
  const segs = [];
  for (const [i, c] of spec.clips.entries()) {
    if (!c.slide && !existsSync(join(dir, c.src))) throw new Error(`חסר קטע: ${c.src}`);
    const over = join(tmp, `o${i}.png`), hook = join(tmp, `h${i}.png`);
    await pngs(page, [
      { file: over, html: c.text ? `<div class="sub"><span>${esc(c.text)}</span></div>` : '' },
      { file: hook, html: i === 0 && spec.hook ? `<div class="hook"><span>${esc(spec.hook)}</span></div>` : '' },
    ]);
    if (c.slide) {
      const sl = c.slide, slidePng = join(tmp, `sl${i}.png`);
      const photo = sl.photo ? `<img class="ph" src="data:image/jpeg;base64,${readFileSync(join(dir, sl.photo)).toString('base64')}">` : '';
      const html = sl.quote
        ? `<div class="slide"><div class="stars">★★★★★</div><div class="q">״${esc(sl.quote)}״</div><div class="who">${esc(sl.who || '')}</div>${sl.src ? `<div class="src">${esc(sl.src)}</div>` : ''}</div>`
        : `<div class="slide${sl.dark ? ' dark' : ''}${sl.center ? ' c' : ''}">${sl.num ? `<div class="n">${esc(sl.num)}</div>` : ''}${photo}${sl.kicker ? `<div class="k">${esc(sl.kicker)}</div>` : ''}${sl.title ? `<div class="t">${esc(sl.title)}</div>` : ''}${sl.body ? `<div class="b">${esc(sl.body)}</div>` : ''}</div>`;
      await pngs(page, [{ file: slidePng, html }]);
      c.src = slidePng.slice(dir.length + 1); c.dur = c.dur || 3.2; c.still = true;
    }
    const isImg = /\.(jpe?g|png|webp)$/i.test(c.src);
    const src = join(dir, c.src);
    const dur = isImg ? (c.dur || 3) : (c.to - c.from);
    const hasAudio = !isImg && c.audio !== false && probe(src).some((s) => s.codec_type === 'audio');
    const out = join(tmp, `s${i}.mp4`);
    const input = isImg ? ['-loop', '1', '-t', String(dur), '-i', src] : ['-ss', String(c.from), '-t', String(dur), '-i', src];
    const zoom = isImg ? `,zoompan=z='min(zoom+${c.still ? '0.00025' : '0.0008'},1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${Math.round(dur * FPS)}:s=${W}x${H}:fps=${FPS}` : '';
    const hookEnd = Math.min(spec.hookSeconds || 2.8, dur);
    ff([...input, '-i', over, '-i', hook, ...(hasAudio ? [] : ['-f', 'lavfi', '-t', String(dur), '-i', 'anullsrc=r=44100:cl=stereo']),
      '-filter_complex', `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1${zoom},fps=${FPS}[v0];[v0][1:v]overlay=0:0[v1];[v1][2:v]overlay=0:0:enable='lt(t,${hookEnd})',format=yuv420p[v]`,
      '-map', '[v]', '-map', hasAudio ? '0:a:0' : '3:a:0', '-t', String(dur), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-shortest', out]);
    segs.push(out);
  }
  // סיום: שם העסק והוואטסאפ
  const endPng = join(tmp, 'end.png');
  await pngs(page, [{ file: endPng, html: `<div class="end"><div class="bar"></div><div class="n">${BRAND.name}</div><div class="l">${BRAND.line}</div><div class="a">${BRAND.area}</div><div class="c">${esc(spec.end || 'כתבו לי בוואטסאפ מה קורה עם המזגן')}</div><div class="p">${BRAND.phone}</div></div>` }]);
  await browser.close();
  const endMp4 = join(tmp, 'end.mp4');
  ff(['-loop', '1', '-t', '3', '-i', endPng, '-f', 'lavfi', '-t', '3', '-i', 'anullsrc=r=44100:cl=stereo', '-vf', `fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-shortest', endMp4]);
  segs.push(endMp4);
  const out = join(dir, 'out', `${spec.id}.mp4`);
  const inputs = segs.flatMap((s) => ['-i', s]);
  const fc = segs.map((_, i) => `[${i}:v][${i}:a]`).join('') + `concat=n=${segs.length}:v=1:a=1[v][a]`;
  ff([...inputs, '-filter_complex', fc, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-movflags', '+faststart', out]);
  rmSync(tmp, { recursive: true, force: true });
  const secs = Number(probe(out).find((s) => s.codec_type === 'video').duration).toFixed(1);
  console.log(`נבנה: out/${spec.id}.mp4 (${secs} שניות)`);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  const specs = arg === '--all'
    ? readdirSync(join(dir, 'specs')).filter((f) => f.endsWith('.json') && f !== 'example.json').map((f) => join(dir, 'specs', f)).filter((f) => !existsSync(join(dir, 'out', basename(f, '.json') + '.mp4')))
    : [arg];
  if (!specs[0]) { console.log('שימוש: node make-reel.mjs specs/r01.json  או  --all'); process.exit(1); }
  for (const s of specs) await build(s);
}
