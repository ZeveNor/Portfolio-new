// Delivery route planner on a real road network. Stops sit on street corners, the river can only be
// crossed at bridges, and distances are driving distances (shortest paths along the streets).
// A genetic algorithm searches for the shortest round trip from the depot; when it settles,
// it shows the answer for a moment and starts a new set of stops. Click to add a stop.
import { seeded } from './neuro.js';
import { t } from './i18n.js';

export const W = 1000, H = 560;
const COLS = 16, ROWS = 9, POP = 60, ELITE = 4, KM_PER_PX = 0.04;
const STALL_GENS = 60, SHOW_SECONDS = 5, STOPS = 5;
const BRIDGES = new Set([1, 5, 10, 14]);
const PARK = { c0: 11, c1: 13, r0: 1, r1: 3 }; // a park: streets stop at its edge

// ---------- the city: skewed street grid, a river with four bridges, a park, a diagonal avenue, some closed streets ----------
const riverY = (x) => H * (0.6 + 0.08 * Math.sin((x / W) * Math.PI * 2 + 0.4));
export const nodes = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  let x = 30 + c * 62.5, y = 32 + r * 61;
  for (let k = 0; k < 3; k++) { x = 30 + c * 62.5 + 18 * (y / H); y = 32 + r * 61 - 20 * (x / W); } // settle the skew
  nodes.push([x, y]);
}
const id = (c, r) => r * COLS + c;
const side = (p) => Math.sign(p[1] - riverY(p[0]));
const inPark = (c, r) => c > PARK.c0 && c < PARK.c1 + 1 && r > PARK.r0 && r < PARK.r1 + 1;
export const edges = []; // [a, b, length, isBridge, isAvenue]
const addEdge = (a, b, avenue = false) => {
  const crosses = side(nodes[a]) !== side(nodes[b]);
  const [x1, y1] = nodes[a], [x2, y2] = nodes[b];
  edges.push([a, b, Math.hypot(x2 - x1, y2 - y1), crosses, avenue]);
};
const cityRand = (() => { let v = 424242; return () => ((v = (v * 16807) % 2147483647) / 2147483647); })(); // same city every visit
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  for (const [dc, dr] of [[1, 0], [0, 1]]) {
    const c2 = c + dc, r2 = r + dr;
    if (c2 >= COLS || r2 >= ROWS) continue;
    const a = id(c, r), b = id(c2, r2);
    const crosses = side(nodes[a]) !== side(nodes[b]);
    if (crosses && !(dr === 1 && BRIDGES.has(c))) continue; // no bridge here
    if (inPark(c, r) || inPark(c2, r2)) continue;
    if (!crosses && cityRand() < 0.13) continue; // closed for works
    addEdge(a, b);
  }
}
for (let k = 0; k < 6; k++) { const c = 2 + k, r = k; if (side(nodes[id(c, r)]) === side(nodes[id(c + 1, r + 1)])) addEdge(id(c, r), id(c + 1, r + 1), true); } // diagonal avenue
// keep only the part of the city you can drive to from the depot
export const DEPOT = id(7, 3);
{
  const reach = new Set([DEPOT]), stack = [DEPOT];
  while (stack.length) { const u = stack.pop(); for (const [a, b] of edges) { const v = a === u ? b : b === u ? a : -1; if (v >= 0 && !reach.has(v)) { reach.add(v); stack.push(v); } } }
  for (let i = edges.length - 1; i >= 0; i--) if (!reach.has(edges[i][0])) edges.splice(i, 1);
  nodes.forEach((_, i) => { if (!reach.has(i)) nodes[i].off = true; });
}
const adj = nodes.map(() => []);
for (const [a, b, d] of edges) { adj[a].push([b, d]); adj[b].push([a, d]); }

function dijkstra(src) {
  const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length);
  dist[src] = 0;
  for (let k = 0; k < nodes.length; k++) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break;
    done[u] = 1;
    for (const [v, d] of adj[u]) if (dist[u] + d < dist[v]) { dist[v] = dist[u] + d; prev[v] = u; }
  }
  return { dist, prev };
}
const SP = nodes.map((_, i) => dijkstra(i)); // all-pairs, the city is small
export function roadPath(a, b) { // node ids from a to b along the streets
  const out = [b];
  for (let v = b; v !== a; v = SP[a].prev[v]) out.push(SP[a].prev[v]);
  return out.reverse();
}
export const roadDist = (a, b) => SP[a].dist[b];

// ---------- the search ----------
export function createRouteSim(seed = 3) {
  const sim = { stops: [], pop: [], gen: 0, best: null, bestLen: 0, firstLen: 0, lastGain: 0, problem: 0 };
  const len = (route) => { let d = 0; for (let i = 0; i < route.length; i++) d += roadDist(sim.stops[route[i]], sim.stops[route[(i + 1) % route.length]]); return d; };
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 1; i--) { const j = 1 + ((Math.random() * i) | 0); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  function cross(a, b) { // ordered crossover, depot stays first
    const n = a.length, i = 1 + ((Math.random() * (n - 1)) | 0), j = i + ((Math.random() * (n - i)) | 0);
    const child = new Array(n).fill(-1), used = new Set([0]);
    child[0] = 0;
    for (let k = i; k <= j; k++) { child[k] = a[k]; used.add(a[k]); }
    let p = 1;
    for (const g of b) { if (used.has(g)) continue; while (child[p] !== -1) p++; child[p] = g; used.add(g); }
    return child;
  }
  function mutate(r) { // reverse a section, the "2-opt" move that untangles a route
    if (Math.random() < 0.6) {
      const i = 1 + ((Math.random() * (r.length - 1)) | 0), j = 1 + ((Math.random() * (r.length - 1)) | 0);
      for (let a = Math.min(i, j), b = Math.max(i, j); a < b; a++, b--) [r[a], r[b]] = [r[b], r[a]];
    }
    return r;
  }
  const pick = (scored) => { let best = null; for (let k = 0; k < 4; k++) { const c = scored[(Math.random() * scored.length) | 0]; if (!best || c.d < best.d) best = c; } return best.r; };

  sim.restart = () => {
    sim.gen = 0; sim.lastGain = 0; sim.firstLen = 0;
    const base = sim.stops.map((_, i) => i);
    sim.pop = Array.from({ length: POP }, () => shuffle([...base]));
    sim.best = sim.pop[0]; sim.bestLen = len(sim.best);
  };
  sim.newProblem = (s) => {
    const r = seeded(s * 7919 + 13); r(); r(); // small seeds give tiny first numbers, so warm it up
    const depot = DEPOT;
    // 5 stops, spread out: each new stop is the candidate furthest by road from those already chosen
    const free = nodes.map((_, i) => i).filter((i) => i !== depot && !nodes[i].off);
    sim.stops = [depot];
    while (sim.stops.length <= STOPS) {
      let best = -1, bd = -1;
      for (let k = 0; k < 24; k++) {
        const c = free[(r() * free.length) | 0];
        if (sim.stops.includes(c)) continue;
        const d = Math.min(...sim.stops.map((s) => roadDist(s, c)));
        if (d > bd) { bd = d; best = c; }
      }
      sim.stops.push(best);
    }
    sim.problem++;
    sim.restart();
  };
  sim.add = (node) => {
    if (sim.stops.includes(node) || nodes[node].off) return false;
    sim.stops.push(node);
    const k = sim.stops.length - 1;
    sim.pop = sim.pop.map((route) => { const r = [...route]; r.splice(1 + ((Math.random() * (r.length - 1)) | 0), 0, k); return r; });
    sim.best = [...sim.best, k]; sim.bestLen = len(sim.best); sim.lastGain = sim.gen;
    return true;
  };
  sim.step = () => {
    const scored = sim.pop.map((r) => ({ r, d: len(r) })).sort((a, b) => a.d - b.d);
    if (!sim.firstLen) sim.firstLen = scored[0].d;
    if (scored[0].d < sim.bestLen - 1e-6 || sim.gen === 0) { sim.best = [...scored[0].r]; sim.bestLen = scored[0].d; sim.lastGain = sim.gen; }
    const next = scored.slice(0, ELITE).map((x) => x.r);
    while (next.length < POP) next.push(mutate(cross(pick(scored), pick(scored))));
    sim.pop = next;
    sim.gen++;
  };
  sim.settled = () => sim.gen - sim.lastGain > STALL_GENS;
  sim.len = len;
  sim.km = (px) => px * KM_PER_PX;
  sim.newProblem(seed);
  return sim;
}

export function initRoutes({ canvas, stats, resetBtn, newBtn }) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  let seed = 3;
  const sim = createRouteSim(seed);
  let visible = false, last = 0, hold = 0, van = 0;

  // static city layer
  const city = Object.assign(document.createElement('canvas'), { width: W * dpr, height: H * dpr });
  const g = city.getContext('2d'); g.scale(dpr, dpr);
  g.fillStyle = '#0d0f12'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#1b2b36'; g.lineWidth = 22; g.lineCap = 'round';
  g.beginPath(); for (let x = -10; x <= W + 10; x += 8) (x < 0 ? g.moveTo(x, riverY(x)) : g.lineTo(x, riverY(x))); g.stroke();
  g.lineCap = 'round';
  { // park
    const p = [nodes[id(PARK.c0, PARK.r0)], nodes[id(PARK.c1 + 1, PARK.r0)], nodes[id(PARK.c1 + 1, PARK.r1 + 1)], nodes[id(PARK.c0, PARK.r1 + 1)]];
    g.fillStyle = '#132219'; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    g.fillStyle = '#1c3324';
    for (let k = 0; k < 14; k++) { const u = (k * 37 % 100) / 100, v = (k * 61 % 100) / 100; g.beginPath(); g.arc(p[0][0] + (p[1][0] - p[0][0]) * (0.15 + u * 0.7) + (p[3][0] - p[0][0]) * (0.15 + v * 0.7), p[0][1] + (p[3][1] - p[0][1]) * (0.15 + v * 0.7) + (p[1][1] - p[0][1]) * (0.15 + u * 0.7), 7, 0, Math.PI * 2); g.fill(); }
  }
  for (const [a, b, , bridge, avenue] of edges) {
    g.strokeStyle = bridge ? '#3a4652' : avenue ? '#262a31' : '#1d2026'; g.lineWidth = bridge ? 9 : avenue ? 9 : 6;
    g.beginPath(); g.moveTo(...nodes[a]); g.lineTo(...nodes[b]); g.stroke();
  }
  // the route as one long polyline along the streets, for drawing and for the van
  let routePts = [], routeLens = [], routeTotal = 0, routeKey = '';
  function buildRoute() {
    const key = sim.best.join(',') + '|' + sim.stops.length;
    if (key === routeKey) return;
    routeKey = key; routePts = [];
    sim.best.forEach((s, i) => {
      const a = sim.stops[s], b = sim.stops[sim.best[(i + 1) % sim.best.length]];
      const path = roadPath(a, b);
      path.forEach((n, k) => { if (k || !routePts.length) routePts.push(nodes[n]); });
    });
    routeLens = [0];
    for (let i = 1; i < routePts.length; i++) routeLens.push(routeLens[i - 1] + Math.hypot(routePts[i][0] - routePts[i - 1][0], routePts[i][1] - routePts[i - 1][1]));
    routeTotal = routeLens.at(-1) || 1;
  }
  function pointAt(d) {
    d %= routeTotal;
    let i = 1; while (i < routeLens.length - 1 && routeLens[i] < d) i++;
    const k = (d - routeLens[i - 1]) / (routeLens[i] - routeLens[i - 1] || 1);
    return [routePts[i - 1][0] + (routePts[i][0] - routePts[i - 1][0]) * k, routePts[i - 1][1] + (routePts[i][1] - routePts[i - 1][1]) * k];
  }

  function draw() {
    ctx.drawImage(city, 0, 0, W, H);
    buildRoute();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = hold > 0 ? 'rgba(124, 196, 255, 0.95)' : 'rgba(124, 196, 255, 0.6)'; ctx.lineWidth = 3.5;
    ctx.shadowColor = 'rgba(124, 196, 255, 0.8)'; ctx.shadowBlur = hold > 0 ? 16 : 8;
    ctx.beginPath(); routePts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    ctx.shadowBlur = 0;
    // stops, numbered in the order the van visits them
    const order = new Map(sim.best.map((stop, k) => [stop, k]));
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    sim.stops.forEach((n, i) => {
      const [x, y] = nodes[n];
      if (i === 0) { ctx.fillStyle = '#7cc4ff'; ctx.beginPath(); ctx.roundRect(x - 13, y - 13, 26, 26, 6); ctx.fill(); ctx.fillStyle = '#0b0b0b'; ctx.font = '800 12px sans-serif'; ctx.fillText('D', x, y + 0.5); return; }
      ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0d0f12'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#0b0b0b'; ctx.font = `700 ${order.get(i) > 9 ? 9.5 : 11}px sans-serif`; ctx.fillText(order.get(i), x, y + 0.5);
    });
    ctx.textBaseline = 'alphabetic';
    // the delivery van driving the current best route
    const [vx, vy] = pointAt(van), [nx, ny] = pointAt(van + 2);
    ctx.save(); ctx.translate(vx, vy); ctx.rotate(Math.atan2(ny - vy, nx - vx));
    ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.roundRect(-8, -5, 16, 10, 3); ctx.fill(); ctx.fillStyle = '#0b0b0b'; ctx.fillRect(3, -4, 4, 8);
    ctx.restore();
    if (hold > 0) {
      ctx.fillStyle = 'rgba(11, 11, 11, 0.75)'; ctx.beginPath(); ctx.roundRect(W / 2 - 150, 14, 300, 40, 20); ctx.fill();
      ctx.fillStyle = '#7cc4ff'; ctx.font = '600 15px "IBM Plex Sans Thai", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(t(`Solved: ${sim.km(sim.bestLen).toFixed(1)} km. New stops next.`, `ได้เส้นทางแล้ว ${sim.km(sim.bestLen).toFixed(1)} กม. กำลังสุ่มจุดชุดใหม่`), W / 2, 39);
    }
    const saved = sim.firstLen ? Math.max(0, (1 - sim.bestLen / sim.firstLen) * 100) : 0;
    stats.textContent = t(
      `Problem ${sim.problem}: ${sim.stops.length - 1} stops. Generation ${sim.gen}. Best route ${sim.km(sim.bestLen).toFixed(1)} km by road, ${saved.toFixed(0)}% shorter than the best random route.`,
      `โจทย์ที่ ${sim.problem} ส่งของ ${sim.stops.length - 1} จุด รุ่นที่ ${sim.gen} เส้นทางที่ดีที่สุด ${sim.km(sim.bestLen).toFixed(1)} กม. สั้นกว่าเส้นทางที่สุ่มได้ ${saved.toFixed(0)}%`,
    );
  }

  (function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    if (!visible) return;
    van += dt * (hold > 0 ? 320 : 160); // the van speeds up to drive the finished route
    if (hold > 0) {
      hold -= dt;
      if (hold <= 0) { sim.newProblem(++seed); van = 0; }
    } else {
      sim.step(); // one generation per frame
      if (sim.settled()) hold = SHOW_SECONDS;
    }
    draw();
  })(0);
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W, y = ((e.clientY - rect.top) / rect.height) * H;
    let best = 0, bd = Infinity;
    nodes.forEach(([nx, ny], i) => { const d = Math.hypot(nx - x, ny - y); if (d < bd) { bd = d; best = i; } });
    if (sim.add(best)) hold = 0;
  });
  resetBtn.addEventListener('click', () => { hold = 0; sim.restart(); });
  newBtn.addEventListener('click', () => { hold = 0; sim.newProblem(++seed); van = 0; });
}
