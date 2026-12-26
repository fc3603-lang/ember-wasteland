// 后台线程：打开页面就开始合成全部音效，不占用游戏主线程
import { SOUNDS, impulse } from './synth.js';
postMessage(['', impulse()]);
for (let n = 0; n < 5; n++) for (const k in SOUNDS) if (n < SOUNDS[k][0]) { const o = SOUNDS[k][1](); postMessage([k, [o]], [o.buffer]); }
