// 非人形怪物：蒙皮网格加离线算好的逐帧矩阵。这里只做取样、混合和按速度定步频，几乎不占脚本时间
import * as T from 'three';
import { actorMat } from './human.js';
const url = f => new URL('../assets/' + f, import.meta.url).href, img = new T.TextureLoader(), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const beasts = {};
export async function loadBeasts(env, bright) {
  const j = await fetch(url('beasts.json')).then(r => { if (!r.ok) throw new Error('beasts.json'); return r.json(); });
  const got = await Promise.allSettled(Object.keys(j).map(async k => {
    const [b, map, nr] = await Promise.all([fetch(url(`beast_${k}.bin`)).then(r => { if (!r.ok) throw new Error(k); return r.arrayBuffer(); }), img.loadAsync(url(`a_${k}.webp`)), img.loadAsync(url(`a_${k}_n.webp`))]);
    let o = 8; const [nv, ni] = new Uint32Array(b, 0, 2), take = (A, n) => { const a = new A(b, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; }, g = new T.BufferGeometry(), at = (n, A, c, norm) => g.setAttribute(n, new T.BufferAttribute(take(A, nv * c), c, norm));
    at('position', Float32Array, 3); at('normal', Int8Array, 3, true); at('uv', Uint16Array, 2, true); at('skinIndex', Uint8Array, 4); at('skinWeight', Uint8Array, 4, true); g.setIndex(new T.BufferAttribute(take(Uint16Array, ni), 1)); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.45;
    const mat = actorMat(map, nr, env); mat.color.setScalar(bright[k] || 1); beasts[k] = { geo: g, mat, nb: j[k].nb, clips: j[k].clips, d: new Int16Array(b, o) };
  })); const bad = got.find(r => r.status === 'rejected'); if (bad) throw bad.reason;
}
/** 创建一只：play(动作, 时长, 起点比例) 播一次；step(dt) 按 rig.mv 走动 */
export function beast(man, rig) {
  const { geo, mat, nb, clips, d } = man, S = nb * 12, mats = new Float32Array(nb * 16), A = new Float32Array(S), mesh = new T.SkinnedMesh(geo, mat); for (let i = 0; i < nb; i++) mats[i * 16 + 15] = 1;
  mesh.skeleton = { boneMatrices: mats, boneTexture: {}, bones: [], update() {}, dispose() {} }; mesh.bindMatrix = mats; mesh.updateMatrixWorld = T.Mesh.prototype.updateMatrixWorld; mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = geo.boundingSphere;
  let time = rig.seed, ph = rig.seed % 1, amt = 0, act = null;
  /** 把动作 c 在进度 f（0–1）处的矩阵以权重 w 混进 A */
  const mix = (c, f, w) => { if (w <= 0) return; const x = c.loop ? (f % 1 + 1) % 1 * c.n : clamp(f, 0, 1) * (c.n - 1), i = Math.min(x | 0, c.n - 1), j = c.loop ? (i + 1) % c.n : Math.min(i + 1, c.n - 1), k = x - i, a = (c.o + i) * S, b = (c.o + j) * S; for (let e = 0; e < S; e++) { const v = (d[a + e] + (d[b + e] - d[a + e]) * k) / 4096; A[e] = w >= 1 ? v : A[e] + (v - A[e]) * w; } };
  const play = (k, dur, from = 0, keep = false) => { if (act?.keep) return; act = { c: clips[k], dur, from, keep, t: 0 }; };
  const step = dt => {
    time += dt; const mv = rig.mv / (rig.root.scale.x || 1), w = clips.run ? clamp((mv - 2) / 2.5, 0, 1) : 0, L = clips.walk.L + ((clips.run?.L || 0) - clips.walk.L) * w; amt += (clamp(mv * 2, 0, 1) - amt) * Math.min(1, 10 * dt); ph += dt * Math.min(mv / L, 6.5) * (rig.back ? -1 : 1);
    mix(clips.idle, time / clips.idle.dur, 1); mix(clips.walk, ph, amt); if (w) mix(clips.run, ph, w);
    if (act) { act.t += dt; mix(act.c, act.from + act.t / act.dur * (1 - act.from), Math.min(1, act.t / .1) * (act.keep ? 1 : clamp((act.dur - act.t) / .18, 0, 1))); if (!act.keep && act.t >= act.dur) act = null; }
    for (let i = 0; i < nb; i++) for (let q = 0; q < 4; q++) for (let r = 0; r < 3; r++) mats[i * 16 + q * 4 + r] = A[i * 12 + q * 3 + r];
  };
  return { mesh, step, play, mats, busy: () => !!act };
}
