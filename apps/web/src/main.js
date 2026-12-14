import { initCity } from './city.js';
import { t, setLang, initialLang, getLang } from './i18n.js';
import { initEvolve } from './evolve.js';
import { promptpayPayload, isValidPromptpayId } from './promptpay.js';
import { initStalls } from './stalls.js';
import { initMaze } from './maze.js';
import { initRunner } from './runner.js';
import { initCars } from './cars.js';
import { initRoutes } from './tsp.js';
import { initClassroom, initScraper, initServers } from './scenes.js';
import { initParking } from './parking.js';

const $ = (s) => document.querySelector(s);
const nf = new Intl.NumberFormat('en-US');
const DONATE_ID = '0909845370';
const FIRST_YEAR = 2020, THIS_YEAR = new Date().getFullYear();

/* ---------- hero city ---------- */
const statsEl = $('#city-stats');
let lastCity = null;
const city = initCity({
  canvas: $('#city'),
  tooltip: $('#city-tip'),
  onData(data) {
    lastCity = data;
    renderCityStats(data);
  },
});
function renderCityStats({ year, contributions, total, error }) {
    if (error) {
      statsEl.textContent = t(`Couldn't load ${year} from GitHub. Pick a year to try again.`, `โหลดข้อมูลปี ${year} จาก GitHub ไม่ได้ ลองเลือกปีอีกครั้ง`);
      return;
    }
    const active = contributions.filter((c) => c.count > 0).length;
    const best = contributions.reduce((a, c) => (c.count > a.count ? c : a), { count: 0 });
    statsEl.innerHTML = t(
      `<strong>${nf.format(total)}</strong> contributions in ${year}, on ${active} different days.` + (best.count ? ` The tallest tower is ${best.count} in one day.` : ''),
      `ปี ${year} มี <strong>${nf.format(total)}</strong> contributions จาก ${active} วันที่ commit` + (best.count ? ` วันที่เยอะที่สุดมี ${best.count} contributions` : ''),
    );
}

const years = $('#years');
for (let y = FIRST_YEAR; y <= THIS_YEAR; y++) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = y;
  b.setAttribute('aria-pressed', y === THIS_YEAR);
  b.addEventListener('click', () => {
    years.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    statsEl.textContent = t(`Building ${y}…`, `กำลังโหลดปี ${y}…`);
    city?.load(y);
  });
  years.append(b);
}
if (city) city.load(THIS_YEAR);
else statsEl.textContent = t('Your browser can’t draw the 3D city, but the rest of the page works.', 'เบราว์เซอร์นี้แสดงเมือง 3D ไม่ได้ แต่ส่วนอื่นของหน้าใช้ได้ปกติ');

// fade the city as the content scrolls over it
const root = document.documentElement;
const onScroll = () => root.style.setProperty('--city-dim', Math.min(1, scrollY / innerHeight).toFixed(3));
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ---------- QR codes ---------- */
function drawQR(el, text) {
  el.replaceChildren();
  new QRCode(el, { text, width: 220, height: 220, colorDark: '#0b0b0b', colorLight: '#f4f4f4', correctLevel: QRCode.CorrectLevel.M });
}

const qrForm = $('#qr-form'), qrOut = $('#qr-out'), qrMsg = $('#qr-msg');
qrForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = qrForm.elements.ppid.value, amount = qrForm.elements.amount.value;
  if (!isValidPromptpayId(id)) {
    qrMsg.textContent = t('Enter a 10-digit phone number or a 13-digit ID.', 'กรอกเบอร์โทร 10 หลัก หรือเลขบัตรประชาชน 13 หลัก');
    qrForm.elements.ppid.focus();
    return;
  }
  drawQR(qrOut, promptpayPayload(id, amount));
  qrMsg.textContent = Number(amount) > 0 ? t(`QR created for ฿${Number(amount).toFixed(2)}.`, `สร้าง QR ยอด ฿${Number(amount).toFixed(2)} แล้ว`) : t('QR created. The payer types the amount.', 'สร้าง QR แล้ว ผู้จ่ายกรอกจำนวนเงินเอง');
});

drawQR($('#donate-qr'), promptpayPayload(DONATE_ID));

/* ---------- evolution demo ---------- */
initEvolve({ canvas: $('#evolve'), stats: $('#evolve-stats'), speedBtn: $('#evolve-speed'), resetBtn: $('#evolve-reset') });

/* ---------- pointer tilt on project media ---------- */
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && matchMedia('(hover: hover)').matches) {
  document.querySelectorAll('.tilt').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg) scale(1.02)`;
    });
    el.addEventListener('pointerleave', () => (el.style.transform = ''));
  });
}

$('#year-now').textContent = THIS_YEAR;

/* ---------- more demos ---------- */
initClassroom({ canvas: $('#classroom'), legend: { present: $('#cl-present'), late: $('#cl-late'), absent: $('#cl-absent') } });
initScraper({ canvas: $('#scraper-canvas') });
initServers({ canvas: $('#servers-canvas') });
initParking({ canvas: $('#parking'), overlay: $('#parking-overlay'), freeEl: $('#pk-free'), logEl: $('#pk-log') });
initStalls({ canvas: $('#stalls'), legend: { open: $('#lg-open'), booked: $('#lg-booked'), held: $('#lg-held') } });
initMaze({ canvas: $('#maze'), stats: $('#maze-stats'), speedBtn: $('#maze-speed'), resetBtn: $('#maze-reset'), weightsEl: $('#maze-weights') });
initRunner({ canvas: $('#runner'), stats: $('#runner-stats'), speedBtn: $('#runner-speed'), resetBtn: $('#runner-reset') });
initCars({ canvas: $('#cars'), stats: $('#cars-stats'), speedBtn: $('#cars-speed'), resetBtn: $('#cars-reset') });
initRoutes({ canvas: $('#routes'), stats: $('#routes-stats'), resetBtn: $('#routes-reset'), newBtn: $('#routes-new') });

/* ---------- hero facts (static fallbacks stay if a request fails) ---------- */
const renderYears = () => ($('#fact-years').textContent = t(`${THIS_YEAR - FIRST_YEAR} years`, `${THIS_YEAR - FIRST_YEAR} ปี`));
renderYears();
fetch('https://github-contributions-api.jogruber.de/v4/ZeveNor?y=all')
  .then((r) => r.json())
  .then((d) => ($('#fact-total').textContent = nf.format(Object.values(d.total).reduce((a, b) => a + b, 0))))
  .catch(() => {});
fetch('https://api.github.com/users/ZeveNor')
  .then((r) => r.json())
  .then((d) => d.public_repos && ($('#fact-repos').textContent = d.public_repos))
  .catch(() => {});

/* ---------- highlight the section you're in ---------- */
const navLinks = [...document.querySelectorAll('.nav nav a[href^="#"]')];
const spy = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    navLinks.forEach((a) => (a.hash === `#${e.target.id}` ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  }
}, { rootMargin: '-45% 0px -50% 0px' });
navLinks.forEach((a) => spy.observe(document.querySelector(a.hash)));

/* ---------- intro: the name rises letter by letter with the towers ---------- */
const title = $('#hero-title');
title.setAttribute('aria-label', title.textContent);
title.innerHTML = [...title.textContent].map((ch, i) => `<span aria-hidden="true" style="--i:${i}">${ch}</span>`).join('');
document.body.classList.add('intro');

/* ---------- explore mode ---------- */
const exploreUI = $('#explore-ui');
function setExplore(on) {
  if (!city) return;
  if (on) scrollTo({ top: 0, behavior: 'instant' });
  document.body.classList.toggle('exploring', on);
  exploreUI.hidden = !on;
  city.setExplore(on);
  (on ? $('#explore-exit') : $('#explore')).focus({ preventScroll: true });
}
$('#explore').addEventListener('click', () => setExplore(true));
$('#explore-exit').addEventListener('click', () => setExplore(false));
if (!city) $('#explore').hidden = true;

/* ---------- command palette ---------- */
const palette = $('#palette'), pInput = $('#palette-input'), pList = $('#palette-list');
const go = (sel) => () => document.querySelector(sel).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
const commands = [
  { label: 'Explore the city in 3D', th: 'ดูเมืองแบบ 3D', run: () => setExplore(true) },
  { label: 'Go to Work', th: 'ไปที่ผลงาน', run: go('#work') },
  { label: 'Go to Flune', th: 'ไปที่ Flune', run: go('.card.feature') },
  { label: 'Go to EightyCCTV', th: 'ไปที่ EightyCCTV', run: go('#eightycctv') },
  { label: 'Go to Services', th: 'ไปที่บริการ', run: go('#services') },
  { label: 'Go to Stack', th: 'ไปที่ Stack', run: go('#stack') },
  { label: 'Go to Lab', th: 'ไปที่ Lab', run: go('#lab') },
  { label: 'Go to Story', th: 'ไปที่เรื่องราว', run: go('#story') },
  { label: 'Go to Contact', th: 'ไปที่ติดต่อ', run: go('#contact') },
  ...[...years.querySelectorAll('button')].reverse().map((b) => ({ label: `Show ${b.textContent} in the city`, th: `ดูปี ${b.textContent} ในเมือง`, run: () => { scrollTo({ top: 0 }); b.click(); } })),
  { label: 'Copy email address', th: 'คัดลอกอีเมล', run: () => navigator.clipboard.writeText('zeven@flune.xyz').then(() => toast(t('Email copied', 'คัดลอกอีเมลแล้ว'))) },
  { label: 'Open GitHub', th: 'เปิด GitHub', run: () => window.open('https://github.com/ZeveNor', '_blank', 'noopener') },
  { label: 'Open Flune', th: 'เปิด Flune', run: () => window.open('https://donate.flune.xyz', '_blank', 'noopener') },
];
let matches = commands, active = 0;
function renderPalette() {
  const q = pInput.value.trim().toLowerCase();
  const name = (c) => (getLang() === 'th' ? c.th || c.label : c.label);
  matches = commands.filter((c) => c.label.toLowerCase().includes(q) || (c.th || '').includes(q));
  active = Math.min(active, Math.max(0, matches.length - 1));
  pList.innerHTML = matches.length
    ? matches.map((c, i) => `<li role="option" id="pc-${i}" aria-selected="${i === active}">${name(c)}</li>`).join('')
    : `<li class="empty">${t('Nothing matches. Try “lab”, “2025” or “email”.', 'ไม่พบคำที่ค้นหา ลองพิมพ์ “lab”, “2025” หรือ “email”')}</li>`;
  pInput.setAttribute('aria-activedescendant', matches.length ? `pc-${active}` : '');
  pList.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function openPalette() {
  if (palette.open) return;
  pInput.value = ''; active = 0; renderPalette();
  palette.showModal();
}
function runActive() {
  const c = matches[active];
  if (!c) return;
  palette.close();
  c.run();
}
pInput.addEventListener('input', () => { active = 0; renderPalette(); });
pInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { active = (active + 1) % Math.max(1, matches.length); renderPalette(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { active = (active - 1 + matches.length) % Math.max(1, matches.length); renderPalette(); e.preventDefault(); }
  if (e.key === 'Enter') { runActive(); e.preventDefault(); }
});
pList.addEventListener('click', (e) => {
  const li = e.target.closest('[role="option"]');
  if (li) { active = +li.id.slice(3); runActive(); }
});
palette.addEventListener('click', (e) => { if (e.target === palette) palette.close(); }); // click on the backdrop
$('#open-palette').addEventListener('click', openPalette);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
$('#kbd-hint').textContent = isMac ? '⌘K' : 'Ctrl K';

addEventListener('keydown', (e) => {
  const typing = e.target.closest?.('input, textarea');
  if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); openPalette(); }
  else if (e.key === '/' && !typing && !palette.open) { e.preventDefault(); openPalette(); }
  else if (e.key === 'Escape' && document.body.classList.contains('exploring') && !palette.open) setExplore(false);
});

function toast(text) {
  const note = Object.assign(document.createElement('p'), { className: 'toast', textContent: text });
  note.setAttribute('role', 'status');
  document.body.append(note);
  setTimeout(() => note.remove(), 2200);
}

/* ---------- work story: vertical scroll drives the sideways track ---------- */
const storyEl = $('#story-scroll');
const chapters = [...storyEl.querySelectorAll('.chapter')];
const storyLinks = [...storyEl.querySelectorAll('.story-nav a')];
const pinned = () => getComputedStyle(storyEl.querySelector('.story-sticky')).position === 'sticky';
chapters.forEach((c) => c.querySelectorAll('.flow li').forEach((li, k) => li.style.setProperty('--k', k)));
let activeCh = -1;
function updateStory() {
  if (!pinned()) { chapters.forEach((c) => c.classList.add('is-active')); return; }
  const r = storyEl.getBoundingClientRect();
  const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
  storyEl.style.setProperty('--p', p.toFixed(4));
  const i = Math.round(p * (chapters.length - 1));
  if (i !== activeCh) {
    activeCh = i;
    chapters.forEach((c, k) => c.classList.toggle('is-active', k === i));
    storyLinks.forEach((a, k) => (k === i ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
  }
}
// scroll the page to the spot where chapter i is centred
function scrollToChapter(i, smooth = true) {
  const top = storyEl.getBoundingClientRect().top + scrollY;
  const span = storyEl.offsetHeight - innerHeight;
  scrollTo({ top: top + (span * i) / (chapters.length - 1), behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
}
storyLinks.forEach((a, i) => a.addEventListener('click', (e) => { if (pinned()) { e.preventDefault(); scrollToChapter(i); } }));
// keyboard users: focusing something in an off-screen chapter brings that chapter into view
storyEl.addEventListener('focusin', (e) => {
  const i = chapters.indexOf(e.target.closest('.chapter'));
  if (pinned() && i >= 0 && i !== activeCh) { storyEl.querySelector('.story-sticky').scrollLeft = 0; scrollToChapter(i, false); }
});
addEventListener('scroll', updateStory, { passive: true });
addEventListener('resize', updateStory);
updateStory();
// palette "Go to" commands for chapters should land on the right chapter too
commands.forEach((c) => {
  const id = { 'Go to Flune': 'flune', 'Go to EightyCCTV': 'eightycctv' }[c.label];
  if (id) c.run = () => (pinned() ? scrollToChapter(chapters.findIndex((ch) => ch.id === id)) : document.getElementById(id).scrollIntoView());
});

/* ---------- nav: glass capsule on scroll, sliding pill under the active link ---------- */
const siteNav = $('#site-nav'), navPill = siteNav.querySelector('.nav-pill');
const onNavScroll = () => siteNav.classList.toggle('is-scrolled', scrollY > 40);
addEventListener('scroll', onNavScroll, { passive: true });
onNavScroll();
function movePill(a) {
  if (!a) { navPill.style.opacity = 0; return; }
  navPill.style.opacity = 1;
  navPill.style.width = `${a.offsetWidth}px`;
  navPill.style.transform = `translateX(${a.offsetLeft}px)`;
}
const currentLink = () => siteNav.querySelector('.nav-links a[aria-current]');
siteNav.querySelectorAll('.nav-links a').forEach((a) => a.addEventListener('pointerenter', () => movePill(a)));
siteNav.querySelector('.nav-links').addEventListener('pointerleave', () => movePill(currentLink()));
new MutationObserver(() => movePill(currentLink())).observe(siteNav.querySelector('.nav-links'), { attributes: true, subtree: true, attributeFilter: ['aria-current'] });
addEventListener('resize', () => movePill(currentLink()));

/* ---------- language: English by default, Thai on request ---------- */
const langBtn = $('#lang-toggle');
function syncLangButton() {
  langBtn.querySelectorAll('span').forEach((sp) => sp.classList.toggle('on', sp.dataset.lang === getLang()));
  langBtn.setAttribute('aria-label', t('Switch to Thai', 'เปลี่ยนเป็นภาษาอังกฤษ'));
}
document.addEventListener('langchange', () => {
  if (lastCity) renderCityStats(lastCity);
  renderYears();
  syncLangButton();
});
langBtn.addEventListener('click', () => setLang(getLang() === 'th' ? 'en' : 'th'));
setLang(initialLang());

/* ---------- services: rotate the deck of designs ---------- */
const deck = [...document.querySelectorAll('#svc-deck img')];
let deckAt = 0;
function dealDeck() {
  deck.forEach((img, i) => {
    const k = (i - deckAt + deck.length) % deck.length;
    img.className = k === 0 ? 'd0' : k === 1 ? 'd1' : k === 2 ? 'd2' : k === deck.length - 1 ? 'out' : '';
  });
}
dealDeck();
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let deckVisible = false;
  new IntersectionObserver(([e]) => (deckVisible = e.isIntersecting)).observe($('#svc-deck'));
  setInterval(() => { if (deckVisible && !document.hidden) { deckAt = (deckAt + 1) % deck.length; dealDeck(); } }, 2800);
}

/* ---------- story: fill the line and track the year you're reading ---------- */
const jMain = $('.journey-main'), jSteps = [...document.querySelectorAll('.journey .step')], jYear = $('#journey-year');
function updateJourney() {
  const mark = innerHeight * 0.55;
  const r = jMain.getBoundingClientRect();
  jMain.style.setProperty('--jp', Math.min(1, Math.max(0, (mark - r.top) / r.height)).toFixed(3));
  let current = 0;
  jSteps.forEach((s, i) => { const seen = s.getBoundingClientRect().top < mark; s.classList.toggle('seen', seen); if (seen) current = i; });
  jSteps.forEach((s, i) => s.classList.toggle('on', i === current));
  const label = jSteps[current].querySelector('.step-year').textContent;
  if (jYear.textContent !== label) {
    jYear.classList.add('flip');
    setTimeout(() => { jYear.textContent = label; jYear.classList.remove('flip'); }, 180);
  }
}
addEventListener('scroll', updateJourney, { passive: true });
addEventListener('resize', updateJourney);
updateJourney();
