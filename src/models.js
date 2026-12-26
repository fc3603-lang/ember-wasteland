// 程序化模型。硬表面用倒角多边形，有机形体用雕刻；每种只生成一次，实例共享
import * as T from 'three';
import { GAIT, curve } from './gait.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT } from './gfx.js';
import { G, rand } from './state.js';
import { Sculpt, toMesh, noise, fbm } from './sculpt.js';
import { isBody, buildBody } from './bodies.js';
import { WEAPONS } from './data.js';
import { gear } from './gear.js';
import { human, people, PATCH } from './human.js';
import { beasts, beast } from './beast.js';
import { actors, tinted } from './assets.js';

const M4 = new T.Matrix4(), EU = new T.Euler(), Q = new T.Quaternion(), P = new T.Vector3(), ONE = new T.Vector3(1, 1, 1), UP = new T.Vector3(0, 1, 0);
const DK = 0x232426, ST = 0x74726c, WD = 0x5e3d24, RS = 0x74432a;
const METAL = { [DK]: [.55, .55], [ST]: [.42, .85], [RS]: [.75, .5] }; // 颜色对应的 [粗糙度, 金属度]
/** 倒角盒：每个面保留平直法线，倒角处自然过渡出高光边 */
function bevelBox(w, h, d) {
  const c = Math.min(.03, Math.min(w, h, d) * .22), H = [w / 2, h / 2, d / 2], pos = [], nor = [], idx = [], id = {};
  for (let ax = 0; ax < 3; ax++) for (let q = 0; q < 8; q++) { const s = [q & 1 ? 1 : -1, q & 2 ? 1 : -1, q & 4 ? 1 : -1]; id[ax + '_' + q] = pos.length / 3; pos.push(...s.map((v, i) => v * (H[i] - (i === ax ? 0 : c)))); nor.push(...s.map((v, i) => i === ax ? v : 0)); }
  const tri = (a, b, e) => { const p = i => new T.Vector3().fromArray(pos, i * 3), A = p(a), n = p(b).sub(A).cross(p(e).sub(A)); n.dot(A.clone().add(p(b)).add(p(e))) > 0 ? idx.push(a, b, e) : idx.push(a, e, b); }, quad = (a, b, e, f) => { tri(a, b, e); tri(b, f, e); };
  for (let ax = 0; ax < 3; ax++) { const u = 1 << (ax + 1) % 3, v = 1 << (ax + 2) % 3; for (const s of [0, 1 << ax]) quad(...[0, u, v, u | v].map(q => id[ax + '_' + (q | s)])); // 面
    const b = (ax + 1) % 3, f = 1 << (ax + 2) % 3; for (const s of [0, 1 << ax]) for (const t of [0, 1 << b]) quad(id[ax + '_' + (s | t)], id[ax + '_' + (s | t | f)], id[b + '_' + (s | t)], id[b + '_' + (s | t | f)]); } // 棱
  for (let q = 0; q < 8; q++) tri(id['0_' + q], id['1_' + q], id['2_' + q]);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
/** 棱角分明的碎石 */
export function rockGeo(r, seed = rand(0, 99), detail = 1) { const g = new T.IcosahedronGeometry(1, detail), p = g.attributes.position; for (let i = 0; i < p.count; i++) { P.fromBufferAttribute(p, i); const k = r * (.72 + noise(P.x * 1.6 + seed, P.y * 1.6, P.z * 1.6) * .6), m = Math.max(Math.abs(P.x), Math.abs(P.y), Math.abs(P.z)); P.multiplyScalar(k * (.55 + .45 / m)); p.setXYZ(i, P.x, P.y * .72, P.z); } g.deleteAttribute('uv'); g.computeVertexNormals(); return g; }
export class B {
  s = []; r = .85; m = 0;
  mat(r, m = 0) { this.r = r; this.m = m; return this; }
  add(geo, x, y, z, c, rx = 0, ry = 0, rz = 0, glow = 0) {
    geo = geo.index ? geo.toNonIndexed() : geo; geo.deleteAttribute('uv');
    geo.applyMatrix4(M4.compose(P.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz)), ONE));
    const col = new T.Color(c).multiplyScalar(glow ? 1 : rand(.88, 1.08)), n = geo.attributes.position.count, a = new Float32Array(n * 3), q = new Float32Array(n * 3), [r, m] = glow ? [.4, 0] : METAL[c] || [this.r, this.m];
    for (let i = 0; i < n; i++) { col.toArray(a, i * 3); q.set([r, m, glow], i * 3); }
    geo.setAttribute('color', new T.BufferAttribute(a, 3)); geo.setAttribute('aM', new T.BufferAttribute(q, 3)); this.s.push(geo); return this;
  }
  box(w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0, glow = 0) { return this.add(bevelBox(w, h, d), x, y, z, c, rx, ry, rz, glow); }
  cyl(rt, rb, h, x, y, z, c, rx = 0, ry = 0, rz = 0, glow = 0, seg = 14) { return this.add(new T.CylinderGeometry(rt, rb, h, seg), x, y, z, c, rx, ry, rz, glow); }
  ico(r, x, y, z, c, glow = 0) { return this.add(new T.SphereGeometry(r, 14, 10), x, y, z, c, 0, 0, 0, glow); }
  rock(r, x, y, z, c) { return this.add(rockGeo(r), x, y, z, c, 0, rand(0, 6), 0); }
  limb(a, b, r1, r2, c) { const d = new T.Vector3(...b).sub(P.set(...a)), l = d.length(), g = new T.CylinderGeometry(r2, r1, l, 7).translate(0, l / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, d.normalize())); return this.add(g, ...a, c); }
  sculpt(s, h, o) { this.s.push(toMesh(s, h, o).toNonIndexed()); return this; }
  /** ground 为真时越靠近地面越脏越暗 */
  build(ground = false) {
    const geo = mergeGeometries(this.s); for (const g of this.s) g.dispose();
    if (ground) { const p = geo.attributes.position, c = geo.attributes.color, m = geo.attributes.aM; for (let i = 0; i < p.count; i++) { if (m.getZ(i)) continue; const k = .5 + .5 * Math.min(1, Math.max(0, p.getY(i)) / .8); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * .98, c.getZ(i) * k * .94); } }
    return geo;
  }
}
export const mesh = geo => { const m = new T.Mesh(geo, MAT.prop); m.castShadow = m.receiveShadow = true; return m; };
const cache = {};
const memo = (k, f) => cache[k] ||= f();

const X = Math.PI / 2;
/** 法师左手上方的全息环 */
const holoGeo = () => memo('holo', () => { const b = new B(), c = 0x1ab0f0; b.add(new T.TorusGeometry(.12, .0045, 6, 40), 0, 0, 0, c, X, 0, 0, 2.2).add(new T.TorusGeometry(.085, .0035, 6, 32), 0, .03, 0, c, X, 0, 0, 1.8).add(new T.TorusGeometry(.05, .003, 6, 24), 0, .06, 0, c, X, 0, 0, 1.8); for (let i = 0; i < 6; i++) { const a = i * 1.047; b.box(.022, .003, .012, Math.sin(a) * .103, 0, Math.cos(a) * .103, c, 0, a, 0, 2.4); } return b.ico(.022, 0, .06, 0, 0x7fe0ff, 2.6).box(.03, .03, .03, .16, .07, 0, c, .6, .6, 0, 1.6).box(.022, .022, .022, -.15, .03, .06, c, .3, .9, 0, 1.6).build(); });
/** 武器与物品网格；素材缺失时用一根铁管或方盒顶替 */
export const gearMesh = k => { const g = gear[k], m = g ? new T.Mesh(g.geo, g.mat) : mesh(memo('gear', () => new B().box(.07, .1, .7, 0, 0, .25, DK).build())); m.castShadow = m.receiveShadow = true; return m; };
/** 开火时枪口（杖头）相对角色：[前方, 右侧, 高度] */
export const muzzleOf = k => WEAPONS[k].hold === 'staff' ? [.65, .62, 2.4] : [((gear[k]?.muz || .6) + (gear[k]?.fore ? .25 : .43)) * HUMAN, gear[k]?.fore ? .28 : .18, 1.52];

/* ---------- 蒙皮角色 ---------- */
const HUMAN = 1.14, SIZE = { brute: .92 }; // 对齐原有碰撞半径
/* 真人角色：人物、体型、颜色系数、架势 */
const HERO = { soldier_m: 'swat', soldier_f: 'specops', assassin_m: 'hooded', assassin_f: 'fassassin', mage_m: 'supersoldier', mage_f: 'sader' };
const FOLK = { walker: ['walker'], runner: ['walker', 1.05, [1.15, .72, .62]], spitter: ['hazmat'], bloater: ['bloated', 1.1], butcher: ['butcher', 1.02], gunner: ['soldier'], rusher: ['soldier', 1.2, [1.15, .62, .5]], sniper: ['soldier', 1.12, [.6, .72, .55]], bomber: ['soldier', 1.12, [1.25, .95, .5]], warlord: ['soldier', 1.06, [.75, .55, .5]], striker: ['supersoldier', 1.14, [1, .5, .45]] };
const GUN_OF = { gunner: 'rifle', rusher: 'shotgun', sniper: 'sniper', striker: 'laser', warlord: 'lmg', butcher: 'saber' };
/* 非人形怪物：出招名（或 atk：近身攻击）-> [动作, 时长, 从哪里开始, 是否连放] */
const BEAST = {
  hound: { atk: ['leap', .95] }, swarm: { atk: ['bite', .5] }, crawler: { arm: ['arm', .7] },
  mother: { atk: ['bite', .9], leap: ['leap', 1.25, .28], ring: ['egg', 2.2], summon: ['egg', 1.6], acid: ['vomit', 1.9] },
  omega: { atk: ['slam', .8, .4], beams: ['shot', .5, 0, 1], slam: ['slam', 1.25], barrage: ['shot', .34, 0, 1], spiral: ['shot', .26, 0, 1], summon: ['slam', 1.2] },
};
/* 跟着某根骨头走的红色灯 */
const LAMP = { crawler: [0, b => b.box(.17, .035, .03, 0, .5, .4, 0xff2a1a, 0, 0, 0, 5).box(.1, .02, .16, 0, .66, -.12, 0xff2a1a, 0, 0, 0, 4)], omega: [2, b => b.box(.56, .05, .04, -.1, 2.19, .53, 0xff2a1a, 0, 0, 0, 5).box(.12, .05, .4, -.1, 2.67, -.05, 0xff2a1a, 0, 0, 0, 4)] };
const bodyGeo = k => actors[k] || memo('body_' + G.opt.quality + k, () => buildBody(k, [.042, .032, .025][G.opt.quality]));
/** 预先生成角色网格，避免战斗中卡顿；返回是否还有未生成的 */
export const warmBody = kinds => { const k = kinds.find(k => isBody(k) && !(FOLK[k] && people[FOLK[k][0]]) && !actors[k] && !cache['body_' + G.opt.quality + k]); if (k) bodyGeo(k); return !!k; };
const skinDepth = new T.MeshDepthMaterial(); // 蒙皮、实例、普通网格各用各的阴影材质，免得每帧来回切换着色器
/** 外部模型缺少、但辨认身份要用到的部件，挂在胸骨上 */
const GEAR = {
  sentinel: () => mesh(memo('shield', () => { const b = new B().mat(.5, .45).box(1, 1.12, .07, 0, 1.02, .5, 0xb8842c).mat(.6, .2).box(1, .1, .05, 0, 1.02, .535, DK).box(.3, .07, .04, 0, 1.36, .54, 0xffa526, 0, 0, 0, 2.6); for (const x of [-.44, .44]) b.box(.06, 1, .05, x, 1.02, .53, ST); return b.build(); })),
};
/* three 默认把骨骼矩阵存进贴图，每帧重传。苹果设备上传贴图很贵，占了角色开销的绝大部分；
   这里每个角色最多 22 根骨骼，直接当着色器参数随绘制带过去。借用 bindMatrix 这个按物体设置的参数，它本来是单位矩阵，没有用处 */
const patch = (k, a, b) => { if (!T.ShaderChunk[k].includes(a)) throw new Error('着色器片段已变：' + k); T.ShaderChunk[k] = T.ShaderChunk[k].replace(a, b); };
T.ShaderChunk.skinning_pars_vertex = '#ifdef USE_SKINNING\nuniform mat4 bindMatrix[' + PATCH + ']; uniform mat4 bindMatrixInverse; mat4 getBoneMatrix(const in float i) { return bindMatrix[int(i)]; }\n#endif';
patch('skinning_vertex', 'bindMatrix * vec4( transformed, 1.0 )', 'vec4( transformed, 1.0 )');
patch('skinnormal_vertex', 'skinMatrix * bindMatrix', 'skinMatrix');
/** 真人角色：动作由 human.js 的动捕层算出，这里只接上游戏的武器、攻击与闪白 */
function personRig(kind, rig, look) {
  const [who, size = HUMAN, tint] = look ? [HERO[look.cls + '_' + look.sex]] : FOLK[kind], man = people[who]; if (!man) return null; const zom = who === 'walker' || who === 'hazmat' || who === 'bloated', holo = look?.cls === 'mage' ? mesh(holoGeo()) : null;
  if (look) for (const k of Object.values(HERO)) if (k !== who && k !== 'supersoldier' && people[k]) { people[k].mat.map.dispose(); people[k].mat.normalMap.dispose(); } // 显存里只留当前主角的贴图
  const H = human(tint ? { ...man, mat: tinted(who, tint) } : man, rig, { hold: zom ? 'zombie' : 'gun', scale: size, holo, seed: rig.seed }); rig.root.add(H.root); H.mesh.customDepthMaterial = skinDepth; rig.all.push(H.mesh); rig.person = size; if (holo) { holo.castShadow = holo.receiveShadow = false; rig.all.push(holo); }
  rig.setGun = k => { for (const m of [rig.gun, rig.gun2]) if (m) rig.all.splice(rig.all.indexOf(m), 1); const h = rig.hold = WEAPONS[k].hold || 'gun', g = [gearMesh(k)]; if (h === 'dual') g.push(gearMesh(k)); if (kind === 'butcher') for (const m of g) m.scale.setScalar(1.35); rig.all.push(...g); if (rig.flashing) { rig.flashing = false; rig.flash(true); } H.arm(gear[k]?.fore, g[0], g[1], h); };
  let was = 0, act = null; if (!look) rig.hot = kind === 'bomber' ? 0 : 1; return dt => { if (kind === 'butcher' && rig.act !== act) { act = rig.act; if (act === 'slam') H.play('cutC', { b: .95, dur: 1.15, both: true, out: .3 }); else if (act && act !== 'charge') rig.cast(.7); } /* 砸地的挥刀从预警时就开始 */
    if (!look && rig.atk > .3 && was <= .3 && act !== 'slam') kind === 'butcher' ? rig.strike(2, .4) : zom ? rig.lash(.5) : kind === 'bomber' ? rig.cast(.4) : H.play('punch', { dur: .45 }); was = rig.atk; H.step(dt); };
}
function beastRig(kind, rig) {
  const H = beast(beasts[kind], rig), m = H.mesh, on = BEAST[kind]; rig.root.add(m); m.customDepthMaterial = skinDepth; rig.all.push(m); rig.die = dur => H.play('die', dur, 0, true); let was = 0, act = null, eye = null;
  const lamp = LAMP[kind]; if (lamp) { eye = mesh(memo('lamp_' + kind, () => { const b = new B(); lamp[1](b); return b.build(); })); eye.castShadow = false; eye.matrixAutoUpdate = false; m.add(eye); rig.all.push(eye); }
  return dt => {
    const a = rig.act || null, go = on[a]; if (go && (a !== act || go[3] && !H.busy())) H.play(...go.slice(0, 3)); act = a; if (rig.atk > .3 && was <= .3 && on.atk && !go) H.play(...on.atk); was = rig.atk; H.step(dt); if (eye) { eye.matrix.fromArray(H.mats, lamp[0] * 16); eye.matrixWorldNeedsUpdate = true; }
  };
}
function bodyRig(kind, rig) {
  if (!isBody(kind)) kind = 'walker'; // 真实模型缺失又没有内置版本的，用行尸顶替
  const { geo, mat, hold, bones: def } = bodyGeo(kind), bones = def.map(() => new T.Bone());
  def.forEach(([p, at], i) => { const o = p < 0 ? [0, 0, 0] : def[p][1]; bones[i].position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]); if (p >= 0) bones[p].add(bones[i]); });
  bones[0].updateMatrixWorld(true); const m = new T.SkinnedMesh(geo, mat || MAT.body), sk = new T.Skeleton(bones);
  m.add(bones[0]); m.bind(sk, new T.Matrix4()); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = skinDepth; m.boundingSphere = geo.boundingSphere.clone(); m.boundingSphere.radius *= 1.4;
  m.scale.setScalar(SIZE[kind] || HUMAN); rig.root.add(m); rig.all.push(m); m.bindMatrix = sk.boneMatrices = new Float32Array(11 * 16); sk.boneTexture = {}; // 空壳，免得 three 自己建骨骼贴图
  const y0 = bones[0].position.y, [hip, chest, head, aL, eL, aR, eR, lL, kL, lR, kR] = bones;
  rig.setGun = k => { if (rig.gun) { rig.gun.removeFromParent(); rig.all.splice(rig.all.indexOf(rig.gun), 1); } const g = rig.gun = gearMesh(k); chest.add(g); rig.all.push(g); g.position.set(.1, 1.15 - def[1][1][1], .2 - def[1][1][2]); };
  if (mat && GEAR[kind]) { const g = GEAR[kind](), c = def[1][1]; g.position.set(-c[0], -c[1], -c[2]); g.castShadow = g.receiveShadow = true; chest.add(g); rig.all.push(g); }

  const big = hold === 'big', zom = hold === 'zombie', L1 = -kL.position.y, L2 = big ? .44 : .41; // 大腿、小腿长
  return dt => {
    // 腿、骨盆、胸用动捕曲线：慢走与奔跑按速度混合，步频由步幅算出，脚底不打滑；手臂与攻击仍由程序控制
    const mv = rig.mv, a = Math.min(1, mv * .9), w = Math.max(0, Math.min(1, (mv - .8) / 3.6)), g0 = zom ? GAIT.zombie : GAIT.walk, g1 = GAIT.jog, amp = big ? .7 : zom ? .75 : 1 - w * .2; // 奔跑幅度略收，俯视镜头下不晃
    rig.phase += dt * Math.min(11, mv * 6.283 / ((g0.stride + (g1.stride - g0.stride) * w) * m.scale.x * amp)) * (rig.back ? -1 : 1);
    const p = rig.phase, q = i => { const v = curve(g0, i, p); return (v + (curve(g1, i, p) - v) * w) * a * amp; }, br = Math.sin(G.time * 1.9 + rig.seed), gun = hold === 'gun', lean = a * (.05 + w * .1) * Math.cos(rig.dir), s = Math.sin(p), sw = s * a * (.3 + w * .3);
    const tl = q(0), k1 = q(1) + .04, tr = q(2), k2 = q(3) + .04; lL.rotation.x = tl - lean; kL.rotation.x = k1; lR.rotation.x = tr - lean; kR.rotation.x = k2;
    const leg = (t, k) => { const f = t + k, h = L1 * Math.cos(t) + L2 * Math.cos(f); return [h + .14, h + .14 * Math.cos(f) + .2 * Math.sin(f)]; }, A = leg(tl, k1), B = leg(tr, k2); // 脚跟、脚尖低于髋的距离
    hip.position.y = y0 - L1 - L2 - .14 + Math.max(A[0] + q(4) * .5, B[0] + q(4) * .5, A[1], B[1]); const yaw = rig.dir + (gun ? s * a * .13 : q(5)); hip.rotation.set(lean, yaw, q(6));
    chest.rotation.set(br * .012 - (gun ? lean * .6 : 0) + (zom || big ? -rig.atk * .22 : 0), gun ? q(7) * .1 - yaw : q(7) * .8, q(8) * (gun ? .08 : 1) /* 持枪跑动时上身要稳，动捕里的大幅侧倾会让人左右甩 */ + (zom ? Math.sin(rig.seed) * .08 : 0));
    head.rotation.set(-a * .05, gun ? -q(7) * .1 : sw * .14, zom ? Math.sin(rig.seed * 3 + G.time * .7) * .2 : 0); rig.recoil *= Math.exp(-14 * dt); const rc = rig.recoil;
    if (hold === 'gun') { chest.rotation.x -= rc * .07; aL.rotation.x = aR.rotation.x = rc * .05; eR.rotation.x = -rc * .12; if (rig.gun) { rig.gun.position.z = .2 - def[1][1][2] - rc * .07; rig.gun.rotation.x = -rc * .06; } }
    else if (zom) { aL.rotation.set(-rig.atk * .8 + s * .12 * a + br * .04, 0, 0); aR.rotation.set(-rig.atk * .8 - s * .12 * a, 0, 0); eL.rotation.x = -.15 + rig.atk * .3; eR.rotation.x = -.1 + rig.atk * .3; }
    else if (hold !== 'shield') { const k = big ? 1.3 : 1.7; aL.rotation.x = sw * .8 - rig.atk * k; aR.rotation.x = -sw * .8 - rig.atk * k * 1.15; eL.rotation.x = eR.rotation.x = -.1 - (big ? .4 * a : 0) - Math.max(0, -rig.atk) * .5; }
  };
}

/* ---------- 飞行 ---------- */
const FLY = {
  drone: b => { b.mat(.45, .7).box(.42, .13, .56, 0, 0, 0, 0x54585a).box(.3, .1, .34, 0, .09, -.06, DK).box(.12, .05, .5, 0, .13, 0, 0x7a3a22).ico(.13, 0, -.07, .2, DK).ico(.06, 0, -.08, .31, 0xff2a2a, 5); for (const x of [-1, 1]) for (const z of [-1, 1]) b.limb([x * .15, .04, z * .15], [x * .46, .08, z * .46], .035, .028, DK).cyl(.06, .06, .1, x * .46, .08, z * .46, ST); for (const x of [-.09, .09]) b.cyl(.022, .022, .42, x, -.14, .3, ST, X); b.box(.02, .22, .02, .16, .2, -.2, ST); },
  ally: b => b.box(.4, .12, .4, 0, 0, 0, 0x4f6b74).box(.16, .08, .06, 0, -.02, .22, 0x5affc8, 0, 0, 0, 3).box(.9, .05, .06, 0, .06, 0, 0x9b6a35, 0, .78).box(.9, .05, .06, 0, .06, 0, 0x9b6a35, 0, -.78),
};
/** 外部无人机模型上的指示灯：敌红友绿 */
const EYE = { drone: b => b.box(.3, .035, .03, 0, .06, .46, 0xff2a2a, 0, 0, 0, 5).box(.05, .02, .3, 0, .27, -.1, 0xff2a2a, 0, 0, 0, 4), ally: b => b.box(.26, .035, .03, 0, .02, .43, 0x5affc8, 0, 0, 0, 3).box(.05, .02, .26, 0, .25, -.05, 0x5affc8, 0, 0, 0, 2) };
const PROP = () => memo('prop', () => new B().box(.5, .012, .05, 0, 0, 0, DK).build());

/** 创建可动画的角色。anim(dt, 移动速度)；flash 受击闪白；free 移出场景并释放骨骼 */
export function makeRig(kind, scale = 1, look = null) {
  const root = new T.Group(), all = [], add = (geo, x, y, z, par = root) => { const m = mesh(geo); m.position.set(x, y, z); par.add(m); all.push(m); return m; };
  const rig = { root, all, kind, phase: rand(0, 6), seed: rand(0, 60), mv: 0, hot: 0, recoil: 0, atk: 0, act: null, dir: 0, gun: null, flashing: false, dispose() {} };
  if (!FLY[kind]) { const f = BEAST[kind] && beasts[kind] ? beastRig(kind, rig) : (look || FOLK[kind]) && personRig(kind, rig, look) || bodyRig(look ? 'gunner' : kind, rig); if (look) rig.setGun('rifle'); rig.anim = (dt, mv) => { rig.mv += (mv - rig.mv) * Math.min(1, dt * 12); f(dt); }; if (GUN_OF[kind]) rig.setGun(GUN_OF[kind]);
  } else if (actors[kind]) {
    const { geo, mat } = actors[kind], m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.position.y = 1.9; root.add(m); all.push(m); add(memo('eye_' + kind, () => EYE[kind](new B()).build()), 0, 0, 0, m);
    rig.anim = (dt, mv) => { rig.phase += dt * 3; m.position.y = 1.9 + Math.sin(rig.phase) * .12; m.rotation.x = Math.min(.35, mv * .05); m.rotation.z = Math.sin(rig.phase * .7) * .06; };
  } else {
    const g = memo('fly_' + kind, () => { const b = new B(); FLY[kind](b); return b.build(); }), k = kind === 'ally' ? .32 : .46, hover = new T.Group(); root.add(hover); hover.position.y = 1.9;
    add(g, 0, 0, 0, hover); const pr = [[k, k], [-k, k], [k, -k], [-k, -k]].map(([x, z]) => add(PROP(), x, .12, z, hover));
    rig.anim = (dt, mv) => { rig.phase += dt * 3; hover.position.y = 1.9 + Math.sin(rig.phase) * .12; hover.rotation.x = Math.min(.35, mv * .05); pr.forEach(p => p.rotation.y += dt * 40); };
  }
  root.scale.setScalar(scale); root.updateMatrixWorld = f => { if (root.visible) T.Group.prototype.updateMatrixWorld.call(root, f); }; // 镜头外的角色不算骨骼
  rig.flash = on => { if (on !== rig.flashing) { rig.flashing = on; for (const m of all) { m.userData.mat ||= m.material; m.material = on ? kind === 'player' ? MAT.hurt : MAT.flash : m.userData.mat; } } };
  rig.free = () => { root.removeFromParent(); rig.dispose(); };
  rig.anim(0, 0);
  return rig;
}

/* ---------- 场景道具 ---------- */
const CARS = ['#4a5a58', '#6b3a2c', '#7d7355', '#54585a'], CONC = 0x6b665c, CONC2 = 0x57524a;
const shade = (a = .6, b = .8) => (c, x, y, z) => c.multiplyScalar(a + fbm(x * 7, y * 7, z * 7) * b);
const PROPS = {
  car: (b, v) => { const s = new Sculpt(), p = [CARS[v % 4], .45, .4], g = ['#0b0e10', .12, .3], j = { k: .05 }; s.box([0, .62, 0], [.8, .27, 2.1], .18, p, [0, 0, 0], j).box([0, 1.02, -.25], [.66, .3, 1.05], .2, p, [0, 0, 0], { k: .09 }).box([0, 1.06, -.25], [.7, .15, .85], .07, g, [0, 0, 0], { k: .01 }).box([0, 1.06, -.25], [.54, .16, 1.13], .07, g, [0, 0, 0], { k: .01 }); for (const x of [-1, 1]) for (const z of [-1.3, 1.3]) s.ell([x * .82, .36, z], [.26, .42, .42], p, { neg: 1 });
    const R = new T.Color('#5c2e14'), D = new T.Color('#6e6250'); b.sculpt(s, .075, { bump: (x, y, z) => (noise(x * 2.5, y * 3, z * 2.5) - .5) * .07, paint: (c, x, y, z, ao, m, up) => { if (m[0] < .2) return; const n = fbm(x * 3 + v * 9, y * 4, z * 3); if (n + (1 - y) * .12 > .53) { c.lerp(R, .92); m[0] = .92; m[1] = .1; } else if (up > .6) c.lerp(D, .35); } });
    for (const [x, z] of [[-.68, 1.3], [.68, 1.3], [-.68, -1.3], [.68, -1.3]]) b.mat(.95).cyl(.34, .34, .22, x, .33, z, 0x171614, 0, 0, X, 0, 16).cyl(.17, .17, .24, x, .33, z, RS, 0, 0, X); b.box(1.5, .16, .1, 0, .5, 2.08, ST, 0, 0, .04).box(1.5, .16, .1, 0, .5, -2.08, RS).mat(.2, .2).box(.3, .13, .06, -.5, .68, 2.07, 0xa8a596).box(.3, .13, .06, .5, .68, 2.07, 0x3a3834); },
  rubble: b => { for (let i = 0; i < 11; i++) b.rock(rand(.13, .4) * (i < 4 ? 1.2 : .8), rand(-.6, .6), rand(.06, .3), rand(-.6, .6), i % 3 ? CONC : CONC2); for (let i = 0; i < 8; i++) b.box(.28, .09, .14, rand(-.75, .75), rand(.05, .3), rand(-.75, .75), 0x6d4334, rand(-.6, .6), rand(0, 3), rand(-.6, .6)); b.limb([.2, 0, 0], [.35, .85, .15], .018, .018, RS).limb([.05, 0, .1], [-.15, .7, .2], .018, .018, RS); },
  sandbag: b => { const s = new Sculpt(); for (let y = 0; y < 3; y++) for (let i = 0; i < 3 - (y === 2); i++) s.box([-.52 + i * .52 + (y % 2) * .1, .14 + y * .23, rand(-.05, .05)], [.27, .125, .3], .11, ['#75684a', .95, 0], [0, rand(-.15, .15), rand(-.06, .06)], { k: .02 }); b.sculpt(s, .06, { bump: (x, y, z) => (noise(x * 9, y * 9, z * 9) - .5) * .05, paint: shade() }); },
  barrel: b => { b.mat(.5, .45).cyl(.4, .4, 1.06, 0, .54, 0, 0x8a2f1e, 0, 0, 0, 0, 20); for (const y of [.03, .36, .72, 1.06]) b.cyl(.425, .425, .05, 0, y, 0, 0x6a2418, 0, 0, 0, 0, 20); b.cyl(.36, .36, .02, 0, 1.075, 0, 0x4a1a12, 0, 0, 0, 0, 20).cyl(.05, .05, .05, .2, 1.1, .1, ST).box(.34, .34, .02, 0, .54, .4, 0xd89a20, 0, 0, .78, .5).box(.05, .17, .02, 0, .56, .415, DK); },
  box: b => { b.mat(.9).box(1.0, .84, 1.0, 0, .48, 0, 0x5a4128); for (const y of [.14, .37, .6, .83]) for (const s of [-1, 1]) b.box(1.06, .19, .05, 0, y, s * .51, 0x6d5133).box(.05, .19, 1.06, s * .51, y, 0, 0x6d5133); for (const x of [-.48, .48]) for (const z of [-.52, .52]) b.box(.12, .94, .07, x, .48, z, 0x4e3820); for (let i = 0; i < 5; i++) b.box(.2, .05, 1.08, -.43 + i * .215, .95, 0, 0x6d5133); },
  firebarrel: b => { b.mat(.85, .3); for (let i = 0; i < 3; i++) b.cyl(.37, .37, .28, 0, .16 + i * .3, 0, 0x4a2c1c, 0, 0, 0, 0, 18).cyl(.39, .39, .04, 0, .31 + i * .3, 0, RS, 0, 0, 0, 0, 18); b.cyl(.33, .33, .04, 0, .93, 0, 0xff5a14, 0, 0, 0, 1.3, 16); for (let i = 0; i < 4; i++) b.limb([rand(-.2, .2), .7, rand(-.2, .2)], [rand(-.35, .35), 1.15, rand(-.35, .35)], .035, .025, 0x1a1411); },
  tree: b => { const c = 0x41362b, grow = (a, d, l, r, n) => { const e = a.map((v, i) => v + d[i] * l); b.limb(a, e, r, r * .68, c); if (n) for (let i = 0, m = n > 2 ? 3 : 2; i < m; i++) { const q = d.map((v, j) => v + rand(-.75, .75) * (j === 1 ? .35 : 1)), k = Math.hypot(...q); grow(e, q.map(v => v / k), l * rand(.62, .8), r * .62, n - 1); } }; b.mat(.95); grow([0, 0, 0], [rand(-.12, .12), 1, rand(-.12, .12)], 1.15, .17, 3); for (let i = 0; i < 4; i++) { const a = i * 1.6; b.limb([Math.sin(a) * .08, .15, Math.cos(a) * .08], [Math.sin(a) * .42, 0, Math.cos(a) * .42], .09, .03, c); } },
  mushroom: b => { const s = new Sculpt(), st = ['#8d866c', .6, 0], cp = ['#5e3a4a', .35, 0], gl = ['#a8e850', .3, 0, 1.6]; s.cap([0, 0, 0], [.05, 1.15, 0], .2, .12, st, { k: .06 }).ell([.05, 1.2, 0], [.7, .24, .68], cp, { k: .06 }).cap([.5, 0, .3], [.55, .5, .32], .08, .06, st, { k: .05 }).ell([.55, .55, .32], [.26, .11, .26], cp, { k: .04 }); for (const [x, y, z, r] of [[.35, 1.37, .25, .08], [-.3, 1.38, .1, .07], [.1, 1.42, -.35, .08], [-.1, 1.42, .4, .06]]) s.ell([x, y, z], [r, r * .7, r], gl, { k: .01 }); b.sculpt(s, .065, { paint: shade(.55, .9) }); },
  machine: b => { b.mat(.6, .5).box(1.4, 1.2, 1.3, 0, .65, 0, 0x4d545a).box(1.44, .1, 1.36, 0, .07, 0, DK).box(1.0, .5, 1.0, 0, 1.48, 0, 0x8f6a2a).box(1.44, .06, 1.34, 0, 1.2, 0, DK); for (let i = 0; i < 5; i++) b.box(.62, .035, .03, .28, .4 + i * .09, .66, DK); for (const x of [-.3, .3]) b.cyl(.12, .12, .7, x, 1.95, -.2, ST).cyl(.15, .15, .06, x, 2.3, -.2, RS); b.limb([.6, 1.3, .4], [.6, .3, .75], .05, .05, RS).limb([.45, 1.3, .4], [.45, .3, .75], .04, .04, ST).box(.5, .3, .04, -.32, .85, .65, DK).box(.42, .2, .02, -.32, .87, .675, 0x4ad8ff, 0, 0, 0, 1.6).ico(.045, .1, .95, .68, 0xff3a3a, 3); },
  wreck: b => { b.mat(.9).box(1.0, .5, .8, 0, .3, 0, 0x3f3a34, .1, .4, .08).box(.9, .05, .7, -.25, .62, -.15, RS, .5, .2, .3).box(.6, .04, .5, .4, .3, .4, RS, -.7, .6, .2); for (const [x, y, z, r] of [[.38, .62, .1, .4], [-.45, .13, .45, 1.57]]) b.add(new T.TorusGeometry(.25, .1, 8, 16), x, y, z, 0x161513, r, 0, 0); for (let i = 0; i < 4; i++) b.limb([rand(-.4, .4), .3, rand(-.3, .3)], [rand(-.7, .7), rand(.6, 1.0), rand(-.6, .6)], .025, .02, RS); },
  ember: b => b.cyl(.31, .31, .04, 0, .9, 0, 0xff5a14, 0, 0, 0, 1.3, 16),
  // 容器（盖子单独建模，打开时掀起）
  crate: b => { b.mat(.7, .15).box(1.12, .56, .76, 0, .3, 0, 0x474d33); for (const x of [-.5, .5]) for (const z of [-.33, .33]) b.box(.1, .6, .1, x, .3, z, DK); b.box(1.16, .06, .8, 0, .06, 0, 0x33371f); for (const x of [-.3, .3]) b.box(.1, .16, .04, x, .5, .4, ST); b.box(.5, .13, .02, 0, .28, .39, 0x9c937a); },
  locker: b => { b.mat(.55, .5); for (const x of [-.23, .23]) { b.box(.43, 1.6, .55, x, .86, 0, 0x4d5d5f); for (let i = 0; i < 4; i++) b.box(.24, .025, .02, x, 1.38 + i * .05, .285, DK); b.box(.03, .16, .04, x + .13, .85, .3, ST); } b.box(.94, .07, .6, 0, .035, 0, DK).box(.94, .05, .6, 0, 1.69, 0, DK); },
  fridge: b => b.mat(.4, .1).box(.92, 1.05, .74, 0, .56, 0, 0x9a9583).box(.92, .48, .74, 0, 1.36, 0, 0x9a9583).box(.88, .04, .7, 0, 1.105, 0, DK).box(.045, .4, .06, .34, .8, .4, ST).box(.045, .22, .06, .34, 1.32, .4, ST).box(.5, .2, .015, -.1, .35, .375, RS),
  arms: b => { b.mat(.6, .4).box(1.28, .5, .78, 0, .29, 0, 0x34392b); for (const x of [-.6, .6]) b.box(.08, .56, .82, x, .29, 0, DK); b.box(1.3, .07, .8, 0, .2, 0, 0x9a6d24); for (const x of [-.35, .35]) b.box(.12, .16, .05, x, .46, .41, ST); b.box(.24, .06, .03, 0, .4, .41, 0xffb42a, 0, 0, 0, 2.2); },
  safe: b => b.mat(.5, .7).box(.98, 1.0, .82, 0, .55, 0, 0x3c4043).box(.84, .84, .06, 0, .55, .42, 0x4a4e50).box(1.0, .06, .86, 0, .04, 0, DK).cyl(.14, .14, .06, -.05, .58, .48, ST, X, 0, 0, 0, 18).limb([-.25, .58, .52], [.15, .58, .52], .02, .02, ST).limb([-.05, .38, .52], [-.05, .78, .52], .02, .02, ST).box(.13, .09, .03, .28, .8, .455, 0x5affc8, 0, 0, 0, 2.4),
  lid: b => { b.mat(.7, .15).box(1.16, .1, .8, 0, .05, .41, 0x50573a); for (const x of [-.5, .5]) b.box(.1, .12, .84, x, .055, .41, DK); },
  bench: b => { b.mat(.85); for (let i = 0; i < 4; i++) b.box(1.5, .07, .215, 0, .86, -.33 + i * .22, 0x5e452c); for (const x of [-.65, .65]) for (const z of [-.33, .33]) b.box(.08, .84, .08, x, .42, z, ST); b.box(1.3, .04, .7, 0, .22, 0, RS).mat(.5, .4).box(.5, .28, .32, -.35, 1.04, .05, 0x8a2f1e).box(.5, .03, .06, -.35, 1.2, .05, ST).box(.26, .1, .14, .28, .95, .12, ST).box(.12, .16, .16, .28, 1.05, .12, ST).limb([.62, .9, -.33], [.62, 1.7, -.33], .025, .025, ST).limb([.62, 1.7, -.33], [.35, 1.85, -.1], .025, .025, ST).cyl(.04, .15, .14, .33, 1.8, -.08, DK).ico(.07, .33, 1.73, -.08, 0xffd27a, 5); b.mat(.8).box(.7, .5, .5, 0, .45, 0, 0x3a3a2c); },
  survivor: b => { const s = new Sculpt(), t = ['#5b5260', .85, 0], l = ['#35332e', .85, 0], sk = ['#a87a5c', .55, 0], h = ['#2f2218', .7, 0]; s.cap([0, .22, -.05], [0, .62, .02], .15, .15, t, { k: .06 }).cap([-.17, .66, .02], [.17, .66, .02], .075, .075, t, { k: .06 }).cap([0, .7, .02], [0, .82, .05], .055, .05, sk).ell([0, .92, .07], [.085, .11, .1], sk).ell([0, .96, .04], [.1, .1, .11], h, { k: .02, pr: .005 }); for (const x of [-1, 1]) s.cap([x * .1, .16, 0], [x * .15, .45, .34], .085, .07, l).cap([x * .15, .45, .34], [x * .13, .06, .42], .065, .05, l).ell([x * .13, .05, .48], [.05, .05, .11], ['#2a1e16', .6, 0]).cap([x * .22, .64, .03], [x * .26, .42, .16], .06, .05, t).cap([x * .26, .42, .16], [x * .08, .46, .32], .048, .038, sk);
    b.sculpt(s, .035, { paint: shade(.7, .7) }).mat(.9).cyl(.025, .025, 1.8, .55, .9, -.2, WD).box(.5, .32, .02, .81, 1.62, -.2, 0x4ac8a0, 0, 0, 0, .7); },
  beacon: b => { b.mat(.8).cyl(.85, .98, .28, 0, .14, 0, CONC2, 0, 0, 0, 0, 8); const q = [[-.28, -.28], [.28, -.28], [.28, .28], [-.28, .28]], at = (i, y) => { const k = 1 - y / 5; return [q[i % 4][0] * k, y, q[i % 4][1] * k]; }; for (let i = 0; i < 4; i++) { b.limb(at(i, .25), at(i, 3.6), .035, .025, ST); for (let y = .25; y < 3.4; y += .56) b.limb(at(i, y), at(i + 1, y + .56), .014, .014, RS).limb(at(i, y + .56), at(i + 1, y + .56), .014, .014, ST); } b.limb([-.5, 2.8, 0], [.5, 2.8, 0], .02, .02, ST).limb([-.35, 3.2, 0], [.35, 3.2, 0], .02, .02, ST).mat(.5, .4).box(.52, .5, .32, 0, .55, .5, 0x8f6a2a).box(.3, .16, .03, 0, .62, .67, 0xffd27a, 0, 0, 0, 2).ico(.09, 0, 3.72, 0, 0xff3a2a, 5); },
  exit: b => { b.mat(.6, .6).cyl(1.25, 1.35, .16, 0, .08, 0, 0x3c4043, 0, 0, 0, 0, 24).cyl(1.02, 1.02, .04, 0, .17, 0, 0x3ad898, 0, 0, 0, 1.4, 28).cyl(.84, .84, .06, 0, .18, 0, 0x1c2422, 0, 0, 0, 0, 24); for (let i = 0; i < 6; i++) b.box(1.5, .02, .05, 0, .215, -.6 + i * .24, DK); for (let i = 0; i < 4; i++) { const x = Math.sin(i * 1.57 + .78) * 1.3, z = Math.cos(i * 1.57 + .78) * 1.3; b.box(.24, .5, .24, x, .25, z, 0x9a6d24).ico(.06, x, .54, z, 0x5affb8, 4); } },
  // 掉落物
  p_scrap: b => b.box(.26, .06, .2, 0, .08, 0, ST, .3, .4).cyl(.1, .1, .07, .1, .13, .06, 0x9a8f78, .5, 0, 0, 0, 8).limb([-.2, .06, 0], [.06, .26, .06], .025, .025, RS),
  p_cloth: b => b.mat(.95).cyl(.13, .13, .32, 0, .13, 0, 0x9a6d48, 0, 0, X).cyl(.06, .06, .33, 0, .13, 0, 0x5f452b, 0, 0, X),
  p_elec: b => b.mat(.4, .2).box(.3, .03, .24, 0, .1, 0, 0x2a6a4c).box(.1, .06, .1, .04, .14, 0, DK).box(.08, .04, .05, -.09, .13, -.06, ST).box(.05, .05, .05, -.09, .15, .06, 0x58ffd4, 0, 0, 0, 2.4),
  p_chem: b => b.cyl(.1, .13, .24, 0, .14, 0, 0x8fe03a, 0, 0, 0, .9).cyl(.045, .1, .06, 0, .29, 0, 0x9a9583).cyl(.05, .05, .06, 0, .35, 0, DK),
  p_core: b => b.ico(.15, 0, .25, 0, 0xff8a3c, 3).box(.4, .05, .4, 0, .06, 0, DK).add(new T.TorusGeometry(.21, .025, 8, 20), 0, .25, 0, ST, X * .8).add(new T.TorusGeometry(.21, .025, 8, 20), 0, .25, 0, ST, 0, .6),
  p_ammo: b => b.mat(.6, .4).box(.36, .22, .22, 0, .13, 0, 0x474d33).box(.38, .04, .24, 0, .24, 0, 0x33371f).box(.3, .06, .01, 0, .13, .115, 0xc8a23a, 0, 0, 0, .5).box(.16, .03, .03, 0, .28, 0, ST),
  p_med: b => b.mat(.6).box(.42, .24, .3, 0, .15, 0, 0xb8b0a0).box(.44, .03, .32, 0, .2, 0, 0x7a7468).box(.2, .015, .06, 0, .28, 0, 0xe02a2a, 0, 0, 0, 1.6).box(.06, .015, .2, 0, .28, 0, 0xe02a2a, 0, 0, 0, 1.6),
  p_cell: b => b.mat(.4, .6).cyl(.09, .09, .3, 0, .2, 0, 0x2ab8f4, 0, 0, 0, 2.2).cyl(.11, .11, .05, 0, .06, 0, DK).cyl(.11, .11, .05, 0, .34, 0, DK).cyl(.05, .05, .05, 0, .39, 0, ST),
  p_data: b => b.box(.26, .34, .05, 0, .26, 0, DK, .3).box(.2, .24, .02, 0, .27, .035, 0x5ac8ff, .3, 0, 0, 1.7),
  p_gear: b => b.mat(.9).box(.46, .4, .28, 0, .24, 0, 0x5f482e).box(.48, .12, .3, 0, .42, 0, 0x7a3524).box(.3, .18, .08, 0, .18, .17, 0x4e3a24).box(.05, .3, .02, -.12, .3, .15, WD).box(.05, .3, .02, .12, .3, .15, WD),
};
export const propGeo = (k, v = 0) => memo(`pr_${k}_${v}`, () => { const b = new B(); PROPS[k](b, v); return b.build(!k.startsWith('p_') && k !== 'lid' && k !== 'ember'); });
export const beamGeo = memo('lootbeam', () => new T.CylinderGeometry(.07, .16, 3.4, 8, 1, true).translate(0, 1.7, 0));
export { T };
