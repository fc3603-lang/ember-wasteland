// 离线转换：非人形怪物 -> assets/beast_*.bin（网格 + 逐帧蒙皮矩阵）、beasts.json、a_*.webp。
// 自带动画的模型直接取样；没有骨骼的（剥皮犬、爬虫）在这里绑骨并用反解算出动作。用法：node bake-beast.mjs 原始目录 [名称…]
import { writeFileSync, readFileSync, existsSync } from 'node:fs'; import path from 'node:path';
import * as T from '../vendor/three/three.module.js'; import { readGlb } from './glb.mjs'; import { simplify, compact, weld } from './simplify.mjs'; import { atlas } from './atlas.mjs';
const SRC = process.argv[2], ONLY = process.argv.slice(3), OUT = path.join(import.meta.dirname, '../assets'), V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), VA = a => V(...a), M = () => new T.Matrix4(), Q = () => new T.Quaternion(), X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
const TAU = Math.PI * 2, ease = t => t * t * (3 - 2 * t), cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, turnX = v => V(-v.z, v.y, v.x); // turnX：原模型面朝 +x 时转到 +z
/** 按关键时刻插值：[[时刻, 值], …]，两端平缓 */
const key = (t, k) => { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) return lerp(k[i - 1][1], k[i][1], ease((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))); return k.at(-1)[1]; };

/* clips：名称 -> [原动画名, 起, 止（秒）, 选项]；legs：每条腿的骨头（胯、膝、梢）；merge：并入哪根骨头；yaw 原模型朝向 */
const HOUND = { pelvis: [-1, 0, .4, -.1], chest: [0, 0, .46, .158], neck: [1, 0, .51, .243], head: [2, 0, .56, .335], jaw: [3, 0, .5, .36], t1: [0, 0, .425, -.152], t2: [5, 0, .305, -.243], t3: [6, 0, .18, -.33] };
for (const [q, s] of [['L', 1], ['R', -1]]) { const n = Object.keys(HOUND).length; Object.assign(HOUND, { ['sh' + q]: [1, .105 * s, .4, .176], ['el' + q]: [n, .13 * s, .268, .12], ['wr' + q]: [n + 1, .145 * s, .09, .19], ['hp' + q]: [0, .085 * s, .39, -.1], ['kn' + q]: [n + 3, .115 * s, .24, -.055], ['hk' + q]: [n + 4, .135 * s, .175, -.19], ['ft' + q]: [n + 5, .15 * s, .04, -.146] }); }
const SPIDER = [[[-.186, -.158], [-.334, -.334], [-.445, -.455]], [[-.01, -.186], [.046, -.362], [.083, -.482]], [[.12, -.12], [.297, -.195], [.4, -.282]], [[.13, .1], [.315, .145], [.445, .195]], [[-.01, .186], [0, .334], [.01, .482]], [[-.186, .13], [-.3, .325], [-.386, .445]]].map(l => l.map(([x, z], i) => V(-z, [-.05, .11, -.3][i], x)));
const DEF = {
  mother: { src: 'queen', L: 3.7, faces: 9000, px: 1024, tiles: { 1: [0, 0, 5, 5], 2: [5, 0, 3, 3], 3: [5, 3, 2, 2], 0: [0, 5, 3, 3] }, em: { 3: [255, 74, 30] }, rough: { all: 90 }, merge: { Bone: '_rootJoint' }, legs: /^Leg_(Fore|Mid|Back)_1/, die: { roll: 2.7, curl: .9 },
    clips: { idle: ['Basic Idle', 0, 5.27, { loop: 1 }], walk: ['Walk Cycle', 0, 1.96, { loop: 1 }], bite: ['Take Damage', 0, 1.2], vomit: ['Vomit Attack', 0, 5.2], egg: ['Lay Egg', 0, 5.2], leap: ['Leap', 0, 3.75, { flat: 1 }] } },
  swarm: { src: 'bdrone', L: 1.05, faces: 2200, px: 512, tiles: { 0: [0, 0, 4, 4], 3: [4, 0, 4, 4], 1: [0, 4, 3, 3], 2: [3, 4, 1, 1], 4: [4, 4, 2, 2], 5: [4, 6, 2, 2] }, em: { 4: [255, 80, 30] }, rough: { all: 90 }, legs: /^Leg_(Front|Mid|Back)_1/, die: { roll: 1.8, curl: 1 },
    merge: { Root: '_rootJoint', Spine_3: '_rootJoint', Pincer_L: 'Pincer_Jaw_L', Pincer_R: 'Pincer_Jaw_R', Under_Jaw: 'Head', Leg_Mid_3_L: 'Leg_Mid_2_L', Leg_Mid_3_R: 'Leg_Mid_2_R', Leg_Back_3_L: 'Leg_Back_2_L', Leg_Back_3_R: 'Leg_Back_2_R' },
    clips: { idle: ['Defensive Idle', 0, 5, { loop: 1 }], walk: ['Walk', 0, 2.46, { loop: 1 }], bite: ['Light Attack', 0, 1] } },
  omega: { src: 'tank', L: 4.1, yaw: .785, faces: 11000, px: 1024, rigid: 1, tiles: { 2: [0, 0, 7, 7], 1: [7, 0, 1, 1], 0: [7, 1, 1, 1] }, em: { 1: [255, 42, 30] }, tint: { 2: [1.45, 1.4, 1.35] }, top: 112, rough: { all: 110 }, legs: /^L\dS1$|^L01S01/, die: { roll: .16, curl: -.42 },
    clips: { walk: ['Walk', 0, .1] }, gait: tank },
  hound: { faces: 7000, px: 1024, tiles: { 0: [0, 0, 8, 8] }, rough: { all: 80 }, scale: 2.05, rig: hound, die: { roll: 1.5, curl: .25 } },
  crawler: { src: 'spider', faces: 3600, px: 512, tiles: { 0: [0, 0, 8, 8] }, tint: { 0: [1.7, 1.6, 1.5] }, rough: { all: 105 }, scale: 1.35, turn: 1, rig: spider, die: { roll: .22, curl: -.5 } },
};

/* ---------- 没有骨骼的模型：绑骨与动作 ---------- */
/** 骨架：rest 为静止位置；pose(fn) 得到一帧的蒙皮矩阵 */
class Rig {
  constructor(par, rest) { this.par = par; this.P = rest; this.W = rest.map(() => V()); this.R = rest.map(Q); }
  /** 从父骨头算出位置；q 为在父骨头基础上再转多少（世界轴） */
  set(i, q) { const p = this.par[i]; if (p >= 0) { this.W[i].copy(this.P[i]).sub(this.P[p]).applyQuaternion(this.R[p]).add(this.W[p]); this.R[i].copy(this.R[p]); } else { this.W[i].copy(this.P[i]); this.R[i].identity(); } if (q) this.R[i].multiply(q); return this; }
  /** 两段反解：a、b 两根骨头，末端 e 到 target；弯曲方向保持静止时的样子，随 ref 骨头转动 */
  ik(a, b, e, target, ref) {
    this.set(a); const P = this.P, l1 = P[a].distanceTo(P[b]), l2 = P[b].distanceTo(P[e]), d = target.clone().sub(this.W[a]), D = cl(d.length(), Math.abs(l1 - l2) * 1.05, (l1 + l2) * .997); d.normalize();
    const r1 = P[b].clone().sub(P[a]).normalize(), r2 = P[e].clone().sub(P[b]).normalize(), rd = P[e].clone().sub(P[a]).normalize(), pole = r1.clone().addScaledVector(rd, -r1.dot(rd)).applyQuaternion(ref); pole.addScaledVector(d, -pole.dot(d)).normalize();
    const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), u = d.clone().multiplyScalar(x).addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - x * x))), f = d.clone().multiplyScalar(D).sub(u).normalize(); u.normalize();
    const n0 = V().crossVectors(r1, r2).normalize(), n1 = V().crossVectors(u, f).normalize(), basis = (y, n) => M().makeBasis(n, y, V().crossVectors(n, y)), map = (y0, y1) => Q().setFromRotationMatrix(basis(y1, n1).multiply(basis(y0, n0).transpose())); this.R[a].copy(map(r1, u)); const p = this.par[b]; this.W[b].copy(P[b]).sub(P[p]).applyQuaternion(this.R[p]).add(this.W[p]); this.R[b].copy(map(r2, f));
  }
  mats() { return this.P.map((p, i) => M().makeTranslation(this.W[i]).multiply(M().makeRotationFromQuaternion(this.R[i])).multiply(M().makeTranslation(p.clone().negate()))); }
}
const rot = (x = 0, y = 0, z = 0) => Q().setFromEuler(new T.Euler(x, y, z, 'YXZ'));
/** 权重沿表面抹匀；W 为每个点的 { 骨号: 权重 } */
function smooth(p, I, W, n) { const id = new Map(), g = []; for (let v = 0; v < W.length; v++) { const k = [0, 1, 2].map(a => Math.round(p[v * 3 + a] * 2e3)).join(); if (!id.has(k)) id.set(k, id.size); g.push(id.get(k)); } let C = Array.from({ length: id.size }, () => null); W.forEach((w, v) => C[g[v]] ||= w); const E = C.map(() => new Set()); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = g[I[t + e]], b = g[I[t + (e + 1) % 3]]; E[a].add(b); E[b].add(a); }
  for (let z = 0; z < n; z++) C = C.map((w, v) => { const o = {}, h = E[v].size || 1; let s = 0; for (const k in w) o[k] = w[k] * h; for (const e of E[v]) for (const k in C[e]) o[k] = (o[k] || 0) + C[e][k]; for (const k in o) s += o[k]; for (const k in o) o[k] /= s; return o; }); return W.map((_, v) => C[g[v]]); }
const clip = (dur, loop, fn, L = 0) => { const n = Math.max(12, Math.round(dur * 24)), f = []; for (let i = 0; i < n; i++) f.push(fn(i / (loop ? n : n - 1))); return { dur, loop, f, L }; };

function hound(p, I, k) {
  const names = Object.keys(HOUND), B = Object.fromEntries(names.map((n, i) => [n, i])), P = names.map(n => VA(HOUND[n].slice(1)).multiplyScalar(k)), par = names.map(n => HOUND[n][0]), r = new Rig(par, P);
  const end = { head: [0, .56, .48], jaw: [0, .45, .43], t3: [0, .25, -.48], wrL: [.155, .01, .25], wrR: [-.155, .01, .25], ftL: [.155, .01, -.09], ftR: [-.155, .01, -.09] }, next = { pelvis: 'chest', chest: 'neck', neck: 'head', t1: 't2', t2: 't3' }; for (const q of 'LR') Object.assign(next, { ['sh' + q]: 'el' + q, ['el' + q]: 'wr' + q, ['hp' + q]: 'kn' + q, ['kn' + q]: 'hk' + q, ['hk' + q]: 'ft' + q });
  const seg = names.map((n, i) => [P[i], end[n] ? VA(end[n]).multiplyScalar(k) : P[B[next[n]]]]), fat = names.map(n => ({ pelvis: 1.7, chest: 1.9, neck: 1.35, head: 1.25 })[n] || 1), W = [], v = V(), L = new T.Line3(), c = V();
  for (let i = 0; i < p.length; i += 3) { v.fromArray(p, i); const o = {}; names.forEach((n, b) => { const left = /L$/.test(n), right = /R$/.test(n); if (left && v.x < .015 * k || right && v.x > -.015 * k) return; if (n === 'jaw' && !(v.z > .36 * k && v.y < .5 * k + (v.z - .36 * k) * -.35)) return; if (n === 'head' && v.z > .37 * k && v.y < .485 * k) return; L.set(...seg[b]).closestPointToPoint(v, true, c); o[b] = (Math.max(.004 * k, c.distanceTo(v) / fat[b])) ** -5; }); const s = Object.values(o).reduce((a, b) => a + b, 0); for (const b in o) if ((o[b] /= s) < .03) delete o[b]; W.push(o); }
  const w = smooth(p, I, W, 5), H = v => v * k;
  const legs = [['L', 1, 0], ['R', 1, 1], ['L', 0, 2], ['R', 0, 3]];
  /** o.foot(i) -> [前后, 高, 掌的俯仰, 侧向]，i：0左前 1右前 2左后 3右后 */
  const pose = o => { const { y = 0, z = 0, pel = [0, 0, 0], ch = [0, 0, 0], nk = [0, 0, 0], hd = [0, 0, 0], jaw = 0, tail = [0, 0], foot } = o; r.set(0, rot(...pel)); r.W[0].y += H(y); r.W[0].z += H(z); r.set(B.chest, rot(...ch)).set(B.neck, rot(...nk)).set(B.head, rot(...hd)).set(B.jaw, rot(jaw)); for (const [i, f] of [[B.t1, .5], [B.t2, .8], [B.t3, 1]]) r.set(i, rot(tail[0] * f, tail[1] * f, 0));
    for (const [q, front, i] of legs) { const [fz, fy, pitch, fx = 0] = foot(i), t = front ? B['wr' + q] : B['ft' + q], toe = VA(end[(front ? 'wr' : 'ft') + q]).multiplyScalar(k), R = rot(pitch), at = toe.clone().add(V(H(fx), H(fy), H(fz))), jt = P[t].clone().sub(toe).applyQuaternion(R).add(at);
      if (front) { r.ik(B['sh' + q], B['el' + q], t, jt, r.R[B.chest]); r.set(t); r.R[t].copy(R); } else { const hk = B['hk' + q], Rh = rot(pitch * .75 + o.hock?.(i) || 0), h = P[hk].clone().sub(P[t]).applyQuaternion(Rh).add(jt); r.ik(B['hp' + q], B['kn' + q], hk, h, r.R[0]); r.set(hk); r.R[hk].copy(Rh); r.set(t); r.R[t].copy(R); } } return r.mats(); };
  /** 落脚轨迹：着地段匀速后移，离地段抬脚前摆 */
  const step = (ph, duty, s, h) => { const q = ((ph % 1) + 1) % 1; if (q < duty) { const t = q / duty; return [lerp(s / 2, -s / 2, t), 0, t > .7 ? (t - .7) * 1.6 : 0]; } const t = (q - duty) / (1 - duty); return [lerp(-s / 2, s / 2, ease(t)), h * Math.sin(Math.PI * t), key(t, [[0, .48], [.35, 1.1], [.8, -.25], [1, 0]])]; };
  const S = Math.sin, br = t => S(t * TAU);
  const clips = {
    idle: clip(4, 1, t => pose({ y: -.02 + br(t * 2) * .004, pel: [br(t * 2) * .012, 0, br(t) * .02], ch: [br(t * 2) * .02, br(t) * .05, 0], nk: [.12 + br(t * 2) * .03, br(t) * .28, 0], hd: [-.05, br(t) * .2, br(t + .2) * .06], jaw: -.18 + br(t * 8) * .07, tail: [br(t * 2 + .2) * .06, br(t * 2) * .32], foot: () => [0, 0, 0] })),
    walk: clip(.62, 1, t => pose({ y: -.03 + Math.abs(br(t)) * .012, pel: [0, br(t) * .06, br(t) * .05], ch: [0, -br(t) * .1, -br(t) * .06], nk: [.2 + br(t * 2) * .05, br(t) * .05, 0], hd: [-.12 - br(t * 2) * .04, 0, 0], jaw: -.12, tail: [.15, br(t + .25) * .25], foot: i => step(t + [0, .5, .54, .04][i], .52, .27, .06) }), .27 / .52 * k),
    run: clip(.44, 1, t => { const c = br(t + .08); return pose({ y: -.045 + br(t + .42) * .035, pel: [-c * .3, 0, br(t) * .04], ch: [c * .42, 0, -br(t) * .05], nk: [.3 - c * .22, 0, 0], hd: [-.22 + c * .1, 0, 0], jaw: .02, tail: [.4 + c * .25, br(t) * .12], foot: i => { const [z, y, q] = step(t + [.42, .3, .98, .86][i], .3, .42, .1); return [z + (i < 2 ? .03 : .02), y, q]; } }); }, .42 / .3 * k),
    leap: clip(.95, 0, t => { const c = key(t, [[0, 0], [.32, 1], [.42, 0]]), a = key(t, [[.36, 0], [.5, 1], [.74, .8], [.86, 0]]); return pose({ y: -.13 * c - .06 * key(t, [[.8, 0], [.88, 1], [1, .3]]), z: -.05 * c, pel: [-.16 * c - .12 * a, 0, 0], ch: [.3 * c - .1 * a, 0, 0], nk: [.3 * c - .1 * a, 0, 0], hd: [-.35 * c - .1 * a, 0, 0], jaw: lerp(-.3, .22, Math.max(c, a)), tail: [.6 * a - .15 * c, 0], foot: i => i < 2 ? [.17 * a, .2 * a, -.5 * a] : [-.2 * a, .13 * a, 1.1 * a] }); }),
  };
  return { P, w, clips, legs: [['shL', 'elL', 'wrL'], ['shR', 'elR', 'wrR'], ['hpL', 'knL', 'hkL', 'ftL'], ['hpR', 'knR', 'hkR', 'ftR']].map(l => l.map(n => B[n])), limp: [[B.neck, .3], [B.jaw, .15], [B.t1, .3]] };
}
function spider(p, I, k) {
  const L = SPIDER.map(l => l.map(v => v.clone().multiplyScalar(k))), P = [V(0, 0, 0), ...L.flatMap(l => [l[0], l[1]]), ...L.map(l => l[2])], par = [-1, ...L.flatMap((_, i) => [0, 1 + i * 2]), ...L.map((_, i) => 2 + i * 2)], r = new Rig(par, P), W = [], sm = (v, a, b) => ease(cl((v - a) / (b - a)));
  for (let i = 0; i < p.length; i += 3) { const x = p[i], z = p[i + 2]; let o = { 0: 1 }, best = .1 * k; L.forEach(([h, n, t], j) => { let d = Math.hypot(n.x - h.x, n.z - h.z), ux = (n.x - h.x) / d, uz = (n.z - h.z) / d, s = ((x - h.x) * ux + (z - h.z) * uz) / d, e; if (s > 1) { const D = Math.hypot(t.x - n.x, t.z - n.z), a = (t.x - n.x) / D, b = (t.z - n.z) / D; e = Math.abs((x - n.x) * b - (z - n.z) * a); } else e = Math.abs((x - h.x) * uz - (z - h.z) * ux); if (s < 0 || e > best) return; best = e; const leg = sm(s, .02, .22), low = sm(s, .9, 1.05); o = { 0: 1 - leg, [1 + j * 2]: leg * (1 - low), [2 + j * 2]: leg * low }; for (const b in o) if (!o[b]) delete o[b]; }); W.push(o); }
  const pose = (y, rx, ry, rz, foot) => { r.set(0, rot(rx, ry, rz)); r.W[0].y += y * k; L.forEach((l, j) => { const [dx, dy, dz] = foot(j); r.ik(1 + j * 2, 2 + j * 2, 13 + j, l[2].clone().add(V(dx * k, dy * k, dz * k)), r.R[0]); }); return r.mats().slice(0, 13); }, S = t => Math.sin(t * TAU);
  const step = (ph, s, h) => { const q = ((ph % 1) + 1) % 1, d = .55; if (q < d) return [0, 0, lerp(s / 2, -s / 2, q / d)]; const t = (q - d) / (1 - d); return [0, h * Math.sin(Math.PI * t), lerp(-s / 2, s / 2, ease(t))]; };
  return { P: P.slice(0, 13), w: W, legs: L.map((_, j) => [1 + j * 2, 2 + j * 2]), clips: {
    idle: clip(3, 1, t => pose(S(t) * .012, S(t) * .02, S(t + .3) * .04, 0, () => [0, 0, 0])),
    walk: clip(.36, 1, t => pose(.02 + S(t * 2) * .012, S(t * 2) * .03, 0, S(t) * .04, j => step(t + (j % 2) * .5, .34, .1)), .34 / .55 * k),
    arm: clip(.65, 0, t => pose(key(t, [[0, 0], [.4, -.12], [1, .14]]) + S(t * 9) * .012 * t, -.12 * t, S(t * 7) * .05 * t, 0, () => [0, 0, 0])),
  } };
}

/** 四足机甲：自带动画是一整段展示片，只借它首帧的站姿，走路、开炮、砸地都用反解重算 */
function tank(m) {
  const base = m.clips.walk.f[0], v = V(), at = b => m.P[b].clone().applyMatrix4(base[b]), bone = m.w.map(w => +Object.keys(w)[0]), nm = base.map(x => new T.Matrix3().getNormalMatrix(x)); m.P = m.P.map((_, b) => at(b));
  for (let i = 0; i < bone.length; i++) { v.fromArray(m.p, i * 3).applyMatrix4(base[bone[i]]).toArray(m.p, i * 3); v.fromArray(m.n, i * 3).applyMatrix3(nm[bone[i]]).normalize().toArray(m.n, i * 3); }
  const nb = m.P.length, turret = 2, tips = m.legs.map(([, b]) => { const l = V(0, 1e9), s = V(); let n = 0; bone.forEach((q, i) => { if (q === b && m.p[i * 3 + 1] < l.y) l.fromArray(m.p, i * 3); }); bone.forEach((q, i) => { if (q === b && m.p[i * 3 + 1] < l.y + .08) { s.add(v.fromArray(m.p, i * 3)); n++; } }); return s.divideScalar(n).setY(l.y); });
  const par = m.P.map((_, b) => b === 0 ? -1 : b === 1 ? 0 : 1); m.legs.forEach(([a, b]) => { par[b] = a; }); const r = new Rig([...par, ...m.legs.map(l => l[1])], [...m.P, ...tips]), S = t => Math.sin(t * TAU);
  const pose = ({ y = 0, z = 0, q = [0, 0, 0], tq = [0, 0, 0], tz = 0, foot = () => [0, 0, 0] }) => { r.set(0, rot(...q)); r.W[0].y += y; r.W[0].z += z; r.set(1).set(turret, rot(...tq)); r.W[turret].add(V(0, 0, tz)); m.legs.forEach(([a, b], j) => r.ik(a, b, nb + j, tips[j].clone().add(VA(foot(j))), r.R[0])); return r.mats().slice(0, nb); };
  const order = tips.map(t => t.x * t.z > 0 ? 0 : .5), front = tips.map(t => t.z > 0), step = ph => { const q = ((ph % 1) + 1) % 1, d = .6; if (q < d) return [0, 0, lerp(.5, -.5, q / d)]; const t = (q - d) / (1 - d); return [0, .42 * Math.sin(Math.PI * t), lerp(-.5, .5, ease(t))]; };
  m.clips = {
    idle: clip(4, 1, t => pose({ y: S(t) * .03, q: [0, 0, S(t + .2) * .012], tq: [S(t * 2) * .02, S(t) * .22, 0] })),
    walk: clip(1.1, 1, t => pose({ y: -.05 + S(t * 2 + .1) * .05, q: [S(t * 2) * .025, S(t) * .04, S(t) * .03], tq: [-S(t * 2 - .1) * .03, -S(t) * .04, 0], foot: j => step(t + order[j]) }), 1 / .6),
    shot: clip(.34, 0, t => { const k = key(t, [[0, 0], [.12, 1], [1, 0]]); return pose({ y: -.05 * k, z: -.09 * k, q: [-.05 * k, 0, 0], tq: [-.05 * k, 0, 0], tz: -.2 * k }); }),
    slam: clip(1.25, 0, t => { const up = key(t, [[0, 0], [.45, 1], [.62, 1], [.68, 0]]), hit = key(t, [[.64, 0], [.7, 1], [1, 0]]); return pose({ y: .45 * up - .38 * hit, z: -.25 * up, q: [-.34 * up + .06 * hit, 0, 0], tq: [.1 * up, 0, 0], foot: j => front[j] ? [0, .95 * up, .25 * up] : [0, 0, 0] }); }),
  }; m.limp = [[turret, .22]];
}

/* ---------- 自带骨骼与动画的模型 ---------- */
function sampled(g, d) {
  const j = g.j, sk = j.skins[0], nm = i => g.nodes[i].name.replace(/_0?\d+$/, ''), IB = g.acc(sk.inverseBindMatrices), joints = sk.joints, up = i => g.nodes.indexOf(g.nodes[i].parent), isJ = new Set(joints);
  const play = (name, t) => { const a = j.animations.find(a => a.name === name); for (const c of a.channels) { const s = a.samplers[c.sampler], ti = s.ti ||= g.acc(s.input), vo = s.vo ||= g.acc(s.output), C = vo.length / ti.length, o = g.nodes[c.target.node]; let i = 0; while (i < ti.length - 2 && ti[i + 1] <= t) i++; const n = Math.min(i + 1, ti.length - 1), f = n === i ? 0 : cl((t - ti[i]) / (ti[n] - ti[i])), A = Array.from(vo.slice(i * C, i * C + C)), Bv = Array.from(vo.slice(n * C, n * C + C)); if (c.target.path === 'rotation') o.quaternion.fromArray(A).slerp(Q().fromArray(Bv), f); else o[c.target.path === 'scale' ? 'scale' : 'position'].fromArray(A).lerp(VA(Bv), f); } g.root.updateMatrixWorld(true); };
  const first = (d.clips.idle || d.clips.walk); play(first[0], first[1]); const J0 = joints.map(i => g.nodes[i].matrixWorld.clone()), ib = joints.map((_, k) => M().fromArray(IB, k * 16));
  // 收集顶点：蒙皮网格留在绑定姿势，刚性挂件归它上面最近的骨头
  const parts = []; j.nodes.forEach((n, ni) => { if (n.mesh === undefined) return; for (const pr of j.meshes[n.mesh].primitives) { if (!d.tiles[pr.material]) continue; const A = pr.attributes, p = g.acc(A.POSITION), nn = g.acc(A.NORMAL), u = g.acc(A.TEXCOORD_0), i = [...g.acc(pr.indices)], w = []; if (n.skin !== undefined) { const J = g.acc(A.JOINTS_0), W = g.acc(A.WEIGHTS_0); for (let v = 0; v < J.length; v += 4) w.push([0, 1, 2, 3].filter(e => W[v + e] > 0).map(e => [J[v + e], W[v + e]])); parts.push({ mat: pr.material, p, n: nn, u, i, w }); } else { let q = ni; while (!isJ.has(q)) q = up(q); const k = joints.indexOf(q); parts.push({ mat: pr.material, p, n: nn, u, i, w: p.reduce((a, _, x) => (x % 3 || a.push([[k, 1]]), a), []), m: ib[k].clone().invert().multiply(g.nodes[q].matrixWorld.clone().invert()).multiply(g.nodes[ni].matrixWorld) }); } } });
  // C：绑定空间 -> 首帧世界；S：转向、缩放、落地
  const C = J0[2].clone().multiply(ib[2]), skin0 = J0.map((m, k) => m.clone().multiply(ib[k])), v = V(), q = V(), lo = V(1e9, 1e9, 1e9), hi = V(-1e9, -1e9, -1e9), ry = M().makeRotationY(d.yaw || 0);
  for (const s of parts) for (let a = 0; a < s.p.length; a += 3) { v.fromArray(s.p, a); if (s.m) v.applyMatrix4(s.m); q.set(0, 0, 0); let W = 0; for (const [b, x] of s.w[a / 3]) { q.addScaledVector(v.clone().applyMatrix4(skin0[b]), x); W += x; } q.divideScalar(W).applyMatrix4(ry); lo.min(q); hi.max(q); }
  const k = d.L / Math.max(hi.z - lo.z, d.rigid ? hi.x - lo.x : 0), root = V().setFromMatrixPosition(J0[d.rigid ? 1 : 0]).applyMatrix4(ry), mid = d.rigid ? root : lo.clone().add(hi).multiplyScalar(.5), S = M().makeScale(k, k, k).multiply(M().makeTranslation(-mid.x, -lo.y, -mid.z)).multiply(ry), SC = S.clone().multiply(C), iSC = SC.clone().invert();
  // 骨头合并：末梢按首帧的相对位置粘到上一节
  const names = joints.map(nm), to = names.map((n, i) => { let t = i; while (d.merge?.[names[t]] !== undefined) t = names.indexOf(d.merge[names[t]]); return t; }), used = new Set(); for (const s of parts) for (const w of s.w) for (const [b, x] of w) if (x > .02) used.add(to[b]); used.add(0);
  const keep = [...used].sort((a, b) => a - b), idx = Object.fromEntries(keep.map((b, i) => [b, i])), stick = to.map((t, b) => t === b ? null : skin0[t].clone().invert().multiply(skin0[b]));
  const A = { p: [], n: [], u: [], w: [], i: [] }, nm3 = new T.Matrix3().getNormalMatrix(SC); for (const s of parts) { const base = A.w.length, [tx, ty, tw, th] = d.tiles[s.mat], mn = s.m && new T.Matrix3().getNormalMatrix(s.m); for (let a = 0; a < s.p.length; a += 3) { v.fromArray(s.p, a); q.fromArray(s.n, a); if (s.m) { v.applyMatrix4(s.m); q.applyMatrix3(mn); } const w = {}; let W = 0; const pv = V(); for (const [b, x] of s.w[a / 3]) { pv.addScaledVector(stick[b] ? v.clone().applyMatrix4(stick[b]) : v, x); W += x; const o = idx[to[b]] ?? 0; w[o] = (w[o] || 0) + x; } pv.divideScalar(W).applyMatrix4(SC); q.applyMatrix3(nm3).normalize(); A.p.push(pv.x, pv.y, pv.z); A.n.push(q.x, q.y, q.z); for (const o in w) w[o] /= W; A.w.push(w); const fu = x => x < 0 || x > 1 ? x - Math.floor(x) : x; A.u.push((tx + fu(s.u[a / 3 * 2]) * tw) / 8, (ty + fu(s.u[a / 3 * 2 + 1]) * th) / 8); } for (const x of s.i) A.i.push(x + base); }
  const P = keep.map(b => V().setFromMatrixPosition(ib[b].clone().invert()).applyMatrix4(SC));
  const now = () => keep.map(b => S.clone().multiply(g.nodes[joints[b]].matrixWorld).multiply(ib[b]).multiply(iSC)), clips = {};
  for (const [n, [name, a, b, o = {}]] of Object.entries(d.clips)) { const N = Math.max(2, Math.round((b - a) * 20)), f = []; let r0; for (let i = 0; i < N; i++) { play(name, a + (b - a) * i / (o.loop ? N : N - 1)); const m = now(); if (o.flat) { const at = P[1].clone().applyMatrix4(m[1]); r0 ||= at.clone(); const dx = M().makeTranslation(r0.x - at.x, Math.min(0, r0.y - at.y), r0.z - at.z); m.forEach(x => x.premultiply(dx)); } f.push(m); } clips[n] = { dur: b - a, loop: o.loop || 0, f, L: 0 }; }
  const pn = keep.map(b => names[b]), legs = keep.flatMap((b, i) => d.legs.test(names[b]) ? [[i, ...keep.flatMap((c, e) => { let x = joints[c]; while (x >= 0 && x !== joints[b]) x = up(x); return c !== b && x === joints[b] ? [e] : []; })]] : []); console.log('  骨头', pn.join(' ')); return { ...A, P, clips, legs };
}

/* ---------- 共用：倒地动作、步幅、写文件 ---------- */
/** 倒地：身体翻倒，腿蜷缩（curl 为负则向外瘫开），始终贴着地面 */
function die(m, { roll, curl }) {
  const base = m.clips.idle?.f[0] || m.clips.walk.f[0], v = V(), pick = []; for (let i = 0; i < m.w.length; i += 5) pick.push(i); const c0 = V().setFromMatrixPosition(base[0].clone().multiply(M().makeTranslation(m.P[0])));
  m.clips.die = clip(1.1, 0, t => { const f = base.map(x => x.clone()), e = key(t, [[0, 0], [.55, 1]]), g = key(t, [[0, 0], [.75, 1]]) + (t > .55 ? Math.sin((t - .55) * 20) * .05 * (1 - t) : 0);
    for (const l of m.legs) l.forEach((b, n) => { const at = m.P[b].clone().applyMatrix4(f[b]), out = m.P[l.at(-1)].clone().applyMatrix4(base[l.at(-1)]).sub(m.P[l[0]].clone().applyMatrix4(base[l[0]])).setY(0); if (out.length() < .02) out.set(0, 0, -1); const R = M().makeTranslation(at).multiply(M().makeRotationAxis(V().crossVectors(out.normalize(), Y).normalize(), -curl * g * (n ? .8 : 1))).multiply(M().makeTranslation(at.clone().negate())); for (const x of l.slice(n)) f[x].premultiply(R); });
    for (const [b, a] of m.limp || []) { const at = m.P[b].clone().applyMatrix4(f[b]); f[b].premultiply(M().makeTranslation(at).multiply(M().makeRotationX(a * g)).multiply(M().makeTranslation(at.negate()))); }
    const D = M().makeTranslation(c0).multiply(M().makeRotationZ(roll * e)).multiply(M().makeRotationX(.08 * e)).multiply(M().makeTranslation(c0.clone().negate())); f.forEach(x => x.premultiply(D)); const lowest = F => { let y = 1e9; for (const i of pick) { let h = 0; for (const b in m.w[i]) h += v.fromArray(m.p, i * 3).applyMatrix4(F[b]).y * m.w[i][b]; y = Math.min(y, h); } return y; }; const dy = -lowest(f); f.forEach(x => x.premultiply(M().makeTranslation(0, dy, 0))); return f; });
}
/** 步幅：脚着地时向后滑过的速度 × 时长，运行时据此定步频 */
function stride(m, c) { const tips = m.legs.map(l => { const b = l.at(-1); let y = 1e9, s = 0; m.w.forEach((w, i) => { if ((w[b] || 0) > .6 && m.p[i * 3 + 1] < y) { y = m.p[i * 3 + 1]; s = i; } }); return [s, b]; }), N = c.f.length, v = []; for (const [i, b] of tips) { const at = c.f.map(f => V().fromArray(m.p, i * 3).applyMatrix4(f[b])), lo = Math.min(...at.map(a => a.y)), hi = Math.max(...at.map(a => a.y)); at.forEach((a, n) => { const d = at[(n + 1) % N]; if (a.y < lo + (hi - lo) * .25 && d.z < a.z) v.push((a.z - d.z) * N); }); } v.sort((a, b) => a - b); return v[v.length >> 1] || 1; }
for (const [name, d] of Object.entries(DEF)) {
  if (ONLY.length && !ONLY.includes(name)) continue; const g = readGlb(`${SRC}/${d.src || name}/m.glb`); let m;
  if (d.rig) { m = { p: [], n: [], u: [], i: [] }; for (const q of g.prims()) { const o = m.p.length / 3; for (let a = 0; a < q.p.length; a += 3) { let v = V().fromArray(q.p, a), n = V().fromArray(q.n, a); if (d.turn) { v = turnX(v); n = turnX(n); } m.p.push(v.x * d.scale, v.y * d.scale, v.z * d.scale); m.n.push(n.x, n.y, n.z); } for (const x of q.u) m.u.push(x); for (const x of q.i) m.i.push(x + o); } } else m = sampled(g, d);
  weld(m, .6); const was = m.i.length / 3, A = [[m.p, 3], [m.n, 3], [m.u, 2], ...(m.w ? [[m.w, 1]] : [])]; m.i = compact(was > d.faces ? simplify(m.p, m.i, d.faces) : m.i, A); [m.p, m.n, m.u] = A.map(a => a[0]); if (m.w) m.w = A[3][0]; else Object.assign(m, d.rig(m.p, m.i, d.scale)); d.gait?.(m);
  if (d.rig) { let lo = 1e9; for (let i = 1; i < m.p.length; i += 3) lo = Math.min(lo, m.p[i]); if (Math.abs(lo) > .01) { const D = M().makeTranslation(0, -lo, 0); for (const c of Object.values(m.clips)) c.f.forEach(f => f.forEach(x => x.premultiply(D))); } }
  die(m, d.die); const nv = m.w.length, nb = m.P.length; if (nb > 22) throw new Error(`${name} 骨头过多：${nb}`); if (nv > 65535) throw new Error(`顶点过多：${nv}，${m.i.length / 3} 面`);
  const si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4); m.w.forEach((w, v) => { const l = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4), s = l.reduce((a, b) => a + b[1], 0), r = l.map(x => Math.round(x[1] / s * 255)); r[0] += 255 - r.reduce((a, b) => a + b, 0); l.forEach(([b], e) => { si[v * 4 + e] = b; sw[v * 4 + e] = r[e]; }); });
  // 文件：点数、索引数、位置、法线、贴图坐标、骨号、权重、索引、各动作逐帧矩阵（每根骨头 12 个数，×4096）
  let at = 0; const F = [], cl2 = {}; for (const [n, c] of Object.entries(m.clips)) { cl2[n] = { o: at, n: c.f.length, dur: +c.dur.toFixed(3), ...(c.loop ? { loop: 1 } : {}), ...(n === 'walk' || n === 'run' ? { L: +(c.L || stride(m, c)).toFixed(3) } : {}) }; for (const f of c.f) for (const x of f) { const e = x.elements; for (let q = 0; q < 4; q++) for (let r = 0; r < 3; r++) F.push(Math.round(cl(e[q * 4 + r] * 4096, -32768, 32767))); } at += c.f.length; }
  const pad = b => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]), B = a => pad(Buffer.from(a.buffer)); writeFileSync(path.join(OUT, `beast_${name}.bin`), Buffer.concat([B(Uint32Array.of(nv, m.i.length)), B(Float32Array.from(m.p)), B(Int8Array.from(m.n, v => Math.round(v * 127))), B(Uint16Array.from(m.u, v => Math.round(cl(v) * 65535))), B(si), B(sw), B(Uint16Array.from(m.i)), B(Int16Array.from(F))]));
  const J = existsSync(OUT + '/beasts.json') ? JSON.parse(readFileSync(OUT + '/beasts.json')) : {}; J[name] = { nb, clips: cl2 }; writeFileSync(OUT + '/beasts.json', JSON.stringify(J)); if (!process.env.NOTEX) atlas(name, g, d); console.log(name, was + '→' + m.i.length / 3 + ' 面', nv + ' 点', nb + ' 骨', at + ' 帧', JSON.stringify(cl2));
}
