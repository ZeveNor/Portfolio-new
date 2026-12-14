// Neuro-evolution demo: a population of tiny neural networks learns to fly through gates.
// Same idea as the Flappy NN project: genetic algorithm + mutation, no backprop.
import { t } from './i18n.js';
const POP = 80, IN = 5, HID = 6;
const W = 640, H = 400;
const GRAVITY = 0.42, FLAP = -6.6, GATE_W = 46, SPEED = 3;

const rnd = () => Math.random() * 2 - 1;
const genome = () => Array.from({ length: IN * HID + HID + HID + 1 }, rnd);

function think(g, x) {
  let o = g[g.length - 1], k = 0;
  for (let h = 0; h < HID; h++) {
    let s = g[IN * HID + h];
    for (let i = 0; i < IN; i++) s += x[i] * g[k++];
    o += Math.tanh(s) * g[IN * HID + HID + h];
  }
  return o > 0;
}

function mutate(g, rate) {
  return g.map((w) => (Math.random() < rate ? w + rnd() * 0.6 : w));
}

export function initEvolve({ canvas, stats, speedBtn, resetBtn }) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  let birds, gates, gen, frame, best = 0, bestEver = 0, pool = null, speed = 1, visible = false;

  function newGen() {
    gen = (gen ?? 0) + 1;
    frame = 0;
    gates = [];
    let genomes;
    if (!pool) genomes = Array.from({ length: POP }, genome);
    else {
      const sorted = pool.sort((a, b) => b.fit - a.fit);
      const elite = sorted.slice(0, 8).map((b) => b.g);
      genomes = [...elite];
      while (genomes.length < POP) {
        const a = elite[(Math.random() * elite.length) | 0], b = elite[(Math.random() * elite.length) | 0];
        const child = a.map((w, i) => (Math.random() < 0.5 ? w : b[i])); // crossover
        genomes.push(mutate(child, 0.15));
      }
    }
    birds = genomes.map((g) => ({ g, y: H / 2, vy: 0, alive: true, fit: 0, trail: [] }));
    best = 0;
  }

  function reset() { gen = 0; pool = null; bestEver = 0; newGen(); }

  function step() {
    frame++;
    if (frame % 95 === 1) gates.push({ x: W + 10, gap: 80 + Math.random() * (H - 240), size: 125, scored: false });
    for (const gt of gates) gt.x -= SPEED;
    gates = gates.filter((gt) => gt.x > -GATE_W);
    const next = gates.find((gt) => gt.x + GATE_W > 90) ?? { x: W, gap: H / 2 - 60, size: 120 };

    let alive = 0;
    for (const b of birds) {
      if (!b.alive) continue;
      const input = [b.y / H, b.vy / 10, (next.x - 90) / W, next.gap / H, (next.gap + next.size) / H];
      if (think(b.g, input)) b.vy = FLAP;
      b.vy += GRAVITY;
      b.y += b.vy;
      b.fit++;
      const inGate = next.x < 100 && next.x + GATE_W > 80;
      if (b.y < 0 || b.y > H || (inGate && (b.y < next.gap || b.y > next.gap + next.size))) b.alive = false;
      else alive++;
    }
    for (const gt of gates) if (!gt.scored && gt.x + GATE_W < 80) { gt.scored = true; best++; }
    bestEver = Math.max(bestEver, best);
    if (alive === 0 || best >= 999) { pool = birds; newGen(); }
    return alive;
  }

  function draw(alive) {
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(0, 0, W, H);
    for (const gt of gates) {
      ctx.fillStyle = '#2e2e2e';
      ctx.fillRect(gt.x, 0, GATE_W, gt.gap);
      ctx.fillRect(gt.x, gt.gap + gt.size, GATE_W, H - gt.gap - gt.size);
      ctx.fillStyle = '#7cc4ff';
      ctx.fillRect(gt.x, gt.gap - 3, GATE_W, 3);
      ctx.fillRect(gt.x, gt.gap + gt.size, GATE_W, 3);
    }
    for (const b of birds) {
      if (!b.alive) continue;
      ctx.fillStyle = 'rgba(244, 244, 244, 0.6)';
      ctx.beginPath();
      ctx.arc(90, b.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    stats.textContent = t(`Generation ${gen}. ${alive} of ${POP} still flying. Gates passed: ${best} (best ${bestEver}).`, `รุ่นที่ ${gen} ยังบินอยู่ ${alive} จาก ${POP} ตัว ผ่านไปแล้ว ${best} ประตู (สถิติ ${bestEver})`);
  }

  function loop() {
    requestAnimationFrame(loop);
    if (!visible) return;
    let alive = 0;
    for (let i = 0; i < speed; i++) alive = step();
    draw(alive);
  }

  speedBtn.addEventListener('click', () => {
    speed = speed === 1 ? 10 : 1;
    speedBtn.textContent = speed === 1 ? t('Speed up ×10', 'เร่งความเร็ว ×10') : t('Normal speed', 'ความเร็วปกติ');
    speedBtn.setAttribute('aria-pressed', speed > 1);
  });
  resetBtn.addEventListener('click', reset);
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

  reset();
  requestAnimationFrame(loop);
}
