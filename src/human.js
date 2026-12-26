// 人形角色：22 根骨头的完整骨架，动作取自真人动作捕捉。走跑混合、上下身分层、手臂反解握枪、受力晃动都在这里算，直接产出蒙皮矩阵
import * as T from 'three';
import { BONES, PARENT } from './bones.js';

const N = BONES.length, B = Object.fromEntries(BONES.map((n, i) => [n, i])), url = f => new URL('../assets/' + f, import.meta.url).href;
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Qn = () => new T.Quaternion(), clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => a - Math.round(a / 6.2831853) * 6.2831853, ease = t => t * t * (3 - 2 * t);
const UP = V(0, 1, 0), ID = Qn(), UPPER = BONES.map((_, i) => i > 0 && i < 14 ? 1 : 0), ARMS = BONES.map((_, i) => i > 5 && i < 14 ? 1 : 0), ALL = BONES.map(() => 1), ARM_L = BONES.map((_, i) => i > 5 && i < 10 ? 1 : 0), ARM_R = BONES.map((_, i) => i > 9 && i < 14 ? 1 : 0);
const MIR = BONES.map(n => BONES.indexOf(/L$/.test(n) ? n.slice(0, -1) + 'R' : /R$/.test(n) ? n.slice(0, -1) + 'L' : n));

/* ---------- 素材 ---------- */
export const clips = {}, people = {};
export async function loadMotion() {
  const [j, b] = await Promise.all([fetch(url('motion.json')).then(r => r.json()), fetch(url('motion.bin')).then(r => { if (!r.ok) throw new Error('motion.bin'); return r.arrayBuffer(); })]);
  for (const k in j) clips[k] = { ...j[k], d: new Int16Array(b, j[k].off * 2, j[k].n * 91) };
}
export function readActor(b) {
  let o = 8; const [nv, ni] = new Uint32Array(b, 0, 2), take = (A, n) => { const a = new A(b, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; }, J = take(Float32Array, N * 3), g = new T.BufferGeometry(), at = (k, A, c, norm) => g.setAttribute(k, new T.BufferAttribute(take(A, nv * c), c, norm));
  at('position', Float32Array, 3); at('normal', Int8Array, 3, true); at('uv', Uint16Array, 2, true); at('skinIndex', Uint8Array, 4); at('skinWeight', Uint8Array, 4, true); g.setIndex(new T.BufferAttribute(take(Uint16Array, ni), 1));
  g.boundingSphere = new T.Sphere(V(0, .95, 0), 2); return { geo: g, J: BONES.map((_, i) => V(J[i * 3], J[i * 3 + 1], J[i * 3 + 2])) };
}

/* ---------- 姿势：每根骨头一个四元数，外加骨盆位移 ---------- */
const pose = () => ({ q: new Float32Array(N * 4), h: [0, 0, 0] });
/** 取动作 c 在 t 秒处的姿势；mir 左右镜像 */
function sample(c, t, o, mir = false) {
  const f = c.loop ? ((t / c.dur) % 1 + 1) % 1 * c.n : clamp(t / c.dur, 0, 1) * (c.n - 1), i = Math.min(f | 0, c.n - 1), j = c.loop ? (i + 1) % c.n : Math.min(i + 1, c.n - 1), k = f - i, A = i * 91, C = j * 91, d = c.d;
  for (let b = 0; b < N; b++) { const s = b * 4, w = (mir ? MIR[b] : b) * 4; let x = 0; for (let e = 0; e < 4; e++) x += d[A + s + e] * d[C + s + e]; const g = x < 0 ? -k : k; for (let e = 0; e < 4; e++) o.q[w + e] = (d[A + s + e] * (1 - k) + d[C + s + e] * g) / 32767 * (mir && (e === 1 || e === 2) ? -1 : 1); }
  for (let e = 0; e < 3; e++) o.h[e] = (d[A + 88 + e] * (1 - k) + d[C + 88 + e] * k) / 8192; if (mir) o.h[0] *= -1; return o;
}
/** a 朝 b 混合 w；mask 每根骨头的权重 */
function mix(a, b, w, mask = ALL) {
  if (w <= 0) return; for (let i = 0; i < N; i++) { const k = w * mask[i]; if (!k) continue; const s = i * 4; let d = 0; for (let e = 0; e < 4; e++) d += a.q[s + e] * b.q[s + e]; const g = d < 0 ? -k : k; let l = 0; for (let e = 0; e < 4; e++) { const v = a.q[s + e] = a.q[s + e] * (1 - k) + b.q[s + e] * g; l += v * v; } l = 1 / Math.sqrt(l || 1); for (let e = 0; e < 4; e++) a.q[s + e] *= l; }
  if (mask[0]) for (let e = 0; e < 3; e++) a.h[e] += (b.h[e] - a.h[e]) * w * mask[0];
}

/* ---------- 持握 ---------- */
const M4 = new T.Matrix4(), ex = V(), ey = V(), ez = V(), t0 = V(), t1 = V(), t2 = V(), t3 = V(), q0 = Qn(), q1 = Qn(), q2 = Qn();
/** 手的朝向：f 掌骨指向，t 虎口指向。left 为左手 */
function handQ(out, f, t, left) { ez.copy(t).normalize(); ex.copy(f).multiplyScalar(left ? 1 : -1).addScaledVector(ez, -ez.dot(ex.copy(f).multiplyScalar(left ? 1 : -1))).normalize(); ey.crossVectors(ez, ex); return out.setFromRotationMatrix(M4.makeBasis(ex, ey, ez)); }
const PALM = [V(.085, -.032, .008), V(-.085, -.032, .008)]; // 掌心相对手腕
/* 各类武器左手托在哪里（武器坐标）；short 为双手握的短枪 */

/**
 * 创建人形。man：readActor 的结果加材质；rig：游戏的角色对象；opt.hold：gun 持枪 / dual 双刀 / staff 法杖 / zombie 行尸
 * 每帧读取 rig.mv（速度）、rig.dir（移动方向与朝向的夹角）、rig.back、rig.hot（战斗姿态）、rig.recoil、rig.reload（0–1）
 */
export function human(man, rig, { hold = 'gun', scale = 1, gun = null, holo = null, seed = 0 } = {}) {
  const { geo, J, mat } = man, mesh = new T.SkinnedMesh(geo, mat), off = J.map((p, i) => PARENT[i] < 0 ? p.clone() : p.clone().sub(J[PARENT[i]])), W = BONES.map(() => ({ p: V(), q: Qn() })), mats = new Float32Array(N * 16), leg = J[B.hips].y;
  // 不用 three 的骨骼对象：矩阵由这里直接写好，随绘制带给着色器
  mesh.skeleton = { boneMatrices: mats, boneTexture: {}, bones: [], update() {}, dispose() {} }; mesh.bindMatrix = mats; mesh.updateMatrixWorld = T.Mesh.prototype.updateMatrixWorld; /* 蒙皮矩阵已在自身坐标系里，bindMatrixInverse 保持单位矩阵 */ mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = geo.boundingSphere; mesh.scale.setScalar(scale);
  const held = [V(), V()], root = new T.Group(); root.add(mesh); const A = pose(), S = pose(), U = pose(), last = pose(); let time = seed * 1.7, ph = seed % 1, amt = 0, act = null, actW = 0, cast = 0, castD = 1, legYaw = null, turning = 0, lastV = 0, lastD = 0, combo = 0, fore = null, snap = 0, wasFull = 0, wasAy = 0;
  // 受力弹簧：[前后, 左右] 倾斜；挨打、急停、起步都往里加冲量
  const sp = [0, 0], sv = [0, 0], gp = V(-.06, 1.12, .26), gd = V(.5, -.4, .75), L1 = off[B.foreL].length(), L2 = off[B.handL].length();
  const put = (m, p, dir, up = UP) => { ez.copy(dir).normalize(); ex.crossVectors(up, ez).normalize(); ey.crossVectors(ez, ex); m.position.copy(p); m.quaternion.setFromRotationMatrix(M4.makeBasis(ex, ey, ez)); };
  const setW = (i, q) => W[i].q.copy(q), place = i => { const p = W[PARENT[i]]; W[i].p.copy(off[i]).applyQuaternion(p.q).add(p.p); };
  /** 两段反解：手腕到 t，手掌朝向 H，肘朝 pole */
  const reach = (left, t, H, px, py, pz) => {
    const a = left ? B.armL : B.armR, s = left ? 1 : -1; place(a); const So = W[a].p, d = t0.copy(t).sub(So), D = clamp(d.length(), .1, (L1 + L2) * .995); d.normalize(); const x = (L1 * L1 - L2 * L2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, L1 * L1 - x * x)), pl = t1.set(px * s, py, pz); pl.addScaledVector(d, -pl.dot(d)).normalize();
    const u = t2.copy(d).multiplyScalar(x).addScaledVector(pl, h), f = t3.copy(d).multiplyScalar(D).sub(u).normalize(); u.normalize(); const n = held[0].crossVectors(u, f).normalize().multiplyScalar(-s);
    const basis = (dir, q) => { ex.copy(dir).multiplyScalar(s); ey.copy(n); ez.crossVectors(ex, ey); return q.setFromRotationMatrix(M4.makeBasis(ex, ey, ez)); };
    basis(u, W[a].q); basis(f, W[a + 1].q); place(a + 1); place(a + 2); // 前臂分担一半手腕扭转
    q0.copy(W[a + 1].q).invert().multiply(H); const tw = 2 * Math.atan2(q0.x, q0.w); W[a + 1].q.multiply(q1.setFromAxisAngle(ex.set(1, 0, 0), wrap(tw) * .55)); W[a + 2].q.copy(H);
  };
  /** 记下当前姿势，之后 0.18 秒里平滑过渡到新动作 */
  const hold0 = () => { last.q.set(A.q); last.h = A.h.slice(); snap = .18; };
  const play = (name, { dur, a = 0, b, mask = UPPER, mir = false, fade = .07, out = .16, yaw = 0, keep = false, both = false } = {}) => { if (act?.dead && name !== 'idle') return; /* 倒下后不再做别的动作 */ if (act?.mask === ALL && actW > .1) hold0(); const c = clips[name]; act = { c, a, b: b ?? c.dur, dur: dur ?? c.dur, t: 0, mask, mir, fade, out, yaw, keep, both }; };
  Object.assign(rig, {
    strike(i, dur) { const k = combo = (combo + 1) % 2; i === 2 ? play('cutC', { a: .3, b: .95, dur: dur * 1.7, both: true, fade: .03, out: .22 }) : play(k ? 'cutA' : 'cutB', { dur: dur * 1.45, mir: i === 1, fade: .03, out: .22 }); },
    cast(dur = .45) { cast = castD = dur; if (hold === 'gun') play('throw', { a: .45, b: 1.2, dur: dur * 1.7, mir: true, fade: .06, out: .2 }); else play('cast', { dur: dur * 1.3, mir: hold === 'staff', mask: hold === 'staff' ? ARM_L : UPPER, fade: .06, out: .25, both: hold === 'dual' }); },
    roll(rel, dur = .32) { play('roll', { a: .12, b: 1.12, dur, mask: ALL, fade: .05, out: .12, yaw: rel }); act.roll = true; },
    die(dur = 1.5) { play('die', { dur, mask: ALL, keep: true, fade: .1 }); act.dead = true; },
    /** 挨打：fx、fz 为受力方向（角色坐标），k 力度 */
    push(fx, fz, k = 1) { sv[0] += fz * 9 * k; sv[1] -= fx * 9 * k; },
    lash(dur) { play('zhit', { a: .25, b: 1.25, dur, fade: .08, out: .25 }); },
    bone: i => W[typeof i === 'string' ? B[i] : i],
  });
  const step = dt => {
    dt = Math.min(dt, .05); time += dt; const mv = rig.mv / scale / (rig.root?.scale.x || 1), v = mv / leg, hot = rig.hot || 0, zom = hold === 'zombie', rc = rig.recoil *= Math.exp(-14 * dt);
    if (act?.roll && act.t > .18 && rc > .4) { hold0(); act = null; } // 翻滚中开火：提前收势
    /* 下身：步频随速度走，再由步频反推步幅，慢走和奔跑按步幅混合，脚底因此不打滑 */
    const c0 = zom ? clips.zwalk : clips.walk, c1 = clips.jog, cad = zom ? Math.min(1.7, .5 + v * .28) : Math.min(1.55, .72 + v * .145), want = v / cad, w = zom ? clamp((v - 2.2) / 2, 0, .8) : clamp((want - c0.stride) / (c1.stride - c0.stride), 0, 1), a = clamp(want / c0.stride, 0, 1), stride = c0.stride + (c1.stride - c0.stride) * w;
    amt += (a - amt) * Math.min(1, 14 * dt); let turn = 0;
    if (rig.face !== undefined) { // 原地转身：脚先留在原地，差得多了再迈步跟上
      if (legYaw === null) legYaw = rig.face; let d = wrap(rig.face - legYaw); if (a > .15) { legYaw += d * Math.min(1, 12 * dt); turning = 0; } else { if (Math.abs(d) > .8) turning = 1; if (turning) { legYaw += clamp(d, -7 * dt, 7 * dt); if (Math.abs(d) < .06) turning = 0; } } d = clamp(wrap(rig.face - legYaw), -1.1, 1.1); legYaw = rig.face - d; turn = -d; }
    const go = Math.max(amt, turning * .6), dirn = rig.back ? -1 : 1; ph += dt * (a > .15 ? v / Math.max(stride * Math.max(a, .3), .4) : turning * 1.3) * dirn;
    sample(clips[zom ? 'zidle' : 'idle'], time, A); if (hot > .01 && !zom) { sample(clips.aim, time, S); mix(A, S, ease(Math.min(1, hot))); } if (go > .01) { sample(c0, ph * c0.dur, S); if (w > 0) { sample(c1, ph * c1.dur, U); mix(S, U, w); } mix(A, S, ease(clamp(go, 0, 1))); }
    if (hold === 'dual' && hot > .01) { sample(clips.blade, time, S); mix(A, S, hot * .8, ARM_R); sample(clips.blade, time, S, true); mix(A, S, hot * .8, ARM_L); }
    /* 动作层 */
    let full = 0, ay = 0; actW = 0; if (act) { const k = act; k.t += dt; const T0 = k.a + (k.b - k.a) * Math.min(1, k.t / k.dur); actW = Math.min(1, k.t / k.fade) * (k.keep ? 1 : 1 - clamp((k.t - k.dur) / k.out, 0, 1)); sample(k.c, T0, S, k.mir); if (k.both) { sample(k.c, T0, U, !k.mir); mix(S, U, 1, ARM_L); } mix(A, S, actW, k.mask); if (k.mask === ALL) { full = actW; ay = k.yaw * actW; } if (!k.keep && k.t >= k.dur + k.out) act = null; }
    if (snap > 0) { const k = ease(snap / .18); mix(A, last, k); full = Math.max(full, wasFull * k); ay = ay || wasAy * k; snap -= dt; } else { wasFull = full; wasAy = ay; }
    /* 惯性：速度变化推动上身，弹簧拉回 */
    const vx = Math.sin(rig.dir) * mv * dirn, vz = Math.cos(rig.dir) * mv * dirn; if (dt > 0) { sv[0] -= clamp(vz - lastV, -3, 3) * .38; sv[1] += clamp(vx - lastD, -3, 3) * .3; } lastV = vz; lastD = vx; for (const i of [0, 1]) { sv[i] += (-sp[i] * 130 - sv[i] * 15) * dt; sp[i] = clamp(sp[i] + sv[i] * dt, -.5, .5); }
    /* 正向计算：骨盆转向移动方向，脊柱三节逐步扭回瞄准方向 */
    const yaw = (rig.dir + turn) * (1 - full) + ay, H = W[0], lean = zom ? 0 : amt * (.06 + w * .26) * Math.cos(rig.dir) * dirn; H.q.fromArray(A.q, 0).premultiply(q0.setFromAxisAngle(UP, yaw)); t0.set(A.h[0], A.h[1], A.h[2]).applyAxisAngle(UP, yaw).multiplyScalar(leg); H.p.copy(J[0]).add(t0);
    if (sp[0] || sp[1]) H.q.premultiply(q0.set(sp[0] * .22, 0, sp[1] * .22, 1).normalize());
    for (let i = 1; i < N; i++) { place(i); W[i].q.copy(W[PARENT[i]].q).multiply(q0.fromArray(A.q, i * 4)); if (i === 3 && full < 1) steady(yaw, lean, hot, full, rc, zom); }
    /* 战斗蹲姿：骨盆压低，双脚分开，两腿反解回落脚点 */
    const low1 = zom || full ? 0 : (hold === 'gun' ? hot : .5 + hot * .5) * (1 - full) * (.075 - .03 * go) * leg; if (low1 > .001) { const st = (1 - go) * hot; for (const [t, s] of [[B.thighL, 1], [B.thighR, -1]]) { place(t); place(t + 1); place(t + 2); ft[s > 0 ? 0 : 1].copy(W[t + 2].p).add(t0.set(s * .055 * st, 0, s * .1 * st)); fq[s > 0 ? 0 : 1].copy(W[t + 2].q); } for (let i = 0; i < 14; i++) W[i].p.y -= low1; for (const [t, n] of [[B.thighL, 0], [B.thighR, 1]]) bend(t, ft[n], fq[n]); }
    /* 手臂 */
    const gW = 1 - Math.max(full, act && act.mask !== ALL && hold === 'gun' ? actW : 0); if (hold === 'gun' && rig.gun) holdGun(dt, hot, rc, go, w, gW, 1 - full); else if (hold === 'staff' && rig.gun) holdStaff(dt, hot, rc, 1 - full); if (hold === 'dual') { for (const [m, i] of [[rig.gun, B.handR], [rig.gun2, B.handL]]) if (m) { const h = W[i]; m.position.copy(PALM[i === B.handL ? 0 : 1]).applyQuaternion(h.q).add(h.p); m.quaternion.copy(h.q); } }
    if (holo?.visible) { const h = W[B.handL]; holo.position.copy(h.p).add(t0.set(.03, .16, .06)); holo.rotation.set(.3, time * (1.2 + cast * 8), .2); holo.scale.setScalar(.9 + rc * .15 + (cast > 0 ? .7 * Math.sin(cast / castD * 3.14) : 0)); } if (cast > 0) cast -= dt;
    /* 脚不插进地里 */
    let low = 0; for (const i of [B.footL, B.footR, B.toeL, B.toeR]) low = Math.min(low, W[i].p.y - J[i].y * .82); if (low < 0 && !full) for (let i = 0; i < N; i++) W[i].p.y -= low;
    for (let i = 0; i < N; i++) { const { p, q } = W[i]; M4.makeRotationFromQuaternion(q); t0.copy(J[i]).applyQuaternion(q); const e = M4.elements; e[12] = p.x - t0.x; e[13] = p.y - t0.y; e[14] = p.z - t0.z; mats.set(e, i * 16); }
    if (rig.gun && low < 0 && !full) for (const m of [rig.gun, rig.gun2, holo]) if (m) m.position.y -= low;
  };
  /** 上身稳定：胸口对准瞄准方向，只保留少量跑动起伏；脊柱三节平分扭转 */
  function steady(yaw, lean, hot, full, rc, zom) {
    const keep = zom ? .85 : hold === 'gun' ? .35 : .6; // 保留多少动捕里的上身起伏
    q1.copy(W[3].q).premultiply(q2.setFromAxisAngle(UP, -yaw)); q2.copy(ID).slerp(q1, keep).premultiply(q0.set(lean * .5 + sp[0] * .5 - rc * .025, hold === 'gun' ? -.09 : 0, sp[1] * .5, 1).normalize()); q2.slerp(W[3].q, full); const h = q0.copy(W[0].q);
    W[1].q.slerp(q1.copy(h).slerp(q2, .35), 1 - full); W[2].q.slerp(q1.copy(h).slerp(q2, .7), 1 - full); W[3].q.copy(q2); place(2); place(3);
  }
  function holdGun(dt, hot, rc, go, w, k, kR) {
    const C = W[B.chest], sh = !fore, bob = Math.sin(ph * 12.566) * go * (.008 + w * .014), sway = Math.sin(ph * 6.283) * go * (.012 + w * .02), rl = rig.reload || 0, tilt = rl > 0 ? Math.sin(Math.min(1, rl * 1.15) * Math.PI) : 0, y0 = J[B.neck].y - J[B.chest].y;
    // 警戒时枪口斜指左下，开火时抵肩平举；换弹时枪身抬起侧倾
    t1.set(sh ? -.02 : -.085, y0 - (sh ? .1 : .135), sh ? .43 : .245).lerp(t2.set(-.05, y0 - .33, sh ? .3 : .2), (1 - hot)); t1.x += sway; t1.y += bob - tilt * .06; t1.z -= rc * .065 + tilt * .05; t2.set(sh ? .02 : .04, rc * .07, 1).lerp(t3.set(.62, -.5 + bob * 2, .62), 1 - hot); t2.y += tilt * .75; t2.x += tilt * .35;
    const e = 1 - Math.exp(-22 * dt); gp.lerp(t1, dt ? e : 1); gd.lerp(t2.normalize(), dt ? e : 1).normalize(); const G = rig.gun; q0.copy(ID).slerp(C.q, .55); t1.copy(gp).applyQuaternion(q0).add(C.p); put(G, t1, t2.copy(gd).applyQuaternion(q0)); if (tilt) G.quaternion.multiply(q1.setFromAxisAngle(ex.set(0, 0, 1), tilt * .55));
    const f = held[1], th = t3, hand = (left, at, H, k) => { const i = left ? B.handL : B.handR; const wr = t2.copy(PALM[left ? 0 : 1]).applyQuaternion(H).negate().add(at); if (k < 1) { wr.lerp(W[i].p, 1 - k); H.slerp(W[i].q, 1 - k); } const c = left ? cl : cr; c.copy(wr); reach(left, c, H, left ? .55 : .8, -1, left ? .15 : -.35); };
    const cr = cR, cl = cL; hand(false, vt.set(0, -.085, -.012).applyQuaternion(G.quaternion).add(G.position), handQ(hR, f.set(0, -.28, .96).applyQuaternion(G.quaternion), th.set(0, .96, .28).applyQuaternion(G.quaternion), false), kR);
    if (sh) vt.set(0, -.12, .005); else vt.set(fore[0], fore[1] - .02, fore[2]); if (rl > 0) { const m = rl < .22 ? ease(rl / .22) : rl < .5 ? 1 : rl < .72 ? 1 : 1 - ease((rl - .72) / .28), d = rl > .22 && rl < .6 ? Math.sin((rl - .22) / .38 * Math.PI) : 0; vt.lerp(f.set(.02, -.2 - d * .32, .16 - d * .16), m); }
    vt.applyQuaternion(G.quaternion).add(G.position); if (sh) handQ(hL, f.set(-.5, .1, .85).applyQuaternion(G.quaternion), th.set(.25, .95, .1).applyQuaternion(G.quaternion), true); else handQ(hL, f.set(-.6, .25, .76).applyQuaternion(G.quaternion), th.set(.74, .3, .5).applyQuaternion(G.quaternion), true); hand(true, vt, hL, k);
    if (kR < 1) { const h = W[B.handR]; G.position.lerp(t1.copy(PALM[1]).applyQuaternion(h.q).add(h.p), 1 - kR); G.quaternion.slerp(q1.copy(h.q).multiply(GRIP), 1 - kR); }
  }
  const GRIP = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2).multiply(new T.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2)), cR = V(), cL = V(), hR = Qn(), hL = Qn(), vt = V();
  function holdStaff(dt, hot, rc, k) {
    const C = W[B.chest], s = Math.sin(ph * 6.283) * amt, cs = cast > 0 ? Math.sin(cast / castD * Math.PI) : 0; t1.set(-.3, .02 + cs * .25, .26 + rc * .12 + s * .04).lerp(t2.set(-.3, -.12, .16 + s * .1), 1 - hot); t2.set(-.12, .92 - rc * .3, .36 + rc * .5 + cs * .2).lerp(t3.set(-.08, .75, .65), (1 - hot) * amt).normalize(); const e = dt ? 1 - Math.exp(-20 * dt) : 1; gp.lerp(t1, e); gd.lerp(t2, e).normalize();
    q0.copy(ID).slerp(C.q, .6); const G = rig.gun; vt.copy(gp).applyQuaternion(q0).add(C.p); t2.copy(gd).applyQuaternion(q0); put(G, vt, t2, t1.set(0, 0, -1)); handQ(hR, held[1].set(.35, -.3, .9), t3.copy(t2), false); t1.copy(PALM[1]).applyQuaternion(hR).negate().add(vt); if (k < 1) { t1.lerp(W[B.handR].p, 1 - k); hR.slerp(W[B.handR].q, 1 - k); } cR.copy(t1); reach(false, cR, hR, .8, -.9, -.4); if (k < 1) G.position.lerp(t1.copy(PALM[1]).applyQuaternion(W[B.handR].q).add(W[B.handR].p), 1 - k);
  }
  const ft = [V(), V()], fq = [Qn(), Qn()];
  /** 腿的两段反解：膝盖保持原来的朝向 */
  function bend(i, foot, q) {
    place(i); const a = off[i + 1].length(), b = off[i + 2].length(), d = t0.copy(foot).sub(W[i].p), D = clamp(d.length(), .1, (a + b) * .999); d.normalize(); const x = (a * a - b * b + D * D) / (2 * D), h = Math.sqrt(Math.max(0, a * a - x * x)), pl = t1.set(0, 0, 1).applyQuaternion(W[i].q); pl.addScaledVector(d, -pl.dot(d)).normalize();
    const u = t2.copy(d).multiplyScalar(x).addScaledVector(pl, h), f = t3.copy(d).multiplyScalar(D).sub(u); for (const [k, v] of [[i, u], [i + 1, f]]) { t1.copy(off[k + 1]).applyQuaternion(W[k].q); W[k].q.premultiply(q0.setFromUnitVectors(t1.normalize(), v.normalize())); place(k + 1); } W[i + 2].q.copy(q); place(i + 3);
  }
  /** 换武器：f 为左手托枪处，空则双手合握；传入网格 */
  const arm = (f, g1, g2, h) => { for (const m of [rig.gun, rig.gun2]) m?.removeFromParent(); fore = f; hold = h || hold; rig.gun = g1; rig.gun2 = g2 || null; for (const m of [g1, g2]) if (m) mesh.add(m); if (holo) holo.visible = hold === 'staff'; step(0); };
  if (holo) mesh.add(holo);
  return { root, mesh, step, arm, play, W };
}
/** 真人贴图材质：颜色、法线、粗糙度各来自贴图，加一圈轮廓光 */
export function actorMat(map, nr, { rim = null, uWet, uRim, glow = null } = {}) {
  map.colorSpace = T.SRGBColorSpace; for (const t of [map, nr]) if (t.flipY) { t.flipY = false; t.anisotropy = 8; t.needsUpdate = true; }
  const m = new T.MeshStandardMaterial({ map, normalMap: nr, roughness: 1, metalness: 0 }); m.customProgramCacheKey = () => 'actor' + (rim || '') + (glow || '');
  m.onBeforeCompile = s => { s.uniforms.uWet = uWet || { value: 0 }; s.uniforms.uRim = uRim || { value: .4 };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet, uRim;').replace('#include <roughnessmap_fragment>', 'vec3 nrT = texture2D(normalMap, vNormalMapUv).xyz; float glowK = 1. - smoothstep(.05, .17, nrT.b), roughnessFactor = clamp(max(nrT.b, .22) - uWet * .25, .15, 1.);')
      .replace('#include <normal_fragment_maps>', 'vec3 mapN = vec3(nrT.xy * 2. - 1., 0.); mapN.z = sqrt(max(0., 1. - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * glowK * 1.7;' + (rim ? `float rimD = dot(normal, normalize(vViewPosition)); totalEmissiveRadiance += vec3(${rim}) * pow(1. - saturate(rimD), 4.5) * smoothstep(-.05, .25, rimD) * uRim; /* 背向镜头的衣褶淡出，不留白边 */` : '') + (glow || '')); };
  return m;
}
export const PATCH = N; // 着色器里骨骼矩阵的个数
