// Side-scrolling runner: jump gaps, hop onto blocks, stomp crawlers, grab coins.
// 60 runners share one course; each is a small neural network evolved by a genetic algorithm.
import { randomGenome, forward, nextGeneration, seeded, gameLoop } from './neuro.js';
import { t } from './i18n.js';

export const W = 960, H = 360;
const GROUND = 300, X = 160, SIZE = 22, GRAV = 0.9, POP = 60, GOAL = 24000;
const SIZES = [9, 8, 2];

function makeCourse(seed) {
  const r = seeded(seed), items = [];
  let x = 700;
  while (x < GOAL + 1000) {
    const hard = Math.min(1, x / 12000);
    const v = r();
    if (v < 0.34) { const w = 70 + r() * (50 + hard * 50); items.push({ type: 'gap', x, w }); x += w; }
    else if (v < 0.62) { const h = r() < 0.5 ? 36 : 66; items.push({ type: 'block', x, w: 44, h }); x += 44; }
    else if (v < 0.86) items.push({ type: 'enemy', x, x0: x, w: 26, h: 22, id: items.length });
    else items.push({ type: 'coinrow', x, n: 3 + ((r() * 3) | 0), y: GROUND - 90 - r() * 50 });
    if (r() < 0.45) items.push({ type: 'coin', x: x + 60 + r() * 80, y: GROUND - 40 - r() * 110, id: items.length });
    x += 260 + r() * (300 - hard * 120);
  }
  // expand coin rows into single coins with ids
  const out = [];
  for (const it of items) {
    if (it.type === 'coinrow') for (let k = 0; k < it.n; k++) out.push({ type: 'coin', x: it.x + k * 30, y: it.y, id: out.length });
    else out.push({ ...it, id: out.length });
  }
  return out;
}

export function createRunnerSim() {
  const sim = { gen: 0, dist: 0, best: 0, runners: [], course: [], genomes: null };
  sim.reset = () => { sim.gen = 0; sim.best = 0; sim.genomes = Array.from({ length: POP }, () => randomGenome(SIZES)); sim.spawn(); };
  sim.spawn = () => {
    sim.gen++; sim.dist = 0;
    sim.course = makeCourse(500 + sim.gen * 13);
    sim.runners = sim.genomes.map((g) => ({ g, y: GROUND - SIZE, vy: 0, ground: true, alive: true, coins: 0, stomps: 0, got: new Set(), dist: 0, fit: 0 }));
  };
  const speed = () => 6 + sim.dist / 6000;

  // enemies crawl left a little relative to the ground
  const enemyX = (e) => e.x0 - ((sim.dist - e.x0 + 900) > 0 ? (sim.dist - e.x0 + 900) * 0.25 : 0);

  function next(type, from, pred = () => true) {
    for (const it of sim.course) {
      if (it.type !== type) continue;
      const x = type === 'enemy' ? enemyX(it) : it.x;
      if (x + (it.w || 0) >= from && pred(it)) return { it, x };
    }
    return null;
  }

  sim.tick = () => {
    const v = speed();
    sim.dist += v;
    let alive = 0;
    for (const r of sim.runners) {
      if (!r.alive) continue;
      const rx = sim.dist + X; // world x of the runner's left edge
      const gap = next('gap', rx), block = next('block', rx), enemy = next('enemy', rx, (e) => !r.got.has(e.id));
      const sense = (o, f) => (o ? Math.max(0, 1 - (o.x - rx) / 450) : 0) * (f ?? 1);
      const input = Float32Array.of(
        sense(gap), gap ? gap.it.w / 200 : 0,
        sense(block), block ? block.it.h / 70 : 0,
        sense(enemy),
        r.ground ? 1 : 0, r.vy / 16, (GROUND - SIZE - r.y) / 150, v / 10,
      );
      const out = forward(SIZES, r.g, input);
      if (r.ground && out[0] > 0) { r.vy = out[1] > 0 ? -16 : -12; r.ground = false; }

      const prevBottom = r.y + SIZE;
      r.vy += GRAV; r.y += r.vy;
      const bottom = r.y + SIZE;
      // what's under the runner
      let support = GROUND;
      const overGap = sim.course.some((it) => it.type === 'gap' && rx + 4 > it.x && rx + SIZE - 4 < it.x + it.w);
      if (overGap) support = Infinity;
      r.ground = false;
      for (const it of sim.course) {
        if (it.type !== 'block' || rx + SIZE <= it.x || rx >= it.x + it.w) continue;
        const top = GROUND - it.h;
        if (prevBottom <= top + 1 && bottom >= top) support = Math.min(support, top);
        else if (bottom > top + 2) { r.alive = false; } // ran into its side
      }
      if (bottom >= support) { r.y = support - SIZE; r.vy = 0; r.ground = true; }
      if (r.y > H) r.alive = false;
      // crawlers: land on them to stomp, touch them otherwise and you're out
      for (const it of sim.course) {
        if (it.type !== 'enemy' || r.got.has(it.id)) continue;
        const ex = enemyX(it), ey = GROUND - it.h;
        if (rx + SIZE > ex && rx < ex + it.w && r.y + SIZE > ey && r.y < GROUND) {
          if (r.vy > 0 && prevBottom <= ey + 6) { r.got.add(it.id); r.stomps++; r.vy = -9; }
          else r.alive = false;
        }
      }
      for (const it of sim.course) {
        if (it.type !== 'coin' || r.got.has(it.id)) continue;
        if (Math.abs(it.x - (rx + SIZE / 2)) < 18 && Math.abs(it.y - (r.y + SIZE / 2)) < 20) { r.got.add(it.id); r.coins++; }
      }
      r.dist = sim.dist;
      r.fit = r.dist / 10 + r.coins * 40 + r.stomps * 30;
      if (r.alive) alive++;
    }
    sim.best = Math.max(sim.best, sim.dist);
    if (!alive || sim.dist > GOAL) { sim.genomes = nextGeneration(sim.runners, POP); sim.spawn(); }
    return alive;
  };
  sim.enemyX = enemyX;
  sim.reset();
  return sim;
}

export function initRunner({ canvas, stats, speedBtn, resetBtn }) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  const sim = createRunnerSim();
  let fast = false;

  function draw() {
    const cam = sim.dist;
    ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, W, H);
    // distant skyline for depth
    ctx.fillStyle = '#141414';
    for (let i = 0; i < 14; i++) { const bx = ((i * 97 - cam * 0.2) % (W + 100) + W + 100) % (W + 100) - 50; ctx.fillRect(bx, 150 + ((i * 53) % 90), 60, 200); }
    // ground with gaps
    const gaps = sim.course.filter((it) => it.type === 'gap' && it.x + it.w > cam && it.x < cam + W);
    ctx.fillStyle = '#1d1d1d';
    let gx = 0;
    for (const g of gaps) { ctx.fillRect(gx, GROUND, g.x - cam - gx, H - GROUND); gx = g.x + g.w - cam; }
    ctx.fillRect(gx, GROUND, W - gx, H - GROUND);
    ctx.fillStyle = '#7cc4ff'; gx = 0;
    for (const g of gaps) { ctx.fillRect(gx, GROUND, g.x - cam - gx, 2); gx = g.x + g.w - cam; }
    ctx.fillRect(gx, GROUND, W - gx, 2);
    for (const it of sim.course) {
      if (it.type === 'block' && it.x + it.w > cam && it.x < cam + W) {
        ctx.fillStyle = '#2e2e2e'; ctx.fillRect(it.x - cam, GROUND - it.h, it.w, it.h);
        ctx.fillStyle = '#d4d4d4'; ctx.fillRect(it.x - cam, GROUND - it.h, it.w, 3);
      }
      if (it.type === 'enemy') {
        const ex = sim.enemyX(it) - cam;
        if (ex < -40 || ex > W) continue;
        const stompedByAll = sim.runners.every((r) => !r.alive || r.got.has(it.id));
        ctx.globalAlpha = stompedByAll ? 0.2 : 1;
        ctx.fillStyle = '#d4d4d4'; ctx.beginPath();
        ctx.moveTo(ex, GROUND); ctx.lineTo(ex + 6, GROUND - it.h); ctx.lineTo(ex + 13, GROUND - it.h + 6); ctx.lineTo(ex + 20, GROUND - it.h); ctx.lineTo(ex + it.w, GROUND); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#0b0b0b'; ctx.fillRect(ex + 8, GROUND - 12, 3, 3); ctx.fillRect(ex + 15, GROUND - 12, 3, 3);
        ctx.globalAlpha = 1;
      }
    }
    const alive = sim.runners.filter((r) => r.alive);
    const lead = alive.reduce((a, b) => (b.coins + b.stomps > a.coins + a.stomps ? b : a), alive[0] || sim.runners[0]);
    for (const it of sim.course) {
      if (it.type !== 'coin' || it.x < cam || it.x > cam + W) continue;
      if (lead && lead.got.has(it.id)) continue;
      ctx.strokeStyle = '#7cc4ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(it.x - cam, it.y, 7, 0, Math.PI * 2); ctx.stroke();
    }
    for (const r of alive) { ctx.fillStyle = r === lead ? '#7cc4ff' : 'rgba(244, 244, 244, 0.22)'; ctx.beginPath(); ctx.roundRect(X, r.y, SIZE, SIZE, 5); ctx.fill(); }
    if (lead) { ctx.fillStyle = '#0b0b0b'; ctx.fillRect(X + 14, lead.y + 6, 4, 4); }
    stats.textContent = t(
      `Generation ${sim.gen}. ${alive.length} of ${POP} still running. Distance ${Math.round(sim.dist / 10)} m, best ${Math.round(sim.best / 10)} m.` + (lead ? ` The blue one has ${lead.coins} coins and ${lead.stomps} stomps.` : ''),
      `รุ่นที่ ${sim.gen} ยังวิ่งอยู่ ${alive.length} จาก ${POP} ตัว วิ่งได้ ${Math.round(sim.dist / 10)} ม. สถิติ ${Math.round(sim.best / 10)} ม.` + (lead ? ` ตัวสีฟ้าเก็บได้ ${lead.coins} เหรียญ เหยียบศัตรูไป ${lead.stomps} ตัว` : ''),
    );
  }

  const loop = gameLoop(canvas, { tick: sim.tick, draw, normal: 60, fast: 1500 });
  speedBtn.addEventListener('click', () => {
    fast = !fast; loop.setFast(fast);
    speedBtn.textContent = fast ? t('Normal speed', 'ความเร็วปกติ') : t('Speed up', 'เร่งความเร็ว');
    speedBtn.setAttribute('aria-pressed', fast);
  });
  resetBtn.addEventListener('click', sim.reset);
}
