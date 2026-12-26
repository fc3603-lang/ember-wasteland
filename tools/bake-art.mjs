// 离线转换：把 Poly Haven 原始素材变成游戏直接读取的小文件。用法：node bake-art.mjs 原始素材目录
// 需要 ffmpeg 与 cwebp。产出 assets/*.webp、assets/props.json、assets/props.bin
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { simplify, compact } from './simplify.mjs';
const SRC = process.argv[2], OUT = path.join(import.meta.dirname, '../assets');
const px = (f, n) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', `scale=${n}:${n}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
function webp(name, data, n, q) { const t = path.join(OUT, name + '.tmp.png'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${n}x${n}`, '-i', '-', t], { input: data }); execFileSync('cwebp', ['-quiet', '-q', q, '-sharp_yuv', t, '-o', path.join(OUT, name + '.webp')]); rmSync(t); }

/* 墙地：RG 法线，B 明暗（含环境遮蔽，均值归到 .5，颜色由各区域的色调决定） */
const N = 1024;
for (const k of ['brown_mud_leaves_01', 'mud_cracked_dry_03', 'rubble', 'road_damaged', 'damaged_concrete_floor', 'red_brick_plaster_patch_02', 'broken_brick_wall']) {
  const [d, n, a] = ['Diffuse', 'nor_gl', 'arm'].map(m => px(`${SRC}/tex/${k}/${m}.jpg`, N)), L = new Float32Array(N * N); let s = 0, v = 0;
  for (let i = 0; i < L.length; i++) s += L[i] = (d[i * 3] * .3 + d[i * 3 + 1] * .59 + d[i * 3 + 2] * .11) / 255 * (.4 + .6 * a[i * 3] / 255);
  s /= L.length; for (const x of L) v += (x - s) ** 2; const g = .17 / Math.sqrt(v / L.length), o = Buffer.alloc(N * N * 3);
  for (let i = 0; i < L.length; i++) { o[i * 3] = n[i * 3]; o[i * 3 + 1] = n[i * 3 + 1]; o[i * 3 + 2] = Math.max(0, Math.min(255, (.5 + (L[i] - s) * g) * 255)); }
  webp('t_' + k, o, N, 84);
}

/* 道具：合并节点变换，按游戏内占位缩放。part：[模型, 节点名过滤, 缩放, 位移, 绕 Y 旋转, 绕 Z 旋转] */
const DEF = {
  barrel: [['Barrel_01', /./, [1.43, 1.2, 1.43]]],
  firebarrel: [['barrel_stove', /./, [1.3, 1.1, 1.3]]],
  box: [['wooden_crate_02', /./, [1.85, 1.95, .92]]],
  wreck_0: [['old_tyre', /./, [1.25, 1.25, 1.25], [-.2, .13, .1], .4, 0, 1.57], ['old_tyre', /./, [1.25, 1.25, 1.25], [-.12, .34, .02], 1.9, 0, 1.45], ['trashbag', /./, [1.2, 1.1, 1.2], [.42, 0, -.2], 1]],
  wreck_1: [['propane_tank', /./, [1.3, 1.3, 1.3], [-.3, 0, -.15], .5], ['old_tyre', /./, [1.25, 1.25, 1.25], [.25, .13, .15], 0, 0, 1.57], ['trashbag', /./, [1, .9, 1], [-.1, 0, .45], 2.6]],
  wreck_2: [['barrel_03', /./, [1.2, 1.1, 1.2], [.5, .38, 0], .5, 1.57], ['trashbag', /./, [1.1, 1, 1.1], [-.35, 0, .45], .3]],
  crate: [['old_military_crate', /_(a)$/, [1.47, 2, 1.62], null, 0, 0, 0, /lid|loop|cloth/]], crate_lid: [['old_military_crate', /lid_a$/, [1.47, 2, 1.62], 'hinge']],
  arms: [['wooden_crate_01', /./, [1.55, 1.55, 1.75], null, 0, 0, 0, /lid/]], arms_lid: [['wooden_crate_01', /lid$/, [1.55, 1.55, 1.75], 'hinge']],
  p_ammo: [['ammo_box', /./, [1.4, 1.4, 1.4]]],
  shrub_0: [['shrub_03', /_a$/, [1.7, 1.7, 1.7], 'center']], shrub_1: [['shrub_03', /_b$/, [1.7, 1.7, 1.7], 'center']], shrub_2: [['shrub_03', /_d$/, [1.7, 1.7, 1.7], 'center']],
};
const FACES = { barrel: 1100, firebarrel: 1900, box: 1300, wreck_0: 1500, wreck_1: 1200, wreck_2: 1500, crate: 1700, crate_lid: 700, arms: 1400, arms_lid: 400, p_ammo: 800, shrub_0: 700, shrub_1: 700, shrub_2: 700 }; // 每张贴图对应部分的面数上限
const rot = (v, q) => { const [x, y, z] = v, [a, b, c, w] = q, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx]; };
const cache = {}, load = k => cache[k] ||= (() => { const dir = `${SRC}/models/${k}`, d = JSON.parse(readFileSync(`${dir}/${k}.gltf`)), bin = d.buffers.map(b => readFileSync(`${dir}/${b.uri}`));
  const acc = i => { const a = d.accessors[i], v = d.bufferViews[a.bufferView], C = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], T = { 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] }[a.componentType], st = v.byteStride || C * T[0], o = (v.byteOffset || 0) + (a.byteOffset || 0), r = []; for (let n = 0; n < a.count; n++) for (let c = 0; c < C; c++) r.push(bin[v.buffer][T[1]](o + n * st + c * T[0])); return r; };
  return { nodes: d.nodes.filter(n => n.mesh !== undefined).map(n => ({ name: n.name, t: n.translation || [0, 0, 0], q: n.rotation || [0, 0, 0, 1], s: n.scale || [1, 1, 1], prims: d.meshes[n.mesh].primitives.map(p => ({ p: acc(p.attributes.POSITION), n: acc(p.attributes.NORMAL), u: acc(p.attributes.TEXCOORD_0), i: acc(p.indices) })) })), dif: `${dir}/` + d.images.find(i => /diff/.test(i.uri)).uri }; })();
const chunks = []; let off = 0; const json = {}, put = b => { const o = off; chunks.push(b); off += b.length; const pad = (4 - off % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return o; };
for (const [name, parts] of Object.entries(DEF)) {
  const byTex = {};
  for (const [k, re, sc, at, ry = 0, rz = 0, rx = 0, not] of parts) {
    const m = load(k), g = byTex[k] ||= { p: [], n: [], u: [], i: [] };
    for (const nd of m.nodes) if (re.test(nd.name) && !(not && not.test(nd.name))) for (const q of nd.prims) {
      const base = g.p.length / 3, spin = v => rot(rot(rot(v, [Math.sin(rx / 2), 0, 0, Math.cos(rx / 2)]), [0, 0, Math.sin(rz / 2), Math.cos(rz / 2)]), [0, Math.sin(ry / 2), 0, Math.cos(ry / 2)]);
      const mil = k === 'old_military_crate' ? .5 : 0, T = at === 'hinge' ? (k === 'old_military_crate' ? [nd.t[0] + mil, 0, 0] : [0, 0, 0]) : at === 'center' ? [0, 0, 0] : [nd.t[0] + mil, nd.t[1], nd.t[2]];
      for (let i = 0; i < q.p.length; i += 3) {
        const v = rot([q.p[i] * nd.s[0], q.p[i + 1] * nd.s[1], q.p[i + 2] * nd.s[2]], nd.q).map((x, a) => (x + T[a]) * sc[a]), w = spin(v), o = Array.isArray(at) ? at : [0, 0, 0];
        g.p.push(w[0] + o[0], w[1] + o[1], w[2] + o[2]); const e = rot([q.n[i], q.n[i + 1], q.n[i + 2]], nd.q).map((x, a) => x / sc[a]), l = Math.hypot(...e) || 1; g.n.push(...spin(e.map(x => x / l)));
      }
      g.u.push(...q.u); for (const x of q.i) g.i.push(x + base);
    }
  }
  json[name] = Object.entries(byTex).map(([tex, g]) => { // 铰链类：把后下沿移到原点
    const mm = a => { let lo = 1e9, hi = -1e9; for (let i = a; i < g.p.length; i += 3) { lo = Math.min(lo, g.p[i]); hi = Math.max(hi, g.p[i]); } return [lo, hi]; };
    if (parts[0][3] === 'hinge') { const [x, y, z] = [mm(0), mm(1), mm(2)]; for (let i = 0; i < g.p.length; i += 3) { g.p[i] -= (x[0] + x[1]) / 2; g.p[i + 1] -= y[0]; g.p[i + 2] -= z[0]; } }
    const A = [[g.p, 3], [g.n, 3], [g.u, 2]], was = g.i.length / 3; g.i = compact(simplify(g.p, g.i, FACES[name]), A); [g.p, g.n, g.u] = A.map(a => a[0]);
    if (g.p.length / 3 > 65535) throw new Error(name + ' 顶点过多');
    console.log(name, tex, was + '→' + g.i.length / 3 + ' 面', '范围', [0, 1, 2].map(a => mm(a).map(v => +v.toFixed(2)).join('~')).join('  '));
    return { tex, nv: g.p.length / 3, ni: g.i.length, p: put(Buffer.from(new Float32Array(g.p).buffer)), n: put(Buffer.from(Int8Array.from(g.n, v => Math.round(v * 127)).buffer)), u: put(Buffer.from(new Float32Array(g.u).buffer)), i: put(Buffer.from(Uint16Array.from(g.i).buffer)) };
  });
}
writeFileSync(path.join(OUT, 'props.bin'), Buffer.concat(chunks)); writeFileSync(path.join(OUT, 'props.json'), JSON.stringify(json));
for (const k in cache) webp('p_' + k, px(cache[k].dif, 512), 512, 82);
