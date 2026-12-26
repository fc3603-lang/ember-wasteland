// 声音合成：直接计算采样，不依赖 WebAudio。每种声音由瞬态、噪声主体、低频冲击、机械细节几层叠成
export const SR = 32000;
const { sin, exp, tanh, PI, random, max, min, floor } = Math, W = 2 * PI / SR, rnd = (a, b) => a + random() * (b - a), nz = () => random() * 2 - 1;
/** 状态变量滤波器（零延迟结构，任何频率都稳定）：低通、带通、高通 */
function svf() { let a = 0, b = 0, lf = -1, g = 0; return (x, f, q = .7, m = 'l') => { if (Math.abs(f - lf) > f * .004) { lf = f; g = Math.tan(PI * min(f, SR * .45) / SR); } const k = 1 / q, v = (a + g * (x - b)) / (1 + g * (g + k)), l = b + g * v; a = 2 * v - a; b = 2 * l - b; return m === 'l' ? l : m === 'b' ? v * k : x - k * v - l; }; }
const buf = (d, f) => { const o = new Float32Array(floor(d * SR)); for (let i = 0; i < o.length; i++) o[i] = f(i / SR, i); return o; };
/** 归一化、饱和，收尾淡出 */
function fin(o, drive = 1, peak = .9) { let m = 1e-6; for (const v of o) m = max(m, Math.abs(v)); const n = o.length, e = min(n, SR * .02); let p = 1e-6; for (let i = 0; i < n; i++) { o[i] = tanh(o[i] / m * drive); if (i > n - e) o[i] *= (n - i) / e; p = max(p, Math.abs(o[i])); } for (let i = 0; i < n; i++) o[i] *= peak / p; return o; }
/** 各层先归一再按比例相加，比例就是听感上的峰值比 */
const mix = (...ls) => { const o = new Float32Array(max(...ls.map(([b, , at = 0]) => b.length + floor(at * SR)))); for (const [b, g, at = 0] of ls) { const k = floor(at * SR); let m = 1e-6; for (const v of b) m = max(m, Math.abs(v)); for (let i = 0; i < b.length; i++) o[i + k] += b[i] / m * g; } return o; };
const sweep = (d, f0, f1, tau, dec) => { let p = 0; return buf(d, t => { p += W * (f1 + (f0 - f1) * exp(-t / tau)); return sin(p) * exp(-t / dec) * min(1, t * 900); }); };
const hiss = (d, f0, f1, tau, dec, { m = 'l', q = .7, att = 0 } = {}) => { const F = svf(); return buf(d, t => F(nz(), f1 + (f0 - f1) * exp(-t / tau), q, m) * exp(-t / dec) * (att ? min(1, t / att) : 1)); };
/** 金属：几个不成整数倍的衰减振动 */
const metal = (f, dec, rs = [1, 2.76, 5.4, 8.9]) => { const ph = rs.map(() => rnd(0, 6)); return buf(dec * 3.6, t => rs.reduce((s, r, i) => s + sin(W * SR * t * f * r + ph[i]) * exp(-t / dec * (1 + i * .8)) / (1 + i * .5), 0)); };
const click = (f, dec = .006) => hiss(.05, f, f * .8, .02, dec, { m: 'b', q: 2.5 });
/** 发声器官：不规则脉冲经过共振峰，用于低吼和闷哼 */
function growl(d, f0, f1, forms, { rough = .35, breath = .3, att = .05, dec = 1 } = {}) {
  const Fs = forms.map(() => svf()); let p = 0, j = 1; return buf(d, t => { const k = t / d; p += (f0 + (f1 - f0) * k) * j / SR; if (p >= 1) { p -= 1; j = 1 + nz() * rough; } const g = (1 - p) ** 3 * 2 - .5 + nz() * breath, e = min(1, t / att) * (1 - k) ** dec; return forms.reduce((s, [f, a, q], i) => s + Fs[i](g, f * (1 + .15 * sin(t * 9 + i)), q, 'b') * a, 0) * e; });
}
const gun = ({ d = .5, crack = 1, body = 1, f = 5200, bd = .07, thump = 1, tf = 150, td = .07, tail = .25, tl = .16, mech = .12, drive = 2.6 }) => { const v = rnd(.93, 1.08); return fin(mix(
  [hiss(.05, 7000, 4000, .01, .005, { m: 'h' }), 1.0 * crack], [hiss(d, f * v, 520, .05, bd), 1.35 * body], [hiss(d, 1500 * v, 700, .05, bd * .9, { m: 'b', q: 1.1 }), .8 * body], [sweep(d, tf * v * 1.6, tf * .4, .022, td), .7 * thump],
  [hiss(d, 1900 * v, 420, .15, tl, { att: .012 }), 1.3 * tail], [click(2900 * v), mech, .05], [click(1900 * v), mech, .085]), drive); };
const clicks = (ls, body = 0) => fin(mix(...ls.flatMap(([t, f, a]) => [[click(f, .007), a, t], [metal(f * .55, .012), a * .22, t], [sweep(.05, 240, 110, .01, .012), a * body, t]])), 1.3, .7);
const thud = (f, dec, g = 1) => mix([sweep(dec * 5, f * 2, f * .6, .02, dec), g], [hiss(dec * 5, 1500, 260, .03, dec * .7), g * .9]);
/** 湿的撕裂声：随机颗粒 */
const squelch = (d, f) => { const F = svf(); let g = 0, c = f; return buf(d, t => { if (random() < 90 / SR) { g = rnd(.4, 1); c = f * rnd(.6, 1.7); } g *= .9975; return F(nz(), c, 2.2, 'b') * g * exp(-t / d * 3.2); }); };
const crackle = (d, rate, f, dec) => { const F = svf(); let g = 0; return buf(d, t => { if (random() < rate / SR * exp(-t / dec)) g = rnd(.3, 1); g *= .992; return F(nz() * g, f, 1.4, 'b'); }); };
const bell = (f, dec) => mix([metal(f, dec, [1, 2.01, 2.98, 4.2]), .5], [hiss(dec * 2, 2200, 500, .1, dec * .3), .12]);

/** 名称 -> [变体数, 合成函数] */
export const SOUNDS = {
  pistol: [3, () => gun({ d: .38, bd: .045, tf: 165, td: .05, tail: .2, drive: 2.4 })],
  smg: [4, () => gun({ d: .26, f: 5800, bd: .03, tf: 190, td: .035, thump: .75, tail: .14, tl: .1, drive: 2.2 })],
  rifle: [4, () => gun({ d: .42, f: 6200, bd: .05, crack: 1.3, tf: 145, td: .06, tail: .26, tl: .15, drive: 3 })],
  heavy: [3, () => gun({ d: .7, f: 4800, bd: .09, crack: 1.3, tf: 120, td: .12, thump: 1.4, tail: .36, tl: .24, drive: 3.4 })],
  shotgun: [3, () => mix([gun({ d: .8, f: 4200, bd: .12, tf: 105, td: .14, thump: 1.6, tail: .4, tl: .26, mech: 0, drive: 3.8 }), 1], [clicks([[0, 2100, 1], [.1, 2800, 1.1]], .8), .32, .32])],
  sniper: [2, () => gun({ d: 1.3, f: 6800, bd: .13, crack: 1.8, tf: 95, td: .2, thump: 1.7, tail: .5, tl: .46, mech: 0, drive: 4 })],
  eshot: [3, () => fin(mix([hiss(.24, 2100, 280, .03, .04), 2], [sweep(.24, 210, 60, .02, .045), 1]), 1.8, .6)],
  bow: [2, () => { const n = floor(SR / 92), r = Float32Array.from({ length: n }, nz); return fin(mix([buf(.4, (t, i) => { const k = i % n, v = r[k]; r[k] = (r[k] + r[(k + 1) % n]) * .488; return v * exp(-t * 9); }), .8], [hiss(.2, 2600, 700, .05, .05, { m: 'b' }), 1.6]), 1.4, .7); }],
  flame: [3, () => fin(mix([hiss(.24, 900, 500, .1, .16, { att: .03 }), 2], [crackle(.24, 260, 2400, .2), .5]), 1.5, .5)],
  launch: [2, () => fin(mix([sweep(.45, 210, 48, .05, .1), 1.4], [hiss(.45, 1500, 240, .06, .1, { att: .004 }), 2], [click(1600), .7, .12]), 2)],
  zap: [4, () => fin(mix([crackle(.26, 1500, rnd(2600, 4200), .09), 1.6], [growl(.24, 118, 96, [[900, 1, 3], [2600, .6, 4]], { rough: .5, breath: .5, att: .003, dec: 2 }), .7], [sweep(.1, 130, 55, .02, .03), .5]), 2.4, .7)],
  laser: [3, () => { let p = 0, q = 0; const F = svf(); return fin(mix([buf(.3, t => { const f = 190 + 1500 * exp(-t / .03); p += W * f; q += W * f * 1.51; return F(sin(p + sin(q) * 2.6 * exp(-t / .05)) + nz() * .35 * exp(-t / .02), 3600 * exp(-t / .12) + 300, .8) * exp(-t / .07); }), 1], [sweep(.25, 170, 50, .02, .05), .9], [hiss(.08, 6500, 3000, .02, .008, { m: 'h' }), .4]), 2.2, .75); }],
  slash: [4, () => { const F = svf(), H = svf(), v = rnd(.9, 1.15); return fin(mix([buf(.24, t => { const k = min(1, t / .15); return F(nz(), (700 + 4200 * sin(PI * k)) * v, 1.6, 'b') * sin(PI * min(1, t / .2)) ** 2; }), 1.3], [buf(.2, t => H(nz(), 6500, .8, 'h') * exp(-(((t - .06) / .025) ** 2))), .5], [metal(rnd(2600, 3300), .03), .1, .05]), 1.4, .6); }],
  throw: [3, () => { const F = svf(); return fin(mix([buf(.16, t => F(nz(), 1600 + 3600 * t / .16, 2, 'b') * sin(PI * t / .16) ** 2), 1.2], [metal(rnd(3000, 4000), .016), .16]), 1.3, .45); }],
  cast: [4, () => { let p = 0, q = 0; const F = svf(), v = rnd(.92, 1.08); return fin(mix([buf(.34, t => { const f = (300 + 900 * exp(-t / .045)) * v; p += W * f; q += W * f * 2.005; return F(sin(p + sin(q) * 1.4 * exp(-t / .08)) + nz() * .3 * exp(-t / .03), 3000 * exp(-t / .1) + 500, .8) * exp(-t / .09) * min(1, t * 400); }), 1], [sweep(.25, 140, 52, .03, .06), .9], [hiss(.2, 5200, 1800, .05, .04, { m: 'b' }), .5]), 1.7, .6); }],
  frost: [2, () => fin(mix([hiss(.9, 7000, 1500, .2, .22, { m: 'b' }), 1.1], [crackle(.9, 420, rnd(3600, 5200), .22), 1], [sweep(.8, 120, 40, .05, .2), 1.2], [metal(rnd(1500, 1900), .14), .22]), 2, .8)],
  hit: [5, () => fin(mix([thud(rnd(95, 140), .028), .8], [squelch(.13, rnd(900, 1400)), 1], [click(rnd(1500, 2300), .003), .8]), 1.8, .75)],
  crit: [3, () => fin(mix([thud(90, .05), .8], [squelch(.2, 1100), 1], [click(2600, .004), 1.3], [click(1900, .004), 1, .018], [click(3200, .003), .8, .034]), 2.4, .9)],
  chip: [4, () => fin(mix([hiss(.1, 5200, 1600, .02, .012, { m: 'b' }), 1.4], [crackle(.14, 220, rnd(2200, 3600), .05), .8]), 1.3, .3)],
  clang: [4, () => fin(mix([metal(rnd(520, 760), .055), .7], [click(rnd(3000, 4200), .004), 1.4], [thud(140, .02), .5]), 1.5, .5)],
  die: [4, () => fin(mix([growl(.46, rnd(120, 160), 62, [[430, 1, 4], [980, .7, 5], [2300, .3, 5]], { rough: .5, breath: .45, att: .015, dec: 1.4 }), 1], [squelch(.4, 1000), .7], [thud(75, .07), .6, .1]), 1.9, .75)],
  diebot: [3, () => fin(mix([metal(rnd(210, 300), .16), .8], [hiss(.5, 3600, 300, .08, .1), 1.6], [crackle(.6, 180, 3000, .2), 1.2], [sweep(.5, 260, 42, .14, .16), .8]), 2.2, .75)],
  boom: [3, () => fin(mix([sweep(1.5, 135, 30, .07, .34), .9], [hiss(1.5, 5200, 260, .12, .26), 1.3], [hiss(.06, 7000, 3000, .02, .008, { m: 'h' }), .7], [crackle(1.5, 130, 1800, .5), .45], [hiss(1.5, 620, 140, .4, .5, { att: .05 }), .6]), 3.6, .95)],
  hurt: [3, () => fin(mix([thud(85, .06), .6], [growl(.24, rnd(150, 180), 105, [[620, 1, 5], [1150, .7, 6], [2600, .3, 6]], { rough: .12, breath: .25, att: .012, dec: 1.3 }), 1.1, .015]), 1.8, .8)],
  dash: [2, () => { const F = svf(); return fin(buf(.3, t => F(nz(), 500 + 2300 * sin(PI * t / .3), 1.1, 'b') * sin(PI * t / .3) ** 1.5), 1.2, .5); }],
  step: [5, () => fin(mix([thud(rnd(65, 90), .018, .7), 1], [crackle(.12, 420, rnd(1300, 2600), .035), 1]), 1.2, .16)],
  empty: [1, () => clicks([[0, 2600, 1]])], reload: [2, () => clicks([[0, 1900, 1], [.05, 1300, .8], [.16, 2300, .5]], .7)], reloaded: [2, () => clicks([[0, 1500, 1.2], [.09, 2700, 1], [.15, 1900, 1.1]], 1.1)],
  mat: [4, () => fin(mix([hiss(.09, 2600, 900, .03, .02, { m: 'b' }), 1.2], [metal(rnd(900, 1300), .018), .3], [click(rnd(2200, 3200)), .7, .025]), 1.2, .32)],
  item: [1, () => fin(mix([clicks([[0, 1500, 1], [.07, 2300, .9]], .8), .9], [hiss(.25, 1900, 700, .1, .06, { m: 'b', att: .02 }), .7, .03], [bell(294, .28), .3, .08]), 1.3, .6)],
  legend: [1, () => fin(mix([sweep(1.8, 90, 49, .2, .6), 1], [bell(147, .5), .8], [bell(220, .45), .5, .1], [hiss(1.6, 500, 2400, .5, .5, { m: 'b', att: .4 }), .5]), 1.6, .8)],
  open: [2, () => fin(mix([click(1300, .01), 1.4], [growl(.26, 36, 62, [[700, 1, 7], [1700, .7, 8]], { rough: .6, breath: .2, att: .05, dec: .8 }), .45, .04], [thud(95, .05), 1, .24]), 1.4, .6)],
  heal: [1, () => fin(mix([hiss(.2, 3600, 1500, .1, .06, { m: 'b', att: .02 }), 1.2], [hiss(.2, 4200, 1800, .1, .05, { m: 'b', att: .02 }), 1, .17], [growl(.4, 95, 80, [[500, .4, 3], [1500, .5, 2]], { breath: 2, rough: .1, att: .12, dec: 1 }), .5, .35]), 1.2, .5)],
  level: [1, () => fin(mix([hiss(.7, 300, 2600, .3, .4, { m: 'b', att: .5 }), .7], [sweep(1.3, 120, 41, .06, .4), 1.6, .3], [bell(196, .4), .5, .3], [bell(294, .36), .35, .36]), 1.7, .75)],
  ui: [2, () => fin(mix([thud(170, .012, .6), 1], [click(1700, .004), .8]), 1.1, .28)], upg: [1, () => mix([clicks([[0, 1200, 1.2], [.12, 1700, 1], [.24, 2500, 1.2]], 1.2), .8], [fin(bell(220, .35), 1.2, .3), .8, .26])],
  warn: [1, () => fin(mix([growl(.75, 55, 52, [[180, 1, 3], [420, .8, 4], [900, .35, 4]], { rough: .03, breath: .06, att: .08, dec: .7 }), 1], [growl(.75, 82.5, 78, [[260, .8, 3], [640, .5, 4]], { rough: .03, breath: .05, att: .1, dec: .7 }), .6]), 2, .55)],
  roar: [2, () => fin(mix([growl(1.25, 92, 48, [[340, 1.2, 3.5], [820, 1, 4], [1900, .5, 4], [3100, .25, 4]], { rough: .55, breath: .55, att: .1, dec: .9 }), 1], [growl(1.25, 46, 31, [[150, 1, 2], [420, .6, 3]], { rough: .4, breath: .2, att: .12, dec: .9 }), .9]), 3, .9)],
  beep: [1, () => clicks([[0, 3100, 1], [.03, 3100, .5]])], dead: [1, () => fin(mix([sweep(2.6, 110, 33, .3, .9), 1.4], [bell(65, .7), .8], [hiss(2.4, 700, 120, .6, .8, { att: .1 }), 1.2]), 1.6, .85)],
  // 配乐用的打击与环境
  drum: [2, () => fin(mix([sweep(.8, 150, 46, .035, .19), 1.4], [hiss(.4, 1500, 200, .03, .05), 1]), 1.9, .9)], tick: [3, () => fin(hiss(.09, 6000, 4200, .03, .014, { m: 'h' }), 1, .35)], anvil: [2, () => fin(mix([metal(rnd(170, 230), .28), .7], [hiss(.4, 2600, 400, .04, .06), 1.3]), 2, .6)],
  rain: [1, () => { const n = SR * 5, A = svf(), B = svf(), C = svf(); let d = 0; const o = buf(5.5, t => { if (random() < .004) d = rnd(.3, 1); d *= .985; return A(nz(), 5200, .6, 'b') * .34 + B(nz(), 900, .5) * .3 + C(nz() * d, 2600, 2.5, 'b') * .8; }), k = SR / 2; for (let i = 0; i < k; i++) o[i] = o[i] * (i / k) + o[i + n] * (1 - i / k); return o.slice(0, n); }],
  thunder: [2, () => { const A = svf(), B = svf(), c = [0, rnd(.25, .5), rnd(.7, 1.2), rnd(1.5, 2.2)]; return fin(buf(5, t => { let e = 0; for (const [i, s] of c.entries()) if (t > s) e += exp(-(t - s) / (.35 + i * .35)) * min(1, (t - s) * 30) * (1 - i * .15); return A(nz(), 70 + 420 * exp(-t * 1.6), .8) * e * 2 + B(nz(), 2400, .6, 'b') * exp(-t / .09) * .5; }), 1.8, .85); }],
  wind: [1, () => { const n = SR * 6, A = svf(), B = svf(), o = buf(7, t => A(nz(), 260 + 170 * sin(t * 1.047) + 60 * sin(t * 3.14), .9) * (1 + .5 * sin(t * 2.094)) + B(nz(), 900 + 300 * sin(t * 2.094 + 1), 5, 'b') * .1); for (let i = 0; i < SR; i++) o[i] = o[i] * (i / SR) + o[i + n] * (1 - i / SR); return o.slice(0, n).map(v => v * 1.6); }], // 首尾交叉淡化，可无缝循环
};
export function impulse(d = 1.5) { return [0, 1].map(() => { const F = svf(); const o = buf(d, t => F(nz(), 5200 * exp(-t * 2.6) + 300, .6) * exp(-t / d * 5.5) * (t < .012 ? 0 : 1)); for (const [t, g] of [[.017, .7], [.031, .5], [.052, .42], [.083, .3]]) { const k = floor((t + rnd(0, .006)) * SR); o[k] += g; } return o; }); }
