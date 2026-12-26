// 自动试玩：在控制台执行  (await import('./test/bot.js')).play({levels: 8})
// 不渲染、确定性步进，返回每关统计，用来检查流程能否走通以及数值是否离谱。
const { G, step, start, ACT, takePerk } = __game;
import { flowDir, los, toI, cx, at } from '../src/world.js';
import { dps, canPay } from '../src/items.js';
import { upgradeCost, UPGRADE_MAX } from '../src/data.js';
import { castSkill } from '../src/skills.js';
import { reload, dash, useMed, swap } from '../src/player.js';
import { slotOf } from '../src/loot.js';

function path(tx, tz) { // 从目标做 BFS，返回玩家当前应走的方向
  const w = G.world, N = w.N, d = new Int32Array(N * N).fill(-1), q = [toI(tz) * N + toI(tx)]; d[q[0]] = 0;
  const me = toI(G.p.z) * N + toI(G.p.x);
  for (let h = 0; h < q.length && d[me] < 0; h++) { const c = q[h]; for (const o of [1, -1, N, -N]) { const n = c + o; if (n >= 0 && n < N * N && d[n] < 0 && !w.g[n]) { d[n] = d[c] + 1; q.push(n); } } }
  if (d[me] < 0) return null; let b = me, bd = d[me]; for (const o of [1, -1, N, -N]) if (d[me + o] >= 0 && d[me + o] < bd) { bd = d[me + o]; b = me + o; }
  const x = (b === me ? tx : cx(b % N)) - G.p.x, z = (b === me ? tz : cx(Math.floor(b / N))) - G.p.z, l = Math.hypot(x, z) || 1; return [x / l, z / l];
}
const score = it => it.kind === 'weapon' ? dps(it) * (it.base === 'pistol' ? .6 : it.base === 'sawn' || it.base === 'flamer' ? .6 : 1) : (it.r + 1) * (1 + it.up * .15) * (1 + it.lv * .1);
function manage(bench) { // 换上更好的，拆掉其余，剩余材料升级
  const r = G.run, sel = it => { ACT.sel(r.weapons[r.cur].id); ACT.sel(it.id); }; // 连点两下会直接换上，先点别处
  for (const it of [...r.bag]) {
    if (it.kind === 'gear') { const o = r.gear[slotOf(it)]; if (!o || score(it) > score(o)) { sel(it); ACT.equip(); } }
    else { let i = r.weapons.findIndex(w => !w); if (i < 0) i = score(r.weapons[0]) < score(r.weapons[1]) ? 0 : 1; if (!r.weapons[i] || score(it) > score(r.weapons[i])) { sel(it); ACT.equip(String(i)); } }
  }
  for (const it of [...r.bag]) { sel(it); ACT.scrap(); }
  if (bench) for (let n = 0; n < 40; n++) { const it = [...r.weapons, ...Object.values(r.gear)].filter(i => i && i.up < UPGRADE_MAX && canPay(upgradeCost(i))).sort((a, b) => a.up - b.up || (a.kind === 'weapon' ? -1 : 1))[0]; if (!it) break; sel(it); ACT.upgrade(); }
  if (bench) while (r.med < 4 && r.mats.cloth >= 6 && r.mats.chem >= 5) ACT.craft('med');
}
function think(o) {
  const p = G.p, i = G.input, w = G.world, r = G.run; let t = null, bd = 15;
  for (const e of G.enemies) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd && (e.awake || d < 11) && los(p.x, p.z, e.x, e.z)) { bd = d; t = e; } }
  i.interact = false; i.fire = false; i.mx = i.mz = 0;
  if (p.hp < G.S.hp * .45) useMed();
  const c = w.conts.filter(c => !c.open && c.k !== 'bench' && !c.skip).map(c => [Math.hypot(c.x - p.x, c.z - p.z), c]).sort((a, b) => a[0] - b[0])[0]?.[1];
  const item = G.pickups.find(k => k.item && !k.skip && r.bag.length < 14);
  let goal = w.exitOpen ? (item || w.exit) : G.hold ? w.goal : item || (r.time - o.t0 < o.loot && c) || (w.boss ? G.boss : w.goal) || w.goal;
  if (t) {
    i.ax = t.x + (t.vx || 0); i.az = t.z; const a = Math.atan2(t.x - p.x, t.z - p.z); i.fire = true;
    const near = r.cls === 'assassin' && r.weapons[r.cur].base !== 'knives' ? bd > 1.6 ? 1.4 : 0 : bd < 5.5 ? -1 : bd > 9 ? 1 : 0, s = Math.sin(r.time * .9) > 0 ? 1 : -1; i.mx = Math.sin(a) * near + Math.cos(a) * s * .8; i.mz = Math.cos(a) * near - Math.sin(a) * s * .8;
    if (at(toI(p.x + i.mx * 1.4), toI(p.z + i.mz * 1.4))) { i.mx *= -1; i.mz *= -1; }
    if (bd < 2.4 && r.cls !== 'assassin' || G.bullets.some(b => b.foe && Math.hypot(b.x - p.x, b.z - p.z) < 1.8)) dash();
    if (Math.random() < .03 && (bd < 6 || G.S.manaR < 4)) castSkill(Math.random() * 2 | 0);
    if (!r.weapons[r.cur].m && p.rl <= 0) reload();
  } else {
    if (r.weapons[r.cur].m < 5) reload();
    const d = Math.hypot(goal.x - p.x, goal.z - p.z);
    if (d < 2) { i.interact = !(G.hold && !w.exitOpen) && Math.floor(r.time * 60) % 150 !== 0; } else { const v = path(goal.x + (goal.k && goal.rot !== undefined ? Math.sin(goal.rot) * 1.5 : 0), goal.z + (goal.k && goal.rot !== undefined ? Math.cos(goal.rot) * 1.5 : 0)); if (v) [i.mx, i.mz] = v; else goal.skip = true; }
    i.ax = p.x + i.mx * 6; i.az = p.z + i.mz * 6;
    if (goal === o.g) { if ((o.gT += 1 / 60) > 25) { goal.skip = true; o.gT = 0; } } else { o.g = goal; o.gT = 0; }
  }
  if (r.bag.length >= 13) { G.onBench(); manage(false); ACT.close(); }
}
/** loot: 每关最多花多少秒搜刮；god: 无敌，仅检查流程；ms: 真实时间上限 */
export async function play({ levels = 8, loot = 110, god = false, maxT = 420, ms = 40000, hero } = {}) {
  G.auto = true; start(hero); const out = [], T0 = performance.now(); let o = { t0: 0, loot }, st = { hits: 0 }, lvl = 1, peak = 0;
  const log = end => out.push({ lv: lvl, route: G.run.route, t: Math.round(G.run.time - o.t0), hp: Math.round(G.p.hp), max: G.S.hp, plv: G.run.lv, kills: G.run.kills, med: G.run.med, wpn: G.run.weapons.filter(Boolean).map(w => w.base + w.r + '+' + w.up + ':' + Math.round(dps(w))).join(' '), mats: Object.values(G.run.mats).join('/'), data: G.run.data, peak, end });
  while (performance.now() - T0 < ms) {
    for (let n = 0; n < 240; n++) {
      if (G.state === 'play') { if (god && G.p) G.p.hp = G.S.hp; think(o); step(1 / 60); peak = Math.max(peak, G.enemies.filter(e => e.awake).length); if (G.run.time - o.t0 > maxT) { log('超时 ' + JSON.stringify([G.p.x, G.p.z, G.world.goal, [G.input.mx, G.input.mz, G.input.fire], G.run.weapons[G.run.cur].base, G.run.weapons[G.run.cur].m, G.p.rl, G.hold?.t, G.world.reach[toI(G.p.z) * G.world.N + toI(G.p.x)], G.enemies.filter(e => Math.hypot(e.x - G.p.x, e.z - G.p.z) < 17).map(e => [e.type, e.elite, +(e.x - G.p.x).toFixed(1), +(e.z - G.p.z).toFixed(1), Math.round(e.hp), e.see, e.awake, e.st])])); return out; } }
      else if (G.state === 'perk') takePerk(G.offer[0]);
      else if (G.state === 'safe') { log('通过'); if (lvl >= levels) return out; manage(true); ACT.go(G.run.next[1]); lvl = G.run.level; peak = 0; o = { t0: G.run.time, loot }; }
      else if (G.state === 'dead') { log('死亡：' + G.run.killer); return out; } else if (G.state === 'win') { log('通关'); return out; } else if (G.state === 'pack') ACT.close(); else return [...out, '状态异常 ' + G.state];
    }
    await new Promise(r => setTimeout(r));
  }
  log('时间到'); return out;
}

/** 实时观看：直接进入某关由机器人操作，返回平均帧率 */
export async function watch(level, route = 'calm', secs = 5, near = true) {
  G.auto = true; start(); const r = G.run; r.med = 5; for (let l = 1; l < level; l++) { G.run.perks.dmg = Math.min(5, l); G.run.perks.hp = Math.min(5, l); }
  __game.recalc(); __game.takeItem(__game.makeWeapon(['rifle', 'lmg', 'laser', 'tesla'][level % 4], 3, level)); r.hp = G.S.hp; __game.startLevel(level, route); swap(1);
  if (near) { const t = G.boss || G.enemies[0]; G.p.x = t.x; G.p.z = Math.min(t.z + 7, G.world.size - 6); G.boss && (G.boss.awake = true); }
  const o = { t0: 0, loot: 0 }; let n = 0, worst = 0, t0 = performance.now(), last = t0;
  while (performance.now() - t0 < secs * 1000) { await new Promise(requestAnimationFrame); const t = performance.now(); worst = Math.max(worst, t - last); last = t; n++; G.p.hp = Math.max(G.p.hp, 40); if (G.state === 'perk') takePerk(G.offer[0]); if (G.state === 'play') think(o); }
  return { fps: Math.round(n / secs), worst: Math.round(worst), enemies: G.enemies.length, boss: G.boss && Math.round(G.boss.hp / G.boss.max * 100) + '%', state: G.state };
}
