// 离线转换：从 Quaternius 动作库（CC0）的走、跑、僵尸走里提取腿、骨盆、胸的角度曲线，写成 src/gait.js。用法：node bake-gait.mjs 解压目录（含 x_ual1、x_ual2）
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const [, , SRC] = process.argv, N = 32;
const glb = dir => { const f = readdirSync(path.join(SRC, dir), { recursive: true }).find(f => /UAL\d_Standard\.glb$/.test(f)), b = readFileSync(path.join(SRC, dir, f)), n = b.readUInt32LE(12), d = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n); return { d, get(i) { const a = d.accessors[i], v = d.bufferViews[a.bufferView], c = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], o = (v.byteOffset || 0) + (a.byteOffset || 0); if (a.componentType !== 5126 || v.byteStride) throw new Error('格式'); return Array.from({ length: a.count }, (_, k) => Array.from({ length: c }, (_, j) => bin.readFloatLE(o + (k * c + j) * 4))); } }; };
const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qv = (q, v) => { const r = qm(qm(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]); return r.slice(0, 3); }, sub = (a, b) => a.map((v, i) => v - b[i]);
function clip(g, name) {
  const { d } = g, A = d.animations.find(a => a.name === name), par = {}; d.nodes.forEach((n, i) => (n.children || []).forEach(c => par[c] = i));
  const tr = {}; let dur = 0; for (const c of A.channels) { const s = A.samplers[c.sampler], t = g.get(s.input).map(x => x[0]); dur = Math.max(dur, t.at(-1)); (tr[c.target.node] ||= {})[c.target.path] = [t, g.get(s.output)]; }
  const at = (n, p, t, def) => { const k = tr[n]?.[p]; if (!k) return d.nodes[n][p] || def; const [T, V] = k; let i = T.findIndex(x => x > t); if (i < 0) return V.at(-1); if (!i) return V[0]; const f = (t - T[i - 1]) / (T[i] - T[i - 1]), a = V[i - 1]; let b = V[i]; if (p === 'rotation' && a.reduce((s, v, j) => s + v * b[j], 0) < 0) b = b.map(v => -v); const r = a.map((v, j) => v + (b[j] - v) * f); if (p !== 'rotation') return r; const l = Math.hypot(...r); return r.map(v => v / l); };
  const id = k => d.nodes.findIndex(n => n.name === k);
  const pose = t => { const memo = {}, W = i => memo[i] ||= (() => { const p = at(i, 'translation', t, [0, 0, 0]), q = at(i, 'rotation', t, [0, 0, 0, 1]); if (par[i] === undefined) return { p, q }; const P = W(par[i]); return { p: qv(P.q, p).map((v, j) => v + P.p[j]), q: qm(P.q, q) }; })(); return k => W(id(k)).p; };
  return { dur, pose };
}
const ang = v => Math.atan2(-v[2], -v[1]); // 腿朝下为 0，向后为正，与游戏内 rotation.x 一致
function gait(g, name) {
  const { dur, pose } = clip(g, name), F = Array.from({ length: N }, (_, i) => { const p = pose(i / N * dur), o = {}; for (const [q, s] of [['L', 'l'], ['R', 'r']]) { const h = p('thigh_' + s), k = p('calf_' + s), a = p('foot_' + s); o['t' + q] = ang(sub(k, h)); o['k' + q] = ang(sub(a, k)) - o['t' + q]; o['f' + q] = a; } const H = sub(p('thigh_l'), p('thigh_r')), S = sub(p('upperarm_l'), p('upperarm_r')), sp = sub(p('neck_01'), p('pelvis')); o.y = p('pelvis')[1]; o.yaw = Math.atan2(-H[2], H[0]); o.roll = Math.atan2(H[1], H[0]); o.cy = Math.atan2(-S[2], S[0]) - o.yaw; o.cz = Math.atan2(S[1], S[0]) - o.roll; o.lean = Math.atan2(sp[2], sp[1]); o.toe = sub(p('ball_l'), p('foot_l'))[2]; o.side = H[0]; return o; });
  // 触地脚后移速度 × 周期 = 每个循环走过的距离，用来对齐步幅，避免脚底打滑
  let sp = 0, c = 0; for (const q of ['fL', 'fR']) { const lo = Math.min(...F.map(f => f[q][1])); F.forEach((f, i) => { if (f[q][1] < lo + .025) { sp += f[q][2] - F[(i + 1) % N][q][2]; c++; } }); } const stride = sp / c * N, my = F.reduce((s, f) => s + f.y, 0) / N, low = f => Math.min(f.fL[1], f.fR[1]), g0 = Math.min(...F.map(low)); F.forEach(f => f.air = low(f) - g0);
  const i0 = F.reduce((b, f, i) => f.tL < F[b].tL ? i : b, 0); // 左腿最前对应相位 π/2
  const col = (k, z = 0) => Array.from({ length: N }, (_, i) => +(F[(i + i0 - N / 4 + N) % N][k] - z).toFixed(3));
  const lg = ['tL', 'kL', 'tR', 'kR'].map(k => [Math.min(...F.map(f => f[k])).toFixed(2), Math.max(...F.map(f => f[k])).toFixed(2)].join('~'));
  console.log(name, '时长', dur.toFixed(2), '步幅', stride.toFixed(2), '脚尖朝前', F[0].toe > 0, '左侧x', F[0].side.toFixed(2), '大腿/膝', lg.join(' '), '骨盆高', my.toFixed(2), '前倾', (F.reduce((s, f) => s + f.lean, 0) / N).toFixed(2), '骨盆转', Math.max(...F.map(f => f.yaw)).toFixed(2), '胸转', Math.max(...F.map(f => f.cy)).toFixed(2));
  return { stride: +stride.toFixed(2), c: [col('tL'), col('kL'), col('tR'), col('kR'), col('air'), col('yaw'), col('roll'), col('cy'), col('cz')] };
}
const a = glb('x_ual1'), b = glb('x_ual2'), out = { walk: gait(a, 'Walk_Loop'), jog: gait(a, 'Jog_Fwd_Loop'), zombie: gait(b, 'Zombie_Walk_Fwd_Loop') };
writeFileSync(path.join(import.meta.dirname, '../src/gait.js'), `// 由 tools/bake-gait.mjs 生成，勿手改。动作来源：Quaternius Universal Animation Library 1、2（CC0）\n// 每条曲线 ${N} 点一循环，左腿最前在 1/4 处：左大腿 左膝 右大腿 右膝 离地高度 骨盆转 骨盆倾 胸转 胸倾；stride 为每循环前进米数\nexport const GAIT = ${JSON.stringify(out).replace(/("(?:walk|jog|zombie)")/g, '\n  $1')};\n/** 取曲线 i 在相位 p（弧度）处的值 */\nexport const curve = (g, i, p) => { const c = g.c[i], t = (p / 6.283185307 % 1 + 1) % 1 * ${N}, k = t | 0, a = c[k]; return a + (c[(k + 1) % ${N}] - a) * (t - k); };\n`);
