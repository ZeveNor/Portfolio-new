// Small 2D animations that explain how a project works, for the work story chapters.
const W = 960, H = 400;
const C = { bg: '#0e0e0e', line: '#2e2e2e', moon: '#f4f4f4', haze: '#9a9a9a', grey: '#d4d4d4', accent: '#7cc4ff', ink: '#161616', night: '#0b0b0b' };
const FONT = '"IBM Plex Sans Thai", sans-serif';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (k) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);
function seeded(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

// shared: hi-dpi canvas, plays only while visible, loops every `cycle` seconds
function stage(canvas, cycle, draw, stillAt) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  const frame = (t) => { ctx.clearRect(0, 0, W, H); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); draw(ctx, t); };
  if (reduced) { frame(stillAt); return; }
  let visible = false, start = 0;
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !visible) start = performance.now();
    visible = e.isIntersecting;
  }, { threshold: 0.35 }).observe(canvas);
  (function loop(now) {
    requestAnimationFrame(loop);
    if (visible) frame(((now - start) / 1000) % cycle);
  })(0);
}

function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = C.ink; ctx.strokeStyle = C.line; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
  if (title) { ctx.fillStyle = C.haze; ctx.font = `600 12px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(title, x + 14, y + 22); }
}

/* ---------- Unicow: a class gets checked in, the dashboard fills up ---------- */
export function initClassroom({ canvas, legend }) {
  const COLS = 6, ROWS = 5, rand = seeded(11);
  const seats = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const v = rand();
    seats.push({ x: 40 + c * 92, y: 96 + r * 58, status: v < 0.72 ? 'present' : v < 0.88 ? 'late' : 'absent', at: 0 });
  }
  const order = seats.map((_, i) => i).sort(() => rand() - 0.5);
  order.forEach((i, k) => (seats[i].at = 1.2 + k * 0.19));
  const COL = { present: C.accent, late: C.grey, absent: null };

  stage(canvas, 13, (ctx, t) => {
    const fade = t > 12.4 ? (13 - t) / 0.6 : 1;
    ctx.globalAlpha = fade;
    // board + teacher's desk
    ctx.fillStyle = C.ink; ctx.fillRect(40, 26, 548, 34);
    ctx.fillStyle = C.haze; ctx.font = `600 13px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('Front of the class', 314, 48);
    const counts = { present: 0, late: 0, absent: 0 };
    for (const s of seats) {
      const k = ease((t - s.at) / 0.35);
      ctx.strokeStyle = C.line; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(s.x, s.y, 76, 42, 6); ctx.stroke();
      if (k > 0) {
        counts[s.status]++;
        const col = COL[s.status];
        ctx.globalAlpha = fade * k;
        if (col) { ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(s.x, s.y, 76, 42, 6); ctx.fill(); }
        else { ctx.setLineDash([4, 4]); ctx.strokeStyle = C.haze; ctx.beginPath(); ctx.roundRect(s.x + 3, s.y + 3, 70, 36, 5); ctx.stroke(); ctx.setLineDash([]); }
        ctx.fillStyle = col ? C.night : C.haze;
        ctx.beginPath(); ctx.arc(s.x + 20, s.y + 21, 9, 0, Math.PI * 2); ctx.fill(); // student
        ctx.font = `600 11px ${FONT}`; ctx.textAlign = 'left';
        ctx.fillText(s.status === 'present' ? 'Present' : s.status === 'late' ? 'Late' : 'Absent', s.x + 34, s.y + 25);
        ctx.globalAlpha = fade;
      }
    }
    // dashboard
    panel(ctx, 640, 26, 290, 348, 'Attendance today');
    const total = seats.length, done = counts.present + counts.late + counts.absent;
    const rate = done ? (counts.present + counts.late) / total : 0;
    ctx.lineWidth = 12; ctx.strokeStyle = C.line;
    ctx.beginPath(); ctx.arc(785, 132, 54, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = C.accent;
    ctx.beginPath(); ctx.arc(785, 132, 54, -Math.PI / 2, -Math.PI / 2 + rate * Math.PI * 2); ctx.stroke();
    ctx.fillStyle = C.moon; ctx.font = `800 30px "Big Shoulders Display", sans-serif`; ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(rate * 100)}%`, 785, 142);
    const bars = [['Present', counts.present, C.accent], ['Late', counts.late, C.grey], ['Absent', counts.absent, C.haze]];
    bars.forEach(([label, n, col], i) => {
      const y = 226 + i * 44;
      ctx.fillStyle = C.haze; ctx.font = `500 12px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(label, 660, y);
      ctx.fillStyle = C.line; ctx.fillRect(660, y + 8, 220, 8);
      ctx.fillStyle = col; ctx.fillRect(660, y + 8, (220 * n) / total, 8);
      ctx.fillStyle = C.moon; ctx.textAlign = 'right'; ctx.fillText(n, 910, y);
    });
    ctx.globalAlpha = 1;
    if (legend) { legend.present.textContent = counts.present; legend.late.textContent = counts.late; legend.absent.textContent = counts.absent; }
  }, 10);
}

/* ---------- GitHub contribution scraper: read the calendar cell by cell, answer as JSON ---------- */
export function initScraper({ canvas }) {
  const rand = seeded(5), WEEKS = 53;
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const busy = Math.floor(i / 7) / WEEKS; // busier later in the year
    const amount = rand() < 0.35 - busy * 0.3 ? 0 : Math.floor(rand() * (6 + busy * 28));
    return { amount, level: amount === 0 ? 0 : amount < 4 ? 1 : amount < 10 ? 2 : amount < 18 ? 3 : 4 };
  });
  const LV = ['#262626', '#2a3a4a', '#3d6a91', '#5aa6e0', '#a8dcff'];
  const day0 = new Date(2025, 0, 1);
  const iso = (i) => { const d = new Date(day0); d.setDate(d.getDate() + i); return d.toISOString().slice(0, 10); };
  const SCAN = [1.2, 6.2];

  stage(canvas, 13, (ctx, t) => {
    const fade = t > 12.4 ? (13 - t) / 0.6 : 1;
    ctx.globalAlpha = fade;
    // left: the GitHub page being read
    panel(ctx, 24, 26, 560, 348);
    ctx.fillStyle = C.night; ctx.beginPath(); ctx.roundRect(40, 40, 528, 28, 6); ctx.fill();
    ctx.fillStyle = C.haze; ctx.font = `500 12px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText('github.com/users/ZeveNor/contributions?from=2025-01-01', 54, 58);
    const col = Math.floor(ease((t - SCAN[0]) / (SCAN[1] - SCAN[0])) * WEEKS);
    for (let i = 0; i < cells.length; i++) {
      const w = Math.floor(i / 7), d = i % 7, x = 44 + w * 10, y = 120 + d * 12;
      ctx.fillStyle = w < col ? LV[cells[i].level] : '#1c1c1c';
      ctx.fillRect(x, y, 8, 10);
    }
    if (t > SCAN[0] && t < SCAN[1] + 0.2) {
      ctx.fillStyle = 'rgba(124, 196, 255, 0.25)'; ctx.fillRect(44 + col * 10 - 3, 110, 14, 104);
      ctx.fillStyle = C.accent; ctx.fillRect(44 + col * 10 + 9, 110, 2, 104);
    }
    ctx.fillStyle = C.haze; ctx.font = `500 12px ${FONT}`;
    ctx.fillText('cheerio reads every .ContributionCalendar-day', 44, 252);
    ctx.fillText('for its data-level, and the hidden “12 contributions on …” text for the count.', 44, 272);
    const found = Math.min(cells.length, col * 7);
    ctx.fillStyle = C.moon; ctx.font = `800 40px "Big Shoulders Display", sans-serif`;
    ctx.fillText(`${found}`, 44, 336);
    ctx.fillStyle = C.haze; ctx.font = `500 13px ${FONT}`; ctx.fillText('days read', 44 + ctx.measureText(`${found}`).width * 1.0 + 60, 336);

    // right: the API response
    panel(ctx, 604, 26, 332, 348);
    ctx.font = `600 12px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillStyle = C.accent; ctx.fillText('GET', 620, 52);
    ctx.fillStyle = C.moon; ctx.fillText('/contributions?username=ZeveNor&year=2025', 652, 52);
    const lines = [];
    for (let w = Math.max(0, col - 6); w < col; w++) {
      const i = w * 7 + 3;
      lines.push(`{ "date": "${iso(i)}", "amount": ${cells[i].amount}, "dataLevel": ${cells[i].level} },`);
    }
    ctx.font = `500 11.5px ${FONT}`;
    ctx.fillStyle = C.haze; ctx.fillText('{ "daily_contributions": [', 620, 82);
    lines.forEach((l, k) => { ctx.fillStyle = k === lines.length - 1 && t < SCAN[1] ? C.accent : C.grey; ctx.fillText('  ' + l, 620, 104 + k * 20); });
    if (t > SCAN[1]) {
      ctx.fillStyle = C.haze; ctx.fillText('] }', 620, 104 + lines.length * 20);
      chip(ctx, 620, 262, '200 OK in 842 ms, cached for 1 hour', C.moon, C.ink);
    }
    if (t > 8.2) {
      ctx.fillStyle = C.accent; ctx.font = `600 12px ${FONT}`; ctx.fillText('GET', 620, 316);
      ctx.fillStyle = C.moon; ctx.fillText('the same request again', 652, 316);
    }
    if (t > 9.2) chip(ctx, 620, 330, '200 OK in 3 ms, from cache', C.night, C.accent);
    ctx.globalAlpha = 1;
  }, 11);

  function chip(ctx, x, y, text, fg, bg) {
    ctx.font = `600 12px ${FONT}`;
    const w = ctx.measureText(text).width + 20;
    ctx.fillStyle = bg; ctx.strokeStyle = C.line;
    ctx.beginPath(); ctx.roundRect(x, y, w, 26, 13); ctx.fill(); if (bg === C.ink) ctx.stroke();
    ctx.fillStyle = fg; ctx.fillText(text, x + 10, y + 17);
  }
}

/* ---------- Game servers: a console that never sleeps, players coming and going ---------- */
export function initServers({ canvas }) {
  const LOG = [
    ['Minecraft', 'Starting server on port 25565'],
    ['Minecraft', 'Done! World loaded with mods'],
    ['FiveM', 'Started resource: custom jobs script'],
    ['FiveM', 'Started resource: garage script'],
    ['Discord', 'A member asked for !status'],
    ['Bot', 'Replied with players online on each server'],
    ['Minecraft', 'A player joined the game'],
    ['Conan', 'Server online, mods loaded'],
    ['Backup', 'World saved and uploaded'],
    ['FiveM', 'A player connected'],
    ['Discord', 'A moderator ran !restart minecraft'],
    ['Minecraft', 'Restarting in 10 seconds'],
    ['Minecraft', 'Server back up'],
  ];
  const SERVERS = [['Minecraft', 34, 0.0], ['FiveM', 58, 1.7], ['Conan Exiles', 21, 3.1]];
  const players = (base, ph, t) => Math.round(base + Math.sin(t * 0.7 + ph) * base * 0.25 + Math.sin(t * 2.3 + ph) * 3);

  stage(canvas, 60, (ctx, t) => {
    // console
    panel(ctx, 24, 26, 566, 348);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(44 + i * 18, 44, 5, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = C.haze; ctx.font = `600 12px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText('server console', 110, 48);
    const shown = Math.floor(t / 0.9);
    const first = Math.max(0, shown - 11);
    for (let i = first; i <= shown; i++) {
      const [tag, msg] = LOG[i % LOG.length];
      const y = 80 + (i - first) * 24;
      const m = 6 + (Math.floor(i * 0.9 / 60) % 50);
      const ss = String(Math.floor((i * 0.9) % 60)).padStart(2, '0');
      ctx.fillStyle = C.haze; ctx.font = `500 12px ${FONT}`; ctx.fillText(`21:${String(m).padStart(2, '0')}:${ss}`, 40, y);
      ctx.fillStyle = tag === 'Discord' || tag === 'Bot' ? C.accent : C.grey; ctx.font = `600 12px ${FONT}`; ctx.fillText(`[${tag}]`, 104, y);
      ctx.fillStyle = C.moon; ctx.font = `500 12px ${FONT}`;
      const typed = i === shown ? msg.slice(0, Math.floor(((t % 0.9) / 0.6) * msg.length)) : msg;
      ctx.fillText(typed, 196, y);
    }
    // players online
    panel(ctx, 610, 26, 326, 348, 'Players online');
    SERVERS.forEach(([name, base, ph], k) => {
      const y0 = 54 + k * 104;
      ctx.fillStyle = C.moon; ctx.font = `600 13px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(name, 626, y0 + 14);
      ctx.fillStyle = '#28c840'; ctx.beginPath(); ctx.arc(618 + ctx.measureText(name).width + 20, y0 + 10, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = k === 1 ? C.accent : C.moon; ctx.font = `800 30px "Big Shoulders Display", sans-serif`; ctx.textAlign = 'right';
      ctx.fillText(players(base, ph, t), 920, y0 + 22);
      ctx.strokeStyle = k === 1 ? C.accent : C.grey; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let x = 0; x <= 290; x += 6) {
        const v = players(base, ph, t - (290 - x) / 25);
        const y = y0 + 80 - (v / (base * 1.5)) * 50;
        x ? ctx.lineTo(626 + x, y) : ctx.moveTo(626 + x, y);
      }
      ctx.stroke();
    });
  }, 8);
}
