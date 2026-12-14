// Maze game learned with reinforcement learning (approximate Q-learning).
// The player scores each possible move from a few features, gets rewards and penalties as it plays,
// and nudges its feature weights after every step. Training runs fast in the background;
// the screen shows the current policy playing at watching speed. Original layout and look.
import { seeded } from './neuro.js';
import { t } from './i18n.js';

const MAP = [
  '#####################',
  '#.........#.........#',
  '#.##.####.#.####.##.#',
  '#...................#',
  '#.##.#.#######.#.##.#',
  '#....#....#....#....#',
  '####.####.#.####.####',
  '#.........P.........#',
  '#.##.#.#######.#.##.#',
  '#....#....#....#....#',
  '#.##.####.#.####.##.#',
  '#C........#........C#',
  '#####################',
];
const COLS = MAP[0].length, ROWS = MAP.length, N = COLS * ROWS;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up right down left
const MAX_STEPS = 1500;

const wall = new Uint8Array(N);
let start = 0;
const chaserStarts = [], dotCells = [];
MAP.forEach((row, y) => [...row].forEach((ch, x) => {
  const i = y * COLS + x;
  if (ch === '#') wall[i] = 1;
  if (ch === '.') dotCells.push(i);
  if (ch === 'P') start = i;
  if (ch === 'C') { chaserStarts.push(i); dotCells.push(i); }
}));
export const TOTAL_DOTS = dotCells.length;
const step = (i, d) => { const x = (i % COLS) + DIRS[d][0], y = Math.floor(i / COLS) + DIRS[d][1]; const j = y * COLS + x; return wall[j] ? -1 : j; };

const q = new Int32Array(N);
function bfs(sources, out, block = -1) {
  out.fill(999);
  let h = 0, tl = 0;
  for (const s of sources) { out[s] = 0; q[tl++] = s; }
  while (h < tl) {
    const c = q[h++];
    for (let d = 0; d < 4; d++) { const n = step(c, d); if (n >= 0 && n !== block && out[n] === 999) { out[n] = out[c] + 1; q[tl++] = n; } }
  }
  return out;
}

// ---------- what the player knows about each move ----------
export const FEATURES = [
  { en: 'Eat a dot now', th: 'เก็บเม็ดได้ทันที' },
  { en: 'Distance to the nearest dot', th: 'ระยะถึงเม็ดที่ใกล้ที่สุด' },
  { en: 'Chaser 1 step away', th: 'ผีห่าง 1 ก้าว' },
  { en: 'Chaser 2 steps away', th: 'ผีห่าง 2 ก้าว' },
  { en: 'Room to escape', th: 'มีทางหนี' },
  { en: 'Turning back', th: 'เดินย้อนกลับ' },
];
const dCh = new Int32Array(N), dDot = new Int32Array(N), dMe = new Int32Array(N);

function features(w, n) {
  // escape room: cells I reach before any chaser, starting from n (not walking back through where I stand)
  bfs([n], dMe, w.pos);
  let safe = 0;
  for (let i = 0; i < N; i++) if (dMe[i] < 12 && dMe[i] < dCh[i]) safe++;
  return [
    w.dots[n] && dCh[n] > 1 ? 1 : 0,
    Math.log1p(Math.min(dDot[n], 40)) / Math.log1p(40), // still guides it when the last dots are far away
    dCh[n] <= 1 ? 1 : 0,
    dCh[n] === 2 ? 1 : 0,
    Math.min(safe, 40) / 40,
    n === w.prevPos ? 1 : 0,
  ];
}

function sense(w) {
  bfs(w.chasers, dCh);
  const src = [];
  for (const i of dotCells) if (w.dots[i]) src.push(i);
  bfs(src.length ? src : [w.pos], dDot);
  const moves = [];
  for (let d = 0; d < 4; d++) { const n = step(w.pos, d); if (n >= 0) moves.push({ d, n, f: features(w, n) }); }
  return moves;
}
const qv = (wts, f) => f.reduce((s, x, i) => s + x * wts[i], 0);

function newWorld(seed) {
  const dots = new Uint8Array(N);
  dotCells.forEach((i) => (dots[i] = 1));
  return { pos: start, prevPos: -1, chasers: [...chaserStarts], prevChasers: null, dots, eaten: 0, steps: 0, alive: true, won: false, rand: seeded(seed), lastDir: 1 };
}

/** one step: pick a move, apply it, move the chasers. Returns the reward. */
function play(w, wts, epsilon, rnd) {
  const moves = sense(w);
  let pick = moves[0];
  if (rnd() < epsilon) pick = moves[(rnd() * moves.length) | 0];
  else for (const m of moves) if (qv(wts, m.f) > qv(wts, pick.f)) pick = m;
  const prev = w.pos;
  w.prevPos = w.pos; w.prevChasers = [...w.chasers];
  w.pos = pick.n; w.lastDir = pick.d;
  let reward = -1;
  if (w.dots[w.pos]) { w.dots[w.pos] = 0; w.eaten++; reward += 10; }
    bfs([w.pos], dMe);
  const before = [...w.chasers];
  // two personalities: a hunter that heads straight for you, and a patroller that mostly wanders
  w.chasers = w.chasers.map((c, k) => {
    if (w.rand() < 0.3) return c;
    const opts = [0, 1, 2, 3].map((d) => step(c, d)).filter((n) => n >= 0);
    if (w.rand() < (k === 0 ? 0.12 : 0.55)) return opts[(w.rand() * opts.length) | 0];
    return opts.reduce((a, b) => (dMe[b] < dMe[a] ? b : a));
  });
  w.steps++;
  if (w.chasers.some((c, k) => c === w.pos || (c === prev && before[k] === w.pos))) { w.alive = false; w.end = 'caught'; reward -= 500; }
  else if (w.eaten === TOTAL_DOTS) { w.alive = false; w.won = true; reward += 500; }
  else if (w.steps > MAX_STEPS) { w.alive = false; w.end = 'time'; }
  return { reward, f: pick.f, q: qv(wts, pick.f) };
}

export function createLearner() {
  const L = { wts: new Float64Array(FEATURES.length), episodes: 0, wins: 0, best: 0, recent: [], world: null, rnd: Math.random };
  L.reset = () => { L.wts.fill(0); L.episodes = 0; L.wins = 0; L.best = 0; L.recent = []; L.world = newWorld(1); };
  const alpha = 0.02, gamma = 0.9;
  L.epsilon = () => Math.max(0.03, 0.3 * Math.pow(0.95, L.episodes));
  /** one training step on the background world, with a Q-learning update */
  L.train = () => {
    const w = L.world;
    const { reward, f, q: qsa } = play(w, L.wts, L.epsilon(), L.rnd);
    let target = reward;
    if (w.alive) target += gamma * Math.max(...sense(w).map((m) => qv(L.wts, m.f)));
    const diff = Math.max(-50, Math.min(50, target - qsa)); // clip to keep updates calm
    for (let i = 0; i < f.length; i++) L.wts[i] += alpha * diff * f[i];
    if (!w.alive) {
      L.episodes++;
      if (w.won) L.wins++;
      L.best = Math.max(L.best, w.eaten);
      L.recent.push(w.won ? TOTAL_DOTS : w.eaten); if (L.recent.length > 10) L.recent.shift();
      L.lastEnd = w.won ? 'won' : w.end;
      L.world = newWorld(1 + L.episodes);
    }
  };
  L.reset();
  return L;
}

export function initMaze({ canvas, stats, speedBtn, resetBtn, weightsEl }) {
  const ctx = canvas.getContext('2d');
  const CELL = 40, W = COLS * CELL, H = ROWS * CELL;
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  const L = createLearner();
  let show = newWorld(9999), showSeed = 9999, fast = false, acc = 0, last = 0, visible = false, pause = 0;
  const greedy = () => 0;

  // weight bars: what the learner has figured out so far
  weightsEl.innerHTML = FEATURES.map((_, i) => `<li><span class="w-label" data-i="${i}"></span><span class="w-bar"><i></i></span><b></b></li>`).join('');
  const rows = [...weightsEl.querySelectorAll('li')];
  function drawWeights() {
    const max = Math.max(1, ...L.wts.map(Math.abs));
    rows.forEach((li, i) => {
      const v = L.wts[i];
      li.querySelector('.w-label').textContent = t(FEATURES[i].en, FEATURES[i].th);
      const bar = li.querySelector('i');
      bar.style.width = `${(Math.abs(v) / max) * 50}%`;
      bar.style.left = v >= 0 ? '50%' : `${50 - (Math.abs(v) / max) * 50}%`;
      bar.classList.toggle('neg', v < 0);
      li.querySelector('b').textContent = (v >= 0 ? '+' : '') + v.toFixed(1);
    });
  }

  const lerpCell = (from, to, k) => {
    const fx = from % COLS, fy = Math.floor(from / COLS), tx = to % COLS, ty = Math.floor(to / COLS);
    return [(fx + (tx - fx) * k) * CELL + CELL / 2, (fy + (ty - fy) * k) * CELL + CELL / 2];
  };
  function draw(k) {
    const w = show;
    ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < N; i++) {
      const x = (i % COLS) * CELL, y = Math.floor(i / COLS) * CELL;
      if (wall[i]) { ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.roundRect(x + 3, y + 3, CELL - 6, CELL - 6, 5); ctx.fill(); ctx.strokeStyle = '#2a2a2a'; ctx.stroke(); }
      else if (w.dots[i]) { ctx.fillStyle = '#d4d4d4'; ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, 3, 0, Math.PI * 2); ctx.fill(); }
    }
    w.chasers.forEach((c, n) => {
      const [cx, cy] = lerpCell(w.prevChasers?.[n] ?? c, c, k);
      ctx.fillStyle = '#ff4d5e'; ctx.shadowColor = 'rgba(255, 77, 94, 0.7)'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.moveTo(cx, cy - 15); ctx.lineTo(cx + 15, cy); ctx.lineTo(cx, cy + 15); ctx.lineTo(cx - 15, cy); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0b0b0b'; ctx.fillRect(cx - 6, cy - 3, 4, 4); ctx.fillRect(cx + 2, cy - 3, 4, 4);
    });
    const [px, py] = lerpCell(w.prevPos >= 0 ? w.prevPos : w.pos, w.pos, k);
    ctx.fillStyle = '#7cc4ff'; ctx.shadowColor = 'rgba(124, 196, 255, 0.8)'; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.roundRect(px - 13, py - 13, 26, 26, 7); ctx.fill();
    ctx.shadowBlur = 0;
    const [dx, dy] = DIRS[w.lastDir];
    ctx.fillStyle = '#0b0b0b'; ctx.beginPath(); ctx.arc(px + dx * 6, py + dy * 6, 3.5, 0, Math.PI * 2); ctx.fill();
    if (!w.alive) {
      ctx.fillStyle = 'rgba(11, 11, 11, 0.6)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = w.won ? '#7cc4ff' : '#ff4d5e'; ctx.font = '800 44px "Big Shoulders Display", "IBM Plex Sans Thai", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(w.won ? t('Cleared!', 'เคลียร์ด่าน!') : t('Caught', 'โดนจับ'), W / 2, H / 2);
    }
    const avg = L.recent.length ? Math.round(L.recent.reduce((a, b) => a + b, 0) / L.recent.length) : 0;
    stats.textContent = t(
      `Trained on ${L.episodes} games, cleared the maze ${L.wins} times. Last 10 games average ${avg} of ${TOTAL_DOTS} dots. Watching what it knows now: ${w.eaten} dots.`,
      `ฝึกไปแล้ว ${L.episodes} เกม เคลียร์ด่านได้ ${L.wins} ครั้ง 10 เกมล่าสุดเก็บได้เฉลี่ย ${avg} จาก ${TOTAL_DOTS} เม็ด ตาที่เล่นอยู่บนจอเก็บได้ ${w.eaten} เม็ด`,
    );
  }

  (function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    if (!visible) return;
    // background training: a few milliseconds of fast games every frame
    const until = performance.now() + 6;
    while (performance.now() < until) L.train();
    // the showcase plays the current policy at watching speed, no random moves
    if (!show.alive) { pause -= dt; if (pause <= 0) { showSeed++; show = newWorld(showSeed); } }
    else {
      acc += dt * (fast ? 24 : 5);
      while (acc >= 1 && show.alive) { play(show, L.wts, 0, greedy); acc -= 1; if (!show.alive) pause = 1.4; }
    }
    draw(show.alive ? Math.min(1, acc) : 1);
    drawWeights();
  })(0);
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

  speedBtn.addEventListener('click', () => {
    fast = !fast;
    speedBtn.textContent = fast ? t('Normal speed', 'ความเร็วปกติ') : t('Speed up', 'เร่งความเร็ว');
    speedBtn.setAttribute('aria-pressed', fast);
  });
  resetBtn.addEventListener('click', () => { L.reset(); show = newWorld(++showSeed); });
}
