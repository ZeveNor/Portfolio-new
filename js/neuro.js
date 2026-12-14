// Tiny neuro-evolution kit: fixed-shape networks evolved with a genetic algorithm (no backprop).
export function genomeSize(sizes) {
  let n = 0;
  for (let i = 1; i < sizes.length; i++) n += sizes[i] * (sizes[i - 1] + 1);
  return n;
}

export function randomGenome(sizes) {
  return Float32Array.from({ length: genomeSize(sizes) }, () => Math.random() * 2 - 1);
}

/** tanh hidden layers, linear output */
export function forward(sizes, g, input) {
  let a = input, k = 0;
  for (let l = 1; l < sizes.length; l++) {
    const out = new Float32Array(sizes[l]);
    for (let j = 0; j < sizes[l]; j++) {
      let s = g[k++]; // bias
      for (let i = 0; i < a.length; i++) s += a[i] * g[k++];
      out[j] = l < sizes.length - 1 ? Math.tanh(s) : s;
    }
    a = out;
  }
  return a;
}

/** Keep the best few, fill the rest with mutated crossovers of them. pool: [{ g, fit }] */
export function nextGeneration(pool, size, { elite = 5, rate = 0.15, power = 0.6 } = {}) {
  const ranked = [...pool].sort((a, b) => b.fit - a.fit);
  const parents = ranked.slice(0, Math.max(elite, Math.ceil(pool.length / 5))).map((p) => p.g); // top 20% breed, keeps variety
  const out = parents.slice(0, elite).map((g) => Float32Array.from(g));
  while (out.length < size) {
    const a = parents[(Math.random() * parents.length) | 0], b = parents[(Math.random() * parents.length) | 0];
    const cut = (Math.random() * a.length) | 0;
    out.push(Float32Array.from(a, (w, i) => {
      const v = i < cut ? w : b[i];
      return Math.random() < rate ? v + (Math.random() * 2 - 1) * power : v;
    }));
  }
  return out;
}

export function seeded(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

/** Runs `tick` while the canvas is on screen; ticks per second switch between normal and fast. */
export function gameLoop(canvas, { tick, draw, normal = 15, fast = 400 }) {
  let visible = false, speed = normal, acc = 0, last = 0;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);
  (function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    if (!visible) return;
    acc += dt * speed;
    let n = 0;
    while (acc >= 1 && n < 600) { tick(); acc -= 1; n++; }
    draw(speed > 60 ? 1 : acc); // fraction of the way to the next step, for smooth motion
  })(0);
  return { setFast: (on) => { speed = on ? fast : normal; acc = 0; } };
}
