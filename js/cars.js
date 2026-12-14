// Self-driving cars: each car has 5 distance sensors and a small neural network that steers and accelerates.
// A genetic algorithm breeds the cars that got furthest round the track.
import { randomGenome, forward, nextGeneration, gameLoop } from './neuro.js';
import { t } from './i18n.js';

export const W = 960, H = 480;
const CELL = 4, GW = W / CELL, GH = H / CELL, HALF = 26, POP = 60;
const SIZES = [6, 8, 2];
const RAYS = [-1.0, -0.5, 0, 0.5, 1.0], RAY_MAX = 160;

// closed track: a wobbly loop, sampled into a centre line
const M = 360;
const centre = Array.from({ length: M }, (_, i) => {
  const a = (i / M) * Math.PI * 2;
  const r = 1 + 0.2 * Math.sin(2 * a) + 0.14 * Math.cos(3 * a + 0.6) + 0.07 * Math.sin(5 * a + 1);
  return [W / 2 + Math.cos(a) * 330 * r, H / 2 + Math.sin(a) * 150 * r];
});

// rasterise once: which grid cells are road, and which centre-line point each is nearest to
const road = new Uint8Array(GW * GH), near = new Int16Array(GW * GH);
for (let gy = 0; gy < GH; gy++) {
  for (let gx = 0; gx < GW; gx++) {
    const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
    let best = Infinity, bi = 0;
    for (let i = 0; i < M; i++) { const dx = centre[i][0] - x, dy = centre[i][1] - y, d = dx * dx + dy * dy; if (d < best) { best = d; bi = i; } }
    road[gy * GW + gx] = best < HALF * HALF ? 1 : 0;
    near[gy * GW + gx] = bi;
  }
}
const cellAt = (x, y) => { const gx = x / CELL | 0, gy = y / CELL | 0; return gx < 0 || gy < 0 || gx >= GW || gy >= GH ? -1 : gy * GW + gx; };
const onRoad = (x, y) => { const c = cellAt(x, y); return c >= 0 && road[c] === 1; };

function sense(car) {
  return RAYS.map((r) => {
    const a = car.a + r;
    let d = 0;
    while (d < RAY_MAX && onRoad(car.x + Math.cos(a) * d, car.y + Math.sin(a) * d)) d += 4;
    return d;
  });
}

const start = { x: centre[0][0], y: centre[0][1], a: Math.atan2(centre[1][1] - centre[0][1], centre[1][0] - centre[0][0]) };
const newCar = (g) => ({ g, x: start.x, y: start.y, a: start.a, v: 1.5, alive: true, idx: 0, progress: 0, idle: 0, fit: 0, rays: [] });

export function createCarSim() {
  const sim = { gen: 0, cars: [], best: 0, laps: 0, genomes: null, ticks: 0, bestTime: 0 };
  sim.reset = () => { sim.gen = 0; sim.best = 0; sim.laps = 0; sim.bestTime = 0; sim.genomes = Array.from({ length: POP }, () => randomGenome(SIZES)); sim.spawn(); };
  sim.spawn = () => { sim.gen++; sim.ticks = 0; sim.cars = sim.genomes.map(newCar); };
  sim.tick = () => {
    sim.ticks++;
    let alive = 0;
    for (const c of sim.cars) {
      if (!c.alive) continue;
      c.rays = sense(c);
      const out = forward(SIZES, c.g, Float32Array.from([...c.rays.map((d) => d / RAY_MAX), c.v / 5]));
      c.a += Math.tanh(out[0]) * 0.09;
      c.v = Math.max(0.6, Math.min(5, c.v + Math.tanh(out[1]) * 0.12));
      c.x += Math.cos(c.a) * c.v; c.y += Math.sin(c.a) * c.v;
      const cell = cellAt(c.x, c.y);
      if (cell < 0 || !road[cell]) { c.alive = false; continue; }
      let delta = near[cell] - c.idx;
      if (delta > M / 2) delta -= M; if (delta < -M / 2) delta += M;
      c.idx = near[cell];
      c.progress += delta;
      c.idle = delta > 0 ? 0 : c.idle + 1;
      if (c.idle > 90 || c.progress < -10) c.alive = false; // stuck or driving the wrong way
      c.fit = c.progress;
      if (c.progress >= M * 3) { c.alive = false; c.done = sim.ticks; c.fit += (4000 - sim.ticks) / 4; } // finished: faster is better
      if (c.alive) alive++;
    }
    for (const c of sim.cars) { sim.best = Math.max(sim.best, c.progress); if (c.done && (!sim.bestTime || c.done < sim.bestTime)) sim.bestTime = c.done; }
    if (!alive || sim.ticks > 4000) {
      sim.laps = Math.max(sim.laps, Math.floor(sim.best / M));
      sim.genomes = nextGeneration(sim.cars, POP);
      sim.spawn();
    }
    return alive;
  };
  sim.reset();
  return sim;
}

export function initCars({ canvas, stats, speedBtn, resetBtn }) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  const sim = createCarSim();
  let fast = false;

  // the track only needs drawing once
  const bg = Object.assign(document.createElement('canvas'), { width: W * dpr, height: H * dpr });
  const b = bg.getContext('2d');
  b.scale(dpr, dpr);
  b.fillStyle = '#0d0f12'; b.fillRect(0, 0, W, H);
  const loop = (w, style, dash = []) => {
    b.beginPath(); centre.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); b.closePath();
    b.lineWidth = w; b.strokeStyle = style; b.setLineDash(dash); b.lineJoin = 'round'; b.stroke(); b.setLineDash([]);
  };
  loop(HALF * 2 + 6, '#2e2e2e'); loop(HALF * 2, '#1a1c20'); loop(2, 'rgba(244, 244, 244, 0.25)', [14, 14]);
  b.fillStyle = '#f4f4f4';
  for (let k = -HALF; k < HALF; k += 8) for (let j = 0; j < 2; j++) {
    const nx = -Math.sin(start.a), ny = Math.cos(start.a);
    b.fillStyle = (k / 8 + j) % 2 ? '#f4f4f4' : '#0d0f12';
    b.fillRect(start.x + nx * k + Math.cos(start.a) * j * 8 - 4, start.y + ny * k + Math.sin(start.a) * j * 8 - 4, 8, 8);
  }

  function car(c, color, alpha) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a); ctx.globalAlpha = alpha;
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(-9, -5, 18, 10, 3); ctx.fill();
    ctx.fillStyle = '#0b0b0b'; ctx.fillRect(1, -4, 5, 8);
    ctx.restore();
  }
  function draw() {
    ctx.drawImage(bg, 0, 0, W, H);
    const alive = sim.cars.filter((c) => c.alive);
    const lead = alive.reduce((a, c) => (c.progress > a.progress ? c : a), alive[0] || sim.cars[0]);
    for (const c of sim.cars) if (!c.alive) car(c, '#ff4d5e', 0.25);
    for (const c of alive) if (c !== lead) car(c, '#d4d4d4', 0.5);
    if (lead) {
      ctx.strokeStyle = 'rgba(124, 196, 255, 0.55)'; ctx.lineWidth = 1;
      RAYS.forEach((r, i) => {
        const d = lead.rays[i] ?? 0, a = lead.a + r;
        ctx.beginPath(); ctx.moveTo(lead.x, lead.y); ctx.lineTo(lead.x + Math.cos(a) * d, lead.y + Math.sin(a) * d); ctx.stroke();
        ctx.fillStyle = '#7cc4ff'; ctx.beginPath(); ctx.arc(lead.x + Math.cos(a) * d, lead.y + Math.sin(a) * d, 2.5, 0, Math.PI * 2); ctx.fill();
      });
      ctx.shadowColor = 'rgba(124, 196, 255, 0.9)'; ctx.shadowBlur = 14; car(lead, '#7cc4ff', 1); ctx.shadowBlur = 0;
    }
    const lap = (p) => (p / M).toFixed(2);
    stats.textContent = t(
      `Generation ${sim.gen}. ${alive.length} of ${POP} cars still driving. Leader: ${lap(lead ? lead.progress : 0)} of 3 laps.` + (sim.bestTime ? ` Fastest 3 laps: ${(sim.bestTime / 60).toFixed(1)} s.` : ` Best so far: ${lap(sim.best)} laps.`),
      `รุ่นที่ ${sim.gen} ยังวิ่งอยู่ ${alive.length} จาก ${POP} คัน คันที่นำวิ่งได้ ${lap(lead ? lead.progress : 0)} จาก 3 รอบ` + (sim.bestTime ? ` สถิติ 3 รอบเร็วสุด ${(sim.bestTime / 60).toFixed(1)} วินาที` : ` สถิติ ${lap(sim.best)} รอบ`),
    );
  }
  const l = gameLoop(canvas, { tick: sim.tick, draw, normal: 60, fast: 1200 });
  speedBtn.addEventListener('click', () => {
    fast = !fast; l.setFast(fast);
    speedBtn.textContent = fast ? t('Normal speed', 'ความเร็วปกติ') : t('Speed up', 'เร่งความเร็ว');
    speedBtn.setAttribute('aria-pressed', fast);
  });
  resetBtn.addEventListener('click', sim.reset);
}
