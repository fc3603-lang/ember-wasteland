// 玩家：移动、冲刺、射击、交互、友方无人机
import { G, rand, chance, angDiff, lerp, clamp, buzz } from './state.js';
import { WEAPONS, CONTAINERS, RARITY } from './data.js';
import { scene, part, burst, flashLight, shake, beam, bolt, kick, wave } from './gfx.js';
import { makeRig, muzzleOf } from './models.js';
import { collide, los, at, toI, WALL, castRay } from './world.js';
import { wstats, itemName } from './items.js';
import { explode, healPlayer, hurtPlayer, onHit, chainFrom, hurt, say } from './combat.js';
import { swing, dashCut } from './skills.js';
import { openContainer, takeItem, canTake } from './loot.js';
import { wake } from './enemies.js';
import { sfx } from './audio.js';
import { toast } from './ui.js';

export function makePlayer() {
  G.p?.rig.free(); G.ally?.rig.free();
  const p = G.p = { x: G.world.start.x, z: G.world.start.z, vx: 0, vz: 0, face: Math.PI, hp: Math.min(G.run.hp ?? G.S.hp, G.S.hp), sta: G.S.sta, mana: G.S.mana, staT: 0, skCd: [0, 0], lungeT: 0, cutHit: [], hot: 0, ready: [0, 0], inv: 1, cd: 0, dashT: 0, dashCd: 0, rl: 0, hurtT: 0, use: null, useT: 0, revived: false, dead: false, leg: null, near: null, rig: makeRig('player', G.run.sex === 'f' ? 1.04 : 1.08, { cls: G.run.cls, sex: G.run.sex }) };
  p.rig.root.position.set(p.x, 0, p.z); p.rig.root.rotation.y = p.face; scene.add(p.rig.root); G.ally = null; holdWeapon();
}
/** 弹匣里有弹，或备弹够装填 */
const usable = w => { const b = WEAPONS[w.base]; return w.m > 0 || !b.ammo || G.run.ammo[b.ammo] >= (b.use || 1); };
export const cur = () => G.run.weapons[G.run.cur];
export function holdWeapon() { const w = cur(); G.p.rig.setGun(w.base); G.p.rl = 0; G.p.leg = w.leg; }
export function swap(i) { const r = G.run; if (i === r.cur || !r.weapons[i]) return; const p = G.p; p.ready[r.cur] = G.time + p.cd; r.cur = i; holdWeapon(); p.cd = Math.max(.18, p.ready[i] - G.time); /* 各枪冷却独立，切枪不能跳过 */ sfx('reload'); }
export function reload() {
  const w = cur(), s = wstats(w), p = G.p; if (p.rl > 0 || w.m >= s.mag || s.b.kind === 'melee') return;
  p.scrape = s.b.ammo && G.run.ammo[s.b.ammo] < (s.b.use || 1);
  // 所有武器都没弹时，允许慢速凑出少量子弹，避免彻底失去攻击手段
  if (p.scrape && (w.m > 0 || G.run.weapons.some(o => o && o !== w && usable(o)))) return void sfx('empty');
  p.rl = p.rlMax = s.reload * (p.scrape ? 1.7 : 1); sfx('reload'); if (p.scrape) say(p.x, p.z, '翻找残弹…', '#ffb060', 14);
}
function finishReload() {
  const w = cur(), s = wstats(w), u = s.b.use || 1, k = s.b.ammo; let n = s.mag - w.m;
  if (G.p.scrape) { w.m = Math.max(1, Math.round(s.b.mag * .25)); return sfx('reloaded'); }
  if (k) { n = Math.min(n, Math.floor(G.run.ammo[k] / u)); G.run.ammo[k] -= n * u; } w.m += n; sfx('reloaded');
}
export const DASH = 32; // 每次冲刺消耗的精力
export function dash() {
  const p = G.p, i = G.input; const cost = Math.round(DASH * (1 - G.S.dash)); if (p.dashCd > 0 || p.dead) return; if (p.sta < cost) { sfx('empty'); return say(p.x, p.z, '精力不足', '#ffb060', 14); } p.sta -= cost; p.staT = .5; p.cutHit = [];
  const l = Math.hypot(i.mx, i.mz); p.da = l > .1 ? Math.atan2(i.mx, i.mz) : p.face; p.dashT = .2; p.dashCd = .5; p.rig.roll?.(angDiff(p.da, p.face)); p.inv = Math.max(p.inv, .3); sfx('dash');
  if (G.S.dashb) explode(p.x, p.z, 2.4 + G.S.dashb * .4, 0, 'player', { hitAll: 34 * G.S.dashb * G.S.dmg * (1 + G.run.level * .2), c: 0x7fd8ff });
}
/** auto：触屏的自动包扎，不打断射击也不减速 */
export function useMed(auto = false) { const p = G.p, r = G.run; if (r.med <= 0 || p.hp >= G.S.hp || p.dead || p.healT > 0) return; p.healT = .7; p.healFree = auto; sfx('reload'); say(p.x, p.z, '包扎中…', '#ffb0a0', 14); }

function fire(p, w, dt) {
  const s = wstats(w), b = s.b; p.cd = Math.max(p.cd, -dt) + 1 / s.rate; p.hot = G.time + 1.2; if (b.kind === 'melee') return swing(p, w); if (!(G.S.free && chance(G.S.free))) w.m--; // 保留不足一帧的余量，射速不受帧率影响
  const [mz, ms, my] = muzzleOf(w.base), sx = Math.sin(p.face), sz = Math.cos(p.face);
  // 枪口若已伸进墙里则从身体处发射
  let x = p.x + sx * mz - sz * ms, z = p.z + sz * mz + sx * ms; if (!los(p.x, p.z, x, z) || at(toI(x), toI(z)) === WALL) { x = p.x; z = p.z; }
  const a = Math.hypot(G.input.ax - p.x, G.input.az - p.z) > 2.2 ? Math.atan2(G.input.ax - x, G.input.az - z) : p.face;
  const pow = Math.min(1, b.dmg * (b.pellets || 1) / 110), en = b.ammo === 'energy', orb = b.kind === 'orb', hot = b.c || (en ? w.base === 'laser' ? 0xff5a6a : 0x7fd8ff : 0xffb055);
  sfx(b.snd); p.rig.recoil = Math.min(2, .7 + pow * 1.2);
  if (b.hold === 'dual') p.rig.strike?.((p.combo = ((p.combo ?? 0) + 1) % 2), .2);
  if (orb) { flashLight(x, z, hot, 40, .1); burst(x, my, z, 5, hot, { spd: 5, s: .07, k: 1.9, life: .25, g: 0, up: 1, dir: a, cone: 1 }); part({ x, y: my, z, s: .5, life: .08, c: hot, k: 1.4 }); kick(a + Math.PI, .05); }
  else if (b.kind !== 'flame' && !b.quiet && w.base !== 'crossbow') { // 枪口焰、侧喷火花、硝烟、镜头后坐
    flashLight(x, z, hot, 22 + pow * 48, .07); shake(.05 + pow * .28); kick(a + Math.PI, .05 + pow * .22); if (pow > .6) { buzz(18); wave(x, z, 1.5, hot, .16, .7); }
    part({ x: x + sx * .22, y: my, z: z + sz * .22, s: .42 + pow * .4, life: .05, c: hot, k: 1.25 }); part({ x: x + sx * .1, y: my, z: z + sz * .1, s: .16 + pow * .18, life: .045, c: 0xfff0d8, k: 1.7 });
    burst(x, my, z, 3 + pow * 7, hot, { spd: 12, s: .055, k: 1.9, life: .16, g: 5, up: 1.5, dir: a, cone: .42 }); if (!en) part({ x, y: my, z, vx: sx * 1.6, vz: sz * 1.6, vy: .7, s: .16 + pow * .2, grow: .8, life: .35 + pow * .3, c: 0x5c564e });
  } else kick(a + Math.PI, .03);
  const base = { dmg: s.dmg, crit: s.crit, critd: s.critd, burnc: s.burnc, leg: s.leg, knock: b.knock || 2 };
  if (b.kind === 'tesla') {
    let best = null, bs = 99; for (const e of G.enemies) { if (e.dead || e.air) continue; const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz), da = Math.abs(angDiff(Math.atan2(dx, dz), p.face)); if (d > b.range || da > .7 || !los(p.x, p.z, e.x, e.z)) continue; const q = d + da * 6; if (q < bs) { bs = q; best = e; } }
    if (best) { bolt(x, z, best.x, best.z, 0x7fd8ff); const t = { ...base, vx: best.x - x, vz: best.z - z }; onHit(t, best); chainFrom(best, s.dmg * .8, b.chain, [best]); } else { const L = castRay(x, z, a, 5); bolt(x, z, x + Math.sin(a) * L, z + Math.cos(a) * L, 0x4a9fd0); }
  } else for (let i = 0; i < (b.pellets || 1); i++) {
    const aa = a + rand(-b.spread, b.spread) * (b.pellets ? 1 : .8), v = b.speed * (b.pellets ? rand(.85, 1.1) : 1), life = (b.range + .4) / b.speed * (b.pellets ? rand(.85, 1.1) : 1), laser = w.base === 'laser';
    G.bullets.push({ ...base, x, y: 1.34, z, vx: Math.sin(aa) * v, vz: Math.cos(aa) * v, life, max: life, pierce: s.pierce, ric: s.ric, kind: b.kind, boom: b.boom, home: b.home, w: orb ? b.boom ? .26 : .17 : b.boom ? .22 : laser ? .1 : .09, l: orb ? b.pellets ? .6 : .3 : b.boom ? .35 : w.base === 'sniper' ? 2.4 : b.pellets ? .5 : .95, c: b.c ? b.c : b.quiet ? 0xd6e6f4 : laser ? 0xff4a6a : w.base === 'crossbow' ? 0xd8cbb0 : s.leg ? RARITY[4].c : 0xffd47a, k: w.base === 'crossbow' ? 1.2 : 2.4 });
  }
  if (!b.kind && b.ammo !== 'energy' && !b.quiet) part({ x: p.x + sz * .2, y: 1.2, z: p.z - sx * .2, vx: sz * rand(1.5, 3), vz: -sx * rand(1.5, 3), vy: rand(2, 4), s: .08, g: 14, life: .6, c: 0xd8a83c, k: 1.2 });
  if (!b.quiet) for (const e of G.enemies) if (!e.awake && !e.boss && Math.hypot(e.x - p.x, e.z - p.z) < 10) wake(e); // 枪声惊动附近敌人
  if (w.m <= 0) reload();
}

/** 找到最近的可交互对象 */
function findNear(p) {
  let best = null, bd = 2.3; const w = G.world, test = (o, x, z, m = 0) => { const d = Math.hypot(x - p.x, z - p.z) - m; if (d < bd) { bd = d; best = o; } };
  for (const o of G.pickups) if (o.item && o.age > .3 && !canTake(o)) test({ k: 'item', o }, o.x, o.z, .3); // 能装下的会自动拾取
  for (const c of w.conts) if (!c.open) test({ k: 'cont', o: c, time: c.k === 'bench' ? 0 : c.k === 'survivor' ? 1.6 : CONTAINERS[c.k].time }, c.x, c.z);
  if (w.exitOpen) test({ k: 'exit' }, w.exit.x, w.exit.z, .6); else if (!w.boss && !G.hold) test({ k: 'beacon', time: 1 }, w.goal.x, w.goal.z, .5);
  return best;
}
export const nearLabel = n => n.k === 'item' ? '背包已满，整理后拾取 ' + itemName(n.o.item) : n.k === 'exit' ? '进入撤离通道' : n.k === 'beacon' ? '启动撤离信标（会引来敌人）' : n.o.k === 'bench' ? '使用工作台' : n.o.k === 'survivor' ? '解救幸存者' : '搜刮 ' + CONTAINERS[n.o.k].n;
function doUse(n) {
  if (n.k === 'item') { if (takeItem(n.o.item)) { scene.remove(n.o.mesh); G.pickups.splice(G.pickups.indexOf(n.o), 1); } else G.onFull(); }
  else if (n.k === 'cont') n.o.k === 'bench' ? G.onBench() : openContainer(n.o); else if (n.k === 'exit') G.onExit(); else G.onBeacon();
}

export function updatePlayer(dt) {
  const p = G.p, i = G.input, r = G.run, S = G.S, w = cur(), b = WEAPONS[w.base]; if (p.dead) return;
  p.sta = Math.min(S.sta, p.sta + ((p.staT -= dt) > 0 ? 0 : S.staR * dt)); p.mana = Math.min(S.mana, p.mana + S.manaR * dt); p.skCd[0] -= dt; p.skCd[1] -= dt; p.rig.hot += ((p.hot > G.time || p.hurtT > 0 ? 1 : 0) - p.rig.hot) * Math.min(1, 9 * dt);
  p.inv -= dt; p.cd -= dt; p.dashCd -= dt; p.hurtT -= dt; if (p.inv < .2) p.rig.flash(false);
  if (S.regen) healPlayer(S.regen * dt, true);
  if (p.healT > 0 && (p.healT -= dt) <= 0) { r.med--; healPlayer(S.hp * .45); sfx('heal'); }
  p.face += angDiff(Math.atan2(i.ax - p.x, i.az - p.z), p.face) * Math.min(1, 42 * dt);
  const l = Math.hypot(i.mx, i.mz), k = l > 1 ? 1 / l : 1, haz = G.world.haz[toI(p.z) * G.world.N + toI(p.x)];
  let sp = 6.1 * S.spd * (i.fire && b.slow && w.m > 0 && !p.rl ? b.slow : 1) * (p.healT > 0 && !p.healFree ? .6 : 1) * (haz ? .65 : 1);
  if (haz && p.dashT <= 0) { hurtPlayer(7 * dt, { kind: 'dot', by: '毒沼' }); if (chance(.12)) burst(p.x, .1, p.z, 2, 0xb8e83a, { s: .1, up: 4 }); }
  const e = Math.min(1, (l > .1 ? 30 : 38) * dt); // 起步和急停都要跟手
   p.vx = lerp(p.vx, i.mx * k * sp, e); p.vz = lerp(p.vz, i.mz * k * sp, e);
  if (p.dashT > 0) { p.dashT -= dt; p.vx = Math.sin(p.da) * 21; p.vz = Math.cos(p.da) * 21; part({ x: p.x, y: .8, z: p.z, s: .42, grow: -1, life: .2, c: 0x5f7a80 }); if (S.cut) dashCut(p); if (p.dashT <= 0) { p.vx *= .3; p.vz *= .3; } } else if (p.lungeT > 0) { p.lungeT -= dt; p.vx = Math.sin(p.lungeA) * p.lunge; p.vz = Math.cos(p.lungeA) * p.lunge; if (p.lungeT <= 0) { p.vx *= .3; p.vz *= .3; } }
  p.x += p.vx * dt; p.z += p.vz * dt; collide(p, .42);
  if ((p.stepD = (p.stepD || 0) + Math.hypot(p.vx, p.vz) * dt) > 1.9) { p.stepD = 0; sfx('step'); }
  const v = Math.hypot(p.vx, p.vz), R = p.rig; let d = v > .5 ? angDiff(Math.atan2(p.vx, p.vz), p.face) : 0; R.back = Math.abs(d) > (R.back ? 1.35 : 1.8); if (R.back) d -= Math.sign(d) * Math.PI; // 倒退时腿反着迈
  R.dir += (clamp(d, -1.3, 1.3) - R.dir) * Math.min(1, 14 * dt); R.face = p.face; R.reload = p.rl > 0 ? 1 - p.rl / p.rlMax : 0; R.anim(dt, v); p.rig.root.position.set(p.x, 0, p.z); p.rig.root.rotation.y = p.face;
  // 射击
  if (p.rl > 0) { if ((p.rl -= dt) <= 0) finishReload(); }
  else if (i.fire && p.cd <= 0 && p.dashT <= 0 && !(p.healT > 0 && !p.healFree)) {
    const o = r.weapons.findIndex((q, n) => n !== r.cur && q && usable(q));
    if (w.m > 0) fire(p, w, dt); else if (!usable(w) && o >= 0) { toast('弹药耗尽，已切换武器', '#ffb060'); swap(o); } else reload();
  }
  // 交互：按住搜刮，松手中断
  p.near = findNear(p); const same = p.near && p.use && p.near.k === p.use.k && p.near.o === p.use.o;
  if (i.interact && p.near) { if (!same) { p.use = p.near; p.useT = 0; } p.useT += dt; if (!p.used && p.useT >= (p.use.time || 0)) { const u = p.use; p.use = null; p.useT = 0; p.used = true; doUse(u); } } else { p.use = null; p.useT = 0; }
  if (!i.interact) p.used = false;
  if (G.state !== 'play') return;
  updateAlly(dt);
}
function updateAlly(dt) {
  const n = G.S.drone; if (!n) return; const p = G.p;
  const a = G.ally ||= (() => { const rig = makeRig('ally', 1); scene.add(rig.root); return { x: p.x, z: p.z, cd: 0, face: 0, rig }; })();
  const tx = p.x - Math.sin(p.face + .8) * 1.5, tz = p.z - Math.cos(p.face + .8) * 1.5; a.x = lerp(a.x, tx, 4 * dt); a.z = lerp(a.z, tz, 4 * dt);
  let t = null, bd = 11; for (const e of G.enemies) { if (e.dead || e.air || !e.awake) continue; const d = Math.hypot(e.x - a.x, e.z - a.z); if (d < bd && los(a.x, a.z, e.x, e.z)) { bd = d; t = e; } }
  a.face += angDiff(t ? Math.atan2(t.x - a.x, t.z - a.z) : p.face, a.face) * Math.min(1, 10 * dt);
  if (t && (a.cd -= dt) <= 0) { a.cd = .55 / (.7 + n * .3); beam(a.x, a.z, t.x, t.z, .07, 0x5affc8, .09, 1.9, 1.1); hurt(t, 10 * (.6 + n * .4) * G.S.dmg * (1 + .2 * (G.run.level - 1)), { dx: 0, dz: 0 }); }
  a.rig.anim(dt, 2); a.rig.root.position.set(a.x, 0, a.z); a.rig.root.rotation.y = a.face;
}
