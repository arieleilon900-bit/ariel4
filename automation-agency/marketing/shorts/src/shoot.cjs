// node shoot.cjs v1 [frames times...]  -> stills;  node shoot.cjs v1 --video -> mp4
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const name = process.argv[2]; const video = process.argv.includes('--video');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await p.goto('file://' + path.join(__dirname, 'page.html') + '?s=' + name);
  await p.waitForFunction(() => window.READY && window.frame, null, { timeout: 30000 });
  await p.evaluate(() => document.fonts.ready);
  const D = await p.evaluate(() => window.DURATION);
  if (!video) {
    const ts = process.argv.slice(3).map(Number);
    for (const t of ts) { await p.evaluate(t => window.frame(t), t); await p.screenshot({ path: `${name}-t${t}.jpg`, type: 'jpeg', quality: 85 }); }
  } else {
    const fps = 30, n = Math.round(D * fps);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${name}.mp4`]);
    const t0 = Date.now();
    for (let i = 0; i < n; i++) {
      await p.evaluate(t => window.frame(t), i / fps);
      const buf = await p.screenshot({ type: 'jpeg', quality: 92 });
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (i % 90 === 0) console.log(name, i, '/', n, Math.round((Date.now() - t0) / 1000) + 's');
    }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
    console.log('done', name);
  }
  await b.close();
})();
