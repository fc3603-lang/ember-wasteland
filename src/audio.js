// 播放层：把 synth.js 算好的声音缓存成音频，加上混响、声像、距离衰减和随机音高
import { G, rand } from './state.js';
import { SR } from './synth.js';
import { wx } from './weather.js';
let ac, born = 0, out, music, wet, rv, next = 0, beat = 0, wind = null, rain = null;
const last = {}, raw = {}, bank = {}, real = {}; // real：已换成真实录音的名称。 raw：合成好的采样；bank：转成的音频缓存
try { new Worker(new URL('./synth.worker.js', import.meta.url), { type: 'module' }).onmessage = ({ data: [k, chs] }) => { if (!real[k]) (raw[k] ||= []).push(chs); if (!k && rv) rv.buffer = irBuf(chs); }; } catch (e) { console.warn('音效合成不可用，静音运行', e); }
/** 真实枪声与换弹录音；载入失败就继续用合成音 */
(async () => {
  const u = f => new URL('../assets/' + f, import.meta.url), [j, b] = await Promise.all([fetch(u('guns.json')).then(r => r.json()), fetch(u('guns.bin')).then(r => { if (!r.ok) throw new Error('guns.bin'); return r.arrayBuffer(); })]);
  for (const k in j) { raw[k] = j[k].map(([o, n]) => [Float32Array.from(new Int16Array(b, o * 2, n), v => v / 32768)]); real[k] = true; delete bank[k]; } raw.egun = raw.rifle; // 敌方枪手
  for (const [k, g] of [['shotgun', 1.55], ['sniper', 1.3], ['heavy', 1.2], ['smg', .72], ['rifle', .85], ['reload', 2], ['reloaded', 2.8]]) SET[k] = [(SET[k]?.[0] ?? .6) * g, ...(SET[k] || [0, .15]).slice(1)]; // 录音与合成音响度对齐
})().catch(e => console.warn('录音缺失，使用合成音', e.message));
const toBuf = chs => { const b = ac.createBuffer(chs.length, chs[0].length, SR); chs.forEach((c, i) => b.copyToChannel(c, i)); return b; };
/** 混响只接受与设备相同的采样率，先插值换算 */
const irBuf = chs => { const R = ac.sampleRate, n = Math.floor(chs[0].length * R / SR), b = ac.createBuffer(chs.length, n, R); chs.forEach((c, k) => { const o = b.getChannelData(k); for (let i = 0; i < n; i++) { const t = i * SR / R, j = t | 0; o[i] = c[j] + ((c[j + 1] || 0) - c[j]) * (t - j); } }); return b; };
/** 随机取一个变体；还没合成好就先不出声 */
const get = k => { if (k === 'egun' && !raw.egun) k = 'eshot'; const r = raw[k], v = bank[k] ||= []; if (!r) return null; const i = Math.random() * r.length | 0; return v[i] ||= toBuf(r[i]); };
/** 离开页面就关掉声音引擎。iPhone 熄屏或切走后 resume 常常无效（状态是 running 却没声音），所以回来后重建，不去恢复旧的 */
export const dropAudio = () => { if (!ac) return; ac.close().catch(() => {}); ac = out = music = wet = rv = wind = rain = null; for (const k in last) delete last[k]; /* 新引擎的时钟从 0 开始 */ };
/** 每次触摸或按键时调用：浏览器只允许在用户操作里开声音 */
export function initAudio() {
  if (ac?.state === 'running') return;
  if (ac) { if (performance.now() - born < 1000) { ac.resume().catch(() => {}); return; } dropAudio(); } // 来电等中断后停住的也重建
  born = performance.now();
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC({ latencyHint: 'interactive' }); const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = .002; comp.release.value = .16; comp.connect(ac.destination);
  out = ac.createGain(); out.connect(comp); music = ac.createGain(); music.connect(comp);
  wet = ac.createGain(); rv = ac.createConvolver(); if (raw['']) rv.buffer = irBuf(raw[''][0]); wet.connect(rv).connect(comp); setVol();
  next = ac.currentTime + .1;
}
export function setVol() { if (ac) { out.gain.value = G.opt.sfx * .8; wet.gain.value = 1; music.gain.value = G.opt.music * .55; } }
function play(k, v = 1, rate = 1, { at = 0, pan = 0, send = .2, dst = out } = {}) {
  const b = get(k); if (!b) return; const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime + at; s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; let n = s.connect(g);
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; n = n.connect(p); } n.connect(dst); if (send) { const w = ac.createGain(); w.gain.value = send * (dst === out ? G.opt.sfx : G.opt.music); n.connect(w).connect(wet); } s.start(t);
}
// [音量, 混响, 音高浮动, 同类最短间隔]
const SET = { pistol: [.6, .3], smg: [.5, .22, .06], rifle: [.6, .3], heavy: [.85, .4], shotgun: [.95, .42], sniper: [1, .6], eshot: [.4, .25], egun: [.15, .3, .08, .05], flame: [.32, .1, .1, .06], hit: [.55, .1, .12, .04], crit: [.8, .18], chip: [.5, .15, .15, .05], clang: [.45, .22, .1, .05], die: [.62, .24, .14, .05], diebot: [.62, .26, .1, .05], boom: [1.1, .5, .1, .07], hurt: [.8, .1], step: [.5, .06, .18], mat: [.6, .06, .12], ui: [.6, 0], legend: [.8, .6], level: [.7, .4], roar: [.9, .5, .08], dead: [.9, .6], warn: [.6, .35], thunder: [1, .5, .15, 1], item: [.7, .2], slash: [.6, .12, .1, .05], throw: [.45, .1, .1], cast: [.5, .3, .08], frost: [.95, .5] };
/** 播放音效。给出坐标时按与玩家的相对位置衰减并偏向左右声道 */
export function sfx(k, x, z) {
  if (!ac || ac.state !== 'running') return; const [v, send = .15, j = .04, gap = .03] = SET[k] || [.6], t = ac.currentTime; if (t - (last[k] || 0) < gap) return; last[k] = t;
  let q = 1, pan = 0; if (x !== undefined && G.p) { const dx = x - G.p.x, d = Math.hypot(dx, z - G.p.z); q = 1 / (1 + d * d * .008); pan = Math.max(-.8, Math.min(.8, dx / 14)); }
  play(k, v * q * rand(.88, 1.05), 1 + rand(-j, j), { pan, send: send * (1.4 - q * .4) });
}
/** 低音脉动与铺底：锯齿波经低通滤波，起音柔和 */
function pad(f, d, v, cut, at, att) {
  const t = ac.currentTime + at, g = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(cut * .5, t); lp.frequency.linearRampToValueAtTime(cut, t + d * .4); lp.frequency.linearRampToValueAtTime(cut * .4, t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + att); g.gain.linearRampToValueAtTime(0, t + d); for (const c of [-9, 0, 8]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = c; o.connect(lp); o.start(t); o.stop(t + d + .05); } lp.connect(g).connect(music); const w = ac.createGain(); w.gain.value = .5 * G.opt.music; g.connect(w).connect(wet);
}
/** 循环播放的环境声，返回音量控制 */
function loop(k) { const g = ac.createGain(), s = ac.createBufferSource(); g.gain.value = 0; s.buffer = get(k); s.loop = true; s.connect(g).connect(ac.destination); s.start(); return g; }
const ROOT = [36.7, 34.6, 41.2, 32.7]; // 低沉小调
export function musicTick() {
  if (!ac || ac.state !== 'running') return;
  if (!wind && raw.wind) wind = loop('wind'); if (!rain && raw.rain) rain = loop('rain');
  const t = ac.currentTime; wind?.gain.setTargetAtTime(G.opt.sfx * (.05 + wx.wind * .09), t, .3); rain?.gain.setTargetAtTime(G.opt.sfx * wx.rain * .3, t, .3); // 随天气起落
  if (!G.opt.music) return; if (next < ac.currentTime) next = ac.currentTime + .05;
  while (next < ac.currentTime + .15) {
    const at = next - ac.currentTime, hot = G.state === 'play' && (G.boss?.awake || G.hold?.on || G.heat > 2), r = ROOT[(beat >> 5) % 4] * [1, 1.06, .94, .89][G.world?.biome || 0], s = beat % 16, M = { at, dst: music };
    if (beat % 32 === 0) { pad(r * 2, 5.2, .2, 260, at, 1.8); pad(r * 3, 5.2, .1, 420, at, 2.4); }
    if (hot) { if (s === 0 || s === 6 || s === 10) play('drum', s ? .6 : .9, s ? 1.12 : 1, { ...M, send: .2 }); if (s % 2 === 0) play('tick', s % 4 ? .5 : .3, rand(.9, 1.1), { ...M, send: .05 }); if (s === 4 || s === 12) play('anvil', .4, rand(.95, 1.05), { ...M, send: .5 }); if ([0, 3, 6, 8, 11, 14].includes(s)) pad(r * (s === 11 ? 1.5 : 1) * 2, .2, .3, 520, at, .01); }
    else { if (s === 0 && Math.random() < .35) play('drum', .3, .7, { ...M, send: .8 }); if (s === 8 && Math.random() < .2) play('anvil', .16, rand(.4, .7), { ...M, send: 1 }); }
    beat++; next += .14;
  }
}
