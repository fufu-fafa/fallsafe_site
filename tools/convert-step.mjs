// Converts the STEP assembly into a compact binary + JSON manifest the site can load.
// Usage: node tools/convert-step.mjs <file.step> <outDir>
//
// Placeholder boxes listed in MODULES are swapped for real vendor models:
// each model is rotated into the assembly's axes, then moved so its bounding
// box sits centred on the placeholder box, resting on the box's bottom face.
import fs from 'node:fs';
import path from 'node:path';
import occtimportjs from 'occt-import-js';

const [, , stepPath, outDir] = process.argv;
const occt = await occtimportjs();
const readStep = (file, deflection = 0.0008) => {
  const r = occt.ReadStepFile(new Uint8Array(fs.readFileSync(file)), {
    linearUnit: 'millimeter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: deflection,
    angularDeflection: 0.3,
  });
  if (!r.success) throw new Error(`STEP import failed: ${file}`);
  return r;
};
const result = readStep(stepPath);

// Real models that replace placeholder boxes. `axes` maps the model's axes
// into the assembly (Z-up): assembly [x, y, z] = [axes[0](m), axes[1](m), axes[2](m)].
// Both vendor files are Y-up with components on +Y.
const MODULES = [
  {
    placeholder: 'XIAO',
    file: 'Seeed Studio XIAO-ESP32-C3.step',
    // USB-C (model +X) points to assembly +Y, where the placeholder leaves room for it
    axes: [(v) => v[2], (v) => v[0], (v) => v[1]],
  },
  {
    placeholder: 'GY-521',
    file: 'MPU6050 v2.step',
    // pin row (model -X edge) stays on assembly -X, over the 8-pin header
    axes: [(v) => v[0], (v) => -v[2], (v) => v[1]],
  },
];

// The "Placeholders" sub-assembly carries no product names in the STEP file,
// only solid-body names. They appear in this order inside the file.
const PLACEHOLDER_NAMES = [
  'XIAO', 'GY-521', 'Battery', 'Motor', 'Pogo', 'Q1 bent', 'Nut H3', 'Nut H4',
  'JST plug zone', 'Pogo flange', 'Pogo island', 'Pogo tails+wire',
];

// Map mesh index -> group name from the assembly tree.
const groupOf = {};
(function walk(node, group) {
  const g = node.meshes.length && !node.children.length ? group : (node.name || group);
  node.meshes.forEach((i) => (groupOf[i] = group || node.name));
  node.children.forEach((c) => walk(c, c.name || g));
})(result.root, '');

const chunks = [];
let offset = 0;
const push = (typed) => {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  chunks.push(buf);
  const start = offset;
  offset += buf.byteLength;
  return { offset: start, length: typed.length };
};

let placeholderIdx = 0;
let unnamedIdx = 0;
const parts = result.meshes.map((m, i) => {
  const group = groupOf[i] || 'Other';
  let name = m.name;
  if (!name) {
    name = group === 'Placeholders'
      ? PLACEHOLDER_NAMES[placeholderIdx++] ?? `Placeholder ${placeholderIdx}`
      : `Unnamed part ${++unnamedIdx}`;
  }
  return {
    id: i, name, group,
    color: m.color ?? null,
    faces: m.brep_faces?.length ?? 0,
    pos: new Float32Array(m.attributes.position.array),
    nrm: new Float32Array(m.attributes.normal.array),
    idx: new Uint32Array(m.index.array),
    col: null,
  };
});

const bounds = (pos) => {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < pos.length; k += 3)
    for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], pos[k + a]); max[a] = Math.max(max[a], pos[k + a]); }
  return { min, max };
};

// ---- Swap placeholders for real models ----
const stepDir = path.dirname(stepPath);
for (const mod of MODULES) {
  const target = parts.find((p) => p.name === mod.placeholder);
  const file = path.join(stepDir, mod.file);
  if (!target || !fs.existsSync(file)) { console.warn(`skip ${mod.placeholder}: ${file} not found`); continue; }
  const r = readStep(file, 0.0015);
  const P = [], N = [], C = [], I = [];
  let faces = 0;
  for (const m of r.meshes) {
    const base = P.length / 3;
    const rgb = m.color ?? [0.35, 0.35, 0.36];
    const p = m.attributes.position.array, n = m.attributes.normal.array;
    for (let k = 0; k < p.length; k += 3) {
      const v = [p[k], p[k + 1], p[k + 2]], w = [n[k], n[k + 1], n[k + 2]];
      P.push(...mod.axes.map((f) => f(v)));
      N.push(...mod.axes.map((f) => f(w)));
      C.push(...rgb);
    }
    for (const i of m.index.array) I.push(base + i);
    faces += m.brep_faces?.length ?? 0;
  }
  // Centre on the placeholder in X/Y, rest on its bottom face in Z
  const box = bounds(target.pos), mb = bounds(P);
  const shift = [0, 1].map((a) => (box.min[a] + box.max[a]) / 2 - (mb.min[a] + mb.max[a]) / 2);
  shift.push(box.min[2] - mb.min[2]);
  for (let k = 0; k < P.length; k += 3) for (let a = 0; a < 3; a++) P[k + a] += shift[a];

  Object.assign(target, {
    pos: new Float32Array(P), nrm: new Float32Array(N), col: new Float32Array(C), idx: new Uint32Array(I),
    faces, model: mod.file, color: null,
  });
  console.log(`${mod.placeholder}: replaced with ${mod.file} (${I.length / 3} triangles)`);
}

const out = parts.map(({ pos, nrm, idx, col, ...p }) => ({
  ...p,
  triangles: idx.length / 3,
  bbox: bounds(pos),
  position: push(pos),
  normal: push(nrm),
  index: push(idx),
  ...(col ? { vertexColor: push(col) } : {}),
}));

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'model.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(outDir, 'parts.json'), JSON.stringify({ source: path.basename(stepPath), units: 'mm', parts: out }, null, 1));
console.log(`Wrote ${out.length} parts, ${(offset / 1024).toFixed(0)} KiB of geometry to ${outDir}`);
