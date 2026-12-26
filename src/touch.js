// 触控：左半屏按下处出现摇杆，右半屏按下处出现射击键，松手即消失
import { G, angDiff } from './state.js';
import { los } from './world.js';
import { inView } from './gfx.js';

const $ = id => document.getElementById(id), R = 52; // 摇杆半径
export const touch = { on: false, mx: 0, mz: 0, a: null, fire: false, tap: 0, use: false };
let held = [], target = null, face = Math.PI;

/** 输入设备变化时切换界面；鼠标与触屏可随时混用 */
export function setTouch(v) { if (touch.on === v) return; touch.on = v; document.body.classList.toggle('touch', v); G.input.fire = false; if (!v) release(); }
export const release = () => held.forEach(f => f());

/** 浮动控件：f(x, y, 推动像素)，松手时 f(null) */
function floating(id, f) {
  const el = $(id), v = el.firstElementChild, k = v.firstElementChild; let pid = null, ox = 0, oy = 0;
  const put = () => v.style.transform = `translate(${ox}px,${oy}px)`;
  const up = e => { if (e && e.pointerId !== pid) return; pid = null; v.classList.remove('on'); f(null); };
  el.addEventListener('pointerdown', e => { if (pid !== null) return; pid = e.pointerId; ox = e.clientX; oy = e.clientY; put(); k.style.transform = ''; v.classList.add('on'); f(0, 0, 0); });
  addEventListener('pointermove', e => {
    if (e.pointerId !== pid) return; let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y);
    if (l > R) { ox += x * (1 - R / l); oy += y * (1 - R / l); x *= R / l; y *= R / l; put(); } // 推过头时底座跟着手指走，反向不用先退回来
    k.style.transform = `translate(${x}px,${y}px)`; f(x, y, l);
  });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, up); // 挂在 window 上：选升级时控件隐藏，松手仍能收到
  held.push(() => up());
}
/** act: { 按钮 id 后缀: 回调 } */
export function initTouch(act) {
  floating('t-move', (x, y, l) => { const on = x !== null && l > 7; const q = Math.min(l, R); touch.mx = on ? x / q : 0; touch.mz = on ? y / q : 0; });
  floating('t-aim', (x, y, l) => { touch.fire = x !== null; if (x === null) { touch.a = target = null; return; } if (!l) touch.tap = performance.now() + 90; /* 轻点也保证打出一发 */ else if (l > 26 || touch.a !== null) touch.a = Math.atan2(x, y); });
  for (const k in act) $('t-' + k).addEventListener('pointerdown', e => { e.preventDefault(); act[k](); });
  $('t-use').addEventListener('pointerdown', () => touch.use = true); held.push(() => { touch.use = false; touch.tap = 0; });
  addEventListener('pointerdown', e => setTouch(e.pointerType !== 'mouse'), true);
  if (matchMedia('(pointer:coarse)').matches) setTouch(true);
  // 禁止双指和双击缩放。iOS 不理会 viewport 的限制，只能拦事件
  for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !e.target.closest?.('#scr')) e.preventDefault(); }, { passive: false });
}
/** 画面内最近的敌人；正在打的目标有黏性，避免来回跳 */
export function nearest(p) {
  let best = null, bd = 15; for (const e of G.enemies) { if (e.dead || e.air || !(e.awake || Math.hypot(e.x - p.x, e.z - p.z) < 10) || !inView(e, 0)) continue; const d = Math.hypot(e.x - p.x, e.z - p.z) * (e === target ? .7 : 1); if (d < bd && los(p.x, p.z, e.x, e.z)) { bd = d; best = e; } }
  return best;
}
/** 换算成与键鼠相同的输入：按住即射击并自动瞄准最近的敌人，按住拖动则改为手动瞄准 */
export function readTouch(i, aim) { // aim：没按射击键也瞄准，放技能用
  const p = G.p; i.mx = touch.mx; i.mz = touch.mz; i.fire = touch.fire || touch.tap > performance.now();
  if (touch.use && (!p.near || p.used)) touch.use = false; i.interact = touch.use; // 点一下就会搜完，走开自动取消
  if (touch.a !== null) { target = null; face = touch.a; let best = .24; for (const e of G.enemies) { if (e.dead || e.air || !e.awake) continue; const d = Math.hypot(e.x - p.x, e.z - p.z), a = Math.atan2(e.x - p.x, e.z - p.z), q = Math.abs(angDiff(a, touch.a)); if (d < 15 && q < best && los(p.x, p.z, e.x, e.z)) { best = q; face = a; } } }
  else if ((i.fire || aim) && (target = nearest(p))) { i.ax = target.x; i.az = target.z; face = Math.atan2(i.ax - p.x, i.az - p.z); return; }
  else if (!i.fire && Math.hypot(i.mx, i.mz) > .1) face = Math.atan2(i.mx, i.mz);
  i.ax = p.x + Math.sin(face) * 8; i.az = p.z + Math.cos(face) * 8;
}
