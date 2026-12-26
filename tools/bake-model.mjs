// 离线转换：把 Sketchfab 角色摆成游戏的绑定姿势，权重合并到游戏的 11 根骨骼，减面并合成一张贴图。
// 用法：node bake-model.mjs 原始目录（每个模型为 目录/名称/m.glb）。需要 ffmpeg 与 cwebp。产出 assets/models.json、models.bin、m_*.webp
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { readGlb, baseOf } from './glb.mjs';
import { simplify, compact } from './simplify.mjs';
import * as T from '../vendor/three/three.module.js';
registerHooks({ resolve: (s, c, next) => s === 'three' ? { url: new URL('../vendor/three/three.module.js', import.meta.url).href, shortCircuit: true } : s.startsWith('three/addons/') ? { url: new URL('../vendor/three/addons/' + s.slice(13), import.meta.url).href, shortCircuit: true } : next(s, c) });
const { poseOf } = await import('../src/bodies.js');
const SRC = process.argv[2], OUT = path.join(import.meta.dirname, '../assets'), V = a => new T.Vector3(...a);

/* 骨架命名 -> 段：0骨盆 1胸 2头 3-6臂 7-10腿 11-12脚（脚最后并入小腿）。游戏的 L 在 -x 一侧，对应模型的右侧 */
const side = (s, up, lo) => s ? lo : up, RIG = {
  mixamo: { pt: { neck: 'Neck', head: 'Head', L: ['RightArm', 'RightForeArm', 'RightHand', 'RightUpLeg', 'RightLeg', 'RightFoot'], R: ['LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot'] },
    seg: n => { const q = /^Left/.test(n) ? 1 : 0; return /Shoulder/.test(n) ? 1 : /Arm$/.test(n) ? side(/Fore/.test(n), 3, 4) + q * 2 : /Hand/.test(n) ? 4 + q * 2 : /UpLeg/.test(n) ? 7 + q * 2 : /Leg/.test(n) ? 8 + q * 2 : /Foot|Toe/.test(n) ? 11 + q : /Head/.test(n) ? 2 : n === 'Neck' ? [1, 2] : n === 'Spine' ? [0, 1] : /Spine/.test(n) ? 1 : 0; } },
  rot: { pt: { neck: 'c_subneck_1.x', head: 'head.x', L: ['arm_stretch.r', 'forearm_stretch.r', 'hand.r', 'thigh_stretch.r', 'leg_stretch.r', 'foot.r'], R: ['arm_stretch.l', 'forearm_stretch.l', 'hand.l', 'thigh_stretch.l', 'leg_stretch.l', 'foot.l'] },
    seg: n => { const q = /\.l$/.test(n) ? 1 : 0; return /shoulder/.test(n) ? 1 : /^forearm|^hand/.test(n) ? 4 + q * 2 : /^arm/.test(n) ? 3 + q * 2 : /^thigh/.test(n) ? 7 + q * 2 : /^leg/.test(n) ? 8 + q * 2 : /^foot|^toes/.test(n) ? 11 + q : n === 'head.x' ? 2 : /neck/.test(n) ? [1, 2] : /spine_01/.test(n) ? [0, 1] : /spine/.test(n) ? 1 : 0; } },
};
/* tiles：材质号 -> 贴图内的位置（八分之一为单位），没列出的材质整块丢掉；tint：材质号 -> 颜色系数；sat：饱和度；pre：先单独减面的部件；sink：下沉多少米，抵消跑动时的离地 */
const DEF = {
  gunner: { src: 'soldier', rig: 'mixamo', faces: 3600, px: 512, tiles: { 3: [0, 0, 4, 4], 4: [4, 0, 4, 4], 0: [0, 4, 4, 4], 8: [4, 4, 2, 2], 7: [6, 4, 2, 2], 2: [4, 6, 2, 2], 6: [6, 6, 2, 2] }, skip: /Object_(8|9)$/, tint: { 3: [.6, .56, .42], 4: [.58, .54, .42], 0: [.6, .55, .52], 8: [.95, .3, .2], 7: [.6, .5, .4], 2: [.6, .6, .6], 6: [.7, .7, .7] } },
  walker: { src: 'rot', rig: 'rot', fat: 1.12, faces: 3400, px: 512, tiles: { 0: [0, 0, 5, 8], 2: [5, 0, 3, 4], 1: [5, 4, 3, 3], 3: [5, 7, 1, 1], 4: [6, 7, 1, 1] }, pre: { Object_19: 40, Object_21: 40 } },
  spitter: { src: 'hazmat', rig: 'mixamo', faces: 3800, px: 512, tiles: { 0: [0, 0, 5, 8], 1: [5, 0, 3, 4] }, pre: { Object_63: 900 } },
  /* 下面两种不搬姿势，只整体缩放：hold 决定动作，bones 直接取自模型 */
  sentinel: { src: 'mech', scale: .119, faces: 5200, px: 1024, sat: .35, tiles: { 0: [0, 0, 5, 8], 1: [5, 0, 3, 5] }, tint: { 0: [.8, .72, .6], 1: [.75, .7, .62] }, hold: 'shield', bones: q => [[-1, q('LowerTorso')], [0, q('UpperTorso')], [1, q('UpperTorso')], [1, q('UpperArm_R')], [3, q('LowerArm_R')], [1, q('UpperArm_L')], [5, q('LowerArm_L')], [0, q('UpperLeg_R')], [7, q('LowerLeg_R')], [0, q('UpperLeg_L')], [9, q('LowerLeg_L')]],
    seg: n => { const q = /_L$/.test(n) ? 2 : 0; return /^UpperArm|^Shoulder/.test(n) ? 3 + q : /^LowerArm/.test(n) ? 4 + q : /^UpperLeg/.test(n) ? 7 + q : /^LowerLeg|^Foot|^Toe/.test(n) ? 8 + q : n === 'UpperTorso' ? 1 : 0; } },
  brute: { src: 'baby', scale: 2.15, sink: .065, faces: 4600, px: 512, tiles: { 0: [0, 0, 8, 8] }, tint: { 0: [.72, .64, .6] }, pre: { Object_67: 300, Object_69: 250, Object_71: 1, Object_63: 60 }, hold: 'big', bones: q => [[-1, q('Pelvis')], [0, q('Spine2')], [1, q('Neck1')], [1, q('Arm1.R')], [3, q('Arm2.R')], [1, q('Arm1.L')], [5, q('Arm2.L')], [0, q('Leg1.R')], [7, q('Leg2.R')], [0, q('Leg1.L')], [9, q('Leg2.L')]],
    seg: n => { const q = /\.L$/.test(n) ? 2 : 0; return /^Arm1/.test(n) ? 3 + q : /^Arm2|^Hand|^Thumb|^Point|^Mid|^P[iI]nky/.test(n) ? 4 + q : /^Leg1/.test(n) ? 7 + q : /^Leg|^Foot|^Toe/.test(n) ? 8 + q : /^Head|^Tongue|^Neck/.test(n) ? 2 : /^Spine[23]|^Shoulder/.test(n) ? 1 : 0; } },
  /* 静态模型 */
  car: { src: 'sedan', scale: .2, faces: 3200, px: 512, tiles: { 0: [0, 0, 8, 8] }, turn: { 7: [.05, 0, .07], 9: [.05, 0, .07], 27: [.05, 0, .07], 29: [.05, 0, .07] }, pre: { Object_14: 120, Object_16: 420, Object_18: 200, Object_20: 420, Object_22: 60 } },
  drone: { src: 'idrone', scale: .43, faces: 1850, px: 512, tiles: { 0: [0, 0, 8, 8] }, center: 1 },
  ally: { src: 'mdrone', scale: .36, faces: 1990, px: 512, tiles: { 0: [0, 0, 8, 8], 1: [0, 0, 8, 8], 2: [0, 0, 8, 8] }, center: 1 },
};

/** 把模型从自己的绑定姿势搬到关节位置 J：每段沿骨骼方向拉伸到目标长度，截面统一缩放，再按原权重混合 */
function repose(at, prims, rig, J, d) {
  const P = rig.pt, S = n => V(at[n]), mid = S(P.L[3]).add(S(P.R[3])).multiplyScalar(.5), hip = V(J.hipL).add(V(J.hipR)).multiplyScalar(.5), neck = V(J.head).add(V([0, -.08, -.03])), ank = S(P.L[5]).add(S(P.R[5])).multiplyScalar(.5);
  let lo = 1e9; for (const p of prims) for (let i = 1; i < p.p.length; i += 3) lo = Math.min(lo, p.p[i]);
  const k = (d.fat || 1) * (neck.y - (J.ankL[1] + J.ankR[1]) / 2) / (S(P.neck).y - ank.y), X = [];
  const seg = (a, b, A, B, w = k) => { const u = b.clone().sub(a), v = B.clone().sub(A), len = v.length() / u.length(); u.normalize(); v.normalize(); const q = new T.Quaternion().setFromUnitVectors(u, v); return { pos: p => { const r = p.clone().sub(a), t = r.dot(u); return r.addScaledVector(u, -t).multiplyScalar(w).addScaledVector(u, t * len).applyQuaternion(q).add(A); }, nor: n => n.clone().applyQuaternion(q) }; };
  const flat = (a, A, s) => ({ pos: p => p.clone().sub(a).multiply(s).add(A), nor: n => n.clone() }), one = s => new T.Vector3(s, s, s);
  X[0] = flat(mid, hip, one(k)); X[1] = seg(mid, S(P.neck), hip, neck); X[2] = flat(S(P.head), V(J.head).add(V([0, -.02, -.02])), one(k));
  ['L', 'R'].forEach((q, i) => { const [a, e, h, l, n, f] = P[q].map(S), G = ['sh', 'el', 'ha', 'hip', 'knee', 'ank'].map(x => V(J[x + q])), foot = f.y - lo; X[3 + i * 2] = seg(a, e, G[0], G[1]); X[4 + i * 2] = seg(e, h, G[1], G[1].clone().lerp(G[2], .88)); X[7 + i * 2] = seg(l, n, G[3], G[4]); X[8 + i * 2] = seg(n, f, G[4], G[5]); X[11 + i] = flat(f, G[5], new T.Vector3(k, G[5].y / foot, k)); });
  return prims.map(p => { const np = [], nn = [], w = []; for (let v = 0; v < p.w.length; v++) { const s = V(p.p.slice(v * 3, v * 3 + 3)), n = V(p.n.slice(v * 3, v * 3 + 3)), a = new T.Vector3(), b = new T.Vector3(), B = {}; for (const [nm, g] of p.w[v]) for (const x of [rig.seg(nm)].flat()) { const gg = g / [rig.seg(nm)].flat().length; a.addScaledVector(X[x].pos(s), gg); b.addScaledVector(X[x].nor(n), gg); const y = x > 10 ? x === 11 ? 8 : 10 : x; B[y] = (B[y] || 0) + gg; } b.normalize(); np.push(...a.toArray()); nn.push(...b.toArray()); w.push(Object.entries(B).map(([x, g]) => [+x, g]).sort((x, y) => y[1] - x[1]).slice(0, 4)); } return { ...p, p: np, n: nn, w }; });
}
/** 整体缩放并落地；静态模型不带权重 */
function rigid(g, d) {
  for (const [n, r] of Object.entries(d.turn || {})) g.nodes[n].rotation.set(...r); let at = {}, prims; if (!d.bones) prims = g.prims(); else ({ at, prims } = g.bind());
  prims = prims.filter(p => d.tiles[p.mat]); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of prims) p.p.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const s = d.scale, o = [(lo[0] + hi[0]) / 2, d.center ? (lo[1] + hi[1]) / 2 : lo[1] + (d.sink || 0) / s, (lo[2] + hi[2]) / 2], mv = (v, c) => (v - o[c]) * s;
  return { bones: d.bones?.(n => at[n].map(mv)), ps: prims.map(p => ({ ...p, p: p.p.map((v, i) => mv(v, i % 3)), w: d.bones && p.w.map(l => { const B = {}; for (const [n, x] of l) B[d.seg(n)] = (B[d.seg(n)] || 0) + x; return Object.entries(B).map(([a, x]) => [+a, x]).sort((a, b) => b[1] - a[1]); }) })) };
}
const px = (buf, w, h) => execFileSync('ffmpeg', ['-v', 'error', '-i', '-', '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: buf, maxBuffer: 1 << 28 });
function atlas(name, g, d) {
  const N = d.px, o = Buffer.alloc(N * N * 3, 40), u = N / 8; for (const [m, [x, y, w, h]] of Object.entries(d.tiles)) { const b = baseOf(g.j.materials[m]), t = d.tint?.[m] || [1, 1, 1], W = w * u, H = h * u, s = b.tex === undefined ? null : px(g.image(b.tex), W, H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = (j * W + i) * 3, v = [0, 1, 2].map(c => s ? s[q + c] : 255 * b.col[c] ** .4545), l = v[0] * .3 + v[1] * .59 + v[2] * .11; for (let c = 0; c < 3; c++) o[((y * u + j) * N + x * u + i) * 3 + c] = Math.min(255, (l + (v[c] - l) * (d.sat ?? 1)) * t[c]); } }
  const f = path.join(OUT, `m_${name}.tmp.png`); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${N}x${N}`, '-i', '-', f], { input: o }); execFileSync('cwebp', ['-quiet', '-q', 84, '-sharp_yuv', f, '-o', path.join(OUT, `m_${name}.webp`)]); rmSync(f);
}
const chunks = []; let off = 0; const json = {}, put = a => { const b = Buffer.from(a.buffer), o = off, pad = (4 - b.length % 4) % 4; chunks.push(b, Buffer.alloc(pad)); off += b.length + pad; return o; };
for (const [name, d] of Object.entries(DEF)) {
  const g = readGlb(`${SRC}/${d.src}/m.glb`); let ps, bones; if (d.rig) { const { at, prims } = g.bind(); ps = repose(at, prims.filter(p => d.tiles[p.mat] && !d.skip?.test(p.name)), RIG[d.rig], poseOf(name).J, d); } else ({ ps, bones } = rigid(g, d));
  for (const p of ps) if (d.pre?.[p.name]) p.i = simplify(p.p, p.i, d.pre[p.name]); const skin = !!ps[0].w;
  const A = [[[], 3], [[], 3], [[], 2], [[], 4], [[], 4]]; let I = []; // 位置 法线 贴图坐标 骨骼号 权重
  for (const p of ps) { const base = A[0][0].length / 3, [x, y, w, h] = d.tiles[p.mat]; for (const v of p.p) A[0][0].push(v); for (const v of p.n) A[1][0].push(v); p.u.forEach((v, i) => A[2][0].push(((i % 2 ? y : x) + Math.min(1, Math.max(0, v)) * (i % 2 ? h : w)) / 8)); for (const w4 of p.w || []) for (let e = 0; e < 4; e++) { A[3][0].push(w4[e]?.[0] || 0); A[4][0].push(w4[e]?.[1] || 0); } for (const i of p.i) I.push(i + base); }
  const was = I.length / 3; I = compact(simplify(A[0][0], I, d.faces), skin ? A : A.slice(0, 3)); const [p, n, u, si, sw] = A.map(a => a[0]), nv = p.length / 3; if (nv > 65535) throw new Error(name + ' 顶点过多');
  const w = new Uint8Array(nv * 4); if (skin) for (let v = 0; v < nv; v++) { const q = sw.slice(v * 4, v * 4 + 4), s = q.reduce((a, b) => a + b, 0) || 1, r = q.map(x => Math.round(x / s * 255)); r[0] += 255 - r.reduce((a, b) => a + b, 0); w.set(r, v * 4); }
  json[name] = { nv, ni: I.length, p: put(Float32Array.from(p)), n: put(Int8Array.from(n, v => Math.round(v * 127))), u: put(Uint16Array.from(u, v => Math.round(v * 65535))), ...(skin && { s: put(Uint8Array.from(si)), w: put(w) }), ...(bones && { hold: d.hold, bones: bones.map(([p, v]) => [p, v.map(x => +x.toFixed(4))]) }), i: put(Uint16Array.from(I)) };
  atlas(name, g, d); let hi = 0; for (let i = 1; i < p.length; i += 3) hi = Math.max(hi, p[i]); console.log(name, d.src, was + '→' + I.length / 3 + ' 面', nv + ' 点', '高', hi.toFixed(2));
}
writeFileSync(path.join(OUT, 'models.bin'), Buffer.concat(chunks)); writeFileSync(path.join(OUT, 'models.json'), JSON.stringify(json)); console.log('合计', (off / 1024).toFixed(0) + ' KB');
