// 离线检查音效：无坏值、不削波、频谱重心与时长。node test/sound.mjs
import { SOUNDS, SR, impulse } from '../src/synth.js';
let tot = 0; for (const k in SOUNDS) {
  const t0 = performance.now(), o = SOUNDS[k][1](), ms = performance.now() - t0; tot += ms * SOUNDS[k][0]; let pk = 0, bad = 0, e = 0, dc = 0; for (const v of o) { if (!isFinite(v)) bad++; pk = Math.max(pk, Math.abs(v)); e += v * v; dc += v; }
  let a = 0, t60 = 0; for (let i = 0; i < o.length; i++) { a += o[i] * o[i]; if (!t60 && a > e * .9) t60 = i / SR; }
  // 频谱重心与谱平坦度（越高越像真实噪声声源，越低越像纯音）
  const N = 1024, P = new Float64Array(N / 2); for (let s = 0; s + N < Math.min(o.length, SR * .3); s += N) for (let f = 2; f < N / 2; f += 3) { let r = 0, i = 0; for (let n = 0; n < N; n++) { const w = .5 - .5 * Math.cos(6.283 * n / N); r += o[s + n] * w * Math.cos(6.283 * f * n / N); i += o[s + n] * w * Math.sin(6.283 * f * n / N); } P[f] += r * r + i * i; }
  let sp = 0, sf = 0, lg = 0, c = 0; for (let f = 2; f < N / 2; f += 3) { sp += P[f]; sf += P[f] * f * SR / N; lg += Math.log(P[f] + 1e-12); c++; }
  console.log(k.padEnd(9), bad || pk > 1 ? '坏' : 'ok', '峰', pk.toFixed(2), '直流', (dc / o.length).toFixed(3), '重心', Math.round(sf / sp), 'Hz 平坦', (Math.exp(lg / c) / (sp / c)).toFixed(3), '九成能量', t60.toFixed(2), 's 长', (o.length / SR).toFixed(2), ms.toFixed(0) + 'ms');
}
console.log('全部合成耗时', Math.round(tot), 'ms，混响峰值', Math.max(...impulse()[0]).toFixed(2));
