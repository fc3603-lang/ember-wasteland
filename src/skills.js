// 职业主动技能与近战挥砍
import { G, TAU, rand, angDiff, clamp, after, buzz, chance } from './state.js';
import { SKILLS, SKILL2_LV, CLASSES } from './data.js';
import { part, burst, flashLight, shake, bolt, kick, wave, slash, tele, decal } from './gfx.js';
import { los, collide, castRay, at, toI, WALL } from './world.js';
import { explode, lob, onHit, hurt, hitProp, say } from './combat.js';
import { wstats } from './items.js';
import { wake } from './enemies.js';
import { sfx } from './audio.js';

const ICE = 0x9fe4ff, CYAN = 0x2ab8f4, STEEL = 0xcfe4ff;
/** 技能伤害系数：随关卡与角色等级成长 */
const power = () => G.S.skill * G.S.dmg * (1 + .3 * (G.run.level - 1));
const targets = (x, z, r) => G.enemies.filter(e => !e.dead && !e.air && Math.hypot(e.x - x, e.z - z) < r + e.r).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
const face = p => Math.atan2(G.input.ax - p.x, G.input.az - p.z);
/** 瞄准点：不超过 max 米，不穿墙 */
const spot = (p, max) => { const a = face(p), d = Math.min(max, Math.hypot(G.input.ax - p.x, G.input.az - p.z), castRay(p.x, p.z, a, max)); return [p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, a]; };

/** 挥砍：前方扇形范围内全部命中，顺带劈开子弹。没察觉的敌人吃双倍伤害 */
export function swing(p, w) {
  const s = wstats(w), b = s.b, R = b.reach * G.S.reach, a = face(p), n = p.combo = ((p.combo ?? -1) + 1) % 3, dur = Math.min(.26, .8 / s.rate); p.rig.strike?.(n, dur); sfx(b.snd);
  const col = s.leg ? 0xffb45a : w.base === 'saber' ? 0xffd8b8 : STEEL; if (n !== 1) slash(p.x, p.z, a, b.arc, R, col, -1, dur); if (n) slash(p.x, p.z, a, b.arc, R, col, 1, dur); kick(a, .05);
  const t = targets(p.x, p.z, 5.2)[0]; if (t) { const d = Math.hypot(t.x - p.x, t.z - p.z) - t.r; if (d > 1.1 && Math.abs(angDiff(Math.atan2(t.x - p.x, t.z - p.z), a)) < .7) { p.lungeT = .1; p.lunge = Math.min(17, (d - .7) * 7); p.lungeA = a; } } // 向目标垫一步
  after(.05, () => {
    if (p.dead) return; const base = { dmg: s.dmg * (n === 2 ? 1.35 : 1), crit: s.crit, critd: s.critd, burnc: s.burnc, leg: s.leg, knock: b.knock };
    const into = (x, z, r, arc = b.arc) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); return d < R + r && (d < .8 || Math.abs(angDiff(Math.atan2(dx, dz), a)) < arc + r / d * .5) && los(p.x, p.z, x, z, WALL); };
    let hit = 0; for (const e of [...G.enemies]) if (!e.dead && !e.air && into(e.x, e.z, e.r)) { const k = e.awake ? 1 : 2; if (k > 1) say(e.x, e.z, '偷袭', '#ffd23c', 16, 2.6); onHit({ ...base, dmg: base.dmg * k, vx: e.x - p.x, vz: e.z - p.z }, e); hit++; }
    G.bullets = G.bullets.filter(q => { if (!q.foe || !into(q.x, q.z, .2, 1.3)) return true; burst(q.x, q.y, q.z, 5, 0xffd890, { spd: 8, s: .07, k: 2.4, life: .2 }); sfx('clang', q.x, q.z); return false; });
    for (const q of [...G.world.props]) if (q.hp > 0 && q.k !== 'barrel' /* 贴身砍爆炸桶只会炸到自己 */ && into(q.x, q.z, .5)) hitProp(q, s.dmg);
    if (hit) { shake(.12 + hit * .04); buzz(14); }
  });
}

const CAST = {
  frag(p) {
    const [x, z] = spot(p, 12), k = 115 * power(); sfx('launch'); p.rig.cast?.(.35);
    lob(p.x, p.z, x, z, .5, 0x9ad04a, (x, z) => { explode(x, z, 4, 0, 'player', { hitAll: k }); for (let i = 0; i < G.S.clust; i++) { const a = i / G.S.clust * TAU + rand(-.3, .3); lob(x, z, x + Math.sin(a) * 3, z + Math.cos(a) * 3, .45, 0x9ad04a, (x, z) => explode(x, z, 2.3, 0, 'player', { hitAll: k * .4 })); } });
  },
  strike(p) {
    const [x, z, a] = spot(p, 10), k = 130 * power(); p.rig.cast?.(.6); sfx('warn'); for (let i = 0; i < 7; i++) { const s = (i - 2) * 2, o = (i % 2 ? 1 : -1) * .8, X = x + Math.sin(a) * s + Math.cos(a) * o, Z = z + Math.cos(a) * s - Math.sin(a) * o; tele({ x: X, z: Z, r: 2.8, dur: .7 + i * .13, c0: 0x7fe07a }); after(.45 + i * .13, () => { for (let j = 0; j < 5; j++) part({ x: X, y: 9 - j * 1.5, z: Z - j * .3, vy: -26, s: .22, life: .2, c: 0xffc070, k: 2 }); }); after(.7 + i * .13, () => explode(X, Z, 3.1, 0, 'player', { hitAll: k })); }
  },
  blink(p) {
    const k = 120 * power() * G.S.melee, seen = [], hop = i => { if (p.dead) return;
      const t = targets(p.x, p.z, 7.5).find(e => !seen.includes(e) && los(p.x, p.z, e.x, e.z)), x0 = p.x, z0 = p.z; if (!t && i) return;
      const a = t ? Math.atan2(t.x - p.x, t.z - p.z) : face(p), d = t ? Math.hypot(t.x - p.x, t.z - p.z) + t.r + .7 : 5, sn = Math.sin(a), cs = Math.cos(a); let L = Math.max(0, Math.min(d, castRay(p.x, p.z, a, d) - .5)); while (L > 0 && at(toI(p.x + sn * L), toI(p.z + cs * L))) L -= .3; /* 只落在空地上 */ L = Math.max(0, L); p.x += Math.sin(a) * L; p.z += Math.cos(a) * L; collide(p, .42); p.face = a + (t ? Math.PI : 0); p.inv = Math.max(p.inv, .45);
      for (let n = 0; n < 7; n++) part({ x: x0 + (p.x - x0) * n / 6, y: 1, z: z0 + (p.z - z0) * n / 6, s: .6, grow: -1, life: .28, c: 0x3a4048 }); slash((x0 + p.x) / 2, (z0 + p.z) / 2, a, 1.4, 2.6, STEEL, i % 2 ? 1 : -1, .22); p.rig.strike?.(i % 3, .16); sfx('slash'); sfx('dash');
      if (t) { seen.push(t); hurt(t, k * (t.awake ? 1 : 1.6), { crit: true, blast: true, dx: Math.sin(a), dz: Math.cos(a), knock: 5 }); shake(.2); if (i < 3) after(.11, () => hop(i + 1)); } }; hop(0);
  },
  fan(p) {
    const k = 34 * power(); p.rig.cast?.(.35); for (let r = 0; r < 2; r++) after(r * .16, () => { if (p.dead) return; sfx('throw'); wave(p.x, p.z, 2.4, STEEL, .25, .8); for (let i = 0; i < 14; i++) { const a = (i + r * .5) / 14 * TAU, x = p.x, z = p.z; G.bullets.push({ dmg: k, crit: G.S.crit, critd: G.S.critd, burnc: G.S.burnc, leg: null, knock: 4, x, y: 1.1, z, vx: Math.sin(a) * 26, vz: Math.cos(a) * 26, life: .42, max: .42, pierce: 3, ric: 0, w: .09, l: .6, c: STEEL, k: 1.8 }); } });
  },
  nova(p) {
    const R = 5.6, k = 55 * power(), { x, z } = p; p.rig.cast?.(.5); sfx('frost'); shake(.35); wave(x, z, R * 1.15, ICE, .5, 2.4); wave(x, z, R * .7, CYAN, .35, 2); flashLight(x, z, 0x7fd8ff, 260, .35, 2.4);
    for (let i = 0; i < 46; i++) { const a = i / 46 * TAU + rand(-.06, .06), v = rand(9, 17); part({ x, y: rand(.2, .8), z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rand(0, 2.5), s: rand(.12, .3), drag: 3, life: rand(.4, .8), c: i % 3 ? ICE : 0xffffff, k: 1.8, g: 2 }); } for (let i = 0; i < 9; i++) { const a = rand(0, TAU), d = rand(1, R); decal(x + Math.sin(a) * d, z + Math.cos(a) * d, rand(.7, 1.3), 0x7fa8b8); }
    for (const e of targets(x, z, R)) if (los(x, z, e.x, e.z, WALL)) { const d = Math.hypot(e.x - x, e.z - z) || 1; if (e.y < .3) e.frz = 2; e.slow = e.boss ? 3 : 2; wake(e); hurt(e, k, { dx: (e.x - x) / d, dz: (e.z - z) / d, knock: 3, blast: true }); }
  },
  storm(p) {
    const [x, z] = spot(p, 11), k = 30 * power(), T = 3.6; p.rig.cast?.(.6); sfx('zap'); tele({ x, z, r: 5, dur: T, c0: CYAN }); flashLight(x, z, CYAN, 200, .4, 2);
    for (let i = 0; i < 24; i++) after(i * .15, () => {
      if (p.dead) return;
      for (let n = 0; n < 5; n++) { const a = rand(0, TAU), r = rand(2.5, 5); part({ x: x + Math.sin(a) * r, y: rand(.3, 2), z: z + Math.cos(a) * r, vx: -Math.sin(a) * r * 2.6 + Math.cos(a) * 3, vz: -Math.cos(a) * r * 2.6 - Math.sin(a) * 3, s: .16, life: .35, c: CYAN, k: 1.8 }); } if (i % 4 === 0) wave(x, z, 2.2, CYAN, .4, 1.5);
      const L = targets(x, z, 5).filter(e => los(x, z, e.x, e.z, WALL)); for (const e of L) { const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz) || 1, m = (e.boss ? 1 : 7) * Math.min(1, d); e.kx += dx / d * m; e.kz += dz / d * m; }
      if (i % 2) { const e = L[Math.random() * L.length | 0], X = e ? e.x : x + rand(-3, 3), Z = e ? e.z : z + rand(-3, 3); bolt(X + rand(-2, 2), Z - 5, X, Z, 0xbfeaff); flashLight(X, Z, 0x9fdcff, 90, .1, 2); sfx('zap', X, Z); burst(X, .4, Z, 6, 0xbfeaff, { spd: 7, s: .08, k: 2.4, life: .3 }); for (const o of targets(X, Z, 1.5)) if (los(X, Z, o.x, o.z, WALL)) hurt(o, k * (o === e ? 1.7 : .8), { dx: 0, dz: 0 }); }
    });
  },
};
export const skillsOf = r => CLASSES[r.cls].skills;
/** 第 i 个技能现在的状态：locked 未解锁 / cd 剩余冷却 / poor 资源不足 / ready */
export function skillState(i) { const p = G.p, k = skillsOf(G.run)[i], [res, n] = SKILLS[k].cost; return i && G.run.lv < SKILL2_LV ? 'locked' : p.skCd[i] > 0 ? 'cd' : p[res] < n ? 'poor' : 'ready'; }
export function castSkill(i) {
  const p = G.p, k = skillsOf(G.run)[i], d = SKILLS[k], st = skillState(i); if (p.dead || st === 'locked' || st === 'cd') return; if (st === 'poor') { sfx('empty'); return say(p.x, p.z, d.cost[0] === 'sta' ? '精力不足' : '法力不足', '#ffb060', 15); }
  p[d.cost[0]] -= d.cost[1]; if (d.cost[0] === 'sta') p.staT = .5; p.skCd[i] = d.cd; buzz(20); CAST[k](p);
}
/** 光弹追踪：在前方扇形里找最近的敌人，慢慢转向 */
export function homing(b, dt) {
  let t = null, bd = 8; const a = Math.atan2(b.vx, b.vz); for (const e of G.enemies) { if (e.dead || e.air || b.hit?.includes(e)) continue; const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < bd && Math.abs(angDiff(Math.atan2(e.x - b.x, e.z - b.z), a)) < 1) { bd = d; t = e; } }
  if (!t) return; const v = Math.hypot(b.vx, b.vz), q = a + clamp(angDiff(Math.atan2(t.x - b.x, t.z - b.z), a), -5 * dt, 5 * dt); b.vx = Math.sin(q) * v; b.vz = Math.cos(q) * v;
}
/** 残影：冲刺途中斩过的敌人，每次冲刺各只中一次 */
export function dashCut(p) { const k = 60 * G.S.cut * power() * G.S.melee; for (const e of targets(p.x, p.z, 1.1)) if (!p.cutHit.includes(e)) { p.cutHit.push(e); slash(e.x, e.z, p.da, 1, 1.5, STEEL, chance(.5) ? 1 : -1, .16); hurt(e, k, { dx: Math.sin(p.da), dz: Math.cos(p.da), knock: 3 }); } }
