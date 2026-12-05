import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// =====================================================================
// Story content. Each step highlights one part (or a set of identical
// parts) from parts.json, matched by STEP name.
// =====================================================================
const CHAPTERS = [
  {
    id: 'enclosure', title: 'The enclosure', intro: 'A two-piece printed shell that keeps the electronics sealed against the wrist.',
    steps: [
      { names: ['Case Lid'], title: 'Case lid', body: 'The top cover closes the enclosure and sits flush on the base. Four corner bosses take the screws that hold the shell together.' },
      { names: ['Case Base'], title: 'Case base', body: 'The main shell. It cradles the PCB, battery and modules, and carries the strap lugs on each side.' },
      { names: ['Button Boot'], title: 'Button boot', body: 'A flexible cover over the side push button, so the button can be pressed through the case while staying protected.' },
    ],
  },
  {
    id: 'modules', title: 'The modules', intro: 'The four parts that do the real work: think, sense, power and buzz.',
    steps: [
      { names: ['XIAO'], title: 'XIAO ESP32-C3', body: 'The Seeed Studio XIAO ESP32-C3, a thumb-sized board with Wi-Fi and Bluetooth LE. It is the brain of the bracelet: it reads the sensor, decides when a fall happened and drives the alerts. Its USB-C port sits at the end of the board.' },
      { names: ['GY-521'], title: 'MPU-6050 motion sensor', body: 'A GY-521 breakout carrying the MPU-6050 6-axis accelerometer and gyroscope. Sudden impacts and changes in orientation are what give away a fall.' },
      { names: ['Battery'], title: 'Battery', body: 'The Li-Po cell, the largest single volume in the case. It sits under the board and plugs in through a JST connector.' },
      { names: ['Motor'], title: 'Vibration motor', body: 'A 10 mm coin vibration motor for haptic feedback on the wrist.' },
    ],
  },
  {
    id: 'electronics', title: 'The main board', intro: 'A custom 45 × 30 mm PCB designed in KiCad ties every module together.',
    steps: [
      { names: ['fall-bracelet_PCB'], title: 'Printed circuit board', body: 'The fall-bracelet PCB, 45 × 30 mm and 1.5 mm thick. The XIAO and the motion sensor plug into pin headers on top; the supporting resistors, capacitors and diodes sit around them.' },
      { names: ['SW_SPST_EVQP7A'], title: 'Push button', body: 'A side-actuated tactile switch that lines up with the button boot on the case wall.' },
      { names: ['JST_S2B_PH_K'], title: 'Battery connector', body: 'A JST PH 2-pin connector. The battery plugs in here, so it can be swapped without soldering.' },
    ],
  },
  {
    id: 'charging', title: 'Charging', intro: 'Pogo pins let the bracelet charge on a dock without opening the case.',
    steps: [
      { names: ['Pogo', 'Pogo flange', 'Pogo island', 'Pogo tails+wire'], title: 'Pogo-pin charging contacts', body: 'Spring-loaded pogo contacts poke through the case wall. A flange locates the block against the wall, a raised island seats the pins at the right height, and space behind them is kept free for the pin tails and wiring.' },
    ],
  },
];

const PALETTE = {
  'Case Base': 0xe3e7ec, 'Case Lid': 0xbcc6d2, 'Button Boot': 0xff7a45,
  'fall-bracelet_PCB': 0x1f6b45,
  XIAO: 0x4f8cff, 'GY-521': 0x7b5cff, Battery: 0xf2c14e, Motor: 0xc0c7cf,
  Pogo: 0xd4a73a, 'Pogo flange': 0xd4a73a, 'Pogo island': 0xe0b95a, 'Pogo tails+wire': 0xc28d2a,
  'Q1 bent': 0x3a3f47, 'Nut H3': 0x9aa3ad, 'Nut H4': 0x9aa3ad, 'JST plug zone': 0xe8e8e8,
};
const colorFor = (p) => {
  if (PALETTE[p.name] != null) return PALETTE[p.name];
  if (p.name.startsWith('PinHeader')) return 0x2b2b2b;
  if (p.name.startsWith('R_') || p.name.startsWith('C_')) return 0x8a6a4a;
  if (p.color) return new THREE.Color(...p.color).getHex();
  return 0x6a707a;
};
const fmt = (v) => v.toFixed(1).replace(/\.0$/, '');
const dims = (s) => `${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)} mm`;

// =====================================================================
// Three.js scene
// =====================================================================
const viewerEl = document.getElementById('viewer');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
viewerEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0f14);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 5000);

const grid = new THREE.GridHelper(400, 80, 0x1e252f, 0x151a21);
scene.add(grid);

const root = new THREE.Group();
root.rotation.x = -Math.PI / 2; // STEP is Z-up
scene.add(root);

const [manifest, bin] = await Promise.all([
  fetch('assets/parts.json').then((r) => r.json()),
  fetch('assets/model.bin').then((r) => r.arrayBuffer()),
]);
document.getElementById('src').textContent = manifest.source;

const parts = manifest.parts.map((p) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, p.position.offset, p.position.length), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, p.normal.offset, p.normal.length), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin, p.index.offset, p.index.length), 1));
  // Vendor models carry their own per-face colours
  if (p.vertexColor) {
    const c = new Float32Array(bin, p.vertexColor.offset, p.vertexColor.length).slice();
    const tmp = new THREE.Color();
    for (let k = 0; k < c.length; k += 3) {
      tmp.setRGB(c[k], c[k + 1], c[k + 2], THREE.SRGBColorSpace); // STEP colours are sRGB
      c[k] = tmp.r; c[k + 1] = tmp.g; c[k + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  g.computeBoundingBox();
  const mat = new THREE.MeshStandardMaterial({
    color: p.vertexColor ? 0xffffff : colorFor(p),
    vertexColors: !!p.vertexColor,
    metalness: /Nut|Motor|Pogo/.test(p.name) ? 0.6 : p.vertexColor ? 0.25 : 0.05,
    roughness: 0.5,
    side: THREE.DoubleSide,
    transparent: true,
  });
  const mesh = new THREE.Mesh(g, mat);
  root.add(mesh);
  const min = new THREE.Vector3(...p.bbox.min), max = new THREE.Vector3(...p.bbox.max);
  return { ...p, mesh, center: min.clone().add(max).multiplyScalar(0.5), size: max.clone().sub(min), opacity: 1 };
});

const asmBox = new THREE.Box3();
parts.forEach((p) => asmBox.union(new THREE.Box3(new THREE.Vector3(...p.bbox.min), new THREE.Vector3(...p.bbox.max))));
const asmCenter = asmBox.getCenter(new THREE.Vector3());
const asmSize = asmBox.getSize(new THREE.Vector3());
root.position.set(-asmCenter.x, -asmBox.min.z + 0.01, asmCenter.y);

// Exploded offsets (in STEP space, Z up)
const GROUP_LIFT = { 'Case Lid': 45, 'Case Base': -30, PCB: 0, Placeholders: 15 };
function applyExplode(t) {
  for (const p of parts) {
    const dir = p.center.clone().sub(asmCenter);
    dir.z = 0;
    const o = dir.multiplyScalar(0.6 * t);
    o.z = (GROUP_LIFT[p.group] ?? 0) * t + (p.group === 'Placeholders' ? (p.center.z - asmCenter.z) * 1.5 * t : 0);
    if (p.group === 'PCB' && p.name !== 'fall-bracelet_PCB') o.z += 8 * t;
    p.mesh.position.copy(o);
  }
}

// =====================================================================
// Build the story DOM from CHAPTERS
// =====================================================================
const byName = (n) => parts.filter((p) => p.name === n);
const storyEl = document.getElementById('story');
const steps = []; // { el, state }
let stepNo = 0;
const totalSteps = CHAPTERS.reduce((s, c) => s + c.steps.length, 0);

CHAPTERS.forEach((ch, ci) => {
  const chEl = document.createElement('section');
  chEl.className = 'chapter';
  chEl.id = ch.id;
  chEl.innerHTML = `<div class="panel"><p class="eyebrow">Chapter ${ci + 1}</p><h2>${ch.title}</h2><p class="lead">${ch.intro}</p></div>`;
  storyEl.appendChild(chEl);
  // Chapter intro: show the whole chapter's parts in context
  const chParts = ch.steps.flatMap((s) => s.names.flatMap(byName));
  steps.push({ el: chEl, state: { focus: chParts, explode: ci === 0 ? 0 : 0.55, ghost: 0.1 }, nav: ch.id });

  for (const s of ch.steps) {
    const ps = s.names.flatMap(byName);
    if (!ps.length) continue;
    stepNo++;
    const el = document.createElement('section');
    el.className = 'step';
    const ub = new THREE.Box3();
    ps.forEach((p) => ub.union(new THREE.Box3(new THREE.Vector3(...p.bbox.min), new THREE.Vector3(...p.bbox.max))));
    const size = ub.getSize(new THREE.Vector3());
    const same = ps.every((p) => p.name === ps[0].name);
    const faces = ps.reduce((n, p) => n + p.faces, 0);
    el.innerHTML = `<div class="card">
      <div class="count">${String(stepNo).padStart(2, '0')} / ${totalSteps} · ${ch.title}</div>
      <h2>${s.title}</h2>
      <p>${s.body}</p>
      <div class="chips">
        ${ps.length > 1 && same ? `<span class="chip accent">× ${ps.length}</span>` : ''}
        ${!same ? `<span class="chip">${ps.length} pieces</span>` : ''}
        <span class="chip">${dims(size)}</span>
        <span class="chip">${faces} faces</span>
        <span class="chip"><code>${s.names.join(', ')}</code></span>
        ${ps[0].model ? `<span class="chip accent">Vendor model: ${ps[0].model.replace(/\.step$/i, '')}</span>` : ''}
      </div></div>`;
    storyEl.appendChild(el);
    steps.push({ el, state: { focus: ps, explode: ci === 0 ? 0.35 : 0.55, ghost: 0.035, close: true }, nav: ch.id, title: s.title, chapter: ch.title, size: dims(size).replace(' mm', '') });
  }
});
steps.unshift({ el: document.querySelector('.hero'), state: { focus: null, explode: 0, hero: true } });
steps.push({ el: document.querySelector('.overview'), state: { focus: null, explode: 1 } });

// Hero stats + parts table
document.getElementById('hero-stats').innerHTML = [
  [CHAPTERS.reduce((n, c) => n + c.steps.length, 0), 'key parts'], [`${fmt(asmSize.x)} × ${fmt(asmSize.y)}`, 'mm footprint'], [`${fmt(asmSize.z)} mm`, 'tall'],
].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');

// Parts table: one row per showcased part, in story order
const featured = steps.filter((s) => s.state.close);
document.getElementById('parts-table').innerHTML = `<thead><tr><th>Part</th><th>Section</th><th>Size (mm)</th><th>Source</th></tr></thead><tbody>${
  featured.map((s, i) => {
    const p = s.state.focus[0];
    return `<tr data-i="${i}"><td><span class="sw" style="background:#${new THREE.Color(colorFor(p)).getHexString()}"></span>${s.title}</td><td>${s.chapter}</td><td class="num">${s.size}</td><td>${p.model ? p.model.replace(/\.step$/i, '') : '<span class="muted">Case model</span>'}</td></tr>`;
  }).join('')
}</tbody>`;
document.querySelectorAll('#parts-table tbody tr').forEach((tr) =>
  tr.addEventListener('click', () => featured[+tr.dataset.i].el.scrollIntoView({ behavior: 'smooth' })));

// =====================================================================
// Scroll -> active step
// =====================================================================
let active = steps[0];
const navLinks = [...document.querySelectorAll('.nav nav a')];
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const s = steps.find((x) => x.el === e.target);
    if (!s || s === active) continue;
    active.el.classList.remove('active');
    active = s;
    s.el.classList.add('active');
    navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${s.nav}`));
  }
}, { rootMargin: '-45% 0px -45% 0px' });
steps.forEach((s) => io.observe(s.el));

const bar = document.getElementById('progress-bar');
addEventListener('scroll', () => {
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.style.width = `${(scrollY / max) * 100}%`;
}, { passive: true });

// =====================================================================
// Animation: ease camera, explode and opacities toward the active step
// =====================================================================
let explode = 0;
const camTarget = new THREE.Vector3(0, asmSize.z / 2, 0);
const camPos = new THREE.Vector3(90, 80, 110);
camera.position.copy(camPos);
const tmpBox = new THREE.Box3();
const clock = new THREE.Clock();
let narrow = false;

function resize() {
  const w = innerWidth, h = innerHeight;
  narrow = w < 820;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  // Shift the rendered model away from the text column
  if (narrow) camera.setViewOffset(w, h, 0, h * 0.2, w, h);
  else camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  const k = 1 - Math.pow(0.02, dt); // frame-rate independent easing
  const st = active.state;

  explode += (st.explode - explode) * k;
  applyExplode(explode);
  root.updateMatrixWorld(true);

  // Opacity / highlight
  const focusSet = st.focus ? new Set(st.focus) : null;
  for (const p of parts) {
    const on = !focusSet || focusSet.has(p);
    const goal = on ? 1 : st.ghost;
    p.opacity += (goal - p.opacity) * k;
    const m = p.mesh.material;
    m.opacity = p.opacity;
    m.depthWrite = p.opacity > 0.95;
    p.mesh.visible = p.opacity > 0.02;
    // Orange glow marks the focused part, but would tint the vendor models' real colours
    m.emissive.setHex(focusSet && on && st.close && !p.vertexColor ? 0x2a1006 : 0x000000);
    m.emissiveIntensity = 0.6 + 0.4 * Math.sin(t * 3);
  }

  // Camera goal
  let goalTarget, dist;
  const dir = new THREE.Vector3();
  if (st.focus && st.focus.length) {
    tmpBox.makeEmpty();
    st.focus.forEach((p) => tmpBox.union(p.mesh.geometry.boundingBox.clone().applyMatrix4(p.mesh.matrixWorld)));
    goalTarget = tmpBox.getCenter(new THREE.Vector3());
    const r = tmpBox.getSize(new THREE.Vector3()).length() / 2;
    dist = Math.max(r * (st.close ? 5 : 3.6), st.close ? 40 : 110);
    const a = 0.75 + Math.sin(t * 0.25) * 0.25;
    dir.set(Math.sin(a), 0.85, Math.cos(a)).normalize();
  } else {
    goalTarget = new THREE.Vector3(0, st.explode ? asmSize.z * 1.2 : asmSize.z / 2, 0);
    dist = st.explode ? 280 : 230;
    const a = st.hero ? t * 0.15 : 0.8 + Math.sin(t * 0.2) * 0.3;
    dir.set(Math.sin(a), st.hero ? 0.6 : 0.75, Math.cos(a)).normalize();
  }
  if (narrow) dist *= 1.35;
  camTarget.lerp(goalTarget, k);
  camPos.lerp(goalTarget.clone().add(dir.multiplyScalar(dist)), k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  renderer.render(scene, camera);
});

document.getElementById('loading').classList.add('done');
