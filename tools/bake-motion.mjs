// 离线转换：Quaternius 动作库（CC0）-> 标准骨架动作 assets/motion.bin、motion.json。用法：node bake-motion.mjs 目录（含 ual1/m.glb、ual2/m.glb）
import { writeFileSync } from 'node:fs'; import path from 'node:path';
import * as T from '../vendor/three/three.module.js'; import { readGlb } from './glb.mjs'; import { BONES, PARENT } from '../src/bones.js';
const SRC = process.argv[2], OUT = path.join(import.meta.dirname, '../assets'), FPS = 30;
const NAME = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', ...['l', 'r'].flatMap(s => ['clavicle_', 'upperarm_', 'lowerarm_', 'hand_'].map(n => n + s)), ...['l', 'r'].flatMap(s => ['thigh_', 'calf_', 'foot_', 'ball_'].map(n => n + s))];
/* 游戏内名称: [来源, 原名, 循环, 截取起点, 截取终点] */
const CLIPS = { idle: [1, 'Idle_Loop', 1], aim: [1, 'Pistol_Idle_Loop', 1], walk: [1, 'Walk_Loop', 2], jog: [1, 'Jog_Fwd_Loop', 2], sprint: [1, 'Sprint_Loop', 2], roll: [1, 'Roll'], hit: [1, 'Hit_Chest'], hit2: [1, 'Hit_Head'], die: [1, 'Death01'], reload: [1, 'Pistol_Reload'], cast: [1, 'Spell_Simple_Shoot'], castIdle: [1, 'Spell_Simple_Idle_Loop', 1], blade: [1, 'Sword_Idle', 1],
  cutA: [2, 'Sword_Regular_A'], cutB: [2, 'Sword_Regular_B'], cutC: [2, 'Sword_Regular_C'], lunge: [2, 'Sword_Dash'], throw: [2, 'OverhandThrow'], knock: [2, 'Hit_Knockback'], zidle: [2, 'Zombie_Idle_Loop', 1], zwalk: [2, 'Zombie_Walk_Fwd_Loop', 2], zhit: [2, 'Zombie_Scratch'], punch: [2, 'Melee_Hook'] };
const LIB = {}; for (const k of [1, 2]) {
  const g = readGlb(`${SRC}/ual${k}/m.glb`), sk = g.j.skins[0], ib = g.acc(sk.inverseBindMatrices), idx = NAME.map(n => sk.joints.find(x => g.j.nodes[x].name === n)); if (idx.includes(undefined)) throw new Error('缺骨头 ' + NAME[idx.indexOf(undefined)]);
  const rest = idx.map(x => { const m = new T.Matrix4().fromArray(ib, sk.joints.indexOf(x) * 16).invert(), p = new T.Vector3(), q = new T.Quaternion(); m.decompose(p, q, new T.Vector3()); return { p, q }; }); LIB[k] = { g, idx, rest };
}
/** 某一时刻各骨头相对基准姿势的世界旋转，与骨盆位移 */
function sample({ g, idx, rest }, an, t) {
  for (const c of an.channels) { const s = an.samplers[c.sampler]; s.T ||= g.acc(s.input); s.V ||= g.acc(s.output); const C = c.target.path === 'rotation' ? 4 : 3, n = s.T.length; let i = 1; while (i < n - 1 && s.T[i] < t) i++; const i0 = n < 2 ? 0 : i - 1, i1 = n < 2 ? 0 : i, f = n < 2 ? 0 : Math.min(1, Math.max(0, (t - s.T[i0]) / (s.T[i1] - s.T[i0]))), o = g.nodes[c.target.node];
    if (C === 4) o.quaternion.fromArray(s.V, i0 * 4).slerp(new T.Quaternion().fromArray(s.V, i1 * 4), f); else if (c.target.path === 'translation') o.position.fromArray(s.V, i0 * 3).lerp(new T.Vector3().fromArray(s.V, i1 * 3), f); }
  g.root.updateMatrixWorld(true); const W = idx.map((x, i) => { const q = new T.Quaternion(), p = new T.Vector3(); g.nodes[x].matrixWorld.decompose(p, q, new T.Vector3()); return { p, d: q.multiply(rest[i].q.clone().invert()) }; });
  return { W, hip: W[0].p.clone().sub(rest[0].p) };
}
const buf = [], meta = {}; let off = 0; const leg = LIB[1].rest[0].p.y;
for (const [k, [lib, name, loop = 0, a = 0, b]] of Object.entries(CLIPS)) {
  const L = LIB[lib], an = L.g.j.animations.find(x => x.name === name), dur = b ?? Math.max(...an.samplers.map(s => L.g.j.accessors[s.input].max[0])), N = Math.round((dur - a) * FPS); let F = Array.from({ length: loop ? N : N + 1 }, (_, i) => sample(L, an, a + i / N * (dur - a)));
  const m = meta[k] = { off, n: F.length, dur: +(dur - a).toFixed(3), loop: loop ? 1 : 0 };
  if (loop === 2) { // 走跑：左腿最前对齐到起点；按触地脚后移的速度算步幅，免得脚底打滑
    const tl = f => f.W[16].p.z - f.W[0].p.z, i0 = F.reduce((x, f, i) => tl(f) > tl(F[x]) ? i : x, 0); F = [...F.slice(i0), ...F.slice(0, i0)]; const v = [];
    for (const q of [17, 21]) { const lo = Math.min(...F.map(f => f.W[q].p.y)); F.forEach((f, i) => { const g = F[(i + 1) % F.length]; if (f.W[q].p.y < lo + .02 && g.W[q].p.y < lo + .02) v.push(f.W[q].p.z - g.W[q].p.z); }); } v.sort((x, y) => x - y); m.stride = +(v[v.length >> 1] * F.length / leg).toFixed(3); } // 以腿长为单位
  const o = new Int16Array(F.length * 91); F.forEach((f, i) => { const D = f.W.map(w => w.d); BONES.forEach((_, j) => { const q = PARENT[j] < 0 ? D[j].clone() : D[PARENT[j]].clone().invert().multiply(D[j]); const pv = i ? o.subarray((i - 1) * 91 + j * 4, (i - 1) * 91 + j * 4 + 4) : [0, 0, 0, 1]; const s = q.x * pv[0] + q.y * pv[1] + q.z * pv[2] + q.w * pv[3] < 0 ? -1 : 1; o.set([q.x, q.y, q.z, q.w].map(x => Math.round(x * s * 32767)), i * 91 + j * 4); }); o.set(f.hip.toArray().map(x => Math.round(x / leg * 8192)), i * 91 + 88); });
  buf.push(Buffer.from(o.buffer)); off += o.length; console.log(k, F.length + ' 帧', m.dur + 's', m.stride ? '步幅 ' + m.stride : '');
}
writeFileSync(path.join(OUT, 'motion.bin'), Buffer.concat(buf)); writeFileSync(path.join(OUT, 'motion.json'), JSON.stringify(meta)); console.log((off * 2 / 1024).toFixed(0) + ' KB');
