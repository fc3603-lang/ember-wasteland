// 性能与泄漏：实测绘制耗时（读回像素确保 GPU 完成），以及反复进关后的资源数量
const { G, start, startLevel, draw, step, spawnEnemy, info } = __game;
import { resize } from '../src/gfx.js';
export function perf(level, q, n = 34) {
  G.auto = true; G.opt.quality = q; resize(); start(); G.run.level = level; startLevel(level, 'horde'); const p = G.p, ks = Object.keys(G.world.bio.pool); for (let i = 0; i < n; i++) spawnEnemy(ks[i % ks.length], p.x + (i % 9 - 4) * 1.9, p.z - 3 - (i / 9 | 0) * 2.2, { awake: true });
  const gl = document.getElementById('gl').getContext('webgl2'), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let i = 0; i < 8; i++) { p.hp = 999; step(1 / 60); draw(1 / 60); } sync();
  let t = performance.now(); for (let i = 0; i < 40; i++) { draw(1 / 60); } sync(); const d = (performance.now() - t) / 40; t = performance.now(); for (let i = 0; i < 40; i++) { p.hp = 999; if (G.state === 'play') step(1 / 60); } return { level, q, draw: +d.toFixed(1), step: +((performance.now() - t) / 40).toFixed(2), enemies: G.enemies.length, size: innerWidth + 'x' + innerHeight };
}
export function leak(rounds = 5) { G.auto = true; const out = []; for (let r = 0; r < rounds; r++) { start(); for (const l of [1, 3, 5, 7]) { G.run.level = l; startLevel(l, 'calm'); for (let i = 0; i < 20; i++) { G.p.hp = 999; if (G.state === 'play') step(1 / 60); } for (const e of G.enemies.slice(0, 8)) __game.hurt(e, 1e9); for (let i = 0; i < 20; i++) if (G.state === 'play') step(1 / 60); draw(.016); } const m = info(); out.push(m.geo + '/' + m.tex); } return out; }

/** 进关耗时拆分：生成逻辑 / 首帧绘制 */
export function entry(q = 1) { G.opt.quality = q; resize(); G.auto = true; start(); const gl = document.getElementById('gl').getContext('webgl2'), px = new Uint8Array(4), out = []; for (const [l, r] of [[1, 'calm'], [2, 'calm'], [3, 'calm'], [4, 'calm'], [5, 'calm'], [6, 'calm'], [7, 'calm'], [8, 'calm'], [3, 'night'], [4, 'storm']]) { G.run.level = l; let t = performance.now(); startLevel(l, r); const a = performance.now() - t; t = performance.now(); draw(.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push(l + r[0] + ':' + Math.round(a) + '+' + Math.round(performance.now() - t)); } return out.join(' '); }
/** 实战中逐帧计时，返回超过 60 毫秒的帧及其所在环节 */
export async function hitches(watch, level, secs = 6) { const bad = [], n0 = info(); const po = new PerformanceObserver(l => { for (const e of l.getEntries()) bad.push('长任务' + Math.round(e.duration)); }); po.observe({ entryTypes: ['longtask'] }); const r = await watch(level, 'calm', secs); po.disconnect(); return { ...r, bad, geo: [n0.geo, info().geo] }; }
