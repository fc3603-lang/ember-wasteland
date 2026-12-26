// 敌人生成与行为。每种 ai 是一个函数 (e, dt, c)，c 为与玩家的相对关系
import { G, TAU, rand, irand, pick, chance, clamp, angDiff, weighted, after, lerp } from './state.js';
import { ENEMIES, ELITES, BIOMES, hpMul, dmgMul } from './data.js';
import { scene, inView, tele as teleAt, endTele, beam, burst, part, shake } from './gfx.js';
import { makeRig, warmBody, T } from './models.js';
import { flowDir, los, collide, castRay, freeSpot, at, toI, LOW } from './world.js';
import { hurt, hurtPlayer, eshot, lob, explode, zone, say } from './combat.js';
import { sfx } from './audio.js';

const ringGeo = new T.RingGeometry(.86, 1, 28).rotateX(-Math.PI / 2), ringMat = {};
let pack = 0;
let who = null; // 正在行动的敌人，预警圈据此跟着它冻结或减速
const tele = o => teleAt({ src: who, ...o });
export function spawnEnemy(type, x, z, o = {}) {
  const d = ENEMIES[type], l = G.run.level, el = o.elite, scale = (type === 'butcher' ? 1.7 : type === 'warlord' ? 1.55 : type === 'omega' ? 1.15 : type === 'mother' ? 1.1 : type === 'brute' ? 1.3 : 1) * (el ? 1.28 : 1);
  const e = { type, name: (el ? ELITES[el].n + '·' : '') + d.n, fac: d.fac, ai: d.ai, boss: !!d.boss, fly: !!d.fly, elite: el, x, z, r: d.r * (el ? 1.18 : 1), xp: d.xp, y: 0,
    hp: d.hp * hpMul(l) * (el ? 3.1 : 1) * (d.boss ? 1 + .12 * (l - 2) : 1), dmg: d.dmg * dmgMul(l) * (el ? 1.25 : 1), spd: d.spd * rand(.9, 1.1) * (el === 'fast' ? 1.4 : 1), kx: 0, kz: 0, face: rand(0, TAU), st: 'idle', t: 0, cd: rand(.4, 1.6), strafe: pick([-1, 1]),
    awake: !!o.awake, minion: !!o.minion, pack: o.pack || 0, flash: 0, barT: 0, burn: 0, slow: 0, mv: 0 };
  e.max = e.hp; e.rig = makeRig(type, scale); e.rig.root.position.set(x, 0, z); e.rig.root.rotation.y = e.face; scene.add(e.rig.root);
  if (el) { e.ring = new T.Mesh(ringGeo, ringMat[el] ||= new T.MeshBasicMaterial({ color: new T.Color(ELITES[el].c).multiplyScalar(1.8), transparent: true, opacity: .8, depthWrite: false })); e.ring.scale.setScalar(e.r * 1.7); e.ring.position.set(x, .07, z); scene.add(e.ring); }
  G.enemies.push(e); if (e.boss) G.boss = e; return e;
}
export function wake(e) {
  if (e.awake) return; e.awake = true; e.cd = rand(.3, 1.1);
  if (e.boss) { sfx('roar'); G.onBossWake(e); }
  if (e.pack) for (const o of G.enemies) if (o.pack === e.pack) o.awake = true;
}
const elitePick = () => pick(Object.keys(ELITES));
export function spawnPack(x, z, budget, o = {}) {
  const w = G.world, id = ++pack, pool = { ...w.bio.pool }; if (w.mix && chance(.33)) Object.assign(pool, w.mix.pool);
  let n = 0;
  while (budget > 0 && n < 9) {
    const t = weighted(pool); if (ENEMIES[t].w > budget + 1.5) { budget -= .5; continue; }
    const k = t === 'swarm' ? 5 : 1; for (let i = 0; i < k; i++) { const p = freeSpot(x, z, 0, 4.5) || { x, z }; spawnEnemy(t, p.x + rand(-.4, .4), p.z + rand(-.4, .4), { pack: id, ...o }); n++; }
    budget -= ENEMIES[t].w * k;
  }
}
/** 开局按预算在远离起点的地方布置 */
export function populate() {
  const { world: w, run } = G, l = run.level, hunt = run.route === 'hunt'; pack = 0;
  w.mix = l > 3 ? pick(BIOMES) : null; // 后期混编另一阵营；进关时就定下并生成模型，战斗中不再卡顿
  while (warmBody([w.bio.boss, 'swarm', ...Object.keys({ ...w.bio.pool, ...w.mix?.pool })]));
  let budget = (w.boss ? 24 + l * 2.5 : 36 + l * 5) * (run.route === 'horde' ? 1.45 : 1);
  while (budget > 0) { const b = Math.min(budget, rand(4, 8 + l * .5)); const p = freeSpot(w.start.x, w.start.z, 17, 200, w.boss ? (x, z) => Math.hypot(x - w.goal.x, z - w.goal.z) > 13 : null); if (!p) break; spawnPack(p.x, p.z, b); budget -= b; }
  for (let i = 0, n = (hunt ? 5 : 0) + (l > 1 ? 1 : 0) + (chance(l * .14) ? 1 : 0); i < n; i++) { const p = freeSpot(w.start.x, w.start.z, 20, 200); const t = eliteType(); let k = elitePick(); while (t === 'sentinel' && k === 'regen') k = elitePick(); /* 盾兵再加回血会打不动 */ if (p) spawnEnemy(t, p.x, p.z, { elite: k }); }
  if (w.boss) spawnEnemy(w.bio.boss, w.goal.x, w.goal.z);
}
const eliteType = () => { const p = { ...G.world.bio.pool }; delete p.swarm; delete p.crawler; delete p.bloater; return weighted(p); };
/** 在视野外刷出已警觉的一小队 */
export function reinforce(budget) { if (G.enemies.length > 75) return; const p = freeSpot(G.p.x, G.p.z, 17, 26); if (p) spawnPack(p.x, p.z, budget, { awake: true }); }

/* ---------- 移动 ---------- */
// 预警图形来自对象池，只有仍归自己所有时才能改动
const aimTele = e => { if (e.tl?.own === e) { e.tl.ang = e.face; e.tl.x = e.x; e.tl.z = e.z; } };
export const dropTele = e => { if (e.tl?.own === e) endTele(e.tl); };
function move(e, dx, dz, spd, dt) { e.x += dx * spd * dt; e.z += dz * spd * dt; e.mv = Math.max(e.mv, spd * Math.hypot(dx, dz)); }
const faceTo = (e, a, dt, k = 9) => { e.face += angDiff(a, e.face) * Math.min(1, k * dt); };
function chase(e, c, spd, dt) {
  let v = null; if (e.fly || (c.see && los(e.x, e.z, G.p.x, G.p.z, LOW))) v = [c.dx, c.dz]; else v = flowDir(e.x, e.z);
  if (!v) return; move(e, v[0], v[1], spd, dt); faceTo(e, Math.atan2(v[0], v[1]), dt);
}
function strafe(e, c, near, far, dt, k = 1) { // 保持距离并横移
  const f = c.d > far ? 1 : c.d < near ? -1 : 0; if ((e.stT = (e.stT || 0) - dt) < 0) { e.stT = rand(.8, 2.2); e.strafe *= -1; }
  const x = c.dx * f - c.dz * e.strafe * .75, z = c.dz * f + c.dx * e.strafe * .75, l = Math.hypot(x, z) || 1; move(e, x / l, z / l, e.spd * k, dt); faceTo(e, c.a, dt);
}
const melee = (e, reach, by = e.name) => { if (Math.hypot(G.p.x - e.x, G.p.z - e.z) < reach + e.r + .4) hurtPlayer(e.dmg, { by }); };
/** 寻找玩家看不到的掩体位置 */
function findCover(e) { for (let i = 0; i < 14; i++) { const a = rand(0, TAU), r = rand(2.5, 7), x = e.x + Math.sin(a) * r, z = e.z + Math.cos(a) * r; if (!at(toI(x), toI(z)) && los(e.x, e.z, x, z, LOW) && !los(x, z, G.p.x, G.p.z)) return { x, z }; } return null; }
const lead = (e, spd, k = .6) => { const p = G.p, t = Math.hypot(p.x - e.x, p.z - e.z) / spd * k; return Math.atan2(p.x + p.vx * t - e.x, p.z + p.vz * t - e.z); };

const AI = {
  melee(e, dt, c) {
    if (e.st === 'wind') { e.rig.atk = lerp(e.rig.atk, .9, .25); faceTo(e, c.a, dt, 5); if ((e.t -= dt) <= 0) { e.st = 'idle'; e.cd = .55; e.rig.atk = -.6; e.kx += Math.sin(e.face) * 5; e.kz += Math.cos(e.face) * 5; melee(e, .55); } return; }
    e.rig.atk *= .85; if (c.d < e.r + 1 && e.cd <= 0) { e.st = 'wind'; e.t = e.type === 'swarm' ? .16 : .32; return; }
    if (e.cd < .3) chase(e, c, e.spd * (e.type === 'walker' ? .75 + .4 * Math.sin(G.time * 3 + e.strafe) ** 2 : 1), dt);
  },
  bloater(e, dt, c) { if (e.st === 'wind') { e.rig.root.scale.setScalar(1 + (.7 - e.t) * .35); if ((e.t -= dt) <= 0) { zone(e.x, e.z, 2.2, 4, 'acid', 9); hurt(e, 1e9, { dot: true }); } return; } if (c.d < 1.9) { e.st = 'wind'; e.t = .7; tele({ x: e.x, z: e.z, r: 2.9, dur: .7, c0: 0xb8ff3a }); sfx('warn'); } else chase(e, c, e.spd, dt); },
  spitter(e, dt, c) {
    if (e.cd <= 0 && c.see && c.d < 12) { e.cd = rand(2.2, 3.2); const p = G.p, tx = p.x + p.vx * .5, tz = p.z + p.vz * .5; e.rig.atk = 1; sfx('launch'); lob(e.x, e.z, tx, tz, .85, 0xb8ff3a, (x, z) => { burst(x, .3, z, 10, 0xb8ff3a, { spd: 5 }); zone(x, z, 1.5, 3.4, 'acid', 9); if (Math.hypot(G.p.x - x, G.p.z - z) < 1.6) hurtPlayer(e.dmg, { by: e.name }); }, 1.6); }
    e.rig.atk *= .9; c.see && c.d < 10 ? strafe(e, c, 6, 9.5, dt, .8) : chase(e, c, e.spd, dt);
  },
  hound(e, dt, c) {
    if (e.st === 'wind') { faceTo(e, c.a, dt, 6); e.rig.atk = .8; if ((e.t -= dt) <= 0) { e.st = 'leap'; e.t = .42; e.la = lead(e, 15, .8); e.bit = false; } return; }
    if (e.st === 'leap') { e.y = Math.sin(e.t / .42 * Math.PI) * 1.1; move(e, Math.sin(e.la), Math.cos(e.la), 14.5, dt); e.face = e.la; if (!e.bit && c.d < e.r + .75) { e.bit = true; hurtPlayer(e.dmg, { by: e.name }); } if ((e.t -= dt) <= 0) { e.st = 'idle'; e.y = 0; e.cd = rand(1.1, 2); } return; }
    e.rig.atk *= .8; if (e.cd <= 0 && c.see && c.d < 6.5) { e.st = 'wind'; e.t = .38; return; }
    c.see && c.d < 7.5 ? strafe(e, c, 4, 6, dt) : chase(e, c, e.spd, dt);
  },
  brute(e, dt, c) {
    if (e.st === 'wind') { faceTo(e, c.a, dt, e.t > .25 ? 8 : 0); aimTele(e); if ((e.t -= dt) <= 0) { e.st = 'charge'; e.t = 1; e.la = e.face; e.bit = false; sfx('roar'); } return; }
    if (e.st === 'charge') { const ox = e.x, oz = e.z; move(e, Math.sin(e.la), Math.cos(e.la), 13, dt); if (!e.bit && c.d < e.r + .8) { e.bit = true; hurtPlayer(e.dmg * 1.2, { by: e.name }); } if (chance(.4)) part({ x: ox, y: .2, z: oz, vy: 1, s: .4, life: .4, c: 0x8a7a64 }); const q = { x: e.x, z: e.z }; if (collide(q, e.r) && Math.hypot(q.x - ox, q.z - oz) < 13 * dt * .45) { e.st = 'stun'; e.t = 1.5; shake(.4); sfx('boom'); burst(e.x, 1, e.z, 14, 0x9a8a70, { s: .25 }); } else if ((e.t -= dt) <= 0) { e.st = 'idle'; e.cd = 2.6; } return; }
    if (e.st === 'stun') { if ((e.t -= dt) <= 0) { e.st = 'idle'; e.cd = 2; } return; }
    if (e.cd <= 0 && c.see && c.d > 3.5 && c.d < 12) { e.st = 'wind'; e.t = .8; e.face = c.a; e.tl = tele({ own: e, x: e.x, z: e.z, ang: e.face, len: 12, w: 1.9, dur: .8 }); return; }
    slamNear(e, c, dt, 2.6);
  },
  gunner(e, dt, c) {
    if (e.st === 'cover') { const dx = e.cov.x - e.x, dz = e.cov.z - e.z, l = Math.hypot(dx, dz); if (l > .3) { move(e, dx / l, dz / l, e.spd * 1.35, dt); faceTo(e, Math.atan2(dx, dz), dt); } else faceTo(e, c.a, dt); if ((e.t -= dt) <= 0) { e.st = 'idle'; e.cd = .2; } return; }
    if (e.st === 'burst') { faceTo(e, c.a, dt, 5); e.t -= dt; if (e.t <= 0) { e.t = .11; e.rig.recoil = 1; eshot(e, e.face + rand(-.09, .09), 14.5, e.dmg, e.fac === 'robot' ? { c: 0xff1a30, l: .8, w: .18 } : {}); sfx(e.fac === 'robot' ? 'eshot' : 'egun', e.x, e.z); if (--e.n <= 0) { const cv = chance(e.hp < e.max * .55 ? .85 : .45) && findCover(e); if (cv) { e.st = 'cover'; e.cov = cv; e.t = rand(1.3, 2.2); } else { e.st = 'idle'; e.cd = rand(1.3, 2.3); } } } return; }
    if (e.st === 'wind') { faceTo(e, c.a, dt, 12); if ((e.t -= dt) <= 0) { e.st = 'burst'; e.n = irand(3, 5); e.t = 0; } return; }
    if (e.cd <= 0 && c.see && c.d < 14) { e.st = 'wind'; e.t = .32; return; }
    c.see && c.d < 12 ? strafe(e, c, 5.5, 9.5, dt) : chase(e, c, e.spd, dt);
  },
  rusher(e, dt, c) {
    if (e.st === 'wind') { faceTo(e, c.a, dt, 4); if ((e.t -= dt) <= 0) { e.st = 'idle'; e.cd = rand(1.4, 2); e.rig.recoil = 1.5; sfx('shotgun'); for (let i = -3; i <= 3; i++) eshot(e, e.face + i * .11 + rand(-.03, .03), rand(12.5, 15), e.dmg, { life: .55, w: .18, l: .3 }); } return; }
    if (e.cd <= 0 && c.see && c.d < 5.2) { e.st = 'wind'; e.t = .42; tele({ x: e.x, z: e.z, ang: c.a, len: 6, w: 2.6, dur: .42 }); return; }
    e.cd > .5 && c.d < 4.5 ? strafe(e, c, 5, 7, dt) : chase(e, c, e.spd, dt);
  },
  sniper(e, dt, c) {
    if (e.st === 'aim') { const lock = e.t < .3; if (!lock) e.face += angDiff(c.a, e.face) * Math.min(1, 7 * dt); const L = castRay(e.x, e.z, e.face, 24); beam(e.x, e.z, e.x + Math.sin(e.face) * L, e.z + Math.cos(e.face) * L, lock ? .1 : .035, 0xff2a2a, .02); if ((e.t -= dt) <= 0) { e.st = 'idle'; e.cd = rand(2, 3); e.rig.recoil = 2; sfx('sniper'); eshot(e, e.face, 42, e.dmg, { l: 1.8, w: .2 }); e.mvT = 1.6; } return; }
    if (e.cd <= 0 && c.see && c.d < 19) { e.st = 'aim'; e.t = 1.15; e.face = c.a; sfx('beep'); return; }
    if (c.see) strafe(e, c, 10, 15, dt, (e.mvT = (e.mvT || 0) - dt) > 0 ? 1.2 : .4); else chase(e, c, e.spd * .8, dt);
  },
  bomber(e, dt, c) {
    if (e.cd <= 0 && c.see && c.d < 11) { e.cd = rand(2.6, 3.6); e.rig.atk = 1; const p = G.p; lob(e.x, e.z, p.x + p.vx * .55 + rand(-.6, .6), p.z + p.vz * .55 + rand(-.6, .6), .95, 0xffa030, (x, z) => { sfx('boom'); burst(x, .4, z, 16, 0xff9a30, { spd: 6, k: 2 }); zone(x, z, 1.9, 4, 'fire', 13, 'all'); if (Math.hypot(G.p.x - x, G.p.z - z) < 1.9) hurtPlayer(e.dmg, { by: e.name }); }, 1.9); }
    e.rig.atk *= .9; c.see && c.d < 10 ? strafe(e, c, 6, 9, dt) : chase(e, c, e.spd, dt);
  },
  drone(e, dt, c) {
    if (e.st === 'burst') { faceTo(e, c.a, dt, 6); strafe(e, c, 4, 8, dt, .5); if ((e.t -= dt) <= 0) { e.t = .13; eshot(e, lead(e, 13, .4) + rand(-.05, .05), 13, e.dmg, { c: 0xff1a30, w: .2 }); sfx('eshot', e.x, e.z); if (--e.n <= 0) { e.st = 'idle'; e.cd = rand(1.6, 2.6); } } return; }
    if (e.cd <= 0 && c.see && c.d < 11) { e.st = 'burst'; e.n = 3; e.t = .35; return; }
    c.see && c.d < 9 ? strafe(e, c, 4.5, 7, dt) : chase(e, c, e.spd, dt);
  },
  crawler(e, dt, c) { if (e.st === 'arm') { if (chance(.3)) sfx('beep'); if (c.d > .8) chase(e, c, e.spd * .55, dt); aimTele(e); if ((e.t -= dt) <= 0) { e.blown = true; explode(e.x, e.z, 2.6, e.dmg, 'all', { by: e.name }); hurt(e, 1e9, { dot: true }); } return; } if (c.d < 2.6 && c.see) { e.st = e.rig.act = 'arm'; e.t = .65; e.tl = tele({ own: e, x: e.x, z: e.z, r: 2.6, dur: .65 }); } else chase(e, c, e.spd, dt); },
  sentinel(e, dt, c) {
    if (e.st === 'wind') { faceTo(e, c.a, dt, 1.2); aimTele(e); if ((e.t -= dt) <= 0) { e.st = 'beam'; e.t = 1.5; } return; }
    if (e.st === 'beam') { faceTo(e, c.a, dt, 1.1); const L = castRay(e.x, e.z, e.face, 13); laser(e, e.face, L, e.dmg); if ((e.t -= dt) <= 0) { e.st = 'idle'; e.cd = rand(2, 3); } return; }
    if (e.cd <= 0 && c.see && c.d < 11 && c.d > 2.5) { e.st = 'wind'; e.t = .75; e.tl = tele({ own: e, x: e.x, z: e.z, ang: e.face, len: 13, w: .7, dur: .75 }); sfx('beep'); return; }
    if (c.see && c.d < 6) { faceTo(e, c.a, dt, 2.2); move(e, c.dx, c.dz, c.d > 2 ? e.spd : 0, dt); if (c.d < 2.4) slamNear(e, c, dt, 2.4); } else chase(e, c, e.spd, dt);
  },
  boss(e, dt, c) {
    const half = e.hp < e.max * .5;
    if (half && !e.p2) { e.p2 = true; e.cd = 1; sfx('roar'); shake(.8); say(e.x, e.z, '暴怒！', '#ff5a3a', 28, 4); for (let i = 0; i < 20; i++) eshot(e, i / 20 * TAU, 8, e.dmg * .6); }
    if (e.act) { if (MOVES[e.act](e, dt, c, half)) { e.act = e.rig.act = null; e.y = 0; e.air = false; e.cd = half ? .7 : 1.25; } return; }
    // 长时间追不到人（卡位）时强制跃击
    e.lost = c.see ? 0 : (e.lost || 0) + dt;
    if (e.lost > 5) { e.lost = 0; start(e, 'leap'); return; }
    if (e.cd <= 0 && c.see) { const m = ENEMIES[e.type].moves; e.mi = ((e.mi ?? -1) + 1) % m.length; let k = m[e.mi]; if (k === 'summon' && G.enemies.length > 26) k = m[0]; start(e, k); return; }
    chase(e, c, e.spd * (half ? 1.25 : 1), dt); if (c.d < e.r + 1.1 && e.cd > .3 && !(e.bite > 0)) { e.bite = 1; e.rig.atk = 1; melee(e, .8); } e.bite -= dt; e.rig.atk *= .9;
  },
};
const start = (e, k) => { e.act = e.rig.act = k; e.t = 0; e.n = 0; e.bit = false; e.tl = null; };
function slamNear(e, c, dt, r) { // 近身震地，巨力兽与盾卫机共用
  if (e.sl > 0) { e.rig.atk = -.9; if ((e.sl -= dt) <= 0) { e.rig.atk = .8; e.slCd = 1.6; shake(.3); sfx('boom'); burst(e.x, .3, e.z, 16, 0x9a8a70, { spd: 8, s: .2 }); if (Math.hypot(G.p.x - e.x, G.p.z - e.z) < r + .3) hurtPlayer(e.dmg, { by: e.name }); } return; }
  e.rig.atk *= .9; e.slCd = (e.slCd || 0) - dt; if (c.d < 2.1 + e.r * .3 && e.slCd <= 0) { e.sl = .55; tele({ x: e.x, z: e.z, r, dur: .55 }); } else if (c.d > 1.3) chase(e, c, e.spd, dt);
}
/** 持续激光：绘制并对玩家判定 */
function laser(e, a, L, dmg, w = .3) {
  const sx = Math.sin(a), sz = Math.cos(a); beam(e.x + sx * e.r, e.z + sz * e.r, e.x + sx * L, e.z + sz * L, w, 0xff1420, .02); if (chance(.4)) burst(e.x + sx * L, 1, e.z + sz * L, 1, 0xffa050, { k: 2, s: .1 });
  const px = G.p.x - e.x, pz = G.p.z - e.z, t = px * sx + pz * sz; if (t > 0 && t < L && Math.abs(px * sz - pz * sx) < w * .5 + .36) hurtPlayer(dmg, { by: e.name });
}
const MOVES = {
  charge(e, dt, c, half) {
    if (e.t === 0) { e.face = c.a; e.tl = tele({ own: e, x: e.x, z: e.z, ang: c.a, len: 15, w: 2.6, dur: .75 }); sfx('warn'); }
    e.t += dt; if (e.t < .75) { if (e.t < .5) { faceTo(e, c.a, dt, 10); aimTele(e); } return false; }
    if (e.t < 1.75) { const o = { x: e.x, z: e.z }; move(e, Math.sin(e.face), Math.cos(e.face), 15, dt); if (!e.bit && c.d < e.r + .8) { e.bit = true; hurtPlayer(e.dmg * 1.1, { by: e.name }); } if (chance(.6)) part({ x: e.x, y: .3, z: e.z, vy: 1.4, s: .6, life: .5, c: 0x8a7a64 }); const q = { x: e.x, z: e.z }; if (!(collide(q, e.r) && Math.hypot(q.x - o.x, q.z - o.z) < 15 * dt * .4)) return false; shake(.6); sfx('boom'); burst(e.x, 1, e.z, 20, 0x9a8a70, { s: .3 }); e.t = 9; e.cd = 1.4; }
    if (half && e.n < 1 && e.t < 9) { e.n++; e.t = 0; e.bit = false; return false; } return true;
  },
  slam(e, dt, c, half) { const R = 4.6; if (e.t === 0) { tele({ x: e.x, z: e.z, r: R, dur: .8 }); sfx('warn'); } e.t += dt; e.rig.atk = -1; if (e.t < .8) return false; e.rig.atk = e.rig.die ? 0 : 1; /* 有整段砸地动作的不再补一次挥击 */ shake(.7); sfx('boom'); burst(e.x, .3, e.z, 34, 0x9a8a70, { spd: 12, s: .3 }); if (c.d < R + .3) hurtPlayer(e.dmg * 1.15, { by: e.name }); const n = half ? 22 : 14; for (let i = 0; i < n; i++) eshot(e, i / n * TAU, 9, e.dmg * .5, { w: .32 }); return true; },
  vomit(e, dt, c, half) { if (e.t === 0) sfx('warn'); e.t += dt; faceTo(e, c.a, dt); if (e.t < .5 || (e.t - .5) / .16 < e.n) return false; const i = e.n++, a = c.a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .26, d = Math.min(c.d, 11); acidLob(e, e.x + Math.sin(a) * d, e.z + Math.cos(a) * d, 1.8); return e.n >= (half ? 9 : 6); },
  acid(e, dt, c, half) { e.t += dt; if (e.t / .13 < e.n) return false; e.n++; const a = rand(0, TAU), d = rand(0, 5); acidLob(e, G.p.x + G.p.vx * .6 + Math.sin(a) * d, G.p.z + G.p.vz * .6 + Math.cos(a) * d, 1.6); return e.n >= (half ? 14 : 9); },
  leap(e, dt, c) {
    if (e.t === 0) { sfx('roar'); e.x0 = e.x; e.z0 = e.z; const q = { x: G.p.x + G.p.vx * .45, z: G.p.z + G.p.vz * .45 }; if (at(toI(q.x), toI(q.z))) { q.x = G.p.x; q.z = G.p.z; } collide(q, e.r); e.tx = q.x; e.tz = q.z; e.air = true; tele({ x: q.x, z: q.z, r: 3.3, dur: 1 }); }
    e.t += dt; const t = Math.min(1, e.t); e.x = lerp(e.x0, e.tx, t); e.z = lerp(e.z0, e.tz, t); e.y = Math.sin(t * Math.PI) * 8; if (t < 1) return false;
    e.air = false; shake(.8); sfx('boom'); burst(e.x, .3, e.z, 30, 0x9a8a70, { spd: 11, s: .3 }); if (Math.hypot(G.p.x - e.x, G.p.z - e.z) < 3.5) hurtPlayer(e.dmg * 1.2, { by: e.name }); for (let i = 0; i < 10; i++) eshot(e, i / 10 * TAU, 7.5, e.dmg * .45, { c: 0xff1f7a }); return true;
  },
  ring(e, dt, c, half) { if (e.t === 0) sfx('warn'); e.t += dt; if ((e.t - .5) / .5 < e.n) return false; const n = half ? 22 : 16; for (let i = 0; i < n; i++) eshot(e, (i + e.n * .5) / n * TAU, 7.2, e.dmg * .45, { c: 0xff1f7a, w: .32, l: .32 }); sfx('launch'); return ++e.n >= (half ? 5 : 3); },
  summon(e, dt) { if (e.t === 0) { sfx('roar'); say(e.x, e.z, '召集援军', '#ffb03a', 22, 4); } e.t += dt; if (e.t < .7) return false; for (let i = 0; i < 4 + (G.run.level >> 2); i++) { const p = freeSpot(e.x, e.z, 3, 10); if (p) { tele({ x: p.x, z: p.z, r: 1, dur: .7, c0: 0xffb03a }); after(.7, () => { if (e.dead) return; spawnEnemy(pick(ENEMIES[e.type].minion), p.x, p.z, { awake: true, minion: true }); burst(p.x, .4, p.z, 8, 0x8a7a64, {}); }); } } return true; },
  minigun(e, dt, c, half) { if (e.t === 0) { e.face = c.a; tele({ x: e.x, z: e.z, ang: c.a, len: 14, w: 1, dur: .6 }); sfx('warn'); } e.t += dt; if (e.t < .6) return false; faceTo(e, c.a, dt, half ? 2.4 : 1.8); if ((e.t - .6) / .065 >= e.n) { e.n++; e.rig.recoil = .7; eshot(e, e.face + rand(-.1, .1), 16, e.dmg * .4, { w: .2, l: .7 }); sfx(e.fac === 'robot' ? 'eshot' : 'egun', e.x, e.z); } return e.t > (half ? 3.6 : 2.7); },
  barrage(e, dt, c, half) { if (e.t === 0) sfx('warn'); e.t += dt; faceTo(e, c.a, dt); if (e.t / .17 < e.n) return false; const i = e.n++, a = rand(0, TAU), d = i % 3 ? rand(1, 4.5) : 0; lob(e.x, e.z, G.p.x + G.p.vx * .7 + Math.sin(a) * d, G.p.z + G.p.vz * .7 + Math.cos(a) * d, 1, 0xff6a30, (x, z) => explode(x, z, 2.1, e.dmg, 'enemy', { by: e.name }), 2.1); sfx('launch'); return e.n >= (half ? 13 : 8); },
  spiral(e, dt, c, half) { if (e.t === 0) { sfx('warn'); e.la = rand(0, TAU); } e.t += dt; if (e.t < .5) return false; if ((e.t - .5) / .085 >= e.n) { e.n++; const k = half ? 4 : 3; for (let i = 0; i < k; i++) eshot(e, e.la + e.n * .19 + i / k * TAU, 8, e.dmg * .4, { c: 0xff1a30, w: .28 }); if (e.n % 3 === 0) sfx('eshot', e.x, e.z); } return e.t > 3.6; },
  beams(e, dt, c, half) { const n = half ? 4 : 3, pre = 1; if (e.t === 0) { sfx('warn'); e.la = c.a + Math.PI / n; e.dir = pick([-1, 1]); } e.t += dt; const hot = e.t > pre; if (hot) e.la += dt * e.dir * (half ? .75 : .6); for (let i = 0; i < n; i++) { const a = e.la + i / n * TAU, L = castRay(e.x, e.z, a, 17); if (hot) laser(e, a, L, e.dmg * .8, .4); else beam(e.x, e.z, e.x + Math.sin(a) * L, e.z + Math.cos(a) * L, .06, 0xff3040, .02); } return e.t > 5.2; },
};
function acidLob(e, x, z, r) { sfx('launch'); lob(e.x, e.z, x, z, .95, 0xb8ff3a, (x, z) => { burst(x, .3, z, 8, 0xb8ff3a, {}); zone(x, z, r * .9, 3.4, 'acid', 11); if (Math.hypot(G.p.x - x, G.p.z - z) < r) hurtPlayer(e.dmg * .6, { by: e.name }); }, r); }

export function updateEnemies(dt) {
  const p = G.p, list = G.enemies, night = G.run.route === 'night' || G.run.route === 'storm'; let hot = 0;
  for (const e of list) {
    if (e.dead) continue;
    const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || .001;
    const vis = e.rig.root.visible = inView(e, 4 + e.r * 2 + e.y * 2); if (e.ring) e.ring.visible = vis;
    if (!e.awake) { if (d < (night ? 8 : 13) && (d < 4 || (e.see = los(e.x, e.z, p.x, p.z)))) wake(e); if (vis) e.rig.anim(dt, 0); if (e.burn > 0) dot(e, dt); if (e.flash > 0) e.flash -= dt; e.rig.flash(e.flash > 0); continue; }
    if (d < 16) hot++;
    if ((e.losT = (e.losT || 0) - dt) <= 0) { e.losT = .12; e.see = d < 24 && los(e.x, e.z, p.x, p.z); }
    const sl = e.slow > 0 ? .55 : 1; e.slow -= dt; e.cd -= dt * sl; e.mv = 0;
    if (e.frz > 0 && (e.frz -= dt) > 0 && !e.boss) { if (chance(dt * 9)) part({ x: e.x + rand(-.4, .4), y: rand(.3, 1.6), z: e.z + rand(-.4, .4), vy: .5, s: .16, life: .5, c: 0x9fe4ff, k: 1.6 }); } // 冻住：不动也不出手
    else { who = e; AI[e.ai](e, dt * sl, { dx: dx / d, dz: dz / d, d, a: Math.atan2(dx, dz), see: e.see && inView(e) /* 画面外的敌人只会靠近，不会出手 */ }); who = null; }
    if (e.dead) continue;
    e.x += e.kx * dt; e.z += e.kz * dt; const fr = Math.exp(-9 * dt); e.kx *= fr; e.kz *= fr;
    if (e.burn > 0) dot(e, dt); if (e.dead) continue;
    if (e.elite === 'regen') e.hp = Math.min(e.max, e.hp + e.max * .025 * dt);
  }
  // 互相推开
  for (let i = 0; i < list.length; i++) { const a = list[i]; if (a.dead || !a.awake) continue; for (let j = i + 1; j < list.length; j++) { const b = list[j]; if (b.dead || !b.awake || a.fly !== b.fly) continue; const dx = b.x - a.x, dz = b.z - a.z, m = (a.r + b.r) * .92, q = dx * dx + dz * dz; if (q > m * m || q < 1e-6) continue; const d = Math.sqrt(q), k = (m - d) / d * .5, wa = b.boss ? 1 : a.boss ? 0 : .5; a.x -= dx * k * wa * 2; a.z -= dz * k * wa * 2; b.x += dx * k * (1 - wa) * 2; b.z += dz * k * (1 - wa) * 2; } }
  for (const e of list) {
    if (e.dead || !e.awake) continue;
    if (e.fly || e.air) { const m = G.world.size - 4; e.x = clamp(e.x, 4, m); e.z = clamp(e.z, 4, m); } else collide(e, Math.min(e.r, .78 + (e.boss ? .3 : 0)));
    e.flash -= dt; e.barT -= dt; const o = e.rig.root.position; if (!e.rig.root.visible && !e.boss) { o.set(e.x, e.y, e.z); e.rig.root.rotation.y = e.face; continue; } // 画面外只记位置
    e.rig.flash(e.flash > 0); e.rig.back = (e.x - o.x) * Math.sin(e.face) + (e.z - o.z) * Math.cos(e.face) < -.4 * dt; e.rig.anim(e.boss || !(e.frz > 0) ? dt * (e.slow > 0 ? .55 : 1) : 0, e.mv); /* 冻住停、减速慢，和出手判定同步 */ o.set(e.x, e.y, e.z); const R = e.rig.root.rotation; R.y = e.face;
    if (e.lean > .01 && !e.rig.person) { const a = angDiff(Math.atan2(e.hx, e.hz), e.face); R.order = 'YXZ'; R.x = Math.cos(a) * e.lean * .5; R.z = -Math.sin(a) * e.lean * .5; e.lean *= Math.exp(-11 * dt); } else if (e.lean) { R.x = R.z = 0; e.lean = 0; } // 中弹后仰
    if (e.ring) e.ring.position.set(e.x, .07, e.z);
  }
  G.enemies = list.filter(e => !e.dead).concat(G.enemies === list ? [] : G.enemies.filter(e => !list.includes(e)));
  G.heat = hot; updateCorpses(dt);
}
function dot(e, dt) {
  e.burn -= dt; if (chance(dt * 14)) part({ x: e.x + rand(-.3, .3), y: rand(.5, 1.7), z: e.z + rand(-.3, .3), vy: 2, s: .24, grow: -.3, life: .35, c: 0xff8a20, k: 2.2 });
  if ((e.burnT = (e.burnT || 0) - dt) <= 0) { e.burnT = .33; hurt(e, e.burnD * .33, { dot: true }); } if (e.burn <= 0) e.burnD = 0;
}
/** 倒地的尸体：短暂停留后沉入地面，数量封顶 */
export function corpse(e) {
  e.rig.die?.(1.25); e.rig.flash(false); e.rig.root.visible = true; e.rig.root.rotation.order = 'YXZ'; const f = rand(4, 8) * (e.boss ? .2 : 1) * Math.min(1, .6 / e.r); G.corpses.push({ rig: e.rig, t: 0, vx: (e.hx || 0) * f, vz: (e.hz || 0) * f, w: rand(-3, 3), rx: e.rig.root.rotation.x, y: e.rig.root.position.y, s: e.fly ? 0 : pick([-1, -1, 1]), h: e.fly ? -1.7 : .22 * e.rig.root.scale.x, sink: e.boss ? 1.2 : .4 });
  if (G.corpses.length > 16) G.corpses.shift().rig.free();
}
function updateCorpses(dt) {
  G.corpses = G.corpses.filter(c => { c.t += dt; const k = Math.min(1, c.t / .45) ** 2, r = c.rig.root; if (c.rig.die) { r.rotation.x *= 1 - k; r.rotation.z *= 1 - k; if (c.t < 2) c.rig.anim(dt, 0); } else r.rotation.x = lerp(c.rx, c.s * 1.5, k); if (c.t < .6) { const q = Math.exp(-5 * dt), x = r.position.x + c.vx * dt, z = r.position.z + c.vz * dt; if (!at(toI(x), toI(z))) { r.position.x = x; r.position.z = z; } c.vx *= q; c.vz *= q; r.rotation.y += c.w * dt * (1 - k); } r.position.y = lerp(c.y, c.rig.die ? .02 : c.h, k) - Math.max(0, c.t - 9) * c.sink; if (c.t < 11) return true; c.rig.free(); return false; });
}
export function clearEnemies() { for (const c of G.corpses) c.rig.free(); G.corpses = []; for (const e of G.enemies) { e.rig.free(); if (e.ring) scene.remove(e.ring); dropTele(e); } G.enemies = []; G.boss = null; }
