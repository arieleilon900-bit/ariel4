// A.E Automations: shared behaviour for every page
document.documentElement.classList.add('js');
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const WA = '972524666175';

// WhatsApp links carry a ready message
document.querySelectorAll('[data-wa]').forEach(a => {
  a.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(a.dataset.wa);
  a.target = '_blank'; a.rel = 'noopener';
});

// mobile menu
const burger = document.querySelector('.burger'), menu = document.querySelector('.menu');
if (burger) burger.addEventListener('click', () => {
  const open = menu.classList.toggle('open');
  burger.setAttribute('aria-expanded', open);
});

// reveal on scroll
const io = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { threshold: .12 });
document.querySelectorAll('.rv,.bars').forEach(el => RM ? el.classList.add('in') : io.observe(el));

// sticky mobile bar once the first screen is gone
const mbar = document.querySelector('.mbar'), first = document.querySelector('.hero,.page-hero');
if (mbar && first) new IntersectionObserver(([e]) => mbar.classList.toggle('show', !e.isIntersecting)).observe(first);

// loss calculator
(function () {
  const ins = ['c-leads', 'c-miss', 'c-deal', 'c-close'].map(id => document.getElementById(id));
  if (!ins[0]) return;
  const $ = id => document.getElementById(id), f = n => '₪' + Math.round(n).toLocaleString('en-US');
  function calc() {
    const L = +ins[0].value, M = ins[1].value / 100, D = +ins[2].value, C = ins[3].value / 100;
    $('o-leads').textContent = L; $('o-miss').textContent = Math.round(M * 100) + '%';
    $('o-deal').textContent = f(D); $('o-close').textContent = Math.round(C * 100) + '%';
    $('o-loss').textContent = f(L * 4.3 * M * C * D);
    const n = Math.ceil(1490 / D);
    $('o-vs').innerHTML = 'חבילת המזכירה עולה <strong>₪1,490</strong> בחודש. אצלך היא מחזירה את עצמה אחרי <strong>' + (n === 1 ? 'עסקה אחת' : n + ' עסקאות') + '</strong>.';
  }
  ins.forEach(i => i.addEventListener('input', calc)); calc();
})();

// tabs
(function () {
  const tabs = [...document.querySelectorAll('[role=tab]')];
  if (!tabs.length) return;
  function sel(t) {
    tabs.forEach(x => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; });
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => sel(t));
    t.addEventListener('keydown', e => {
      let j = null;
      if (e.key === 'ArrowLeft') j = (i + 1) % tabs.length;
      if (e.key === 'ArrowRight') j = (i - 1 + tabs.length) % tabs.length;
      if (j !== null) { sel(tabs[j]); tabs[j].focus(); }
    });
  });
})();

// monthly / annual prices
(function () {
  const btns = [...document.querySelectorAll('.billing button')];
  if (!btns.length) return;
  btns.forEach(b => b.addEventListener('click', () => {
    const annual = b.dataset.bill === 'year';
    btns.forEach(x => x.setAttribute('aria-pressed', x === b));
    document.querySelectorAll('[data-m]').forEach(el => {
      const m = +el.dataset.m;
      el.textContent = '₪' + Math.round(annual ? m * 10 / 12 : m).toLocaleString('en-US');
    });
    document.querySelectorAll('[data-annual-note]').forEach(el => el.hidden = !annual);
  }));
})();

// contact form opens WhatsApp with the details filled in
(function () {
  const form = document.getElementById('lead');
  if (!form) return;
  form.addEventListener('submit', e => {
    e.preventDefault();
    const d = new FormData(form);
    const msg = 'היי, אני ' + d.get('name') + ' מ' + d.get('biz') + '.\n' +
      'מה מעניין אותי: ' + d.get('need') + '\n' +
      (d.get('note') ? 'עוד: ' + d.get('note') + '\n' : '') +
      'אפשר לחזור אליי: ' + d.get('phone');
    window.open('https://wa.me/' + WA + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  });
})();
