// 离线转换：从录音里截出单发枪声与换弹声，存成 32 kHz 单声道。用法：node bake-sound.mjs 解压目录（含 x_gun1、x_gun2）。需要 ffmpeg
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const [, , SRC] = process.argv, OUT = path.join(import.meta.dirname, '../assets'), SR = 32000, W = 160;
const files = ['x_gun1', 'x_gun2'].flatMap(d => readdirSync(path.join(SRC, d), { recursive: true }).filter(f => f.endsWith('.wav') && !f.includes('__MACOSX')).map(f => path.join(SRC, d, f)));
const read = (end, iso) => { const f = files.find(f => f.endsWith('/' + end) || f.endsWith('/' + end.replace('.wav', ' WAV.wav'))); if (!f) throw new Error('找不到 ' + end); const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-ac', '1', '-ar', SR, '-f', 'f32le', '-'], { maxBuffer: 1 << 27 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
/** 找出每一发的起点 */
function onsets(x) { const e = []; for (let i = 0; i < x.length; i += W) { let m = 0; for (let k = i; k < Math.min(x.length, i + W); k++) m = Math.max(m, Math.abs(x[k])); e.push(m); } const pk = Math.max(...e), r = []; e.forEach((v, i) => { if (v > .4 * pk && (!r.length || i - r.at(-1) > 12) && (i < 3 || Math.max(...e.slice(i - 3, i)) < v * .7)) r.push(i); }); return r.map(i => { let k = i * W; while (k < x.length && Math.abs(x[k]) < .04 * pk) k++; return Math.max(0, k - 20); }); }
/** shot：0 首发，-1 末发（尾音完整）；len 秒数，末段淡出；rate 变速 */
function cut(name, { shot = 0, len = .4, rate = 1, drive = 1.5, peak = .9, at = null } = {}) {
  const x = read(name), o = at !== null ? at * SR | 0 : onsets(x).at(shot), n = len * SR | 0, y = new Float32Array(n); let m = 1e-6;
  for (let i = 0; i < n; i++) { const t = o + i * rate, j = t | 0; y[i] = ((x[j] || 0) + ((x[j + 1] || 0) - (x[j] || 0)) * (t - j)) * Math.min(1, i / 16) * Math.min(1, (n - i) / (n * .45)) ** 1.5; m = Math.max(m, Math.abs(y[i])); }
  const d = Math.tanh(drive); for (let i = 0; i < n; i++) y[i] = Math.tanh(y[i] / m * drive) / d * peak; return y;
}
const mix = (a, b, at, g) => { const o = new Float32Array(Math.max(a.length, b.length + (at * SR | 0))); o.set(a); b.forEach((v, i) => o[i + (at * SR | 0)] += v * g); return o.map(v => Math.max(-.98, Math.min(.98, v))); };
const three = (cal, o) => [['Single', 0], ['Burst', -1], ['Spray', -1]].map(([k, shot]) => cut(`${cal} ${k} Isolated.wav`, { ...o, shot }));
const pump = cut('Pump Reload Full Fast.wav', { len: .4, at: 0, drive: 1, peak: .8 });
const BANK = {
  pistol: three('9mm', { len: .34 }), smg: three('9mm', { len: .2, rate: 1.12, drive: 1.9 }), rifle: three('556', { len: .42, drive: 1.8 }), heavy: three('762x39', { len: .55, rate: .88, drive: 2 }),
  shotgun: three('20 Gauge', { len: .55, rate: .88, drive: 2.4, peak: .95 }).map(s => mix(s, pump, .36, .4)), sniper: three('762x54r', { len: .95, rate: .8, drive: 2.4, peak: .95 }).slice(0, 2),
  reload: [cut('AR PolyMag Unpack.wav', { len: .3, at: .12, drive: 1, peak: .6 }), cut('AK PolyMag Unpack.wav', { len: .24, at: 0, drive: 1, peak: .6 })],
  reloaded: [cut('AR PolyMag Pack.wav', { len: .45, at: .06, drive: 1, peak: .7 }), cut('9mm Pistol Slide Release.wav', { len: .28, at: 0, drive: 1, peak: .7 })],
  empty: [cut('44 Magnum Decock Hammer.wav', { len: .2, at: .08, drive: 1, peak: .6 })],
};
const json = {}, parts = []; let off = 0;
for (const k in BANK) json[k] = BANK[k].map(y => { const b = Buffer.from(Int16Array.from(y, v => v * 32767).buffer); parts.push(b); const r = [off, y.length]; off += y.length; return r; });
writeFileSync(path.join(OUT, 'guns.bin'), Buffer.concat(parts)); writeFileSync(path.join(OUT, 'guns.json'), JSON.stringify(json)); console.log(Object.entries(json).map(([k, v]) => k + '×' + v.length).join(' '), (off * 2 / 1024 | 0) + ' KB');
// 粗检：峰值、重心、-20 dB 尾长
for (const k in BANK) console.log(k.padEnd(9), BANK[k].map(y => { let m = 0, e = 0, z = 0, t = 0; y.forEach((v, i) => { m = Math.max(m, Math.abs(v)); e += v * v; if (i && v * y[i - 1] < 0) z++; }); y.forEach((v, i) => { if (Math.abs(v) > m * .1) t = i; }); return `峰${m.toFixed(2)} 有效值${Math.sqrt(e / y.length).toFixed(2)} 过零${(z / y.length * SR / 2) | 0}Hz 尾${(t / SR).toFixed(2)}`; }).join(' | '));
