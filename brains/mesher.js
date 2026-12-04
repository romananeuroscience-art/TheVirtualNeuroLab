// Turns the 2 mm human atlas label grid (brains/human/labels-2mm.b64) into smooth 3D surfaces in the browser:
// gzip -> labels -> per-region blurred mask -> surface nets at 0.5 -> light smoothing.
// Output coordinates are MNI millimetres (x right, y front, z up).

export async function loadLabels(b64url) {
  const txt = (await (await fetch(b64url)).text()).trim();
  const bin = Uint8Array.from(atob(txt), c => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// mask(i,j,k) -> 0/1 for one region, within a padded bounding box; returns {positions, indices}
export function regionSurface(V, shape, test, bbox, origin, step) {
  const pad = 3;
  const [x0, y0, z0] = bbox[0].map(v => v - pad), [x1, y1, z1] = bbox[1].map(v => v + pad);
  const nx = x1 - x0 + 1, ny = y1 - y0 + 1, nz = z1 - z0 + 1, N = nx * ny * nz;
  const [sx, sy] = [shape[0], shape[0] * shape[1]];
  let f = new Float32Array(N);
  for (let k = 0; k < nz; k++) { const z = z0 + k; if (z < 0 || z >= shape[2]) continue;
    for (let j = 0; j < ny; j++) { const y = y0 + j; if (y < 0 || y >= shape[1]) continue;
      for (let i = 0; i < nx; i++) { const x = x0 + i; if (x < 0 || x >= shape[0]) continue;
        if (test(V[x + y * sx + z * sy], x)) f[i + j * nx + k * nx * ny] = 1; } } }
  // separable [1 2 1]/4 blur, twice (roughly a Gaussian of 1 voxel)
  const g = new Float32Array(N);
  for (let pass = 0; pass < 2; pass++) for (const [d, n] of [[1, nx], [nx, ny], [nx * ny, nz]]) {
    for (let idx = 0; idx < N; idx++) {
      const c = Math.floor(idx / d) % n;
      g[idx] = (2 * f[idx] + (c > 0 ? f[idx - d] : 0) + (c < n - 1 ? f[idx + d] : 0)) / 4;
    }
    f.set(g);
  }
  // surface nets
  const iso = 0.5, vidx = new Int32Array(N).fill(-1), P = [], I = [];
  const at = (i, j, k) => f[i + j * nx + k * nx * ny];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const val = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { val[c] = at(i + corner[c][0], j + corner[c][1], k + corner[c][2]); if (val[c] > iso) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let px = 0, py = 0, pz = 0, cnt = 0;
    for (const [a, b] of edges) {
      const ia = (mask >> a) & 1, ib = (mask >> b) & 1; if (ia === ib) continue;
      const t = (iso - val[a]) / (val[b] - val[a]);
      px += corner[a][0] + t * (corner[b][0] - corner[a][0]); py += corner[a][1] + t * (corner[b][1] - corner[a][1]); pz += corner[a][2] + t * (corner[b][2] - corner[a][2]); cnt++;
    }
    vidx[i + j * nx + k * nx * ny] = P.length / 3;
    P.push(i + px / cnt, j + py / cnt, k + pz / cnt);
  }
  // faces: for each grid edge crossing the surface, join the four cells around it
  const cell = (i, j, k) => vidx[i + j * nx + k * nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = at(i, j, k) > iso;
    if ((at(i + 1, j, k) > iso) !== inside) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), inside);
    if ((at(i, j + 1, k) > iso) !== inside) quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), inside);
    if ((at(i, j, k + 1) > iso) !== inside) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), inside);
  }
  function quad(a, b, c, d, flip) {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c);
  }
  // light Laplacian smoothing
  const nv = P.length / 3, nb = Array.from({ length: nv }, () => new Set());
  for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
  let Q = Float32Array.from(P);
  for (let it = 0; it < 3; it++) {
    const R = new Float32Array(Q.length);
    for (let v = 0; v < nv; v++) {
      let sx = 0, sy = 0, sz = 0, n = 0; for (const u of nb[v]) { sx += Q[3 * u]; sy += Q[3 * u + 1]; sz += Q[3 * u + 2]; n++; }
      const w = n ? 0.5 : 0;
      R[3 * v] = Q[3 * v] * (1 - w) + (n ? w * sx / n : 0); R[3 * v + 1] = Q[3 * v + 1] * (1 - w) + (n ? w * sy / n : 0); R[3 * v + 2] = Q[3 * v + 2] * (1 - w) + (n ? w * sz / n : 0);
    }
    Q = R;
  }
  // grid -> MNI mm
  for (let v = 0; v < nv; v++) {
    Q[3 * v] = origin[0] + step[0] * (Q[3 * v] + x0); Q[3 * v + 1] = origin[1] + step[1] * (Q[3 * v + 1] + y0); Q[3 * v + 2] = origin[2] + step[2] * (Q[3 * v + 2] + z0);
  }
  if (step[0] < 0) for (let t = 0; t < I.length; t += 3) { const s = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = s; }   // keep faces outward after the x flip
  return { positions: Q, indices: nv > 65535 ? Uint32Array.from(I) : Uint16Array.from(I) };
}

// all regions: cortex split into left/right by MNI x; one entry per (label, side)
export function buildAll(V, meta) {
  const { shape, origin_mm: origin, step_mm: step } = meta, sx = shape[0], sy = shape[0] * shape[1];
  const xmm = i => origin[0] + step[0] * i;
  const boxes = new Map();
  for (let k = 0; k < shape[2]; k++) for (let j = 0; j < shape[1]; j++) for (let i = 0; i < shape[0]; i++) {
    const l = V[i + j * sx + k * sy]; if (!l) continue;
    const L = meta.labels[l], key = L.kind === 'cortex' || L.name === 'cerebellum' ? `${l}${xmm(i) < 0 ? 'L' : 'R'}` : String(l);
    let b = boxes.get(key); if (!b) boxes.set(key, b = [[i, j, k], [i, j, k]]);
    b[0][0] = Math.min(b[0][0], i); b[0][1] = Math.min(b[0][1], j); b[0][2] = Math.min(b[0][2], k);
    b[1][0] = Math.max(b[1][0], i); b[1][1] = Math.max(b[1][1], j); b[1][2] = Math.max(b[1][2], k);
  }
  const out = [];
  for (const [key, box] of boxes) {
    const l = parseInt(key), side = key.endsWith('L') ? 'L' : key.endsWith('R') ? 'R' : null, L = meta.labels[l];
    const test = side ? (v, i) => v === l && (xmm(i) < 0) === (side === 'L') : v => v === l;
    const s = regionSurface(V, shape, test, box, origin, step);
    if (s.indices.length) out.push({ label: l, hemi: side || L.hemi || 'M', ...L, ...s });
  }
  return out;
}
