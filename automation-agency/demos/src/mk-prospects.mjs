// מכונת הדמו: node src/mk-prospects.mjs
// קורא את כל ai/prospects/*.json ובונה: ai/lib/prospects.gen.js (בשביל השרת) + public/d/<slug>.html (הדף שהעסק מקבל).
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'ai/prospects');
const all = {};
const REQ = ['slug', 'business', 'owner', 'gender', 'role', 'about', 'hours', 'services', 'goal'];
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const p = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  for (const k of REQ) if (!p[k]) throw new Error(`${f}: חסר השדה ${k}`);
  if (!/^[a-z0-9-]{3,40}$/.test(p.slug)) throw new Error(`${f}: slug לא תקין (אותיות אנגליות קטנות, מספרים ומקפים)`);
  if (all[p.slug]) throw new Error(`${f}: slug כפול ${p.slug}`);
  all[p.slug] = p;
}
writeFileSync(join(root, 'ai/lib/prospects.gen.js'), `// נוצר אוטומטית מ-ai/prospects/*.json על ידי src/mk-prospects.mjs. לא לערוך ידנית.\nexport const PROSPECTS = ${JSON.stringify(all, null, 1)};\n`);
mkdirSync(join(root, 'public/d'), { recursive: true });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tpl = readFileSync(join(root, 'src/prospect-page.html'), 'utf8');
for (const p of Object.values(all)) {
  const f = p.gender === 'f';
  const tries = (p.tries || []).slice(0, 5).map((t) => `<button type="button" class="try">${esc(t)}</button>`).join('');
  const html = tpl
    .replaceAll('{{SLUG}}', esc(p.slug))
    .replaceAll('{{BUSINESS}}', esc(p.business))
    .replaceAll('{{OWNER}}', esc(p.owner))
    .replaceAll('{{KIND}}', esc(p.kind || ''))
    .replaceAll('{{LABEL}}', esc(p.label || 'הדגמה אישית, נבנתה מהמידע הציבורי של העסק'))
    .replaceAll('{{INITIAL}}', esc([...p.business][0]))
    .replaceAll('{{YOU}}', f ? 'את' : 'אתה')
    .replaceAll('{{GETS}}', f ? 'מקבלת' : 'מקבל')
    .replaceAll('{{TRIES}}', tries);
  writeFileSync(join(root, `public/d/${p.slug}.html`), html);
  console.log(`✓ https://onerishon-demo.pages.dev/d/${p.slug}`);
}
