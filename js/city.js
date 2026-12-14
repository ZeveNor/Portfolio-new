// 3D skyline: one tower per day of GitHub contributions.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { t } from './i18n.js';

const USER = 'ZeveNor';
const API = (y) => `https://github-contributions-api.jogruber.de/v4/${USER}?y=${y}`;
const WEEKS = 54, DAYS = 7, GAP = 1.25;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// small or weak devices skip bloom and render at a lower resolution
const lite = innerWidth < 700 || (navigator.hardwareConcurrency || 8) <= 4;

const C_EMPTY = new THREE.Color('#262626');
const C_LOW = new THREE.Color('#d4d4d4');
const C_HIGH = new THREE.Color('#7cc4ff');

export function initCity({ canvas, tooltip, onData }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    canvas.remove();
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b0b0b');
  scene.fog = new THREE.FogExp2('#0b0b0b', 0.018);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);

  scene.add(new THREE.HemisphereLight('#ffffff', '#0b0b0b', 1.4));
  const sun = new THREE.DirectionalLight('#d6ecff', 2.2);
  sun.position.set(-30, 50, 20);
  scene.add(sun);

  // ground grid
  const grid = new THREE.GridHelper(220, 176, '#2e2e2e', '#262626');
  grid.position.y = -0.01;
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  scene.add(grid);

  // dust / stars
  const starGeo = new THREE.BufferGeometry();
  const pts = new Float32Array(1500 * 3);
  for (let i = 0; i < pts.length; i += 3) {
    pts[i] = (Math.random() - 0.5) * 200;
    pts[i + 1] = Math.random() * 60 + 2;
    pts[i + 2] = (Math.random() - 0.5) * 200;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#f4f4f4', size: 0.18, transparent: true, opacity: 0.7 }));
  scene.add(stars);

  // towers
  const count = WEEKS * DAYS;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0); // base sits on the ground
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const towers = new THREE.InstancedMesh(geo, mat, count);
  towers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(towers);

  const cur = new Float32Array(count).fill(0.05);
  const target = new Float32Array(count).fill(0.05);
  const delay = new Float32Array(count);
  const days = new Array(count).fill(null);
  const lift = new Float32Array(count); // cursor spotlight, 0..1
  const base = new Float32Array(count * 3); // each tower's own colour, before the spotlight
  const tmpCol = new THREE.Color();
  const dummy = new THREE.Object3D();
  const offX = ((WEEKS - 1) * GAP) / 2, offZ = ((DAYS - 1) * GAP) / 2;

  function writeMatrix(i) {
    const w = Math.floor(i / DAYS), d = i % DAYS;
    dummy.position.set(w * GAP - offX, 0, d * GAP - offZ);
    dummy.scale.set(1, cur[i] + lift[i] * 2.5, 1);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
  }
  function setBase(i, c) { c.toArray(base, i * 3); towers.setColorAt(i, c); }
  for (let i = 0; i < count; i++) { writeMatrix(i); setBase(i, C_EMPTY); }

  let animStart = 0, animating = false;

  function setData(year, contributions) {
    days.fill(null);
    target.fill(0.05);
    const jan1 = new Date(year, 0, 1).getDay();
    const max = Math.max(100, ...contributions.map((c) => c.count)); // shared scale so quiet years look quiet
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) setBase(i, C_EMPTY);
    for (const c of contributions) {
      const [y, m, dd] = c.date.split('-').map(Number);
      const date = new Date(y, m - 1, dd);
      const doy = Math.round((date - new Date(year, 0, 1)) / 864e5);
      const i = Math.floor((doy + jan1) / 7) * DAYS + date.getDay();
      if (i < 0 || i >= count) continue;
      days[i] = { date, count: c.count };
      if (c.count > 0) {
        const t = Math.log1p(c.count) / Math.log1p(max);
        target[i] = 0.4 + t * 14;
        col.copy(C_LOW).lerp(C_HIGH, t).multiplyScalar(0.5 + t * 1.6);
        setBase(i, col);
      }
    }
    towers.instanceColor.needsUpdate = true;
    for (let i = 0; i < count; i++) delay[i] = Math.floor(i / DAYS) * 18 + (i % DAYS) * 10;
    if (reduced) {
      cur.set(target);
      for (let i = 0; i < count; i++) writeMatrix(i);
      towers.instanceMatrix.needsUpdate = true;
    } else {
      cur.fill(0.05);
      animStart = performance.now();
      animating = true;
    }
  }

  async function load(year) {
    try {
      const res = await fetch(API(year));
      if (!res.ok) throw new Error(res.status);
      const json = await res.json();
      setData(year, json.contributions);
      onData?.({ year, contributions: json.contributions, total: json.total[year] ?? 0 });
    } catch {
      setData(year, []);
      onData?.({ year, error: true });
    }
  }

  // post-processing glow (desktop only)
  let composer = null;
  if (!lite) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.9, 0.55, 0.62));
    composer.addPass(new OutputPass());
  }

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w < 700 ? 62 : 42;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  // pointer: parallax + hover tooltip
  const pointer = new THREE.Vector2(), ndc = new THREE.Vector2(-9, -9);
  const ray = new THREE.Raycaster();
  let hovered = -1, pointerX = 0, pointerY = 0;
  addEventListener('pointermove', (e) => {
    pointer.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5);
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    pointerX = e.clientX; pointerY = e.clientY;
  });
  document.addEventListener('pointerleave', () => ndc.set(-9, -9));

  const fmtFor = (l) => new Intl.DateTimeFormat(l === 'th' ? 'th-TH' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmts = { en: fmtFor('en'), th: fmtFor('th') };
  function updateHover() {
    // only over the hero, where the city is in focus
    if ((!exploring && scrollY > innerHeight * 0.5) || ndc.x < -2 || document.elementFromPoint(pointerX, pointerY)?.closest('a,button,.hero-copy,.portrait,.city-bar,.explore-ui')) {
      hovered = -1; tooltip.hidden = true; return;
    }
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(towers)[0];
    const i = hit ? hit.instanceId : -1;
    if (i !== hovered) hovered = i;
    const d = i >= 0 ? days[i] : null;
    if (!d) { tooltip.hidden = true; return; }
    tooltip.hidden = false;
    tooltip.textContent = t(`${d.count === 0 ? 'No' : d.count} contribution${d.count === 1 ? '' : 's'} on ${fmts.en.format(d.date)}`, `${fmts.th.format(d.date)}: ${d.count} contributions`);
    const tx = Math.min(pointerX + 14, innerWidth - tooltip.offsetWidth - 8);
    tooltip.style.transform = `translate(${tx}px, ${pointerY + 14}px)`;
  }

  // explore mode: free orbit / zoom / pan with the mouse or touch
  const controls = new OrbitControls(camera, canvas);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.minDistance = 8;
  controls.maxDistance = 150;
  controls.maxPolarAngle = Math.PI * 0.47;
  let exploring = false, blendFrom = null, blendStart = 0;
  function setExplore(on) {
    exploring = on;
    controls.enabled = on;
    if (on) { controls.target.set(0, 2, 0); controls.update(); }
    else { blendFrom = camera.position.clone(); blendStart = performance.now(); }
  }

  // spotlight: towers near the one under the cursor rise and glow
  function updateLift(dt) {
    const hw = Math.floor(hovered / DAYS), hd = hovered % DAYS;
    let changed = false;
    for (let i = 0; i < count; i++) {
      let goal = 0;
      if (hovered >= 0) {
        const dist = Math.hypot(Math.floor(i / DAYS) - hw, (i % DAYS) - hd);
        goal = Math.max(0, 1 - dist / 3.5) ** 2;
      }
      const next = lift[i] + (goal - lift[i]) * Math.min(1, dt * 10);
      if (Math.abs(next - lift[i]) > 1e-3 || (goal === 0 && lift[i] !== 0 && next < 1e-3)) {
        lift[i] = next < 1e-3 && goal === 0 ? 0 : next;
        writeMatrix(i);
        tmpCol.fromArray(base, i * 3).multiplyScalar(1 + lift[i] * 1.4);
        towers.setColorAt(i, tmpCol);
        changed = true;
      }
    }
    if (changed) { towers.instanceMatrix.needsUpdate = true; towers.instanceColor.needsUpdate = true; }
  }

  // camera: slow orbit at street level, rises to a top-down view as you scroll
  const look = new THREE.Vector3(), want = new THREE.Vector3();
  let last = 0;
  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible) return;
    const t = now / 1000, dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (exploring) {
      controls.update();
    } else {
      const s = Math.min(1, scrollY / innerHeight); // 0 = hero, 1 = scrolled past
      const narrow = innerWidth < 700;
      const angle = (reduced ? 0.6 : 0.6 + t * 0.04) + pointer.x * 0.25;
      const radius = THREE.MathUtils.lerp(narrow ? 62 : 46, 70, s);
      const height = THREE.MathUtils.lerp(14, 85, s) - pointer.y * 6;
      want.set(Math.sin(angle) * radius, height, Math.cos(angle) * radius);
      if (blendFrom) { // glide back from wherever explore mode left the camera
        const k = Math.min(1, (now - blendStart) / 1200);
        camera.position.lerpVectors(blendFrom, want, 1 - Math.pow(1 - k, 3));
        if (k === 1) blendFrom = null;
      } else camera.position.copy(want);
      look.set(0, THREE.MathUtils.lerp(3, 0, s), 0);
      camera.lookAt(look);
    }
    stars.rotation.y = t * 0.01;

    if (animating) {
      const el = now - animStart;
      let done = true;
      for (let i = 0; i < count; i++) {
        const k = Math.min(1, Math.max(0, (el - delay[i]) / 700));
        const e = 1 - Math.pow(1 - k, 3);
        cur[i] = 0.05 + (target[i] - 0.05) * e;
        if (k < 1) done = false;
        writeMatrix(i);
      }
      towers.instanceMatrix.needsUpdate = true;
      animating = !done;
    }
    updateHover();
    if (!reduced) updateLift(dt);
    composer ? composer.render() : renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  return { load, setExplore };
}
