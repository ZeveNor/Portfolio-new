// Animated walkthrough of a floor plan lot reader (client project, name kept private):
// the floor plan is drawn, scanned into lots, each lot gets a status, then a visitor books one.
const W = 960, H = 400, CYCLE = 13;
const SW = 38, SH = 34, COLS = 20, GAP_AT = 10;
const ROWS = [62, 96, 190, 224, 318, 352]; // y of each stall row; pairs are back-to-back blocks
const COLOR = { open: null, booked: '#d4d4d4', held: '#7cc4ff' };

export function initStalls({ canvas, legend }) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stalls = [];
  ROWS.forEach((y, r) => {
    for (let c = 0; c < COLS; c++) {
      const x = 52 + c * (SW + 4) + (c >= GAP_AT ? 46 : 0);
      const v = rand();
      stalls.push({ x, y: y - SH / 2, label: `${'ABCDEF'[r]}${String(c + 1).padStart(2, '0')}`, status: v < 0.45 ? 'booked' : v < 0.6 ? 'held' : 'open' });
    }
  });
  const target = stalls.find((s) => s.status === 'open' && s.x > 500 && s.y > 150);
  const ease = (k) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    const fade = t > CYCLE - 0.6 ? (CYCLE - t) / 0.6 : 1;
    ctx.globalAlpha = fade;

    // 1. blueprint grid + outlines drawn left to right
    const plan = ease(t / 1.4) * W;
    ctx.strokeStyle = 'rgba(46, 46, 46, 0.35)';
    ctx.lineWidth = 1;
    for (let x = 0; x < plan; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(plan, y); ctx.stroke(); }
    ctx.strokeStyle = '#2e2e2e';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, Math.min(plan, W - 48), H - 48);

    // 2. scanner beam reads the plan into lots
    const beam = 20 + ease((t - 1.4) / 2.6) * (W - 20);
    const scanning = t > 1.4 && t < 4.2;

    let open = 0, booked = 0, held = 0;
    stalls.forEach((s, i) => {
      if (s.x > plan) return;
      const detected = t > 1.4 && s.x + SW / 2 < beam;
      // 3. statuses fill in, staggered
      let status = s.status;
      if (s === target && t > 8.6) status = 'booked';
      const fillK = ease((t - 4.4 - (i % COLS) * 0.05 - Math.floor(i / COLS) * 0.08) / 0.5);
      if (detected && fillK > 0 && COLOR[status]) {
        ctx.globalAlpha = fade * fillK * 0.85;
        ctx.fillStyle = COLOR[status];
        ctx.fillRect(s.x, s.y, SW, SH);
        ctx.globalAlpha = fade;
      }
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = detected ? '#f4f4f4' : '#2e2e2e';
      ctx.strokeRect(s.x + 0.5, s.y + 0.5, SW - 1, SH - 1);
      if (detected) {
        ctx.fillStyle = fillK > 0.5 && COLOR[status] ? '#0b0b0b' : '#9a9a9a';
        ctx.font = '600 10px "IBM Plex Sans Thai", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.label, s.x + SW / 2, s.y + SH / 2 + 3.5);
      }
      if (detected && fillK > 0.5) { if (status === 'booked') booked++; else if (status === 'held') held++; else open++; }
    });

    if (scanning) {
      const g = ctx.createLinearGradient(beam - 80, 0, beam, 0);
      g.addColorStop(0, 'rgba(124, 196, 255, 0)');
      g.addColorStop(1, 'rgba(124, 196, 255, 0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(beam - 80, 24, 80, H - 48);
      ctx.fillStyle = '#7cc4ff';
      ctx.fillRect(beam - 1, 24, 2, H - 48);
    }

    // 4. a visitor picks an open lot and books it
    if (target && t > 6.6) {
      const k = ease((t - 6.6) / 1.6);
      const cx = W - 60 + (target.x + SW / 2 - (W - 60)) * k, cy = H - 30 + (target.y + SH / 2 - (H - 30)) * k;
      if (t > 8.6 && t < 9.6) {
        ctx.strokeStyle = '#d4d4d4';
        ctx.lineWidth = 2;
        ctx.globalAlpha = fade * (9.6 - t);
        ctx.beginPath();
        ctx.arc(cx, cy, 6 + (t - 8.6) * 40, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = fade;
      }
      ctx.fillStyle = '#f4f4f4';
      ctx.beginPath();
      ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + 18); ctx.lineTo(cx + 5, cy + 13); ctx.lineTo(cx + 12, cy + 13);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0b0b0b'; ctx.lineWidth = 1.2; ctx.stroke();
      if (t > 8.8) {
        ctx.fillStyle = '#f4f4f4';
        ctx.fillRect(cx + 14, cy - 30, 118, 26);
        ctx.fillStyle = '#0b0b0b';
        ctx.font = '600 12px "IBM Plex Sans Thai", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`Lot ${target.label} booked`, cx + 22, cy - 13);
      }
    }
    ctx.globalAlpha = 1;
    legend.open.textContent = open;
    legend.booked.textContent = booked;
    legend.held.textContent = held;
  }

  if (reduced) { draw(11); return; }
  let visible = false, start = 0;
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !visible) start = performance.now();
    visible = e.isIntersecting;
  }, { threshold: 0.35 }).observe(canvas);
  (function loop(now) {
    requestAnimationFrame(loop);
    if (visible) draw(((now - start) / 1000) % CYCLE);
  })(0);
}
