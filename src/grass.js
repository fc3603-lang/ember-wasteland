// 草丛与藤叶的网格拼合
import * as T from 'three';
import { rand } from './state.js';
export const merge = (n, f) => { const p = [], q = [], ix = []; for (let i = 0; i < n; i++) f(i, (vs, nr, id) => { const o = p.length / 3; p.push(...vs); for (let k = 0; k < vs.length / 3; k++) q.push(...nr); ix.push(...id.map(v => v + o)); }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(q, 3)); g.setIndex(ix); return g; };
/** 一丛草，每片叶 9 个索引；可只画前几片 */
export const tuftGeo = merge(16, (i, add) => { const a = rand(0, 6.3), r = rand(0, .34), x = Math.sin(a) * r, z = Math.cos(a) * r, h = rand(.45, 1) * (1 - r), b = rand(0, 6.3), w = .023, dx = Math.cos(b) * w, dz = Math.sin(b) * w, lx = rand(-.3, .3) * h, lz = rand(-.3, .3) * h; add([x - dx, 0, z - dz, x + dx, 0, z + dz, x - dx * .7 + lx * .35, h * .55, z - dz * .7 + lz * .35, x + dx * .7 + lx * .35, h * .55, z + dz * .7 + lz * .35, x + lx, h, z + lz], [lx, 1, .3 + lz], [0, 1, 2, 1, 3, 2, 2, 3, 4]); });
