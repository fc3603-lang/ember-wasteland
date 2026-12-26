// 用有向距离场雕刻有机形体，再转成平滑网格；颜色、粗糙度、金属度和遮蔽写进顶点
import * as T from 'three';
const fl = Math.floor, h3 = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const sm = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
export function noise(x, y, z) {
  const i = fl(x), j = fl(y), k = fl(z), u = sm(x - i), v = sm(y - j), w = sm(z - k), l = (a, b) => mix(h3(i, a, b), h3(i + 1, a, b), u);
  return mix(mix(l(j, k), l(j + 1, k), v), mix(l(j, k + 1), l(j + 1, k + 1), v), w);
}
export const fbm = (x, y, z, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7; y = y * 2.03 + 3; z = z * 2.03 + 5; a *= .5; } return s; };

/** 图元列表构造器。m = [颜色, 粗糙度, 金属度, 自发光] */
export class Sculpt {
  p = []; k = .03; b = 0; // b: 之后加入的图元所属骨骼
  push(o) { this.p.push({ k: this.k, b: this.b, ...o }); return this; }
  cap(a, b, r1, r2, m, o) { return this.push({ t: 0, a, d: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], r1, r2, m, ...o }); }
  ell(c, r, m, o) { return this.push({ t: 1, c, r, m, ...o }); }
  /** 贴面折线，收在最后统一算 */
  line(pts, w, m) { (this.lines ||= []).push([pts, w, m, this.b]); return this; }
  box(c, h, r, m, e = [0, 0, 0], o) { const q = new T.Matrix4().makeRotationFromEuler(new T.Euler(...e)).elements; return this.push({ t: 2, c, h, r, m, q, ...o }); }
}
function dist(p, x, y, z) {
  if (p.t === 0) { const a = p.a, d = p.d, px = x - a[0], py = y - a[1], pz = z - a[2], l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9, h = Math.min(1, Math.max(0, (px * d[0] + py * d[1] + pz * d[2]) / l)); return Math.hypot(px - d[0] * h, py - d[1] * h, pz - d[2] * h) - p.r1 - (p.r2 - p.r1) * h; }
  const c = p.c, a = x - c[0], b = y - c[1], e = z - c[2];
  if (p.t === 1) { const r = p.r, k0 = Math.hypot(a / r[0], b / r[1], e / r[2]), k1 = Math.hypot(a / r[0] ** 2, b / r[1] ** 2, e / r[2] ** 2); return k1 < 1e-6 ? -Math.min(...r) : k0 * (k0 - 1) / k1; }
  const q = p.q, h = p.h, u = Math.abs(a * q[0] + b * q[1] + e * q[2]) - h[0] + p.r, v = Math.abs(a * q[4] + b * q[5] + e * q[6]) - h[1] + p.r, w = Math.abs(a * q[8] + b * q[9] + e * q[10]) - h[2] + p.r;
  return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)) + Math.min(Math.max(u, v, w), 0) - p.r;
}
/** 整个形体的距离值（含平滑融合与挖空） */
export const field = (ps, x, y, z) => { let d = 9; for (const p of ps) { const e = dist(p, x, y, z); if (p.neg) { d = Math.max(d, -e); continue; } const k = p.k, q = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - q * q * k * .25; } return d; };
function bounds(ps) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of ps) if (!p.neg) for (let i = 0; i < 3; i++) { let a, b; if (p.t === 0) { const r = Math.max(p.r1, p.r2), e = p.a[i] + p.d[i]; a = Math.min(p.a[i], e) - r; b = Math.max(p.a[i], e) + r; } else { const r = p.t === 1 ? p.r[i] : Math.hypot(...p.h); a = p.c[i] - r; b = p.c[i] + r; } lo[i] = Math.min(lo[i], a); hi[i] = Math.max(hi[i], b); }
  return [lo, hi];
}
/** h 网格边长；rough(x,y,z) 表面起伏；paint(col,x,y,z,ao,n) 做旧 */
export function toMesh(sc, h, { bump = null, paint = null, skin = 0, jit = .008, thin = .62, aoK = 1 } = {}) {
  // 比网格还细的图元会碎成小片，先加粗到能稳定成形
  if (skin) for (const p of sc.p) if (!p.neg) { const m = h * thin; if (p.t === 0) { p.r1 = Math.max(p.r1, m); p.r2 = Math.max(p.r2, m * .8); } else if (p.t === 1) p.r = p.r.map(v => Math.max(v, m)); else p.h = p.h.map(v => Math.max(v, m)); }
  const ps = sc.p, [lo, hi] = bounds(ps).map((v, s) => v.map(q => q + (s ? 1 : -1) * h * 3)), n = lo.map((v, i) => Math.ceil((hi[i] - v) / h) + 1), [X, Y, Z] = n;
  let act = ps;
  const f = (x, y, z, list = act) => { let d = 9; for (const p of list) { const e = dist(p, x, y, z); if (p.neg) { d = Math.max(d, -e); continue; } const k = p.k, q = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - q * q * k * .25; } return bump && Math.abs(d) < .08 ? d - bump(x, y, z) : d; };
  const F = new Float32Array(X * Y * Z).fill(1), id = (i, j, k) => (k * Y + j) * X + i, S = 6;
  // 分块剔除：每块只计算附近的图元
  for (let k = 0; k < Z; k += S) for (let j = 0; j < Y; j += S) for (let i = 0; i < X; i += S) {
    const c = [i, j, k].map((v, a) => lo[a] + (v + S / 2) * h), R = S * h * .9 + .09, near = ps.filter(p => dist(p, ...c) < R * 1.5); if (!near.some(p => !p.neg)) continue; act = near;
    for (let c2 = k; c2 < Math.min(Z, k + S); c2++) for (let b = j; b < Math.min(Y, j + S); b++) for (let a = i; a < Math.min(X, i + S); a++) F[id(a, b, c2)] = f(lo[0] + a * h, lo[1] + b * h, lo[2] + c2 * h);
  }
  act = ps;
  const vi = new Int32Array(X * Y * Z).fill(-1), pos = [], idx = [], E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    const v = []; let m = 0; for (let c = 0; c < 8; c++) { v[c] = F[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))]; if (v[c] < 0) m |= 1 << c; } if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, q = 0; for (const [a, b] of E) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); q++; }
    vi[id(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / q) * h, lo[1] + (j + y / q) * h, lo[2] + (k + z / q) * h);
  }
  const quad = (a, b, c, d, s) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; s ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const s = F[id(i, j, k)] < 0, V = (a, b, c) => vi[id(i - a, j - b, k - c)];
    if (s !== F[id(i + 1, j, k)] < 0) quad(V(0, 1, 1), V(0, 0, 1), V(0, 0, 0), V(0, 1, 0), s);
    if (s !== F[id(i, j + 1, k)] < 0) quad(V(1, 0, 1), V(1, 0, 0), V(0, 0, 0), V(0, 0, 1), s);
    if (s !== F[id(i, j, k + 1)] < 0) quad(V(1, 1, 0), V(0, 1, 0), V(0, 0, 0), V(1, 0, 0), s);
  }
  const si = skin ? new Uint8Array(pos.length / 3 * 4) : null, sw = skin ? new Float32Array(pos.length / 3 * 4) : null;
  const N = pos.length / 3, col = new Float32Array(N * 3), mat = new Float32Array(N * 3), C = new T.Color(), g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const nr = g.attributes.normal.array;
  for (let i = 0; i < N; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], w = (noise(x * 40, y * 40, z * 40) - .5) * jit; let b = null, bd = 9; const near = {};
    for (const p of ps) { const r = dist(p, x, y, z); if (p.neg) { if (thin > .62) bd = Math.max(bd, -r); continue; } /* 被挖掉的部分不再参与选材质 */ const d = r + w - (p.pr || 0); if (d < bd) { bd = d; b = p; } if (skin && !(near[p.b] <= r)) near[p.b] = r; }
    if (skin) { // 权重按到各骨骼图元的距离差平滑过渡，skin 为过渡宽度
      const e = Object.entries(near).sort((a, c) => a[1] - c[1]).slice(0, 3), q = e.map(([, d]) => Math.max(0, 1 - (d - e[0][1]) / skin) ** 2), t = q.reduce((a, c) => a + c, 0);
      e.forEach(([n], c) => { si[i * 4 + c] = +n; sw[i * 4 + c] = q[c] / t; });
    }
    let ao = 1; for (const s of [.04, .1, .2]) { const d = f(x + nr[i * 3] * s, y + nr[i * 3 + 1] * s, z + nr[i * 3 + 2] * s, ps); ao -= Math.max(0, s - d) / s * .27; }
    const m = [b.m[1], b.m[2], b.m[3] || 0]; C.set(b.m[0]); if (paint && !m[2]) paint(C, x, y, z, ao, m, nr[i * 3 + 1]); if (!m[2]) C.multiplyScalar(Math.max(.18, 1 - (1 - ao) * aoK)); C.toArray(col, i * 3); mat.set(m, i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setAttribute('aM', new T.BufferAttribute(mat, 3));
  if (skin) { g.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4)); }
  return g;
}

/** 雕刻材质：读取顶点粗糙度/金属度，并叠加物体空间的细节凹凸 */
export const wetU = { value: 0 };
/** wear 金属锈蚀强度；rim 轮廓光颜色，保证暗处也能看清角色 */
export const rimU = { value: .35 };
export function skinMat(scale = 60, amp = .5, { wear = 0, rim = null } = {}) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, side: T.FrontSide });
  m.customProgramCacheKey = () => ['sculpt', scale, amp, wear, rim].join(); // 参数写死在着色器里，必须分开缓存
  m.onBeforeCompile = s => {
    s.uniforms.uWet = wetU; s.uniforms.uRim = rimU;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aM; varying vec3 vM, vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM; vO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vM, vO; uniform float uWet, uRim;
      float hh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float nn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float ht(vec3 p){ return nn(p) * .6 + nn(p * 2.3) * .4; }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n vec3 fw = fwidth(vO) * ' + scale.toFixed(1) + '; float hf = 1. / (1. + 7. * dot(fw, fw)); float hd = mix(.5, ht(vO * ' + scale.toFixed(1) + '), hf); diffuseColor.rgb *= .72 + .56 * hd; float rust = ' + (wear ? `smoothstep(.5, .66, nn(vO * 2.7 + 5.) * .55 + nn(vO * 8.) * .45) * smoothstep(.1, .5, vM.y) * step(vM.z, .01) * ${wear.toFixed(2)}` : '0.') + '; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .055, .026) * (.6 + hd * .8), rust);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(vM.x, .92, rust) + (hd - .5) * .3 - uWet * .28, .12, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y * (1. - rust);')
      .replace('#include <normal_fragment_maps>', `vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition); float hx = dFdx(hd), hy = dFdy(hd);
        vec3 r1 = cross(py, normal), r2 = cross(normal, px); float dt = dot(px, r1); vec3 gr = sign(dt) * (hx * r1 + hy * r2); normal = normalize(abs(dt) * normal + gr * hf * ${(amp * .012).toFixed(4)});`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vM.z;' + (rim ? `totalEmissiveRadiance += vec3(${rim}) * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.) * uRim;` : ''));
  }; return m;
}
/** 外部角色模型的材质：一张颜色贴图，加上与雕刻角色一致的轮廓光和潮湿感 */
export function texMat(map, rim, rough = .8) {
  const m = new T.MeshStandardMaterial({ map, roughness: rough }); m.customProgramCacheKey = () => 'tex';
  m.onBeforeCompile = s => { s.uniforms.uWet = wetU; s.uniforms.uRim = rimU; s.uniforms.uRc = { value: new T.Vector3(...rim) }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet, uRim; uniform vec3 uRc;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness - uWet * .22, .12, 1.);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uRc * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.) * uRim;'); };
  return m;
}
