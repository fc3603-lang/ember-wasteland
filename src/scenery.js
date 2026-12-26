// 环境材质与散布物：砖墙、地面细节、荒草、藤叶、断砖、碎石
import * as T from 'three';
import { G, rand, pick, chance } from './state.js';
import { cutout, ghosts, pools, timeU, windU, rainU } from './gfx.js';
import { merge, tuftGeo } from './grass.js';
import { wetU, fbm } from './sculpt.js';
import { tex, propParts } from './assets.js';
import { rockGeo } from './models.js';

/* ---------- 可平铺细节贴图：RG 法线，B 明暗。真实材质没载入时使用 ---------- */
const S = 512, sm = t => t * t * (3 - 2 * t), h2 = (x, y) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const pn = (u, v, p, o = 0) => { const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y), a = sm(x - i), b = sm(y - j), h = (q, w) => h2((q % p + p) % p + o * 131, (w % p + p) % p + o * 57); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
const pf = (u, v, p, n, o) => { let s = 0, a = .5; for (let i = 0; i < n; i++) { s += a * pn(u, v, p << i, o + i); a *= .5; } return s / (1 - a * 2); };
function tile(f, k) { // f(u, v) -> [高度, 明暗]
  const H = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const [h, a] = f(i / S, j / S); H[j * S + i] = h; d[(j * S + i) * 4 + 3] = Math.max(0, Math.min(255, a * 255)); }
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const h = (a, b) => H[(b + S) % S * S + (a + S) % S], x = (h(i - 1, j) - h(i + 1, j)) * k, y = (h(i, j - 1) - h(i, j + 1)) * k, l = Math.hypot(x, y, 1); d.set([(x / l * .5 + .5) * 255, (y / l * .5 + .5) * 255, d[(j * S + i) * 4 + 3]], (j * S + i) * 4); }
  const t = new T.DataTexture(d, S, S); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const dirt = tile((u, v) => { const f = pf(u, v, 15, 4, 1), g = pn(u, v, 110, 9), st = Math.max(0, pn(u, v, 46, 12) - .7) * 2.2; return [f * 1.1 + g * .16 + st, .5 + (f - .5) * 1.5 + (g - .5) * .3 + st * .35]; }, 3.2);
const brick = tile((u, v) => { const r = Math.floor(v * 16), x = u * 5 + (r % 2) * .5, i = Math.floor(x) % 5, a = (x % 1), b = v * 16 % 1, e = Math.min(Math.min(a, 1 - a) * .32, Math.min(b, 1 - b) * .1), m = Math.min(1, Math.max(0, (e - .005) / .008)), t = h2(i + 3, r + 7), n = pf(u, v, 24, 3, 4); return [m * (.75 + t * .25) + n * .35, m ? .3 + t * .3 + n * .25 : .62 + n * .2]; }, 1.6);

/* ---------- 材质 ---------- */
const BLACK = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLACK.needsUpdate = true;
// uDet 大尺度变化，uGnd 泥地，uHard 路面、地砖与墙面灰泥，uBrick 砖
const wallU = { uDet: { value: dirt }, uGnd: { value: dirt }, uHard: { value: dirt }, uBrick: { value: brick }, uPl: { value: new T.Color() }, uPk: { value: 0 }, uWet: wetU };
const WALLN = `#include <project_vertex>
  vWN = normal;
  #ifdef USE_INSTANCING
    vWN = mat3(instanceMatrix) * vWN;
  #endif`;
const wallMat = mode => cutout(new T.MeshStandardMaterial({ roughness: .93 }), mode, s => {
  Object.assign(s.uniforms, wallU);
  s.vertexShader = 'varying vec3 vWN;\n' + s.vertexShader.replace('#include <project_vertex>', WALLN);
  s.fragmentShader = 'varying vec3 vWN; uniform sampler2D uDet, uHard, uBrick; uniform vec3 uPl; uniform float uPk, uWet;\n' + s.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 wn = normalize(vWN), an = abs(wn); vec3 tU = an.x > max(an.y, an.z) ? vec3(0., 0., 1.) : vec3(1., 0., 0.), tV = an.y > max(an.x, an.z) ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
      vec2 wuv = vec2(dot(vWP, tU), dot(vWP, tV)); vec4 br = texture2D(uBrick, wuv / 1.9), dt = texture2D(uHard, wuv * .45), lo = texture2D(uDet, wuv * vec2(.05, .07) + vWP.yy * .02 + .3);
      float pl = smoothstep(-.04, .05, uPk - lo.b + (dt.b - .5) * .12); vec4 tx = mix(br, dt, pl);
      diffuseColor.rgb = mix(diffuseColor.rgb * (.4 + br.b * 1.55), uPl * (.5 + dt.b * .95), pl);
      diffuseColor.rgb *= mix(.42, 1., smoothstep(0., 1.1, vWP.y + (dt.b - .5) * .8)) * (.7 + lo.b * .6);`)
    .replace('#include <normal_fragment_maps>', 'vec2 nt = (tx.rg * 2. - 1.) * mix(1., .7, pl); normal = normalize((viewMatrix * vec4(normalize(wn + tU * nt.x + tV * nt.y), 0.)).xyz);')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = .95 - uWet * .3 * dt.b;');
});
const wallSolid = wallMat('solid'), wallGhost = wallMat('ghost'), wallSmall = wallMat('small');
function groundMat(map, mask) {
  const m = new T.MeshStandardMaterial({ map }); m.customProgramCacheKey = () => 'ground'; m.onBeforeCompile = s => {
    for (const k of ['uDet', 'uGnd', 'uHard']) s.uniforms[k] = wallU[k]; s.uniforms.uWet = wetU; s.uniforms.uRain = rainU; s.uniforms.uT = timeU; s.uniforms.uMask = { value: mask || BLACK };
    s.vertexShader = 'varying vec3 vGP;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvGP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = `varying vec3 vGP; uniform sampler2D uDet, uGnd, uHard, uMask; uniform float uWet, uRain, uT;
      vec2 ripple(vec2 p) { vec2 c = floor(p), f = fract(p) - .5; float h = fract(sin(dot(c, vec2(12.98, 78.23))) * 43758.5), t = uT * 1.3 + h, a = fract(t), k = fract(h * 91.7 + floor(t) * .37); f -= (vec2(k, fract(k * 7.3)) - .5) * .5; float d = length(f), r = a * .42; return f / max(d, .01) * sin((d - r) * 45.) * smoothstep(.09, 0., abs(d - r)) * (1. - a); }
` + s.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 gr = mat2(.8, .6, -.6, .8) * vGP.xz; vec4 d2 = texture2D(uDet, vGP.zx * .071 + .37), d3 = texture2D(uDet, vGP.xz * .017 + .1);
        float hk = smoothstep(.3, .7, texture2D(uMask, vMapUv).r + (d2.b - .5) * .5), vr = smoothstep(.44, .56, texture2D(uDet, vGP.xz * .045).b); // 两个方向的泥地按大块噪声交替，看不出重复
        vec4 d1 = mix(mix(texture2D(uGnd, vGP.xz * .36), texture2D(uGnd, gr * .31 + .5), vr), texture2D(uHard, vGP.xz * .33), hk);
        float pud = smoothstep(.57, .66, d3.b * .6 + d2.b * .4) * smoothstep(.15, .7, uWet);
        diffuseColor.rgb *= (.1 + d1.b * 1.45) * (.72 + d2.b * .42) * mix(1. - uWet * .3, .38, pud);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.97 - uWet * .32 * d1.b, .5 - .26 * smoothstep(.45, .95, uWet), pud);')
      .replace('#include <normal_fragment_maps>', 'vec2 nt = ((d1.rg * 2. - 1.) + (d2.rg * 2. - 1.) * .6) * mix(1.5, .1, pud); if (uRain > .02 && pud > .01) nt += (ripple(vGP.xz * 2.9) + ripple(vGP.zx * 3.7 + 7.3)) * pud * uRain * .4; normal = normalize((viewMatrix * vec4(nt.x, 1., nt.y, 0.)).xyz);');
  }; return m;
}
export const ground = (map, size, mask) => { const m = new T.Mesh(new T.PlaneGeometry(size, size).rotateX(-Math.PI / 2), groundMat(map, mask)); m.position.set(size / 2, 0, size / 2); m.receiveShadow = true; m.renderOrder = 1; /* 最后画，被挡住的地面不用计算 */ return m; };

/* ---------- 散布物几何：一丛草、一片藤 ---------- */
const ivyGeo = merge(18, (i, add) => { const x = rand(-.42, .42), y = rand(-.45, .45), r = rand(.05, .1), t = rand(0, 6.3), z = rand(.01, .09), vs = [], n = [rand(-.5, .5), .5, .8]; for (let k = 0; k < 5; k++) { const a = t + k * 1.257, q = r * (k ? 1 : 1.5); vs.push(x + Math.sin(a) * q, y + Math.cos(a) * q, z + Math.sin(a * 2 + t) * .03); } add(vs, n, [0, 1, 2, 0, 2, 3, 0, 3, 4]); });
/** 随风弯腰：一阵阵风成排推过去，叠加细碎的抖动；越高的部分摆得越多。k 为弯曲程度 */
function sway(s, k) {
  s.uniforms.uT = timeU; s.uniforms.uW = windU; s.vertexShader = 'uniform float uT; uniform vec4 uW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    { mat3 im = mat3(instanceMatrix); vec3 ip = instanceMatrix[3].xyz; float g = sin(dot(ip.xz, uW.xy) * .7 - uW.w + sin(ip.x * .5 + ip.z * .3)), f = sin(uT * 7. /* 频率必须是常数：乘上会变的风力，开得越久抖得越快 */ + ip.x * 3.1 + ip.z * 2.3 + position.x * 6. + position.z * 5.), b = position.y * length(im[1]) * (${k}) * uW.z;
      vec2 o = (uW.xy * (.38 + .42 * g + .1 * f) + vec2(-uW.y, uW.x) * f * .12) * b; vec3 q = vec3(o.x, -dot(o, o) * .5, o.y); transformed += vec3(dot(im[0], q) / dot(im[0], im[0]), dot(im[1], q) / dot(im[1], im[1]), dot(im[2], q) / dot(im[2], im[2])); }`);
}
const grassMat = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .8 }); grassMat.customProgramCacheKey = () => 'grass';
grassMat.onBeforeCompile = s => { sway(s, 'position.y * .95'); s.vertexShader = 'varying float vH;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;'); s.fragmentShader = 'varying float vH;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .5 + vH * 1.5;'); };
const ivyMat = cutout(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .6 }), 'small', s => { s.uniforms.uT = timeU; s.uniforms.uW = windU; s.vertexShader = 'uniform float uT; uniform vec4 uW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec3 ip = instanceMatrix[3].xyz; float a = uT * 4.5 + ip.x * 2. + ip.z * 2. + position.x * 9. + position.y * 7.; transformed += vec3(sin(a) * .035, sin(a * 1.3) * .02, .5 + .5 * sin(a * .8 - uW.w)) * vec3(1., 1., .07) * uW.z; }`); });
ivyMat.customProgramCacheKey = () => 'ivy';
const colGeo = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0), brickGeo = new T.BoxGeometry(.28, .095, .14), pebble = rockGeo(1, 3, 0), rockMat = new T.MeshStandardMaterial({ roughness: .95 });

const D = new T.Object3D(), C = new T.Color(), CH = 14; // 分块边长（米），视野外的块整体剔除
const instDepth = new T.MeshDepthMaterial();
/** items: [x, y, z, rx, ry, rz, sx, sy, sz, 颜色] */
function scatter(grp, geo, mat, items, shadow, bin, ghost) {
  if (!ghost) return pool(grp, geo, mat, items, shadow, bin); const b = {}; for (const it of items) (b[(it[0] / CH | 0) + '_' + (it[2] / CH | 0)] ||= []).push(it);
  for (const k in b) { const m = new T.InstancedMesh(geo, mat, b[k].length); b[k].forEach((t, i) => { D.position.set(t[0], t[1], t[2]); D.rotation.set(t[3], t[4], t[5]); D.scale.set(t[6], t[7], t[8]); D.updateMatrix(); m.setMatrixAt(i, D.matrix); m.setColorAt(i, t[9]); }); m.castShadow = shadow; m.receiveShadow = true; m.customDepthMaterial = instDepth; grp.add(m); bin.push(m);
    if (ghost) { const q = new T.InstancedMesh(geo, ghost, 0), xs = b[k].map(t => t[0]), zs = b[k].map(t => t[2]); q.instanceMatrix = m.instanceMatrix; q.instanceColor = m.instanceColor; q.count = m.count; q.renderOrder = 3; q.receiveShadow = true; q.userData.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; grp.add(q); bin.push(q); ghosts.push(q); }
  }
}
/** 草、碎石这类小东西：每种只画一次，网格里只装镜头内的分块（gfx 的 fillPools 负责换装）。手机上绘制次数比面数贵得多 */
function pool(grp, geo, mat, items, shadow, bin) {
  if (!items.length) return; const S = CH / 2, key = t => (t[0] / S | 0) * 1000 + (t[2] / S | 0); items.sort((a, b) => key(a) - key(b));
  const m = new T.InstancedMesh(geo, mat, items.length), bins = []; let last;
  items.forEach((t, i) => { D.position.set(t[0], t[1], t[2]); D.rotation.set(t[3], t[4], t[5]); D.scale.set(t[6], t[7], t[8]); D.updateMatrix(); m.setMatrixAt(i, D.matrix); m.setColorAt(i, t[9]); if (key(t) !== last) { last = key(t); bins.push({ i, n: 0, box: new T.Box3() }); } const b = bins.at(-1); b.n++; b.box.expandByPoint(D.position); });
  for (const b of bins) b.box.expandByScalar(shadow ? 3 : 1); // 留出物体自身大小；投影子的多留一些
  m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.instanceColor.setUsage(T.DynamicDrawUsage); m.castShadow = shadow; m.receiveShadow = true; m.customDepthMaterial = instDepth; m.frustumCulled = false; m.count = 0;
  grp.add(m); bin.push(m); pools.push({ m, bins, mat: m.instanceMatrix.array.slice(), col: m.instanceColor.array.slice(), on: '' });
}
const tint = (c, a, b) => new T.Color(c).multiplyScalar(rand(a, b));
/** 墙体与全部散布物。返回需要释放的对象 */
export function dress(w, grp, WALL, TS) {
  const { N, g, bio } = w, bin = [], d = bio.dress, low = G.opt.quality === 0, at = (i, j) => i < 0 || j < 0 || i >= N || j >= N ? WALL : g[j * N + i], sd = rand(0, 99);
  wallU.uGnd.value = tex[d.tex[0]] || dirt; wallU.uHard.value = tex[d.tex[1]] || dirt; wallU.uBrick.value = tex[d.tex[2]] || brick; wallU.uPl.value.set(d.plaster); wallU.uPk.value = d.pk;
  const cols = [], bricks = [], ivy = [], stones = [], grass = [], shrubs = [[], [], []], h = TS / 2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const t = at(i, j), x = i * TS, z = j * TS;
    if (t === WALL) {
      const edge = i < 2 || j < 2 || i > N - 3 || j > N - 3, open = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => at(i + a, j + b) !== WALL); if (edge && !open.length && (i % 2 || j % 2)) { cols.push([x + h, 0, z + h, 0, 0, 0, TS, 2.7, TS, tint(d.brick, .8, 1)]); continue; }
      for (let q = 0; q < 4; q++) { // 每格四根柱体，高低错落形成残墙轮廓
        const px = x + (q & 1 ? 1.5 : .5) * h, pz = z + (q >> 1 ? 1.5 : .5) * h, n = fbm(px * .28 + sd, 1, pz * .28, 3), H = Math.max(1.45, (edge ? 2.2 : 1.35) + n * 2.1 - (n < .4 ? .35 : 0) + rand(0, .16));
        cols.push([px, 0, pz, 0, 0, 0, h, H, h, tint(d.brick, .85, 1.1)]); for (let k = low ? 1 : 3; k--;) bricks.push([px + rand(-.3, .3), H + rand(.02, .07), pz + rand(-.3, .3), rand(-.12, .12), chance(.7) ? pick([0, 1.57]) + rand(-.1, .1) : rand(0, 3), rand(-.12, .12), 1, 1, 1, tint(d.brick, .8, 1.25)]);
      }
      for (const [a, b] of open) {
        const cxp = x + h, czp = z + h; if (chance(d.ivy * smooth(fbm(cxp * .16 + sd, 3, czp * .16, 2), .42, .6))) for (let k = 0; k < 5; k++) ivy.push([cxp + a * (h + .02) + (b ? rand(-.7, .7) : 0), rand(.3, 2.1), czp + b * (h + .02) + (a ? rand(-.7, .7) : 0), 0, Math.atan2(a, b), rand(-.4, .4), rand(.8, 1.4), rand(.8, 1.4), 1, tint(pick(d.leaf), .7, 1.2)]);
        for (let k = low ? 1 : 3; k--;) if (chance(.55)) { const s = rand(.05, .2), u = rand(-.8, .8), o = h + rand(.05, .5) ** 1.3; (chance(.35) ? bricks : stones).push([cxp + a * o + (b ? u : 0), s * .4, czp + b * o + (a ? u : 0), rand(-.4, .4), rand(0, 6), rand(-.4, .4), s, s, s, tint(d.stone, .7, 1.2)]); }
      }
    } else if (!w.haz[j * N + i]) {
      const ins = w.indoor[j * N + i], nearW = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(i + a, j + b) === WALL), n = fbm(x * .11 + sd, 7, z * .11, 3), k = d.grass * (ins ? .12 : 1) * (low ? .45 : 1) * (smooth(n, .38, .52) * 6 + (nearW ? 1.6 : .25)) * (t ? .5 : 1);
      for (let q = Math.floor(k) + (chance(k % 1) ? 1 : 0); q--;) { const s = rand(.32, .72) * d.tall; grass.push([x + rand(0, TS), 0, z + rand(0, TS), 0, rand(0, 6), 0, rand(.8, 1.3), s, rand(.8, 1.3), tint(pick(d.blade), .65, 1.15)]); }
      if (!t && !ins && chance(d.grass * .035)) { const s = rand(2, 3.4); shrubs[Math.random() * 3 | 0].push([x + rand(0, TS), 0, z + rand(0, TS), 0, rand(0, 6), 0, s, s, s, tint('#b9b49a', .7, 1.1)]); }
      if (chance(.3)) { const s = rand(.03, .11); stones.push([x + rand(0, TS), s * .3, z + rand(0, TS), 0, rand(0, 6), 0, s, s, s, tint(d.stone, .7, 1.2)]); }
    }
  }
  for (const b of bricks) if (b[6] < .5) { b[6] = b[7] = b[8] = 1; b[1] = .05; b[9] = tint(d.brick, .7, 1.1); } // 掉在地上的砖用原尺寸
  ghosts.length = pools.length = 0; scatter(grp, colGeo, wallSolid, cols, true, bin, wallGhost); scatter(grp, brickGeo, wallSmall, bricks, G.opt.quality > 1, bin);
  scatter(grp, ivyGeo, ivyMat, ivy, false, bin); scatter(grp, pebble, rockMat, stones, G.opt.quality > 1, bin); scatter(grp, tuftGeo, grassMat, grass, G.opt.quality > 1, bin);
  shrubs.forEach((s, i) => { const p = propParts('shrub_' + i); if (!p) return; const m = p[0].mat; if (!m.userData.sway) { m.userData.sway = true; m.onBeforeCompile = s => sway(s, '.22'); m.customProgramCacheKey = () => 'shrub'; m.needsUpdate = true; } scatter(grp, p[0].geo, p[0].mat, s, false, bin); });
  return () => { for (const m of bin) m.dispose(); };
}
const smooth = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
