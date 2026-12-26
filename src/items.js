// 物品生成与属性汇总
import { G, rand, pick, shuffle, chance } from './state.js';
import { RARITY, WEAPONS, GEAR, AFFIX, LEGEND, PERKS, META, CLASSES } from './data.js';

let uid = Date.now() % 1e9;
export function rollRarity(luck = 0, min = 0) {
  const q = luck + (G.run ? G.run.level * .16 : 0);
  const w = [50, 30, 13, 4, .8].map((v, i) => i < min ? 0 : v * (1 + q * i * .45));
  let r = Math.random() * w.reduce((a, b) => a + b);
  for (let i = 0; i < 5; i++) if ((r -= w[i]) <= 0) return i;
  return min;
}
const rollAff = (k, r) => {
  const [a, b] = AFFIX[k].r;
  return AFFIX[k].f === 'n' ? Math.round(rand(a, b) * (a === b ? 1 : 1 + r * .1)) : +(rand(a, b) * (1 + r * .1)).toFixed(3);
};
export function rollAffixes(it) {
  const tag = it.kind === 'weapon' ? 'w' : 'g', base = WEAPONS[it.base];
  let ks = Object.keys(AFFIX).filter(k => AFFIX[k][tag]);
  if (base?.kind && base.kind !== 'orb' || base?.boom) ks = ks.filter(k => k !== 'pierce' && k !== 'ric');
  if (base?.kind === 'melee') ks = ks.filter(k => k !== 'mag' && k !== 'reload');
  it.aff = shuffle(ks).slice(0, RARITY[it.r].aff).map(k => [k, rollAff(k, it.r)]);
}
export function makeWeapon(base, r, lv) {
  base ||= pick(CLASSES[G.run.cls].arms);
  const it = { id: ++uid, kind: 'weapon', base, r, lv, up: 0, aff: [] };
  rollAffixes(it);
  if (r === 4) it.leg = pick(Object.keys(LEGEND));
  it.m = Math.round(WEAPONS[base].mag);
  return it;
}
export function makeGear(base, r, lv) {
  const it = { id: ++uid, kind: 'gear', base: base || pick(Object.keys(GEAR)), r, lv, up: 0, aff: [] };
  rollAffixes(it);
  return it;
}
/** 搜刮用稀有度：含幸运与路线加成 */
export const lootRarity = (bonus = 0, min = 0) => rollRarity(G.S.luck + bonus + (G.run.route === 'hunt' ? 1.2 : 0), min);
export function randomItem(minR = 0) {
  const lv = G.run.level, r = lootRarity(0, minR);
  return chance(.52) ? makeWeapon(null, r, lv) : makeGear(null, r, lv);
}
export const itemDef = it => it.kind === 'weapon' ? WEAPONS[it.base] : GEAR[it.base];
export const itemName = it => itemDef(it).n + (it.up ? ` +${it.up}` : '');

/** 单件装备提供的属性 */
export function gearStats(it) {
  const o = {}, k = RARITY[it.r].m * (1 + .1 * (it.lv - 1)) * (1 + .15 * it.up);
  for (const [s, v] of Object.entries(GEAR[it.base].s)) o[s] = v < 0 ? v : v * k;
  for (const [s, v] of it.aff) o[s] = (o[s] || 0) + v;
  return o;
}
/** 重新汇总玩家属性。所有加成来源都在这里，不做增量修改。 */
export function recalc() {
  const C = CLASSES[G.run.cls], S = { hp: 0, sta: 0, mana: 0, staR: 0, manaR: 0, skill: 1, melee: 1, reach: 1, cut: 0, free: 0, clust: 0, ward: 0, arc: 0, armor: 0, spd: 1, dmg: 1, rate: 1, crit: .05, critd: 1.75, reload: 1, mag: 1, dash: 0, leech: 0, salvage: 1, magnet: 1,
    luck: 0, pierce: 0, ric: 0, burnc: 0, blast: 0, dashb: 0, last: 0, drone: 0, revive: 0, regen: 0, tox: 0 };
  for (const k in C.base) S[k] += C.base[k]; for (const k in C.grow) S[k] += C.grow[k] * (G.run.lv - 1);
  for (const k in G.meta.up) META[k]?.f(S, G.meta.up[k]);
  for (const k in G.run.perks) PERKS[k].f(S, G.run.perks[k]);
  for (const it of Object.values(G.run.gear)) if (it) for (const [k, v] of Object.entries(gearStats(it))) S[k] += v;
  for (const k of ['hp', 'sta', 'mana']) S[k] = Math.round(S[k]); S.spd = Math.min(S.spd, 1.6); S.dash = Math.min(S.dash, .65); S.tox = Math.min(S.tox, .75);
  G.S = S;
  if (G.p) for (const k of ['hp', 'sta', 'mana']) G.p[k] = Math.min(G.p[k], S[k]);
}
/** 武器最终数值（含玩家加成） */
export function wstats(it, S = G.S) {
  const b = WEAPONS[it.base], a = {};
  for (const [k, v] of it.aff) a[k] = (a[k] || 0) + v;
  return {
    b, leg: it.leg,
    dmg: b.dmg * RARITY[it.r].m * (1 + .18 * (it.lv - 1)) * (1 + .12 * it.up) * (1 + (a.dmg || 0)) * S.dmg * (b.kind === 'melee' ? S.melee : 1),
    rate: b.rate * (1 + (a.rate || 0)) * S.rate,
    mag: Math.max(b.mag + ((a.mag || 0) + S.mag > 1.001 ? 1 : 0), Math.round(b.mag * (1 + (a.mag || 0)) * S.mag)), // 有加成时至少 +1
    reload: b.reload / (S.reload + (a.reload || 0)),
    crit: S.crit + (a.crit || 0), critd: S.critd + (a.critd || 0),
    pierce: (b.pierce || 0) + (a.pierce || 0) + S.pierce, ric: (a.ric || 0) + S.ric,
    burnc: b.burn ? 1 : S.burnc + (a.burnc || 0),
  };
}
/** 持续秒伤：把换弹时间算进去 */
export const dps = it => { const w = wstats(it); return w.dmg * (w.b.pellets || 1) * (1 + w.crit * (w.critd - 1)) * w.mag / ((w.mag - 1) / w.rate + Math.max(w.reload, 1 / w.rate)); };
/** 装备的粗略价值，用来提示哪件更好和“一键换上最好的” */
const W = { armor: 1, hp: .5, sta: .2, mana: .2, spd: 120, dmg: 90, rate: 90, crit: 90, critd: 30, reload: 30, regen: 8, salvage: 15, dash: 20, skill: 50, magnet: 5, luck: 6, tox: 12 };
export const worth = it => it.kind === 'weapon' ? dps(it) * (WEAPONS[it.base].kind === 'melee' ? 1.7 : 1) /* 一刀能砍中一片 */ : Object.entries(gearStats(it)).reduce((s, [k, v]) => s + v * (W[k] || 0), 0);
export const armorCut = a => a / (a + 70);
export const canPay = c => Object.entries(c).every(([k, v]) => G.run.mats[k] >= v);
export const pay = c => { for (const k in c) G.run.mats[k] -= c[k]; };
