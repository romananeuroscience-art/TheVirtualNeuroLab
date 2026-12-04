// Brain Anatomy space: one 3D viewer, four organisms. Data: brains/human (atlas meshes), library/points (fly),
// worm/worm.json (worm). Words: brains/content.js.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadLabels, buildAll } from './mesher.js';

const B = window.BRAINS, $ = id => document.getElementById(id);
const hero = $('hero'), css = n => getComputedStyle(hero).getPropertyValue(n).trim();
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- renderer ---------- */
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); camera.add(sun); sun.position.set(0.4, 0.6, 1); scene.add(camera);
let root = new THREE.Group(); scene.add(root);
let pickables = [], state = { org: 'human', sel: null, mode: 'explore', quiz: null, seeThrough: false, leftOnly: false, spin: !reduce };

function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);
function loop() {
  requestAnimationFrame(loop);
  if (state.spin && !dragging) root.rotation.y += 0.0025;
  controls.update(); renderer.render(scene, camera);
}
let dragging = false;
controls.addEventListener('start', () => { dragging = true; state.spin = false; $('spin').setAttribute('aria-pressed', 'false'); });
controls.addEventListener('end', () => { dragging = false; });

/* ---------- loaders ---------- */
const cache = {};
async function loadHuman() {
  if (cache.human) return cache.human;
  const [meta, V] = await Promise.all([fetch('human/labels.json').then(r => r.json()), loadLabels('human/labels-2mm.b64')]);
  await new Promise(r => setTimeout(r, 30));          // let the "Loading" message paint before the meshing work
  const P = B.human.parts, g = new THREE.Group();
  for (const r of buildAll(V, meta)) {
    const n = r.positions.length / 3, pos = new Float32Array(r.positions.length);
    for (let i = 0; i < n; i++) { pos[3 * i] = r.positions[3 * i]; pos[3 * i + 1] = r.positions[3 * i + 2]; pos[3 * i + 2] = -r.positions[3 * i + 1]; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(r.indices, 1));
    geo.computeVertexNormals();
    const base = new THREE.Color(P[r.part].color);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: base, roughness: 0.62, metalness: 0.02, transparent: true, opacity: 1 }));
    m.userData = { part: r.part, area: r.kind === 'cortex' ? r.name : null, hemi: r.hemi, cortex: r.kind === 'cortex', base };
    g.add(m);
  }
  g.position.set(0, -12, -17);                     // centre the MNI brain on the origin
  return (cache.human = { group: g, size: 170, cam: [-370, 45, 45] });
}
async function loadFly() {
  if (cache.fly) return cache.fly;
  const fams = await fetch('../library/data.json').then(r => r.json());
  const famOf = {}; for (const f of fams) if (f.level === 'family') for (const m of f.members || []) famOf[m] = f.name;
  const parts = B.fly.parts, want = [];
  for (const [id] of Object.entries(parts)) {
    const fam = fams.find(f => f.level === 'family' && f.name === id);
    for (const r of fam ? fam.members : [id]) { const e = fams.find(f => f.name === r); if (!e || e.has3d !== false) want.push([id, r]); }
  }
  const g = new THREE.Group();
  await Promise.all(want.map(async ([part, r]) => {
    const res = await fetch(`../library/points/${r}.bin`); if (!res.ok) return;
    const a = new Float32Array(await res.arrayBuffer()); const n = a.length / 3, keep = Math.min(n, 2500), step = n / keep;
    const pos = new Float32Array(keep * 3);
    for (let i = 0; i < keep; i++) { const j = Math.floor(i * step); pos[3 * i] = a[3 * j] * 100; pos[3 * i + 1] = -a[3 * j + 1] * 100; pos[3 * i + 2] = -a[3 * j + 2] * 100; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const base = new THREE.Color(parts[part].color);
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: base, size: 1.1, sizeAttenuation: true, transparent: true, opacity: 0.9 }));
    pts.userData = { part, base, region: r };
    g.add(pts);
  }));
  return (cache.fly = { group: g, size: 230, points: true, cam: [0, 20, 300] });
}
async function loadWorm() {
  if (cache.worm) return cache.worm;
  const w = await fetch('../worm/worm.json').then(r => r.json());
  const g = new THREE.Group(), sph = new THREE.SphereGeometry(3.2, 10, 8);
  const partOf = y => (y < -200 ? 'head' : y > 330 ? 'tail' : 'body');
  for (const part of ['head', 'body', 'tail']) {
    const cells = w.cells.filter(c => partOf(c.s[1]) === part);
    const mesh = new THREE.InstancedMesh(sph, new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true, opacity: 1 }), cells.length);
    const M = new THREE.Matrix4(), col = new THREE.Color();
    cells.forEach((c, i) => {
      M.makeTranslation(c.s[1] * 0.5, c.s[2] * 0.5, c.s[0] * 0.5); mesh.setMatrixAt(i, M);
      col.set(B.worm.types[c.c] || B.worm.types.other); mesh.setColorAt(i, col);
    });
    mesh.userData = { part, base: new THREE.Color(B.worm.parts[part].color), cells };
    g.add(mesh);
  }
  g.position.x = -25;                              // head at the left, tail at the right
  return (cache.worm = { group: g, size: 420, instanced: true, cam: [0, 60, 600] });
}

/* ---------- show an organism ---------- */
async function show(org) {
  state.org = org; state.sel = null; state.quiz = null; setMode('explore', true);
  document.querySelectorAll('#orgs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.org === org)));
  const O = B[org];
  $('orgName').textContent = O.name; $('orgLatin').textContent = O.latin; $('orgNeurons').textContent = O.neurons;
  $('orgNeurons').title = O.neuronsSrc; $('orgIntro').textContent = O.intro || '';
  $('orgRes').textContent = O.resolution || ''; $('orgRes').hidden = !O.resolution;
  $('orgStat').innerHTML = O.stat ? `${O.stat} <span class="src">(${O.statSrc})</span>` : ''; $('orgStat').hidden = !O.stat;
  $('humanOpts').hidden = org !== 'human';
  $('sources').innerHTML = (O.sources || [O.neuronsSrc]).map(s => `<li>${s}</li>`).join('');
  scene.remove(root); root = new THREE.Group(); scene.add(root); pickables = [];
  if (O.coming) {
    $('coming').hidden = false; $('coming').innerHTML = `<b>${O.name} brain: coming soon.</b> ${O.coming}`;
    $('parts').innerHTML = ''; $('card').hidden = true; $('modes').hidden = true; $('loading').hidden = true; return;
  }
  $('coming').hidden = true; $('modes').hidden = false; $('loading').hidden = false;
  const d = await (org === 'human' ? loadHuman() : org === 'fly' ? loadFly() : loadWorm());
  if (state.org !== org) return;
  $('loading').hidden = true;
  root.add(d.group); pickables = d.group.children.filter(c => !c.userData.decor);
  const k = Math.max(1, 1.15 / camera.aspect);   // narrow screens: step back so the whole brain fits
  camera.position.set(d.cam[0] * k, d.cam[1] * k, d.cam[2] * k);
  controls.target.set(0, 0, 0); root.rotation.set(0, 0, 0); controls.update();
  $('parts').innerHTML = Object.entries(O.parts).map(([k, p]) =>
    `<button type="button" data-part="${k}"><i style="background:${p.color}"></i>${p.name}</button>`).join('');
  if (org === 'worm') $('parts').insertAdjacentHTML('beforeend', `<p class="legend">Ball colour = neuron type: ${Object.entries(B.worm.types).map(([t, c]) =>
    `<span><i style="background:${c}"></i>${t === 'inter' ? 'interneuron' : t}</span>`).join(' ')}</p>`);
  applyLook(); select(null);
}

/* ---------- highlight / select ---------- */
function applyLook() {
  const sel = state.sel, hi = sel && sel.part;
  for (const o of pickables) {
    const u = o.userData, on = !hi || u.part === hi, isArea = sel && sel.area && u.area === sel.area;
    const mat = o.material;
    if (state.org === 'worm') { mat.opacity = on ? 1 : 0.12; mat.emissive = new THREE.Color(isArea || (hi && on) ? 0x222222 : 0x000000); }
    else if (state.org === 'fly') { mat.opacity = on ? 0.95 : 0.06; mat.size = hi && on ? 1.5 : 1.1; }
    else {
      const hiddenHalf = state.leftOnly && u.hemi === 'R';
      o.visible = !hiddenHalf;
      let op = 1;
      if (state.seeThrough && u.cortex) op = 0.13;
      if (hi && !on) op = Math.min(op, u.cortex ? 0.1 : 0.18);
      mat.opacity = op; mat.depthWrite = op > 0.5;
      mat.color.copy(u.base);
      if (isArea) mat.color.lerp(new THREE.Color(0xffffff), 0.55);
      mat.emissive = new THREE.Color(hi && on ? 0x1a1a1a : 0x000000);
    }
    mat.needsUpdate = true;
  }
  document.querySelectorAll('#parts button').forEach(b => b.setAttribute('aria-pressed', String(!!hi && b.dataset.part === hi)));
}
function select(sel) {
  state.sel = sel; applyLook();
  const O = B[state.org], card = $('card');
  if (!sel) { card.hidden = false; card.innerHTML = `<p class="hint">Click any part of the brain, or pick one from the list, to learn what it does.${state.org === 'human' ? ' Drag to turn the brain; scroll or pinch to zoom.' : ' Drag to turn it; scroll or pinch to zoom.'}</p>`; return; }
  const p = O.parts[sel.part];
  const area = sel.area ? `<div class="area"><b>${sel.area}${sel.hemi ? ` (${sel.hemi === 'L' ? 'left' : 'right'} side)` : ''}</b>${O.areas && O.areas[sel.area] ? `<br>${O.areas[sel.area]}` : `<br><span class="muted">Part of the ${p.name.toLowerCase()}.</span>`}</div>` : '';
  const same = (p.same || []).map(([o, part, label]) => `<button type="button" class="jump" data-org="${o}" data-part="${part}">${label} →</button>`).join('');
  const link = p.link ? `<a class="jump" href="${p.link[0]}">${p.link[1]} →</a>` : '';
  card.hidden = false;
  card.innerHTML = `<h3><i style="background:${p.color}"></i>${p.name}</h3>${area}<p>${p.job}</p>
    ${p.damage ? `<p class="damage"><b>Real case:</b> ${p.damage}</p>` : ''}${p.bridge ? `<p class="bridge"><b>Compared with us:</b> ${p.bridge}</p>` : ''}
    <div class="tags">${(p.tags || []).map(t => `<span class="tag${t.startsWith('Beyond') ? ' beyond' : ''}">${t}</span>`).join('')}</div>
    ${same || link ? `<div class="jumps">${same}${link}</div>` : ''}`;
}
$('parts').addEventListener('click', e => { const b = e.target.closest('button[data-part]'); if (!b) return; pickPart(b.dataset.part, null, null); });
$('card').addEventListener('click', async e => { const b = e.target.closest('button.jump'); if (!b) return; await show(b.dataset.org); pickPart(b.dataset.part, null, null); });

/* ---------- clicking in 3D ---------- */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera); ray.params.Points.threshold = 1.6;
  const vis = pickables.filter(o => o.visible && (o.material.opacity > 0.3 || state.org !== 'human'));
  const hit = ray.intersectObjects(vis, false).find(h => state.org !== 'fly' || h.object.material.opacity > 0.3 || !state.sel);
  if (!hit) return;
  const u = hit.object.userData;
  pickPart(u.part, u.area || null, u.hemi || null);
});
function pickPart(part, area, hemi) {
  if (state.mode === 'quiz' && state.quiz) return answer(part, area);
  select({ part, area, hemi });
}

/* ---------- human options ---------- */
$('seeThrough').addEventListener('change', e => { state.seeThrough = e.target.checked; applyLook(); });
$('leftOnly').addEventListener('change', e => { state.leftOnly = e.target.checked; applyLook(); });
$('spin').addEventListener('click', () => { state.spin = !state.spin; $('spin').setAttribute('aria-pressed', String(state.spin)); });
$('resetView').addEventListener('click', () => show(state.org));

/* ---------- find-it quiz ---------- */
function setMode(m, silent) {
  state.mode = m;
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('quizBox').hidden = m !== 'quiz';
  if (m === 'quiz' && !silent) { state.score = { right: 0, asked: 0 }; nextQ(); }
  if (m === 'explore') { state.quiz = null; }
}
$('modes').addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (b) setMode(b.dataset.mode); });
function nextQ() {
  const O = B[state.org], pool = O.find.filter(x => x !== (state.quiz && state.quiz.key));
  const key = pool[Math.floor(Math.random() * pool.length)];
  const isArea = key.startsWith('area:'), name = isArea ? key.slice(5) : O.parts[key].name;
  const label = isArea ? (O.quizNames && O.quizNames[name]) || name : name;
  state.quiz = { key, isArea, name, tries: 0 }; state.score.asked++;
  select(null);
  $('quizQ').innerHTML = `Find the <b>${label}</b>${isArea && label !== name ? ` <span class="muted">(${name})</span>` : ''}. Click it on the brain.`;
  $('quizFb').textContent = '';
}
function nextBtn(msg) {
  $('quizFb').innerHTML = `${msg} <span class="muted">Score: ${state.score.right} right first time, out of ${state.score.asked}.</span> <button type="button" class="jump" id="nextQ">Next →</button>`;
  $('nextQ').addEventListener('click', nextQ);
}
function answer(part, area) {
  const q = state.quiz, O = B[state.org];
  if (q.over) return select({ part, area, hemi: null });
  const ok = q.isArea ? area === q.name : part === q.key;
  q.tries++;
  if (ok) { if (q.tries === 1) state.score.right++; q.over = true; select({ part, area, hemi: null }); return nextBtn('<b>Yes!</b>'); }
  const got = area && q.isArea ? area : O.parts[part].name;
  if (q.tries < 2) { $('quizFb').innerHTML = `Not quite: that's the <b>${got}</b>. Try again.`; return; }
  q.over = true;
  select(q.isArea ? { part: partForArea(q.name), area: q.name } : { part: q.key });
  nextBtn(`Not quite: that's the <b>${got}</b>. Here's where it is.`);
}
function partForArea(name) { const o = pickables.find(p => p.userData.area === name); return o ? o.userData.part : null; }

/* ---------- compare table ---------- */
$('compare').innerHTML = `<thead><tr><th>Job</th><th>Human</th><th>Rat</th><th>Fly</th><th>Worm</th></tr></thead><tbody>${B.compare.map(r =>
  `<tr><th>${r.job}</th><td>${r.human}</td><td>${r.rat}</td><td>${r.fly}</td><td>${r.worm}</td></tr>`).join('')}</tbody>`;

$('orgs').addEventListener('click', e => { const b = e.target.closest('button[data-org]'); if (b) show(b.dataset.org); });
resize(); loop(); show(new URLSearchParams(location.search).get('org') || 'human');
