// 伤害结算、子弹、抛射物、地面区域、爆炸
import { G, TAU, rand, chance, clamp, angDiff, after, hitstop, buzz } from './state.js';
import { part, burst, bolt, decal, tele, flashLight, shake, scene, wave, kick, punch } from './gfx.js';
import { at, toI, WALL, SOLID, propAt, removeProp, los } from './world.js';
import { armorCut } from './items.js';
import { sfx } from './audio.js';
import { gainXp, dropFrom, dropMat } from './loot.js';
import { wake, dropTele, corpse } from './enemies.js';
import { homing } from './skills.js';

export const texts = []; // 飘字
export const say = (x, z, s, c = '#fff', size = 15, y = 2) => { if (texts.length < 70) texts.push({ x: x + rand(-.3, .3), y, z, s, c, size, t: .75, max: .75, big: size > 18 }); };
const BLOOD = { zombie: 0x5a1a12, mutant: 0x4a6a18, raider: 0x7a1410, robot: 0x1c1a18 };

/* ---------- 敌人受伤 ---------- */
export function hurt(e, dmg, { crit = false, dx = 0, dz = 0, knock = 0, dot = false, blast = false } = {}) {
  if (e.dead || e.air) return;
  if (G.S.last && G.p.hp < G.S.hp * .4) dmg *= 1 + G.S.last;
  let blocked = false;
  if (!dot && !blast && e.type === 'sentinel' && (dx || dz) && Math.abs(angDiff(Math.atan2(-dx, -dz), e.face)) < .95) { dmg *= .22; blocked = true; }
  if (e.elite === 'armor') dmg *= .6;
  e.hp -= dmg; if (e.flash < -.06) e.flash = .07; e.barT = 3;
  if (!dot) { wake(e); const m = e.boss ? .08 : 1 / (e.r * 2); e.kx += dx * knock * m; e.kz += dz * knock * m; if (dx || dz) { e.hx = dx; e.hz = dz; e.rig.push?.(dx * Math.cos(e.face) - dz * Math.sin(e.face), dx * Math.sin(e.face) + dz * Math.cos(e.face), (.5 + knock * .08 + (crit ? .4 : 0)) * (e.boss ? .3 : 1)); e.lean = Math.min(1, (e.lean || 0) * .5 + (.35 + knock * .06 + (crit ? .25 : 0)) * (e.boss ? .25 : 1)); } G.mark = { t: .11, x: e.x, y: e.y + 1.2, z: e.z, c: crit ? '#ffc93c' : '#fff' }; }
  if (blocked) { sfx('clang', e.x, e.z); burst(e.x + Math.sin(e.face), 1.1, e.z + Math.cos(e.face), 6, 0xffd890, { spd: 9, s: .08, k: 2.6, life: .25 }); }
  else if (!dot) {
    const bot = e.fac === 'robot', a = Math.atan2(dx, dz); sfx(bot ? 'clang' : crit ? 'crit' : 'hit', e.x, e.z);
    part({ x: e.x - dx * e.r * .6, y: 1.15, z: e.z - dz * e.r * .6, s: crit ? .7 : .4, life: .06, grow: 3, c: bot ? 0xffc070 : 0xffe0b0, k: 1.2 }); // 命中闪光
    burst(e.x, 1.1, e.z, crit ? 11 : 6, bot ? 0xffb050 : BLOOD[e.fac], { spd: bot ? 11 : 8, s: bot ? .09 : .15, k: bot ? 2.6 : 1, dir: a, cone: .5 });
    if (!bot && chance(crit ? .8 : .22)) { const q = rand(.6, 2); decal(e.x + dx * q + rand(-.3, .3), e.z + dz * q + rand(-.3, .3), rand(.16, .4), BLOOD[e.fac]); }
    if (crit || knock >= 6) { hitstop(.028); kick(a, .07); }
  }
  if (dmg < 1e6 && (!dot || dmg >= 1)) say(e.x, e.z, Math.max(1, Math.round(dmg)), crit ? '#ffc93c' : blocked ? '#9aa4ad' : dot ? '#ff9a4a' : '#fff', crit ? 23 : dot ? 12 : 15, e.boss ? 3.2 : 2);
  if (e.hp <= 0) kill(e);
}
function kill(e) {
  e.dead = true; G.run.kills++; G.run.byFac[e.fac] = (G.run.byFac[e.fac] || 0) + 1;
  e.type === 'bloater' ? e.rig.free() : corpse(e); if (e.ring) scene.remove(e.ring); dropTele(e); const bot = e.fac === 'robot'; sfx(bot ? 'diebot' : 'die', e.x, e.z); hitstop(e.boss ? .12 : e.elite || e.r > .7 ? .06 : .035); buzz(e.boss ? 90 : 12); kick(Math.atan2(e.hx || 0, e.hz || 0), e.boss ? .6 : .12); G.mark = { t: .16, x: e.x, y: e.y + 1.2, z: e.z, c: '#ff4a30' };
  burst(e.x, .9, e.z, e.boss ? 60 : 18, bot ? 0x6b7178 : BLOOD[e.fac], { spd: 8, s: e.r * .5, life: .8, dir: e.boss || !(e.hx || e.hz) ? null : Math.atan2(e.hx, e.hz), cone: 1.1 });
  if (bot) { burst(e.x, 1, e.z, 16, 0xffa040, { spd: 11, s: .1, k: 2.8 }); flashLight(e.x, e.z, 0xffa050, 60, .14); }
  for (let i = 0; i < 4; i++) decal(e.x + rand(-.7, .7) * e.r * i, e.z + rand(-.7, .7) * e.r * i, e.r * (i ? rand(.25, .6) : 1.05), BLOOD[e.fac]);
  G.p.mana = Math.min(G.S.mana, G.p.mana + Math.min(12, 1 + e.xp * .15)); gainXp(e.xp * (e.elite ? 3 : 1)); dropFrom(e);
  const heal = G.S.leech + (G.p.leg === 'vamp' ? 3 : 0); if (heal) healPlayer(heal, true);
  if (e.type === 'bloater') explode(e.x, e.z, 2.9, e.dmg, 'enemy', { c: 0xb8e83a, hitAll: 60 * G.S.dmg, by: e.name });
  if (e.type === 'crawler' && !e.blown) explode(e.x, e.z, 2.3, e.dmg * .6, 'all', { hitAll: 45 * G.S.dmg, by: e.name });
  if (e.elite === 'boom') { tele({ x: e.x, z: e.z, r: 3.2, dur: .8 }); const { x, z, dmg, name } = e; after(.8, () => explode(x, z, 3.2, dmg * 1.4, 'all', { hitAll: 80, by: name })); }
  if (chance(G.S.blast)) explode(e.x, e.z, 2.6, 0, 'player', { hitAll: 26 * G.S.dmg * (1 + G.run.level * .22) });
  if (e.boss) { G.boss = null; shake(1); punch(1.2); wave(e.x, e.z, 9, 0xffc080, .7, 2); G.slowmo = .9; for (let i = 0; i < 6; i++) { const { x, z } = e; after(i * .13, () => explode(x + rand(-1.6, 1.6), z + rand(-1.6, 1.6), 2, 0, 'player', { hitAll: 30 })); } G.onBossDead(e); }
}

/* ---------- 玩家受伤 ---------- */
export function hurtPlayer(dmg, { kind = '', by = null } = {}) {
  const p = G.p; if (p.dead || p.inv > 0 || G.state !== 'play') return false;
  const dot = kind === 'dot';
  if (dot) dmg *= 1 - G.S.tox; else { dmg *= 1 - armorCut(G.S.armor); p.inv = .28; }
  if (G.S.ward && p.mana > 1) { const q = Math.min(p.mana, dmg * G.S.ward); p.mana -= q; dmg -= q; if (!dot) wave(p.x, p.z, 1.6, 0x2ab8f4, .25, 1.8); } // 法力护盾
  p.hp -= dmg; p.hurtT = dot ? Math.max(p.hurtT, .12) : .35; G.run.killer = by;
  if (!dot) { sfx('hurt'); shake(clamp(dmg / 45, .22, .7)); punch(.7); buzz(35); burst(p.x, 1, p.z, 6, 0x8a1a14, { spd: 5, s: .13 }); p.rig.flash(true); p.rig.push?.(Math.random() - .5, -.6, 1.1); say(p.x, p.z, '-' + Math.round(dmg), '#ff6a5a', 18); }
  if (p.hp <= 0) {
    if (G.S.revive && !p.revived) { p.revived = true; p.hp = G.S.hp * .4; p.inv = 1.6; say(p.x, p.z, '肾上腺素！', '#7dffb0', 22); explode(p.x, p.z, 4.5, 0, 'player', { hitAll: 60, c: 0x7dffb0 }); sfx('heal'); }
    else { p.hp = 0; p.dead = true; G.onDeath(); }
  }
  return true;
}
export function healPlayer(n, quiet) { const p = G.p, a = Math.min(n, G.S.hp - p.hp); if (a <= 0) return; p.hp += a; if (!quiet) say(p.x, p.z, '+' + Math.round(a), '#7dff9a', 18); }

/* ---------- 爆炸与区域 ---------- */
/** side: player 只伤敌 / enemy 伤玩家 / all 都伤；hitAll 为对敌伤害 */
export function explode(x, z, r, dmg, side, { hitAll = 0, c = 0xff8a30, by = null, via = null } = {}) {
  const far = Math.hypot(x - G.p.x, z - G.p.z), near = clamp(1 - far / 16, 0, 1); sfx('boom', x, z); shake(clamp(.8 - far / 28, 0, .65)); punch(near * .9); kick(Math.atan2(G.p.x - x, G.p.z - z), near * .4); if (near > .4) buzz(28); flashLight(x, z, c, 110 * r, .3, 2);
  part({ x, y: 1, z, s: r * 1.3, life: .08, grow: 4, c: 0xfff0d0, k: 1.5 }); wave(x, z, r * 1.5, c, .38, 1.5);
  for (let i = 0; i < 11; i++) { const a = rand(0, TAU), v = rand(.5, 1) * r * 2.6; part({ x, y: rand(.4, 1.1), z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rand(0, 3), s: r * .34, grow: r * .2, drag: 5, life: rand(.22, .5), c, k: rand(1.2, 2.2) }); }
  for (let i = 0; i < 6; i++) part({ x: x + rand(-r, r) * .4, y: 1, z: z + rand(-r, r) * .4, vy: rand(1, 2.6), s: r * .34, grow: 1, life: rand(.7, 1.5), c: 0x2c2723 });
  burst(x, .6, z, 26, 0xffb050, { spd: r * 5.5, s: .1, k: 2.8, up: 9, life: .7 }); decal(x, z, r * .5, 0x15110e);
  if (hitAll) for (const e of [...G.enemies]) { const d = Math.hypot(e.x - x, e.z - z); if (e.dead || d >= r + e.r || !los(x, z, e.x, e.z, WALL)) continue; const k = hitAll * (1 - .45 * d / (r + e.r)), dx = (e.x - x) / (d || 1), dz = (e.z - z) / (d || 1); if (via) onHit({ ...via, dmg: k, vx: dx, vz: dz, knock: 9, blast: true }, e); else hurt(e, k, { dx, dz, knock: 9, blast: true }); }
  if (side !== 'player' && dmg) { const d = Math.hypot(G.p.x - x, G.p.z - z); if (d < r + .3 && los(x, z, G.p.x, G.p.z, WALL)) hurtPlayer(dmg, { by }); }
  for (const p of [...G.world.props]) if (p.hp > 0 && Math.hypot(p.x - x, p.z - z) < r + .5) hitProp(p, 99);
}
export function hitProp(p, dmg) {
  if (p.hp <= 0) return; p.hp -= dmg;
  if (p.hp > 0) return void burst(p.x, .8, p.z, 3, p.k === 'box' ? 0x8a6238 : 0xffb050, { s: .12 });
  if (p.k === 'barrel') after(.12, () => { removeProp(p); const k = 1 + (G.run.level - 1) * .3; explode(p.x, p.z, 3.4, 22, 'all', { hitAll: 95 * k, by: '爆炸桶' }); zone(p.x, p.z, 1.8, 3, 'fire', 7 * k, 'all'); });
  else { removeProp(p); sfx('open'); burst(p.x, .6, p.z, 14, 0x8a6238, { s: .26, spd: 6 }); if (chance(.75)) dropMat(p.x, p.z, chance(.5) ? 'scrap' : 'cloth', 2); }
}
/** kind: acid / fire。side: enemy 伤玩家 / all 都伤 */
export function zone(x, z, r, dur, kind, dps, side = 'enemy') { if (G.zones.length > 34) G.zones.shift(); G.zones.push({ x, z, r, t: dur, kind, dps, side, tk: 0 }); decal(x, z, r * .95, kind === 'acid' ? 0x6f9a1e : 0x1c120c); }
export function updateZones(dt) {
  for (const s of G.zones) {
    s.t -= dt; const acid = s.kind === 'acid';
    if (chance(dt * 15 * s.r)) { const a = rand(0, TAU), q = Math.sqrt(Math.random()) * s.r; part({ x: s.x + Math.sin(a) * q, y: .15, z: s.z + Math.cos(a) * q, vy: acid ? rand(.4, 1.2) : rand(1.5, 3.4), s: acid ? .17 : .36, grow: -.3, life: rand(.35, .7), c: acid ? 0xb0e030 : chance(.5) ? 0xff7a20 : 0xffc040, k: acid ? 1.1 : 2 }); }
    if ((s.tk -= dt) > 0) continue; s.tk = .25;
    if (Math.hypot(G.p.x - s.x, G.p.z - s.z) < s.r) hurtPlayer(s.dps * .25, { kind: 'dot', by: acid ? '酸液' : '火焰' });
    if (s.side === 'all') for (const e of [...G.enemies]) if (!e.fly && Math.hypot(e.x - s.x, e.z - s.z) < s.r + e.r) ignite(e, s.dps);
  }
  G.zones = G.zones.filter(s => s.t > 0);
}
export const ignite = (e, dps) => { e.burn = 3; e.burnD = Math.max(e.burnD || 0, dps); };

/* ---------- 抛射物 ---------- */
export function lob(x, z, tx, tz, dur, c, cb, r = 0) { if (r) tele({ x: tx, z: tz, r, dur }); G.lobs.push({ x, z, y: 1.2, x0: x, z0: z, tx, tz, t: 0, dur, c, cb }); }
export function updateLobs(dt) {
  const now = G.lobs; G.lobs = [];
  for (const b of now) { b.t += dt; const t = b.t / b.dur; if (t >= 1) b.cb(b.tx, b.tz); else { b.x = b.x0 + (b.tx - b.x0) * t; b.z = b.z0 + (b.tz - b.z0) * t; b.y = 1.2 * (1 - t) + 14 * t * (1 - t); G.lobs.push(b); } }
}
export function eshot(e, a, spd, dmg, o = {}) {
  if (G.bullets.length > 380) return; const off = o.off ?? e.r + .35;
  G.bullets.push({ foe: true, x: e.x + Math.sin(a) * off, y: 1.1, z: e.z + Math.cos(a) * off, vx: Math.sin(a) * spd, vz: Math.cos(a) * spd, life: o.life || 3, dmg, w: o.w || .24, l: o.l || .5, c: o.c || 0xff3a10, k: 1.7, by: e.name });
}
export function updateBullets(dt) {
  const list = G.bullets; G.bullets = [];
  for (const b of list) { if (stepBullet(b, dt)) G.bullets.push(b); }
}
function stepBullet(b, dt) {
  if (b.home) homing(b, dt);
  if ((b.life -= dt) <= 0) { if (b.boom) boomShot(b); return false; }
  const n = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vz) * dt / .45)), h = dt / n;
  for (let s = 0; s < n; s++) {
    const ox = b.x, oz = b.z; b.x += b.vx * h; b.z += b.vz * h;
    const i = toI(b.x), j = toI(b.z), t = at(i, j);
    if (t === WALL || t === SOLID) {
      const pr = t === SOLID && propAt(i, j); if (pr) hitProp(pr, b.foe ? 6 : b.dmg);
      if (b.kind !== 'flame') { burst(ox, b.y, oz, b.foe ? 3 : 5, 0xffc880, { spd: 7, s: .07, k: 2.4, life: .24, dir: Math.atan2(-b.vx, -b.vz), cone: 1.1 }); if (!b.foe) { part({ x: ox, y: b.y, z: oz, vy: .8, s: .28, grow: .7, life: .4, c: 0x8a8072 }); sfx('chip', ox, oz); } }
      if (b.boom) { b.x = ox; b.z = oz; boomShot(b); return false; }
      if (b.ric > 0) { b.ric--; const hx = at(toI(b.x), toI(oz)), hz = at(toI(ox), toI(b.z)); if (hx && hx < 3) b.vx *= -1; if (hz && hz < 3) b.vz *= -1; if (!(hx && hx < 3) && !(hz && hz < 3)) { b.vx *= -1; b.vz *= -1; } b.x = ox; b.z = oz; continue; }
      return false;
    }
    if (b.foe) { const p = G.p; if (Math.hypot(p.x - b.x, p.z - b.z) < .42 + b.w * .5 && p.inv <= 0) { hurtPlayer(b.dmg, { by: b.by }); return false; } continue; }
    for (const e of G.enemies) {
      if (e.dead || e.air || b.hit?.includes(e)) continue;
      const dx = e.x - b.x, dz = e.z - b.z, rr = e.r + (b.kind === 'flame' ? .45 : .16); if (dx * dx + dz * dz > rr * rr) continue;
      if (b.boom) { boomShot(b); return false; }
      onHit(b, e); (b.hit ||= []).push(e); if (b.pierce-- <= 0) return false;
    }
  }
  if (b.kind === 'flame' && chance(.75)) part({ x: b.x, y: 1, z: b.z, vx: b.vx * .3, vz: b.vz * .3, vy: 1, s: .22 + (b.max - b.life) * .9, grow: .6, life: .24, c: chance(.5) ? 0xff7a1a : 0xffc53a, k: 2 });
  return true;
}
const boomShot = b => explode(b.x, b.z, b.boom, 0, 'player', { hitAll: b.dmg, via: b, ...(b.kind === 'orb' && { c: b.c }) });
/** 命中附带效果（子弹与特斯拉共用） */
export function onHit(b, e) {
  const v = Math.hypot(b.vx, b.vz) || 1, crit = chance(b.crit), d = b.dmg * (crit ? b.critd : 1);
  hurt(e, d, { crit, dx: b.vx / v, dz: b.vz / v, knock: b.knock, blast: b.blast });
  if (chance(b.burnc)) ignite(e, Math.max(4, b.dmg * (b.kind === 'flame' ? .8 : .35)));
  if (b.kind === 'orb') { burst(b.x ?? e.x, 1.1, b.z ?? e.z, 6, b.c, { spd: 6, s: .08, k: 2, life: .25, g: 0 }); if (G.S.arc && chance(G.S.arc)) chainFrom(e, d * .6, 3, [e]); }
  if (b.leg === 'frost') e.slow = 1.5;
  else if (b.leg === 'boom' && chance(.2)) explode(e.x, e.z, 2.1, 0, 'player', { hitAll: d * .7 });
  else if (b.leg === 'chain' && chance(.25)) chainFrom(e, d * .6, 3, [e]);
}
export function chainFrom(src, dmg, n, used) {
  let x = src.x, z = src.z;
  for (let i = 0; i < n; i++) {
    let best = null, bd = 6; for (const e of G.enemies) { if (e.dead || e.air || used.includes(e)) continue; const d = Math.hypot(e.x - x, e.z - z); if (d < bd && los(x, z, e.x, e.z, WALL)) { bd = d; best = e; } }
    if (!best) return; bolt(x, z, best.x, best.z, 0x7fd8ff); used.push(best); x = best.x; z = best.z; hurt(best, dmg *= .85);
  }
}
