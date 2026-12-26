// 掉落、拾取、容器搜刮、经验
import { G, rand, irand, pick, chance, TAU } from './state.js';
import { MATS, AMMO, RARITY, WEAPONS, GEAR, CARRY, xpNeed } from './data.js';
import { scene } from './gfx.js';
import { mesh, propGeo, gearMesh, beamGeo, T } from './models.js';
import { gear } from './gear.js';
import { collide, at, toI } from './world.js';
import { realProp } from './assets.js';
import { makeWeapon, makeGear, randomItem, lootRarity, itemName, recalc, dps } from './items.js';
import { say, healPlayer } from './combat.js';
import { sfx } from './audio.js';
import { toast } from './ui.js';

const beamMat = RARITY.map(r => new T.MeshBasicMaterial({ color: new T.Color(r.c).multiplyScalar(1.6), transparent: true, opacity: .4, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
export const BAG = 14;

export function drop(x, z, o) {
  if (G.pickups.length > 160) { const i = G.pickups.findIndex(p => !p.item && p.t !== 'data'); if (i >= 0) { scene.remove(G.pickups[i].mesh); G.pickups.splice(i, 1); } }
  const g = new T.Group(), it = o.item, k = it ? it.kind === 'weapon' ? it.base : 'gear' : o.t === 'mat' ? o.k : o.t, m = it?.kind === 'weapon' ? gearMesh(k) : gear['i_' + k] ? gearMesh('i_' + k) : realProp('p_' + k) || mesh(propGeo('p_' + k));
  m.traverse(x => x.castShadow = false); g.add(m);
  if (it) { if (it.kind === 'weapon') { m.scale.setScalar(1.6); m.position.set(0, .7, 0); if (!WEAPONS[k].hold && k !== 'crossbow') m.rotation.z = Math.PI / 2; } /* 枪侧躺，俯视时看得到轮廓 */ const b = new T.Mesh(beamGeo, beamMat[it.r]); b.scale.y = .6 + it.r * .22; g.add(b); }
  const a = rand(0, TAU), v = rand(1, 3.4); g.position.set(x, .8, z); scene.add(g);
  G.pickups.push({ x, z, y: .8, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 4, age: 0, mesh: g, ...o });
}
/** 小数部分按概率进位，保证百分比加成对小数量也有效 */
export const roll = n => Math.floor(n) + (chance(n % 1) ? 1 : 0);
export const dataGain = n => roll(n * (G.run.route === 'night' ? 1.6 : 1));
export const dropMat = (x, z, k, n) => { n = roll(n * G.S.salvage * (G.run.route === 'horde' ? 1.35 : 1)); while (n > 0) { const q = Math.min(n, k === 'core' ? 1 : 3); drop(x, z, { t: 'mat', k, n: q }); n -= q; } };
const dropAmmo = (x, z) => {
  const have = G.run.weapons.map(w => w && WEAPONS[w.base].ammo).filter(Boolean), k = have.length && chance(.8) ? pick(have) : pick(Object.keys(AMMO));
  drop(x, z, { t: 'ammo', k, n: AMMO[k].box });
};
const FACMAT = { zombie: 'cloth', mutant: 'chem', raider: 'scrap', robot: 'elec' };
export function dropFrom(e) {
  const { x, z } = e;
  if (e.minion) { if (chance(.18)) dropAmmo(x, z); return; }
  if (e.boss) {
    for (let i = 0; i < 3; i++) drop(x, z, { t: 'item', item: randomItem(i ? 1 : 2) });
    dropMat(x, z, 'core', 3); for (const k of ['scrap', 'cloth', 'elec', 'chem']) dropMat(x, z, k, 9);
    drop(x, z, { t: 'med', n: 1 }); drop(x, z, { t: 'data', n: 14 + G.run.level * 3 }); dropAmmo(x, z); dropAmmo(x, z); return;
  }
  if (e.elite) { drop(x, z, { t: 'item', item: randomItem(1) }); dropMat(x, z, 'core', 1); drop(x, z, { t: 'data', n: irand(3, 5) }); return; }
  const big = Math.min(1, e.xp / 14);
  if (chance(.24 + big * .45)) dropMat(x, z, chance(.7) ? FACMAT[e.fac] : 'scrap', irand(1, 2) + Math.round(big * 2));
  if (chance(.09 + big * .12)) dropAmmo(x, z);
  if (chance(.02 + big * .03)) drop(x, z, { t: 'cell', n: 30 });
  if (chance(.012 + big * .02)) drop(x, z, { t: 'med', n: 1 });
  if (chance(.008 + big * .035)) drop(x, z, { t: 'item', item: randomItem() });
  if (chance(.015 + big * .02)) drop(x, z, { t: 'data', n: 1 });
}
export function openContainer(c) {
  c.open = G.world.stale = true; if (c.lid) c.lid.rotation.x = -1.9;
  if (c.k === 'locker' || c.k === 'fridge' || c.k === 'safe') c.mesh.rotation.y += .16;
  const a = c.rot, x = c.x + Math.sin(a) * 1.1, z = c.z + Math.cos(a) * 1.1; G.run.looted++;
  sfx('open');
  const mats = (n, ks = ['scrap', 'scrap', 'cloth', 'elec', 'chem']) => { for (let i = 0; i < n; i++) dropMat(x, z, pick(ks), irand(2, 4)); };
  const item = (p, min = 0) => chance(p) && drop(x, z, { t: 'item', item: randomItem(min) });
  if (c.k === 'crate') { mats(2); item(.36); if (chance(.55)) dropAmmo(x, z); if (chance(.16)) drop(x, z, { t: 'cell', n: 40 }); }
  if (c.k === 'locker') { mats(1, ['cloth', 'cloth', 'elec']); if (chance(.55)) drop(x, z, { t: 'item', item: makeGear(null, lootRarity(), G.run.level) }); }
  if (c.k === 'fridge') { mats(2, ['chem', 'chem', 'cloth']); if (chance(.42)) drop(x, z, { t: 'med', n: 1 }); }
  if (c.k === 'arms') { drop(x, z, { t: 'item', item: makeWeapon(null, lootRarity(.4), G.run.level) }); dropAmmo(x, z); dropAmmo(x, z); if (chance(.5)) drop(x, z, { t: 'cell', n: 60 }); }
  if (c.k === 'safe') { item(1, 2); dropMat(x, z, 'core', 1); drop(x, z, { t: 'data', n: irand(3, 6) }); }
  if (c.k === 'survivor') {
    G.run.saved++; toast('救出幸存者：“谢谢你……这些拿去，我找得到回家的路。”', '#7dffd0'); item(1, 1); drop(x, z, { t: 'med', n: 1 }); drop(x, z, { t: 'data', n: 6 });
    c.mesh.visible = false; healPlayer(20);
  }
}
export function updatePickups(dt) {
  const p = G.p, R = 2.7 * G.S.magnet, keep = [];
  for (const o of G.pickups) {
    o.age += dt; const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), auto = canTake(o);
    if (auto && o.age > (o.item ? .8 : .4) && d < R) /* 装备先亮一会儿再飞过来 */ { const v = Math.min(18, 5 + o.age * 7) * dt / (d || 1); o.x += dx * Math.min(1, v); o.z += dz * Math.min(1, v); o.y += (1 - o.y) * .2; }
    else { o.vy -= 14 * dt; o.y += o.vy * dt; if (o.y < .05) { o.y = .05; o.vy *= -.3; o.vx *= .5; o.vz *= .5; } if (Math.abs(o.vx) + Math.abs(o.vz) > .1) { o.x += o.vx * dt; o.z += o.vz * dt; if (at(toI(o.x), toI(o.z))) collide(o, .2); } }
    if (auto && o.age > (o.item ? .8 : .3) && d < .85) { take(o); scene.remove(o.mesh); continue; }
    o.mesh.position.set(o.x, o.y, o.z); o.mesh.rotation.y += dt * 1.6; keep.push(o);
  }
  G.pickups = keep;
}
export const canTake = o => o.item ? G.run.bag.length < BAG || (o.item.kind === 'weapon' ? G.run.weapons.some(w => !w) : !G.run.gear[slotOf(o.item)]) : o.t === 'cell' ? G.p.mana < G.S.mana - 5 : o.t === 'ammo' ? G.run.ammo[o.k] < AMMO[o.k].max : CARRY[o.t] ? G.run[o.t] < CARRY[o.t] : true;
function take(o) {
  if (o.item) return takeItem(o.item); const r = G.run, p = G.p; sfx('mat');
  if (o.t === 'mat') { r.mats[o.k] += o.n; say(p.x, p.z, `+${o.n} ${MATS[o.k].n}`, MATS[o.k].c, 13); }
  if (o.t === 'ammo') { r.ammo[o.k] = Math.min(AMMO[o.k].max, r.ammo[o.k] + o.n); say(p.x, p.z, `+${o.n} ${AMMO[o.k].n}`, '#e8c04a', 13); }
  if (o.t === 'med') { r.med++; say(p.x, p.z, '+医疗包', '#ff8a8a', 15); }
  if (o.t === 'cell') { p.mana = Math.min(G.S.mana, p.mana + o.n); p.sta = G.S.sta; say(p.x, p.z, `+${o.n} 法力`, '#5ac8ff', 15); }
  if (o.t === 'data') { const n = dataGain(o.n); r.data += n; say(p.x, p.z, `+${n} 旧世界数据`, '#6ad0ff', 15); }
}
/** 拿起物品：有空位直接装备，否则进背包。背包满返回 false */
export function takeItem(it) {
  const r = G.run, up = it.kind === 'weapon' && r.weapons.every(Boolean) && dps(it) > Math.max(...r.weapons.map(dps)); // 比手上的都强就提醒一句
  if (it.kind === 'weapon') { const i = r.weapons.findIndex(w => !w); if (i >= 0) r.weapons[i] = it; else if (r.bag.length < BAG) r.bag.push(it); else return false; }
  else { const s = slotOf(it); if (!r.gear[s]) { r.gear[s] = it; recalc(); } else if (r.bag.length < BAG) r.bag.push(it); else return false; }
  sfx(it.r >= 4 ? 'legend' : 'item'); toast(`获得 ${itemName(it)}${up ? '，比现在的武器更强' : ''}`, RARITY[it.r].c); return true;
}
export const slotOf = it => GEAR[it.base].slot;

export function gainXp(n) {
  const r = G.run; r.xp += n * (r.route === 'horde' ? 1.35 : 1);
  while (r.xp >= xpNeed(r.lv)) { r.xp -= xpNeed(r.lv); r.lv++; G.perkQ++; const o = G.S; recalc(); for (const k of ['hp', 'sta', 'mana']) G.p[k] = Math.min(G.S[k], G.p[k] + G.S[k] - o[k] + (k === 'hp' ? 0 : G.S[k] * .5)); sfx('level'); say(G.p.x, G.p.z, '升级！', '#ffd23c', 24, 2.6); }
}
export function clearPickups() { for (const o of G.pickups) scene.remove(o.mesh); G.pickups = []; }
