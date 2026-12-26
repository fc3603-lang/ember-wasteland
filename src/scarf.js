// 主角身后的布：刺客的兜帽飘带、法师的大衣后摆。两条布带的简易布料模拟，随奔跑、翻滚和天气里的风飘动。全局只有一份，一次绘制
import * as T from 'three';
import { scene, timeU, windU } from './gfx.js';
import { G } from './state.js';
const N = 10, SEG = .115, S = [-1, 1], P = S.map(() => Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0 })));
const geo = new T.BufferGeometry(), pos = new Float32Array(2 * N * 2 * 3), nor = new Float32Array(2 * N * 2 * 3), ix = [], col = [];
for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) { const o = (s * N + i) * 2, k = (1 - i / N * .45) * (i % 3 === 2 ? .72 : 1); col.push(k, k, k, k * .8, k * .8, k * .8); if (i < N - 1) ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3).setUsage(T.DynamicDrawUsage)); geo.setAttribute('color', new T.Float32BufferAttribute(col, 3)); geo.setIndex(ix);
const uv = []; for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) uv.push(0, i / (N - 1), 1, i / (N - 1)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
/** 大衣后摆的青色滚边与光路 */
const coatTex = f => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d'); g.fillStyle = f ? '#000' : '#fff'; g.fillRect(0, 0, 64, 256); if (f) { g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 5; g.strokeRect(3, -8, 58, 260); g.lineWidth = 2.5; for (const [x, y, q] of [[18, 60, 1], [44, 110, -1], [22, 170, 1]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 34); g.lineTo(x + q * 12, y + 48); g.lineTo(x + q * 12, y + 70); g.stroke(); g.fillRect(x - 3, y - 4, 6, 6); } } const t = new T.CanvasTexture(c); t.flipY = false; return t; };
const M = o => new T.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: T.DoubleSide, ...o });
/* y 系在多高，b 离身体中线多远，x 两条的间距，w [上宽, 下宽]，gap 布与身体中线的最小距离 [腰以下, 颈部] */
const STYLE = {
  assassin: { bone: 'neck', y: 1.74, up: .02, b: -.13, x: .075, w: [.035, .06], gap: [.27, .16], mat: M({ color: '#6a1a1c' }) },
  mage: { bone: 'hips', y: 1.25, up: .16, b: -.16, x: .125, w: [.1, .17], gap: [.2, .2], mat: M({ color: '#343c48', emissive: '#1aa8e6', emissiveIntensity: 1, emissiveMap: coatTex(true), roughness: .75 }) },
};
let sty = STYLE.assassin, cls = '';
const mesh = new T.Mesh(geo, sty.mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; scene.add(mesh);
let acc = 0, lx = 0, lz = 0;
const anchor = (p, s, o) => { const c = Math.cos(p.face), n = Math.sin(p.face), q = p.rig.bone?.(sty.bone).p, K = p.rig.person * p.rig.root.scale.x, b = q ? q.z * K + sty.b : sty.b, x = s * sty.x + (q ? q.x * K : 0); o.x = p.x + x * c + b * n; o.z = p.z - x * n + b * c; o.y = q ? Math.max(.12, q.y * K + sty.up) : sty.y; return o; };
const A = {};
export function updateScarf(dt) {
  const p = G.p; if (!p) return; const st = STYLE[G.run.cls]; mesh.visible = !!st; if (!st) return; const fresh = cls !== G.run.cls; if (fresh) { cls = G.run.cls; sty = st; mesh.material = st.mat; }
  if (fresh || Math.hypot(p.x - lx, p.z - lz) > 1.5) { for (let s = 0; s < 2; s++) { anchor(p, S[s], A); P[s].forEach((q, i) => { q.x = q.ox = A.x - Math.sin(p.face) * i * .05; q.y = q.oy = A.y - i * SEG * .9; q.z = q.oz = A.z - Math.cos(p.face) * i * .05; }); } lx = p.x; lz = p.z; } // 换关：直接归位
  const fx = lx, fz = lz; lx = p.x; lz = p.z; acc = Math.min(acc + dt, .05); const steps = Math.floor(acc / .0125); acc -= steps * .0125; const w = windU.value, t = timeU.value, sn = Math.sin(p.face), cs = Math.cos(p.face);
  for (let s = 0; s < 2; s++) { const L = P[s]; anchor(p, S[s], A);
    for (let k = 1; k <= steps; k++) { const h = .0125, f = k / steps, ax = A.x - (p.x - fx) * (1 - f), az = A.z - (p.z - fz) * (1 - f), drag = .965;
      for (let i = 1; i < N; i++) { const q = L[i], g = Math.sin(t * 5.3 + i * .9 + s * 2) * .6 + Math.sin(t * 8.7 - i * 1.3 + s) * .4, u = w.z * (2.6 + g * 2.4), vx = (q.x - q.ox) * drag, vy = (q.y - q.oy) * drag, vz = (q.z - q.oz) * drag; q.ox = q.x; q.oy = q.y; q.oz = q.z; q.x += vx + (w.x * u - w.y * g * 1.6) * h * h; q.y += vy + (-12 + g * w.z * 2) * h * h; q.z += vz + (w.y * u + w.x * g * 1.6) * h * h; }
      for (let r = 0; r < 4; r++) { L[0].x = ax; L[0].y = A.y; L[0].z = az;
        for (let i = 1; i < N; i++) { const a = L[i - 1], q = L[i], dx = q.x - a.x, dy = q.y - a.y, dz = q.z - a.z, d = Math.hypot(dx, dy, dz) || 1e-6, e = (d - SEG) / d * (i > 1 ? .5 : 1); q.x -= dx * e; q.y -= dy * e; q.z -= dz * e; if (i > 1) { a.x += dx * e; a.y += dy * e; a.z += dz * e; } }
        for (let i = 1; i < N; i++) { const q = L[i]; if (q.y < .06) q.y = .06; if (p.dead) continue; // 始终留在后背平面之后，不会绕到身前或穿过背包
          const d = (q.x - p.x) * sn + (q.z - p.z) * cs + (q.y < 1.64 ? sty.gap[0] : sty.gap[1]); if (d > 0) { q.x -= sn * d; q.z -= cs * d; } } } } }
  for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) { const L = P[s], q = L[i], a = L[Math.max(0, i - 1)], b = L[Math.min(N - 1, i + 1)], tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z;
    let rx = cs, rz = -sn; const m = Math.hypot(tx, tz); if (m > .04) { const k = Math.min(1, m / .12); let bx = tz / m, bz = -tx / m; if (bx * cs - bz * sn < 0) { bx = -bx; bz = -bz; } rx = cs + (bx - cs) * k; rz = -sn + (bz + sn) * k; const l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l; }
    const hw = (sty.w[0] + (sty.w[1] - sty.w[0]) * i / (N - 1)) * (i === N - 1 ? .7 : 1), o = (s * N + i) * 6; pos.set([q.x - rx * hw, q.y, q.z - rz * hw, q.x + rx * hw, q.y, q.z + rz * hw], o);
    let nx = -rz * ty, ny = rz * tx - rx * tz, nz = rx * ty; const l = Math.hypot(nx, ny, nz) || 1; /* 与三角形绕向一致，双面光照才对 */ nx /= l; ny /= l; nz /= l; nor.set([nx, ny, nz, nx, ny, nz], o); }
  geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
}
