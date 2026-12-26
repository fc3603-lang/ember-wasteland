// 离线转换：真实武器与物品模型 -> assets/gear.bin/json 与贴图。武器握把对到原点、枪口朝 +z；物品落在地面中央。用法：node bake-gun.mjs 原始目录 [名称…]
import { execFileSync } from 'node:child_process'; import { writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'; import path from 'node:path';
import { readGlb, baseOf } from './glb.mjs'; import { simplify, compact, weld } from './simplify.mjs';
const SRC = process.argv[2], ONLY = process.argv.slice(3), OUT = path.join(import.meta.dirname, '../assets');
const cyan = (r, g, b) => b > 110 && b > r * 1.5 && g > r * 1.2, box = (p, k) => { let a = 1e9, b = -1e9; for (let i = k; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return [a, b]; };
/* f 枪口（刃）方向、u 上方，模型坐标；L 成品长度（米）；grip [从后往前的比例, 从下往上的比例]；fore 左手托枪处（从后往前的比例），不写则为单手武器双手合握
   keep 选取部件；tone 材质 -> 颜色系数；em 自发光的颜色；sit 物品：摆在地上，L 为最长边 */
const DEF = {
  pistol: { src: 'g19', f: [0, 0, 1], u: [0, 1, 0], L: .27, grip: [.15, .3], pick: { mat: 1, lo: [-.05, -.07, -.115], hi: [.05, .09, .115] } },
  revolver: { src: 'python', f: [.08, -.2, 1], u: [0, 1, 0], L: .38, grip: [.14, .3], keep: p => p.mat === 0 },
  smg: { src: 'mac11', f: [-.77, .22, .6], u: [-.22, .79, -.57], L: .44, grip: [.45, .56], fore: .74, keep: (p, i) => i > 22 },
  shotgun: { src: 'r870', f: [0, 0, 1], u: [0, 1, 0], L: 1, grip: [.3, .62], fore: .71, tone: { 0: [.5, .47, .44] } },
  sawn: { src: 'sawed', f: [1, 0, 0], u: [0, 1, 0], L: .64, grip: [.13, .32], fore: .62 },
  rifle: { src: 'ar15', bind: 1, f: [0, 0, -1], u: [0, 1, 0], L: .98, grip: [.3, .3], fore: .66 },
  sniper: { src: 'sniper', f: [0, 0, 1], u: [0, 1, 0], L: 1.4, grip: [.26, .3], fore: .56, keep: p => p.mat === 0 && box(p.p, 0)[1] < 12 },
  lmg: { src: 'lmg', f: [0, 0, 1], u: [0, 1, 0], L: 1.08, grip: [.32, .3], fore: .64, faces: 4500 },
  crossbow: { src: 'crossbow', f: [-1, 0, 0], u: [0, 1, 0], L: .85, grip: [.35, .2], fore: .7, tone: { 0: [1.6, 1.5, 1.4] } },
  flamer: { src: 'flamer', f: [0, 0, 1], u: [0, 1, 0], L: 1, grip: [.07, .3], fore: .41, tone: { 0: [.62, .56, .5] } },
  launcher: { src: 'm79', f: [1, 0, 0], u: [0, 1, 0], L: .76, grip: [.37, .42], fore: .78, keep: p => !/^optics_(p|cyl|six|rou|cub|b|hold)/.test(p.name) },
  tesla: { src: 'zv1', f: [0, 0, 1], u: [0, 1, 0], L: .42, grip: [.3, .25] },
  laser: { src: 'arh', f: [0, -.26, 1], u: [0, 1, 0], L: .86, grip: [.3, .35], fore: .69, em: (r, g, b) => r > 150 && r > b * 2.2 },
  katana: { src: 'katana', f: [-1, 0, 0], u: [0, 1, 0], L: 1.02, grip: [.15, .5], tone: { 0: [.5, .4, .3], 1: [.28, .3, .34], 3: [.42, .36, .3], 5: [.42, .36, .3] }, px: 256 },
  saber: { src: 'machete', f: [0, 0, 1], u: [1, 0, 0], L: .78, grip: [.12, .5], tone: { 0: [1.7, 1.7, 1.75] } },
  knives: { src: 'knife', f: [1, 0, 0], u: [0, 0, -1], L: .31, grip: [.2, .5], px: 256 },
  staff: { src: 'staff', f: [0, 1, 0], u: [0, 0, 1], L: 1.6, grip: [.4, .5], keep: p => p.mat === 1, em: cyan },
  starstaff: { of: 'staff', em: cyan, hue: ([r, g, b]) => [b, r * .5 + g * .55, r * .4] },
  prism: { of: 'staff', em: cyan, hue: ([r, g, b]) => [r * .3 + g * .72, r, b] },
  i_med: { src: 'medkit', f: [0, 0, 1], u: [0, 1, 0], L: .4, sit: 1, faces: 1200, px: 256 },
  i_ammo: { src: 'ammo', f: [0, 0, 1], u: [0, 1, 0], L: .38, sit: 1, faces: 1500, px: 256 },
  i_elec: { src: 'board', f: [0, 0, 1], u: [0, 1, 0], L: .36, sit: 1, faces: 1600, px: 256 },
  i_chem: { src: 'jerry', f: [0, 0, 1], u: [0, 1, 0], L: .5, sit: 1, faces: 1200, px: 256 },
  i_gear: { src: 'pack', f: [0, 0, 1], u: [0, 1, 0], L: .52, sit: 1, faces: 2200, px: 256 },
  i_cloth: { src: 'towel', f: [0, 0, 1], u: [0, 1, 0], L: .46, sit: 1, faces: 900, px: 256, tone: { 0: [.85, .6, .36] }, grey: 1 },
  i_data: { src: 'ssd', f: [0, 0, 1], u: [0, 1, 0], L: .44, sit: 1, faces: 1200, px: 256, weld: 1, tone: { 0: [1.5, 1.5, 1.6] } },
  i_cell: { src: 'cell', f: [0, 0, 1], u: [0, 1, 0], L: .4, sit: 1, faces: 900, px: 256, em: cyan },
  i_core: { of: 'i_cell', em: cyan, hue: ([r, g, b]) => [Math.max(g, b), Math.max(g, b) * .42, r * .3] },
  i_scrap: { src: 'g19', f: [0, 0, 1], u: [0, 1, 0], L: .42, sit: 1, faces: 1500, px: 256, pick: { mat: 1, lo: [-1, -1, -1], hi: [1, -.02, 1] } },
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a); return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const px = (b, N, f = 'rgb24') => execFileSync('ffmpeg', ['-v', 'error', '-i', '-', '-vf', `scale=${N}:${N}:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', f, '-'], { input: b, maxBuffer: 1 << 28 });
/** 只留下包围盒在 [lo, hi] 里的连通块（成套摆放的模型里挑出一件） */
function pick({ lo, hi }, p) {
  const n = p.p.length / 3, id = new Map(), v = Array.from({ length: n }, (_, i) => { const k = [0, 1, 2].map(c => Math.round(p.p[i * 3 + c] * 2e4)).join(); if (!id.has(k)) id.set(k, id.size); return id.get(k); }), par = [...Array(id.size).keys()], find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let i = 0; i < p.i.length; i += 3) { par[find(v[p.i[i]])] = find(v[p.i[i + 1]]); par[find(v[p.i[i + 2]])] = find(v[p.i[i + 1]]); }
  const B = {}; for (let i = 0; i < n; i++) { const b = B[find(v[i])] ||= [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], p.p[i * 3 + c]); b[c + 3] = Math.max(b[c + 3], p.p[i * 3 + c]); } }
  const ok = i => { const b = B[find(v[i])]; return lo.every((l, c) => b[c] >= l && b[c + 3] <= hi[c]); }, I = []; for (let i = 0; i < p.i.length; i += 3) if (ok(p.i[i])) I.push(p.i[i], p.i[i + 1], p.i[i + 2]); return { ...p, i: I };
}
function shape(name, d) {
  const g = readGlb(`${SRC}/${d.src}/m.glb`); let ps = d.bind ? g.bind().prims.slice(0, 1) : g.prims().filter(d.keep || (() => 1)); if (d.pick) ps = ps.filter(p => p.mat === d.pick.mat).map(p => pick(d.pick, p));
  const f = unit(d.f), x = unit(cross(d.u, f)), u = cross(f, x), mats = [...new Set(ps.map(p => p.mat))], G = Math.ceil(Math.sqrt(mats.length)), P = [], NN = [], U = [], I = [], N = d.px || 512, cell = N / G;
  for (const p of ps) { const o = P.length / 3, c = mats.indexOf(p.mat), m = new Map(); for (const v of p.i) { if (!m.has(v)) { m.set(v, o + m.size); const a = p.p.slice(v * 3, v * 3 + 3), n = p.n.slice(v * 3, v * 3 + 3); P.push(dot(a, x), dot(a, u), dot(a, f)); NN.push(dot(n, x), dot(n, u), dot(n, f)); const w = t => G === 1 ? t - Math.floor(t - 1e-6) : (Math.min(1, Math.max(0, t < -.001 || t > 1.001 ? t - Math.floor(t) : t)) * (cell - 4) + 2) / N; U.push(w(p.u[v * 2]) + (c % G) / G, w(p.u[v * 2 + 1]) + Math.floor(c / G) / G); } I.push(m.get(v)); } }
  if (d.weld) weld({ p: P, n: NN, u: U, i: I }, .6).i.forEach((v, k) => I[k] = v);
  const b = [0, 1, 2].map(k => box(P, k)), size = b.map(v => v[1] - v[0]), s = d.L / (d.sit ? Math.max(...size) : size[2]); let o;
  if (d.sit) o = [(b[0][0] + b[0][1]) / 2, b[1][0] - .01 / s, (b[2][0] + b[2][1]) / 2];
  else { const z = b[2][0] + size[2] * d.grip[0], y = b[1][0] + size[1] * d.grip[1], near = []; for (let w = .05; !near.length; w += .05) for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 2] - z) < size[2] * w && Math.abs(P[i + 1] - y) < size[1] * w * 4) near.push(P[i]); const blade = d.fore === undefined && /katana|saber|knives|staff/.test(name); o = [(Math.min(...near) + Math.max(...near)) / 2, y + (blade ? 0 : .085 / s), z + (blade ? 0 : .012 / s)]; }
  for (let i = 0; i < P.length; i++) P[i] = (P[i] - o[i % 3]) * s;
  const zs = box(P, 2), r = { muz: +zs[1].toFixed(3) }; if (d.fore) { const z = zs[0] + (zs[1] - zs[0]) * d.fore; let lo = 9; for (let i = 0; i < I.length; i += 3) { const v = I.slice(i, i + 3), q = v.map(k => P[k * 3 + 2]); if (Math.min(...q) > z + .02 || Math.max(...q) < z - .02 || v.some(k => Math.abs(P[k * 3]) > .06)) continue; for (const k of v) if (Math.max(...q) - Math.min(...q) > .1 || Math.abs(P[k * 3 + 2] - z) < .04) lo = Math.min(lo, P[k * 3 + 1]); } r.fore = [0, +(lo + .02).toFixed(3), +z.toFixed(3)]; }
  return { r, g, mats, G, N, A: [[P, 3], [NN, 3], [U, 2]], I: compact2(P, NN, U, I, d.faces || 3200) };
}
const compact2 = (P, NN, U, I, faces) => { const A = [[P, 3], [NN, 3], [U, 2]], i = compact(I.length / 3 > faces ? simplify(P, I, faces) : I, A); return { i, A }; };
function paint(name, d, { g, mats, G, N }) {
  const C = Buffer.alloc(N * N * 3), M = Buffer.alloc(N * N * 3), n = N / G | 0;
  mats.forEach((k, c) => { const m = g.j.materials[k], b = baseOf(m), get = t => t === undefined ? null : px(g.image(t), n), col = get(b.tex), nr = get(m.normalTexture?.index), mr = get(m.pbrMetallicRoughness?.metallicRoughnessTexture?.index), e = m.emissiveTexture && get(m.emissiveTexture.index), t = d.tone?.[k] || [1, 1, 1], ox = c % G * n, oy = Math.floor(c / G) * n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 3, o = ((oy + y) * N + ox + x) * 3; let q = [0, 1, 2].map(j => col ? col[i + j] : b.col[j] * 255); if (d.grey) q = q.map(() => q[0] * .3 + q[1] * .6 + q[2] * .1); let ro = Math.max(64, mr ? mr[i + 1] : 170); if (d.em?.(...q)) { ro = 8; if (d.hue) q = d.hue(q); } if (e && Math.max(e[i], e[i + 1], e[i + 2]) > 60) { q = [e[i], e[i + 1], e[i + 2]]; ro = 8; if (d.hue) q = d.hue(q); }
      for (let j = 0; j < 3; j++) C[o + j] = Math.min(255, q[j] * (ro < 60 ? 1 : t[j])); M[o] = nr ? nr[i] : 128; M[o + 1] = nr ? nr[i + 1] : 128; M[o + 2] = ro; } });
  for (const [s, o, q] of [['', C, 86], ['_n', M, 84]]) { if (d.of && s) continue; const f = path.join(OUT, `x.${name}.png`); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${N}x${N}`, '-i', '-', f], { input: o }); execFileSync('cwebp', ['-quiet', '-q', q, '-sharp_yuv', f, '-o', path.join(OUT, `g_${name}${s}.webp`)]); rmSync(f); }
}
const J = existsSync(OUT + '/gear.json') ? JSON.parse(readFileSync(OUT + '/gear.json')) : {}, old = existsSync(OUT + '/gear.bin') ? readFileSync(OUT + '/gear.bin') : Buffer.alloc(0), made = {}, out = {}, bins = []; let at = 0;
for (const [k, d] of Object.entries(DEF)) { if (ONLY.length && !ONLY.includes(k) && J[k]) continue; if (d.of) { const s = made[d.of] || shape(d.of, DEF[d.of]); paint(k, { ...DEF[d.of], ...d }, s); J[k] = { of: d.of }; continue; } const s = made[k] = shape(k, d); paint(k, d, s);
  const { i, A } = s.I, nv = A[0][0].length / 3, pad = a => { const b = Buffer.from(a.buffer); return Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]); };
  s.buf = Buffer.concat([pad(Uint32Array.of(nv, i.length)), pad(Float32Array.from(A[0][0])), pad(Int8Array.from(A[1][0], v => Math.round(v * 127))), pad(Uint16Array.from(A[2][0], v => Math.round(Math.min(1, Math.max(0, v)) * 65535))), pad(Uint16Array.from(i))]); J[k] = s.r; console.log(k, i.length / 3 + ' 面', nv + ' 点', JSON.stringify(s.r)); }
for (const k of Object.keys(DEF)) { const e = J[k]; if (e.of) { out[k] = e; continue; } const b = made[k]?.buf || old.subarray(e.o, e.o + e.b); out[k] = { ...e, o: at, b: b.length }; bins.push(Buffer.from(b)); at += b.length; }
writeFileSync(OUT + '/gear.bin', Buffer.concat(bins)); writeFileSync(OUT + '/gear.json', JSON.stringify(out)); console.log('共', at >> 10, 'KB');
