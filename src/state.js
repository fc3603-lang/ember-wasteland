// 全局状态与小工具。G 是唯一的可变游戏状态，各模块共享。
export const TAU = Math.PI * 2;
export const rand = (a, b) => a + Math.random() * (b - a);
export const irand = (a, b) => Math.floor(rand(a, b + 1));
export const pick = a => a[Math.random() * a.length | 0];
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const chance = p => Math.random() < p;
export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function weighted(obj) { // {key: weight} -> key
  let sum = 0; for (const k in obj) sum += obj[k];
  let r = Math.random() * sum;
  for (const k in obj) if ((r -= obj[k]) <= 0) return k;
  return Object.keys(obj)[0];
}

export const G = {
  state: 'title',   // title | play | perk | pack | pause | safe | dead | win
  time: 0,
  run: null,        // 本局数据（可序列化存档）
  p: null,          // 玩家实体
  S: null,          // 由 特质 + 装备 + 永久强化 汇总出的属性
  world: null,
  enemies: [], corpses: [], bullets: [], zones: [], lobs: [], pickups: [], timers: [],
  boss: null,
  hold: null,       // 撤离信标守点状态
  input: { mx: 0, mz: 0, ax: 0, az: 0, fire: false, interact: false },
};

/** 顿帧：命中的一瞬间让时间几乎停住。限频，避免连发武器变成卡顿 */
export const freeze = { t: 0, at: 0 };
export const hitstop = s => { const n = performance.now(); if (G.auto || !G.opt.shake || n - freeze.at < 250) return; freeze.at = n; freeze.t = s; };
/** 手机震动（安卓支持，iOS 忽略） */
export const buzz = ms => { if (G.opt.shake && !G.auto && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); };

/** 延时回调，跟随游戏时间（暂停即停），换关时清空。 */
export const after = (t, f) => G.timers.push({ t, f });
