// 真实武器与物品模型：名称 -> { geo, mat, muz 枪口位置, fore 左手托枪处 }。缺失时由 models.js 退回程序化版本
import * as T from 'three';
import { actorMat } from './human.js';
const url = f => new URL('../assets/' + f, import.meta.url).href, img = new T.TextureLoader();
export const gear = {};
export async function loadGear(env) {
  const [j, b] = await Promise.all([fetch(url('gear.json')).then(r => r.json()), fetch(url('gear.bin')).then(r => { if (!r.ok) throw new Error('gear.bin'); return r.arrayBuffer(); })]);
  const nr0 = {}; // 三种法杖共用一张法线图
  await Promise.allSettled(Object.keys(j).map(async k => {
    const [map, nr] = await Promise.all([img.loadAsync(url(`g_${k}.webp`)), nr0[j[k].of || k] ||= img.loadAsync(url(`g_${j[k].of || k}_n.webp`))]), d = j[k].of ? j[j[k].of] : j[k]; let o = d.o + 8; const [nv, ni] = new Uint32Array(b, d.o, 2), take = (A, n) => { const a = new A(b, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; }, g = new T.BufferGeometry(), at = (n, A, c, norm) => g.setAttribute(n, new T.BufferAttribute(take(A, nv * c), c, norm));
    at('position', Float32Array, 3); at('normal', Int8Array, 3, true); at('uv', Uint16Array, 2, true); g.setIndex(new T.BufferAttribute(take(Uint16Array, ni), 1)); const mat = actorMat(map, nr, env); mat.metalness = k.startsWith('i_') ? .05 : .35; gear[k] = { geo: g, mat, muz: d.muz, fore: d.fore };
  }));
}
