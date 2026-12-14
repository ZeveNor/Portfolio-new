// EightyCCTV in 3D: a parking lot watched by a camera. Cars arrive, the gate reads their plate,
// a detector boxes every car, and slots flip between free and taken.
import * as THREE from 'three';
import { t } from './i18n.js';

const SLOT_W = 3.6, SLOT_D = 5.2, PER_ROW = 8, LANE_Z = 0, ROW_Z = 5.6, GATE_X = -20, SPEED = 7;
const CONSONANTS = ['กข', 'ขม', 'นท', 'ฮก', 'บว', 'ศร', 'งพ', 'กท', 'ชล', 'มค'];
const CAR_COLORS = ['#f4f4f4', '#8a8a8a', '#d4d4d4', '#2e2e2e', '#c9c9c9', '#7cc4ff', '#5f5f5f'];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initParking({ canvas, overlay, freeEl, logEl }) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const octx = overlay.getContext('2d');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0e0e0e');
  scene.fog = new THREE.Fog('#0e0e0e', 45, 90);
  const camera = new THREE.PerspectiveCamera(34, 2, 0.1, 200);
  scene.add(new THREE.HemisphereLight('#ffffff', '#0e0e0e', 1.5));
  const key = new THREE.DirectionalLight('#d6ecff', 1.6);
  key.position.set(-10, 20, 12);
  scene.add(key);

  // ground, lane and painted slot lines
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, 34), new THREE.MeshLambertMaterial({ color: '#141414' }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const paint = new THREE.MeshBasicMaterial({ color: '#d9d9d9' });
  const line = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), paint);
    m.position.set(x, 0.01, z);
    scene.add(m);
  };

  const slots = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < PER_ROW; i++) {
      const x = (i - (PER_ROW - 1) / 2) * SLOT_W + 2;
      const z = side * ROW_Z;
      const tile = new THREE.Mesh(new THREE.PlaneGeometry(SLOT_W - 0.3, SLOT_D - 0.3), new THREE.MeshBasicMaterial({ color: '#d4d4d4', transparent: true, opacity: 0 }));
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(x, 0.015, z);
      scene.add(tile);
      line(0.14, SLOT_D, x - SLOT_W / 2, z);
      line(SLOT_W, 0.14, x, z + side * SLOT_D / 2); // back line
      slots.push({ x, z, side, name: `${side < 0 ? 'A' : 'B'}${i + 1}`, car: null, tile });
    }
    line(0.12, SLOT_D, slots[slots.length - 1].x + SLOT_W / 2, side * ROW_Z);
  }

  // gate: post + barrier arm
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.5), new THREE.MeshLambertMaterial({ color: '#2e2e2e' }));
  post.position.set(GATE_X, 0.7, -2.6);
  scene.add(post);
  const armPivot = new THREE.Group();
  armPivot.position.set(GATE_X, 1.25, -2.6);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 5), new THREE.MeshBasicMaterial({ color: '#7cc4ff' }));
  arm.position.z = 2.5;
  armPivot.add(arm);
  scene.add(armPivot);

  // CCTV: pole, head and a sweeping view cone
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 7), new THREE.MeshLambertMaterial({ color: '#2e2e2e' }));
  pole.position.set(GATE_X - 2, 3.5, 8);
  scene.add(pole);
  const head = new THREE.Group();
  head.position.set(GATE_X - 2, 7, 8);
  head.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.5), new THREE.MeshLambertMaterial({ color: '#f4f4f4' })));
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(9, 26, 32, 1, true),
    new THREE.MeshBasicMaterial({ color: '#7cc4ff', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }),
  );
  cone.geometry.translate(0, -13, 0);
  cone.rotation.z = Math.PI / 2;
  head.add(cone);
  head.rotation.z = -0.3; // tilt down at the lot
  scene.add(head);

  // cars
  const plate = () => `${CONSONANTS[(Math.random() * CONSONANTS.length) | 0]} ${1000 + ((Math.random() * 8999) | 0)}`;
  function makeCar() {
    const g = new THREE.Group();
    const color = CAR_COLORS[(Math.random() * CAR_COLORS.length) | 0];
    const body = new THREE.Mesh(new THREE.BoxGeometry(4, 0.8, 1.9), new THREE.MeshLambertMaterial({ color }));
    body.position.y = 0.6;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.7, 1.6), new THREE.MeshLambertMaterial({ color: '#0b0b0b' }));
    cabin.position.set(-0.2, 1.3, 0);
    g.add(body, cabin);
    scene.add(g);
    return { g, plate: plate(), conf: (0.88 + Math.random() * 0.11).toFixed(2), path: [], heading: 0, wait: 0, slot: null, leaving: false };
  }
  const cars = [];
  // start with some cars already parked
  slots.forEach((s) => {
    if (Math.random() < 0.55) {
      const c = makeCar();
      c.g.position.set(s.x, 0, s.z);
      c.heading = c.g.rotation.y = s.side < 0 ? Math.PI / 2 : -Math.PI / 2;
      s.car = c; c.slot = s;
      cars.push(c);
    }
  });

  // event log, on a simulated clock
  let clock = 8 * 60;
  const hhmm = () => `${String((clock / 60) % 24 | 0).padStart(2, '0')}:${String(clock % 60 | 0).padStart(2, '0')}`;
  function log(text) {
    const li = document.createElement('li');
    li.innerHTML = `<time>${hhmm()}</time> ${text}`;
    logEl.prepend(li);
    while (logEl.children.length > 4) logEl.lastChild.remove();
  }

  function updateSlots() {
    let free = 0;
    for (const s of slots) {
      const taken = s.car && !s.car.leaving;
      s.tile.material.opacity = taken ? 0.35 : 0;
      if (!taken) free++;
    }
    freeEl.textContent = t(`${free} of ${slots.length}`, `${free} จาก ${slots.length}`);
  }

  // one movement at a time keeps the lot readable
  let busy = false, nextEventIn = 1;
  function scheduleEvent() {
    const free = slots.filter((s) => !s.car), taken = slots.filter((s) => s.car);
    const arrive = free.length && (taken.length < 6 || Math.random() < 0.55);
    if (arrive) {
      const s = free[(Math.random() * free.length) | 0];
      const c = makeCar();
      c.g.position.set(GATE_X - 14, 0, LANE_Z);
      c.slot = s; s.car = c;
      c.path = [{ x: GATE_X, z: LANE_Z, stop: 1.2 }, { x: s.x, z: LANE_Z }, { x: s.x, z: s.z }];
      cars.push(c);
    } else if (taken.length) {
      const s = taken[(Math.random() * taken.length) | 0], c = s.car;
      c.leaving = true;
      c.path = [{ x: s.x, z: LANE_Z, reverse: true }, { x: GATE_X, z: LANE_Z, stop: 0.6 }, { x: GATE_X - 16, z: LANE_Z, gone: true }];
      log(t(`${c.plate} left ${s.name}`, `${c.plate} ออกจากช่อง ${s.name}`));
    }
    busy = true;
    updateSlots();
  }

  let gateOpen = 0, reading = null;
  function stepCars(dt) {
    reading = null;
    for (const c of [...cars]) {
      const wp = c.path[0];
      if (!wp) continue;
      if (c.wait > 0) {
        c.wait -= dt;
        reading = c;
        if (c.wait <= 0 && !c.leaving) log(t(`Read plate ${c.plate}, gate opened`, `อ่านป้าย ${c.plate} แล้ว เปิดไม้กั้น`));
        continue;
      }
      const p = c.g.position, dx = wp.x - p.x, dz = wp.z - p.z, dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        let target = Math.atan2(-dz, dx);
        if (wp.reverse) target += Math.PI;
        let diff = ((target - c.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        c.heading += diff * Math.min(1, dt * 6);
        c.g.rotation.y = c.heading;
        const step = Math.min(dist, SPEED * dt * (Math.abs(diff) > 0.6 ? 0.35 : 1));
        p.x += (dx / dist) * step;
        p.z += (dz / dist) * step;
      } else {
        c.path.shift();
        if (wp.stop) c.wait = wp.stop;
        if (wp.gone) {
          scene.remove(c.g);
          cars.splice(cars.indexOf(c), 1);
          c.slot.car = null;
          busy = false;
        } else if (!c.path.length) {
          log(t(`${c.plate} parked in ${c.slot.name}`, `${c.plate} จอดที่ช่อง ${c.slot.name}`));
          busy = false;
          updateSlots();
        }
      }
    }
    const nearGate = cars.some((c) => Math.abs(c.g.position.x - GATE_X) < 4 && c.path.length && c.wait <= 0 && Math.abs(c.g.position.z) < 1);
    gateOpen += ((nearGate ? 1 : 0) - gateOpen) * Math.min(1, dt * 5);
    armPivot.rotation.x = -gateOpen * 1.35;
  }

  // 2D detector overlay: project each car's bounding box onto the screen
  const box = new THREE.Box3(), v = new THREE.Vector3();
  function drawOverlay(w, h) {
    octx.clearRect(0, 0, w, h);
    octx.font = '600 12px "IBM Plex Sans Thai", sans-serif';
    for (const c of cars) {
      box.setFromObject(c.g);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
        const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
        x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
      }
      if (x1 < 0 || x0 > w) continue;
      const moving = c.path.length > 0;
      octx.strokeStyle = moving ? '#7cc4ff' : 'rgba(124, 196, 255, 0.9)';
      octx.lineWidth = moving ? 2 : 1.25;
      octx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      if (moving) {
        const label = c === reading ? `plate ${c.plate}` : `car ${c.conf}`;
        const tw = octx.measureText(label).width + 10;
        octx.fillStyle = '#7cc4ff';
        octx.fillRect(x0, y0 - 18, tw, 18);
        octx.fillStyle = '#0b0b0b';
        octx.fillText(label, x0 + 5, y0 - 5);
      }
    }
    // camera HUD
    octx.fillStyle = '#d4d4d4';
    octx.beginPath(); octx.arc(18, 18, 5, 0, Math.PI * 2); octx.fill();
    octx.fillStyle = '#f4f4f4';
    octx.fillText(`CAM 01  ${hhmm()}`, 30, 22);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    overlay.width = w * devicePixelRatio; overlay.height = h * devicePixelRatio;
    octx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    camera.aspect = w / h;
    camera.fov = w / h < 1.6 ? 48 : 34; // narrow screens: widen the lens to keep the whole lot in view
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  let visible = false, last = 0;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

  function render(t, dt) {
    const a = reduced ? 0.35 : 0.35 + Math.sin(t * 0.15) * 0.12;
    camera.position.set(Math.sin(a) * 27 - 3, 33, Math.cos(a) * 27);
    camera.lookAt(-2, 0, 0);
    head.rotation.y = Math.sin(t * 0.5) * 0.45 + 0.3;
    if (dt) {
      clock += dt * 4;
      nextEventIn -= dt;
      if (!busy && nextEventIn <= 0) { scheduleEvent(); nextEventIn = 1.2; }
      stepCars(dt);
    }
    renderer.render(scene, camera);
    drawOverlay(canvas.clientWidth, canvas.clientHeight);
  }

  updateSlots();
  if (reduced) { resize(); render(0, 0); return; }
  (function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (visible) render(now / 1000, dt);
  })(0);
}
