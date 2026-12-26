// 天气：晴、阴、雨、雷雨、雾、扬尘在一关里自动轮换。只影响画面和声音，不改敌人与数值
import * as T from 'three';
import { G, rand, lerp, chance } from './state.js';
import { scene, lights, mood, cam, view, timeU, windU, cloudU, rainU, airK } from './gfx.js';
import { wetU } from './sculpt.js';
import { sfx } from './audio.js';

/* sun 直射光，hemi 天光，fog 能见距离，cloud 云影深浅，cover 云量（越大越晴），wet 地面积水，leaf 飞叶，mist 薄雾 */
const KIND = {
  clear:   { sun: 1.2, hemi: 1.1, fog: 1, cloud: .55, cover: .3, rain: 0, wind: .65, wet: 0, dust: 0, leaf: .45, mist: 1 },
  cloudy:  { sun: .8, hemi: 1.3, fog: .94, cloud: .5, cover: -.15, rain: 0, wind: 1, wet: 0, dust: 0, leaf: .8, mist: 1.2 },
  rain:    { sun: .68, hemi: 1.5, fog: .9, cloud: .35, cover: 0, rain: .6, wind: .8, wet: .9, dust: 0, leaf: .3, mist: 1.5 },
  thunder: { sun: .5, hemi: 1.4, fog: .84, cloud: .4, cover: -.1, rain: 1, wind: 1.35, wet: 1, dust: 0, leaf: .5, mist: 1.4 },
  fog:     { sun: .65, hemi: 1.4, fog: .8, cloud: .3, cover: 0, rain: 0, wind: .25, wet: .5, dust: 0, leaf: .1, mist: 3 },
  dust:    { sun: .85, hemi: 1.15, fog: .76, cloud: .45, cover: .1, rain: 0, wind: 1.5, wet: 0, dust: 1, leaf: .7, mist: 1.8 },
};
const BIO = [['clear', 'clear', 'cloudy', 'rain', 'thunder', 'fog'], ['rain', 'fog', 'cloudy', 'thunder', 'clear'], ['clear', 'dust', 'cloudy', 'dust'], ['clear', 'rain', 'thunder', 'fog']]; // 与 data.js 的区域顺序一致
const cur = { ...KIND.clear }; let kind = 'clear', left = 0, dir = .6, bolt = 0, nextBolt = 0, wet = 0;
export const wx = cur;

/* ---------- 雨丝、溅起的水花、飞叶、沙尘：同一个网格，全部在显卡里算位置，只多一次绘制 ---------- */
const N = [620, 220, 70, 36], BOX = new T.Vector3(32, 12, 28), pos = [], seed = [], kinds = [], idx = [];
N.forEach((n, k) => { for (let i = 0; i < n; i++) { const o = pos.length / 3, s = [Math.random(), Math.random(), Math.random(), i / n]; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, 0); seed.push(...s); kinds.push(k); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); } });
const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('seed', new T.Float32BufferAttribute(seed, 4)); geo.setAttribute('kind', new T.Float32BufferAttribute(kinds, 1)); geo.setIndex(idx);
const U = { uB: { value: BOX }, uC: { value: new T.Vector3() }, uDrop: { value: new T.Vector3() }, uGo: { value: new T.Vector2() }, uV: { value: new T.Vector3() }, uAmt: { value: new T.Vector4() }, uCol: { value: new T.Color() }, uT: timeU };
const mesh = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide,
  vertexShader: `attribute vec4 seed; attribute float kind; uniform vec3 uB, uC, uDrop, uV, uCol; uniform vec2 uGo; uniform vec4 uAmt; uniform float uT; varying vec2 q; varying vec4 vC; varying float vK;
    vec2 around(vec2 p) { return mod(p - uC.xz + uB.xz * .5, uB.xz) - uB.xz * .5 + uC.xz; }
    void main() { q = position.xy; vK = kind; vec3 p; float amt = kind < 1.5 ? uAmt.x : kind < 2.5 ? uAmt.y : uAmt.z;
      if (seed.w >= amt) { gl_Position = vec4(2., 2., 2., 1.); return; }
      if (kind < .5) { p = vec3(0., mod(seed.y * uB.y + uDrop.y, uB.y), 0.); p.xz = around(seed.xz * uB.xz + uDrop.xz); vec3 v = normalize(uV);
        p += v * q.y * (.22 + seed.w * .16) + normalize(cross(v, p - cameraPosition)) * q.x * .011; vC = vec4(uCol, .34); }
      else if (kind < 1.5) { float c = uT * 2.4 + seed.y, a = fract(c), n = floor(c); vec2 h = fract(sin(vec2(n * 12.9 + seed.x * 311.7, n * 78.2 + seed.z * 183.3)) * 43758.5);
        p = vec3(0., .05, 0.); p.xz = around(h * uB.xz) + q * (.02 + .07 * a); vC = vec4(uCol, .42 * (1. - a)); }
      else if (kind < 2.5) { float s = uT * (2. + seed.x * 3.) + seed.z * 40.; p = vec3(0., .12 + seed.y * 1.9 * (.6 + .4 * sin(s * .5)), 0.); p.xz = around(seed.xz * uB.xz + uGo * (.7 + seed.y * .6)) + vec2(sin(s * .7), cos(s * .9)) * .3;
        vec3 a = vec3(cos(s), sin(s * 1.3) * .6, sin(s)), b = vec3(-sin(s) * .5, cos(s * 1.3), cos(s) * .8); p += (a * q.x * .55 + b * q.y) * (.055 + seed.x * .05); vC = vec4(mix(vec3(.3, .17, .05), vec3(.26, .27, .07), seed.x) * (.35 + uCol * .9), 1.); }
      else { p = vec3(0., .4 + seed.y * 1.4, 0.); p.xz = around(seed.xz * uB.xz + uGo * (1.6 + seed.y)); vec2 d = normalize(uV.xz + 1e-4); p.xz += d * q.x * (3. + seed.x * 2.) + vec2(-d.y, d.x) * q.y * (.5 + seed.y * .7); vC = vec4(uCol, .24); }
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
  fragmentShader: `varying vec2 q; varying vec4 vC; varying float vK;
    void main() { float a, r = length(q);
      if (vK < .5) a = (1. - abs(q.x)) * (1. - q.y * q.y); else if (vK < 1.5) a = smoothstep(.45, .8, r) * smoothstep(1., .85, r);
      else if (vK < 2.5) { if (abs(q.x) > 1. - q.y * q.y) discard; a = 1.; } else a = smoothstep(1., 0., r);
      gl_FragColor = vec4(vC.rgb, vC.a * a); }` }));
mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.matrixAutoUpdate = false; scene.add(mesh);

/** 进入新的一关：立即换上开场天气，不做过渡 */
export function startWeather() { dir = rand(0, 6.28); pick(); Object.assign(cur, KIND[kind]); wet = Math.max(mood.wet, cur.wet); bolt = 0; apply(0); }
/** 固定为某种天气，直到下一关（调试与测试用） */
export function setWeather(k) { kind = k; left = Infinity; Object.assign(cur, KIND[k]); wet = Math.max(mood.wet, cur.wet); nextBolt = 2; }
function pick() {
  const l = G.run.route === 'storm' ? ['dust'] : BIO[G.world.biome], o = l.filter(k => k !== kind); kind = o.length ? o[Math.random() * o.length | 0] : l[0]; left = rand(35, 65); nextBolt = rand(5, 9);
}
export function updateWeather(dt) {
  if ((left -= dt) <= 0) pick(); const to = KIND[kind], k = 1 - Math.exp(-dt / 4); for (const i in to) cur[i] = lerp(cur[i], to[i], k);
  const w = Math.max(mood.wet, cur.wet); wet = lerp(wet, w, 1 - Math.exp(-dt / (w > wet ? 7 : 22))); // 淋湿快，晾干慢
  if (kind === 'thunder' && cur.rain > .7 && (nextBolt -= dt) <= 0) { nextBolt = rand(9, 18); bolt = 1; const near = chance(.4); setTimeout(() => sfx('thunder'), near ? 250 : rand(700, 1700)); }
  bolt = Math.max(0, bolt - dt * 2.6); apply(dt);
}
function apply(dt) {
  const t = timeU.value, wind = cur.wind * (.8 + .2 * Math.sin(t * .37) + .15 * Math.sin(t * .91)), a = dir + Math.sin(t * .05) * .4, x = Math.sin(a), z = Math.cos(a);
  const f = bolt > .75 ? (bolt - .75) * 4 : bolt > 0 && bolt < .6 ? bolt * 1.2 : 0; // 先一下短闪，再一下稍长的余光
  lights.sun.intensity = mood.sun * cur.sun + f * 5; lights.hemi.intensity = mood.hemi * cur.hemi + f * 1.6; scene.environmentIntensity = mood.env * (.5 + .5 * cur.hemi) * (1 + f * .8);
  const far = (view.k - .8) * 20; /* 竖屏镜头更高，雾跟着往后推 */ scene.fog.near = mood.fog[0] * cur.fog + far; scene.fog.far = mood.fog[1] * cur.fog + far; airK.mist = cur.mist;
  wetU.value = wet; rainU.value = cur.rain; windU.value.set(x, z, wind, windU.value.w + dt * (1.1 + wind * 1.7));
  const c = cloudU.value; c[0] += x * dt * (.06 + wind * .12); c[1] += z * dt * (.06 + wind * .12); c[2] = cur.cloud; c[3] = cur.cover;
  const o = G.opt.quality ? 1 : .5; U.uAmt.value.set(cur.rain * o, cur.leaf * mood.leaf * o, cur.dust, 0); U.uCol.value.copy(scene.fog.color).multiplyScalar(cur.dust > .4 ? 1 : 1.5).addScalar(cur.dust > .4 ? 0 : .12 + f * .5);
  U.uV.value.set(x * wind * 5, -17, z * wind * 5); U.uDrop.value.addScaledVector(U.uV.value, dt); U.uGo.value.x += x * wind * 3.2 * dt; U.uGo.value.y += z * wind * 3.2 * dt; U.uC.value.set(cam.x, 0, cam.z);
}
