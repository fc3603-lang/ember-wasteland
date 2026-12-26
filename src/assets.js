// 外部素材：真实材质与道具模型。启动时一次载入；缺哪个就退回程序化版本
import * as T from 'three';
import { G } from './state.js';
import { texMat, wetU, rimU } from './sculpt.js';
import { poseOf } from './bodies.js';
import { people, loadMotion, readActor, actorMat } from './human.js';
import { loadGear } from './gear.js';
import { loadBeasts } from './beast.js';
const url = f => new URL('../assets/' + f, import.meta.url).href, img = new T.TextureLoader();
const load = f => img.loadAsync(url(f)).catch(() => { console.warn('素材缺失，使用内置版本', f); throw new Error(f); });
const TEX = ['brown_mud_leaves_01', 'mud_cracked_dry_03', 'rubble', 'road_damaged', 'damaged_concrete_floor', 'red_brick_plaster_patch_02', 'broken_brick_wall'];
export const tex = {}; // 名称 -> 贴图（RG 法线，B 明暗）
const props = {}; // 名称 -> [{ geo, mat }]
const setup = t => { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t; };
async function loadProps() {
  const [j, b] = await Promise.all([fetch(url('props.json')).then(r => r.json()), fetch(url('props.bin')).then(r => { if (!r.ok) throw new Error('props.bin'); return r.arrayBuffer(); })]);
  const mats = {}; await Promise.allSettled([...new Set(Object.values(j).flat().map(p => p.tex))].map(async k => { const t = setup(await load(`p_${k}.webp`)); t.colorSpace = T.SRGBColorSpace; t.flipY = false; t.needsUpdate = true; const metal = /arrel|tank|ammo/.test(k); mats[k] = new T.MeshStandardMaterial({ map: t, color: new T.Color(...(k === 'Barrel_01' ? [.42, .5, .5] : k === 'shrub_03' ? [.6, .6, .5] : [.55, .55, .55])), roughness: metal ? .6 : .88, metalness: metal ? .25 : 0, side: k === 'shrub_03' ? T.DoubleSide : T.FrontSide }); }));
  for (const k in j) if (j[k].every(p => mats[p.tex])) props[k] = j[k].map(p => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(b, p.p, p.nv * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(b, p.n, p.nv * 3), 3, true)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(b, p.u, p.nv * 2), 2)); g.setIndex(new T.BufferAttribute(new Uint16Array(b, p.i, p.ni), 1)); return { geo: g, mat: mats[p.tex] }; });
}
/** 外部模型：名称 -> { geo, mat, hold, bones }。角色的骨骼与内置角色相同，动作代码通用；静态模型没有 hold、bones */
export const actors = {};
const RIM = [.4, .24, .16];
async function loadActors() {
  const [j, b] = await Promise.all([fetch(url('models.json')).then(r => r.json()), fetch(url('models.bin')).then(r => { if (!r.ok) throw new Error('models.bin'); return r.arrayBuffer(); })]), at = (g, k, A, o, n, c, norm) => g.setAttribute(k, new T.BufferAttribute(new A(b, o, n * c), c, norm));
  await Promise.allSettled(Object.entries(j).map(async ([k, d]) => { const t = await load(`m_${k}.webp`); t.colorSpace = T.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; const g = new T.BufferGeometry();
    at(g, 'position', Float32Array, d.p, d.nv, 3); at(g, 'normal', Int8Array, d.n, d.nv, 3, true); at(g, 'uv', Uint16Array, d.u, d.nv, 2, true); if (d.s) { at(g, 'skinIndex', Uint8Array, d.s, d.nv, 4); at(g, 'skinWeight', Uint8Array, d.w, d.nv, 4, true); } g.setIndex(new T.BufferAttribute(new Uint16Array(b, d.i, d.ni), 1)); g.computeBoundingSphere(); if (k === 'car') return CARS.forEach((c, i) => { const m = texMat(t, [0, 0, 0], .72); m.color.setRGB(...c); props['car_' + i] = [{ geo: g, mat: m }]; }); actors[k] = { geo: g, mat: texMat(t, RIM), ...(d.bones ? { hold: d.hold, bones: d.bones } : d.s && poseOf(k)) }; }));
}
const LOOK = { rim: '.3, .35, .42', uWet: wetU, uRim: rimU }, FOLKS = { swat: 1.7, specops: 1.4, hooded: 1.6, fassassin: 1.7, supersoldier: 1.5, sader: 1.4, soldier: 1.15, walker: 1, hazmat: 1, butcher: 1, bloated: 1 }, BRIGHT = { hound: 1.1, swarm: 1.5, mother: 1.15, omega: 1.3, crawler: 1.4 }; // 数字是提亮倍数：深色衣服在俯视镜头下要和地面分得开
async function loadPeople() {
  const got = {}; await Promise.all([loadMotion(), Promise.allSettled(Object.keys(FOLKS).map(async k => { const [b, map, nr] = await Promise.all([fetch(url(`actor_${k}.bin`)).then(r => { if (!r.ok) throw new Error(k); return r.arrayBuffer(); }), load(`a_${k}.webp`), load(`a_${k}_n.webp`)]); got[k] = { ...readActor(b), mat: actorMat(map, nr, LOOK) }; got[k].mat.color.setScalar(FOLKS[k]); }))]); Object.assign(people, got); // 动作数据到齐才启用
}
const tints = {};
/** 同一个人物换一种颜色，贴图共用 */
export const tinted = (k, c) => tints[k + c] ||= (() => { const m = people[k].mat, t = actorMat(m.map, m.normalMap, LOOK); t.color.setRGB(...c); return t; })();
/** 全部就绪或失败后完成；最多等 ms 毫秒，之后到的素材从下一次生成时起生效 */
export const loadAssets = ms => { const all = Promise.allSettled([...TEX.map(async k => { tex[k] = setup(await load(`t_${k}.webp`)); }), loadPeople(), loadGear({ uWet: wetU, uRim: rimU }), loadBeasts(LOOK, BRIGHT), loadProps(), loadActors()]).then(r => { const e = r.slice(-5).filter(x => x.status === 'rejected'); if (e.length) console.warn('模型缺失，使用内置版本', e.map(x => x.reason.message || x.reason.target?.src.split('/').pop()).join()); }); return Promise.race([all, new Promise(r => setTimeout(r, ms))]); };
const CARS = [[1, 1, 1], [1.5, .72, .5], [1.35, 1.05, .7], [.8, .72, .68]];
/** 流畅画质用面数更少的内置模型；轿车是外部模型面数更少，总是用它 */
export const propParts = k => G.opt.quality || k.startsWith('car_') ? props[k] : null;
/** 真实模型道具；没有则返回 null */
export function realProp(k) {
  const p = propParts(k); if (!p) return null; const g = new T.Group(); for (const { geo, mat } of p) { const m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); } return g;
}
