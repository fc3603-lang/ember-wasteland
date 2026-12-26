// 渲染层：场景、相机、灯光、后处理、粒子、子弹、预警圈等全部对象池
import * as T from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { skinMat, wetU, rimU } from './sculpt.js';
import { G, TAU, rand, lerp, clamp } from './state.js';
import { tuftGeo } from './grass.js';

// 照不到的点光、聚光不再参与计算。画面不变，手机显卡省很多
for (const k of ['Point', 'Spot']) { const S = T.ShaderChunk, a = `get${k}LightInfo( ${k.toLowerCase()}Light, geometryPosition, directLight );`, c = 'RE_Direct( directLight,', i = S.lights_fragment_begin.indexOf(a), j = S.lights_fragment_begin.indexOf(c, i); if (i > 0 && j > 0) S.lights_fragment_begin = S.lights_fragment_begin.slice(0, j) + 'if ( directLight.visible ) ' + S.lights_fragment_begin.slice(j); }
/** 云影：缓慢飘过地面和角色的大片明暗。x、y 位移，z 深浅，w 云量；用普通数组存，所有材质共用同一份 */
export const cloudU = { value: new Float32Array(4) };
{ const S = T.ShaderChunk, a = 'getDirectionalLightInfo( directionalLight, directLight );'; if (!S.lights_fragment_begin.includes(a)) console.warn('云影未生效'); S.lights_fragment_begin = S.lights_fragment_begin.replace(a, a + '\ndirectLight.color *= cloudK( geometryPosition * mat3( viewMatrix ) + cameraPosition );');
  S.lights_pars_begin += `
uniform vec4 uCloud;
float cloudK(vec3 w) { vec2 q = w.xz * .16 - uCloud.xy; float n = sin(q.x + 1.7 * sin(q.y * .6)) * sin(q.y + 1.3 * sin(q.x * .7 + 1.)) + .3 * sin(q.x * 2.3 + q.y * 1.9) + .12 * sin(q.y * 5.1 - q.x * 3.7); return mix(1., smoothstep(-.4, .3, n + uCloud.w), uCloud.z); }`;
  T.ShaderLib.physical.uniforms.uCloud = T.ShaderLib.standard.uniforms.uCloud = cloudU; }
/** 风：x、y 方向，z 强度，w 推进的相位 */
export const windU = { value: new T.Vector4(1, 0, .5, 0) }, rainU = { value: 0 }, airK = { mist: 1 };
/** 当前关卡的基准光照，天气在它上面加减 */
export const mood = { sun: 1, hemi: 1, env: 1, fog: [30, 60], wet: 0, leaf: 1 };
export const scene = new T.Scene(); scene.matrixAutoUpdate = false; // 根节点不动；不关的话 three 每帧都会强制重算所有子物体
export const camera = new T.PerspectiveCamera(42, 1, 1, 140);
const CAM = new T.Vector3(0, 17.2, 10.4);
let renderer, rt, bloom, grade, quad;
export const cam = { x: 0, z: 0, shake: 0, kx: 0, kz: 0, lx: 0, lz: 0 };
export const view = { show: false, k: 1, oz: 0, up: 12, down: 7, tx: .5, d0: 20, c: .5 };
/** 是否在画面内。按镜头中心和视野范围估算，不依赖渲染，自动试玩时同样有效 */
export const inView = (e, m = .6) => { const z = e.z - cam.z - view.oz; return Math.abs(e.x - cam.x) < (view.d0 - z * view.c) * view.tx + m && /* 越远视野越宽 */ z > -view.up - m && z < view.down + m; };

export const timeU = { value: 0 };
const cutU = { uP: { value: new T.Vector3() } };
/** 挡在镜头和玩家之间的墙变成平滑的半透明。mode：solid 留下不透明部分，ghost 补画淡出部分，small 让碎砖藤叶整体缩没 */
export function cutout(m, mode, extra) {
  m.customProgramCacheKey = () => 'cut' + mode + (extra ? '+' : '');
  const K = `float cutK(vec3 w) { vec3 d = uP - cameraPosition; float t = clamp(dot(w - cameraPosition, d) / dot(d, d), 0., 1.);
    return w.z < uP.z + .15 || w.y < .3 ? 1. : smoothstep(1.25, 2.7, length(w - (cameraPosition + d * t))); }`;
  if (mode === 'ghost') { m.transparent = true; }
  m.onBeforeCompile = s => {
    extra?.(s);
    s.uniforms.uP = cutU.uP;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform vec3 uP;\n' + (mode === 'small' ? K : ''))
      .replace('#include <project_vertex>', `${mode === 'small' ? 'transformed *= cutK(vec3(instanceMatrix[3].x, max(instanceMatrix[3].y, .4), instanceMatrix[3].z));' : ''}
        #include <project_vertex>
        vec4 wpC = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wpC = instanceMatrix * wpC;
        #endif
        vWP = (modelMatrix * wpC).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform vec3 uP;\n' + K);
    if (mode === 'solid') s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (cutK(vWP) < .995) discard;');
    if (mode === 'ghost') s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat gk = cutK(vWP); if (gk >= .995) discard;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = mix(.16, 1., gk * gk);');
  };
  return m;
}
export const pools = []; // 草和碎石等散布物，见 scenery 的 pool
export const ghosts = []; // 墙体的淡出层，只有靠近玩家的才参与绘制
// 墙体材质在 scenery.js 里补上
export const MAT = { prop: skinMat(34, .7, { wear: .85 }), body: skinMat(70, .6, { rim: '.62, .36, .24' }), flash: new T.MeshBasicMaterial({ color: new T.Color(1.5, 1.35, 1.2) }), hurt: new T.MeshBasicMaterial({ color: new T.Color(.5, .07, .04) }) };

/* 三套气氛：A 暗夜火光 / B 荒草废城 / C 灰烬黄昏 */
const LOOK = {
  A: { sky: ['#1c2836', '#06080b'], env: 1.25, sun: ['#86aee6', 3.9, [-17, 24, -17]], hemi: ['#46608a', '#1a120e', 1.35], fog: '#0b1018', wet: .8, sat: 1.06, tint: [.96, 1, 1.07], con: 1.12, vig: .5, exp: 1.5, rim: .6, fire: 60, lamp: 95, halo: 3, cone: .2, mote: ['#ff8a3a', 30, 2.2, .055], mist: ['#5f86b8', .05] },
  B: { sky: ['#cfdbe2', '#5c6656'], env: .78, sun: ['#ffe3b4', 5, [20, 23, -14]], hemi: ['#b2c8dc', '#3c3a28', .58], fog: '#8f9c96', wet: .42, sat: 1.04, tint: [1.015, 1.005, .97], con: 1.2, vig: .46, exp: .84, rim: .34, fire: 24, lamp: 16, halo: 0, cone: .035, mote: ['#ffe9b8', 34, .75, .04], mist: ['#dfe9e4', .032] },
  C: { sky: ['#d9925a', '#432a1c'], env: .55, sun: ['#ffbe82', 7, [-27, 15, -10]], hemi: ['#a07c70', '#2c1c14', .7], fog: '#9c6a42', wet: 0, sat: .92, tint: [1.03, .995, .95], con: 1.16, vig: .48, exp: .94, rim: .5, fire: 40, lamp: 14, halo: 0, cone: .04, mote: ['#ffab5a', 46, 1.7, .05], mist: ['#ffb070', .04] },
};
const envs = {};
let look = LOOK.B;
/** 由天空渐变生成环境反射贴图，每套只算一次 */
function envOf(k) {
  if (envs[k]) return envs[k]; const pm = new T.PMREMGenerator(renderer), s = new T.Scene(), geo = new T.SphereGeometry(10, 24, 16), a = new T.Color(LOOK[k].sky[0]), b = new T.Color(LOOK[k].sky[1]), c = new T.Color(), col = [];
  for (let i = 0; i < geo.attributes.position.count; i++) { c.copy(b).lerp(a, T.MathUtils.smoothstep(geo.attributes.position.getY(i), -2, 8)).multiplyScalar(1.6); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3)); const m = new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide }); s.add(new T.Mesh(geo, m)); envs[k] = pm.fromScene(s, .04).texture; geo.dispose(); m.dispose(); pm.dispose(); return envs[k];
}
/** 最后一道：锐化、调色、暗角；受击泛红，爆炸和受击时边缘色散 */
/* 收尾只画一遍：泛光叠加、色调映射、锐化、调色一起做，少几趟全屏读写（手机最怕这个） */
const GRADE = { depthTest: false, depthWrite: false, uniforms: { tS: { value: null }, tB: { value: null }, sat: { value: 1 }, con: { value: 1 }, vig: { value: .4 }, tint: { value: new T.Vector3(1, 1, 1) }, t: { value: 0 }, px: { value: new T.Vector2() }, hurt: { value: 0 }, ab: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D tS, tB; uniform float sat, con, vig, t, hurt, ab; uniform vec3 tint; uniform vec2 px; varying vec2 u;
    float lm(vec3 c){ float l = dot(c, vec3(.3, .59, .11)) * toneMappingExposure; return sqrt(l / (l + .6)); }
    void main(){ vec2 d = u - .5; float q = dot(d, d); vec3 s = texture2D(tS, u).rgb;
      float n = lm(texture2D(tS, u + vec2(px.x, 0.)).rgb) + lm(texture2D(tS, u - vec2(px.x, 0.)).rgb) + lm(texture2D(tS, u + vec2(0., px.y)).rgb) + lm(texture2D(tS, u - vec2(0., px.y)).rgb), sh = clamp(lm(s) - n * .25, -.12, .12) * .55;
      if (ab > .001) { vec2 o = d * q * ab; s.r = mix(s.r, texture2D(tS, u + o).r, .85); s.b = mix(s.b, texture2D(tS, u - o).b, .85); }
      gl_FragColor = vec4(s + texture2D(tB, u).rgb, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      vec3 c = max(vec3(0.), gl_FragColor.rgb + sh);
      c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, sat) * tint; c = (c - .4) * con + .4; c *= 1. - vig * smoothstep(.08, .55, q * 1.7);
      c = mix(c, vec3(.55, .02, .01), hurt * smoothstep(.06, .5, q)); c += (fract(sin(dot(u + t, vec2(12.9898, 78.233))) * 43758.5) - .5) * .012; gl_FragColor = vec4(c, 1.); }` };

export const lights = {};
const flashes = [], fires = [];
export function initGfx(canvas) {
  renderer = new T.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  scene.fog = new T.Fog(0, 30, 60);
  scene.background = new T.Color();
  const sun = lights.sun = new T.DirectionalLight(0xffffff, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 80 });
  lights.hemi = new T.HemisphereLight(0xffffff, 0x444444, 1);
  const lamp = lights.lamp = new T.SpotLight(0xfff0d0, 0, 26, .55, .6, 1.1);
  lights.halo = new T.PointLight(0xffe2b8, 0, 9, 1.6);
  scene.add(sun, sun.target, lights.hemi, lamp, lamp.target, lights.halo);
  // 固定数量的动态光，避免运行时重编译着色器
  for (let i = 0; i < 4; i++) { const l = new T.PointLight(0xffffff, 0, 12, 1.7); l.userData = { t: 0, max: 1, i: 0 }; flashes.push(l); scene.add(l); }
  for (let i = 0; i < 2; i++) { const l = new T.PointLight('#ff8a3a', 0, 13, 1.7); fires.push(l); scene.add(l); } // 离镜头最近的两处火桶
  rt = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: G.opt.quality > 1 ? 4 : 2, resolveDepthBuffer: false });
  bloom = new UnrealBloomPass(new T.Vector2(1, 1), .3, .5, 1);
  const q = bloom._fsQuad, draw = q.render; q.render = r => { if (q.material !== bloom.blendMaterial) draw.call(q, r); }; // 不写回场景缓冲，留到收尾那一遍叠加
  grade = new T.ShaderMaterial(GRADE); grade.uniforms.tS.value = rt.texture; grade.uniforms.tB.value = bloom.renderTargetsHorizontal[0].texture; quad = new FullScreenQuad(grade);
  scene.add(shotMesh, partMesh, glowMesh, waveMesh, beamMesh, decalMesh, cone);
  resize(); addEventListener('resize', resize);
}
/* 自动流畅度：看每 30 帧里较快 26 帧的平均，偶发卡顿不算；不用中位数，因为隔帧更新阴影会一轻一重。k 清晰度，sh 每几帧更新一次阴影，b 泛光缩小倍数，g 每丛草的叶数，map 阴影贴图边长。
   低于约 27 帧一次降两档；27–45 帧只降到第 2 档为止，不为多几帧把画面弄糊。降了仍没变快说明瓶颈不在这里，退回并停止。
   第 3、4 档只留给真的跑不动的时候：稳在 33 帧以上就往第 2 档回，回去后不低于 27 帧就留下。
   第 2 档再往上要稳在 48 帧以上才试；一共最多升 3 次；结果记进设置，下次直接从这一档开始 */
const TIER = [{ k: 1, sh: 1, b: 2, g: 16, map: 2048 }, { k: .86, sh: 2, b: 3, g: 10, map: 1536 }, { k: .74, sh: 2, b: 4, g: 8, map: 1536 }, { k: .64, sh: 2, b: 4, g: 7, map: 1024 }, { k: .55, sh: 2, b: 5, g: 6, map: 1024 }], SLOW = 1 / 27; // 比 30 帧略宽，锁 30 帧的手机不会因抖动反复降档
export const auto = { fps: 60, cpu: 0 }; const buf = [];
export const resetAuto = t => { Object.assign(auto, { t: t >= 0 && t !== null ? Math.min(t | 0, TIER.length - 2) : matchMedia('(pointer: coarse)').matches ? 1 : 0, up: false, from: 0, t0: 0, good: 0, bad: 0, ups: 0, skip: 45, off: false }); buf.length = 0; };
resetAuto();
export function autoRes(dt) {
  if (auto.skip > 0) { auto.skip--; return; } buf.push(dt); if (buf.length < 30) return;
  auto.fps = 30 / buf.reduce((a, b) => a + b); const m = buf.sort((a, b) => a - b).slice(0, 26).reduce((a, b) => a + b) / 26; buf.length = 0; if (auto.off) return;
  const set = t => { auto.t = t; auto.good = auto.bad = 0; auto.skip = 10; resize(); };
  if (auto.up) { auto.up = false; if (m > (auto.t > 1 ? SLOW : 1 / 45)) { auto.ups = 3; return set(auto.t + 1); } } // 试着升档却变慢：直接退回，不再试
  if (m <= 1 / 45 || (m <= SLOW && auto.t > 1)) { auto.from = auto.bad = 0; if (m <= (auto.t > 2 ? 1 / 33 : 1 / 48) && auto.t && ++auto.good >= 10 && auto.ups < 3) { auto.ups++; auto.up = true; set(auto.t - 1); } return; }
  if (++auto.bad < 2) return; // 连续两组都慢才降档，短促卡顿不算
  if (!auto.from || m < auto.from * .93) { auto.from = m; auto.t0 = auto.t; }
  else if (auto.t - auto.t0 >= 2 || (auto.t > auto.t0 && auto.t === TIER.length - 1)) { auto.off = true; return set(auto.t0); }
  if (auto.t < TIER.length - 1) set(Math.min(TIER.length - 1, auto.t + (m > SLOW ? 2 : 1)));
}
export const pixelRatio = () => Math.max(Math.min(1, devicePixelRatio), Math.min(devicePixelRatio, [1.5, 2, 3][G.opt.quality]) * TIER[auto.t].k);
export function resize() {
  const w = innerWidth, h = innerHeight;
  const pr = pixelRatio();
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  rt.setSize(w * pr | 0, h * pr | 0); bloom.setSize(w * pr / TIER[auto.t].b, h * pr / TIER[auto.t].b); tuftGeo.setDrawRange(0, TIER[auto.t].g * 9); grade.uniforms.px.value.set(1 / (w * pr), 1 / (h * pr));
  const ss = G.opt.quality > 1 ? 4 : 2; if (rt.samples !== ss) { rt.samples = ss; rt.dispose(); }
  const sz = G.opt.quality ? TIER[auto.t].map : 1024, sh = lights.sun.shadow; if (sh.mapSize.x !== sz) { sh.mapSize.set(sz, sz); sh.map?.dispose(); sh.map = null; frameN = 0; }
  camera.aspect = w / h; const port = w < h; camera.fov = port ? 60 : 42; camera.updateProjectionMatrix();
  // 竖屏拉高镜头保证横向视野，并把主角放在画面偏上，给拇指留位置
  view.k = port ? clamp(1.12 * Math.sqrt(.56 / camera.aspect), 1.05, 1.3) * .86 : .8; view.oz = port ? 1.5 : 0;
  const H = CAM.y * view.k, B = CAM.z * view.k, tilt = Math.atan2(H, B + .6), f = camera.fov * Math.PI / 360, D = Math.hypot(H, B);
  view.up = Math.min(24, H / Math.tan(Math.max(.2, tilt - f)) - B); view.down = B - H / Math.tan(Math.min(1.55, tilt + f)); view.tx = Math.tan(f) * camera.aspect; view.d0 = D * Math.cos(tilt - Math.atan2(H, B)); view.c = Math.cos(tilt); fitSun();
}
/** 阴影只覆盖画面看得到的范围（地面到墙顶），而不是一大块正方形：投影子的物体少一半，贴图小一号也不显粗 */
function fitSun() {
  if (!look) return; const cm = camera.clone(), s = lights.sun.shadow.camera, M = new T.Matrix4().lookAt(new T.Vector3(...look.sun[2]), new T.Vector3(), new T.Vector3(0, 1, 0)), b = [9e9, -9e9, 9e9, -9e9], v = new T.Vector3();
  M.extractBasis(...sunAx); M.invert();
  cm.position.set(0, CAM.y * view.k, view.oz + CAM.z * view.k); cm.lookAt(0, 0, view.oz - .6); cm.updateMatrixWorld(true);
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const h of [0, 3.5]) { v.set(x, y, .5).unproject(cm).sub(cm.position); v.multiplyScalar((h - cm.position.y) / v.y).add(cm.position).applyMatrix4(M); b[0] = Math.min(b[0], v.x); b[1] = Math.max(b[1], v.x); b[2] = Math.min(b[2], v.y); b[3] = Math.max(b[3], v.y); }
  Object.assign(s, { left: b[0] - 1.2, right: b[1] + 1.2, bottom: b[2] - 1.2, top: b[3] + 1.2 }); s.updateProjectionMatrix(); frameN = 0;
}
const sunAx = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
export function setMood(b, route) {
  const night = route === 'night', storm = route === 'storm', k = night ? 'A' : storm ? 'C' : b.look, L = look = LOOK[k];
  scene.environment = envOf(k); mood.env = L.env * (night ? .55 : 1);
  scene.fog.color.set(L.fog); if (night) scene.fog.color.multiplyScalar(.5); scene.background.copy(scene.fog.color); mood.fog = (storm ? [22, 41] /* 再乘上扬尘天气的系数 */ : b.fog).map(v => v * .83); // 镜头拉近后雾也跟着收
  fitSun(); lights.sun.color.set(L.sun[0]); mood.sun = L.sun[1] * (night ? .35 : storm ? .55 : 1); lights.hemi.color.set(L.hemi[0]); lights.hemi.groundColor.set(L.hemi[1]); mood.hemi = L.hemi[2] * (night ? .5 : 1);
  lights.lamp.intensity = night ? 130 : L.lamp; lights.halo.intensity = night ? 13 : L.halo; mood.wet = L.wet; mood.leaf = Math.min(1, .35 + b.dress.grass * .65); rimU.value = L.rim; renderer.toneMappingExposure = L.exp;
  const u = grade.uniforms; u.sat.value = L.sat; u.con.value = L.con; u.vig.value = L.vig; u.tint.value.set(...L.tint); cone.material.color.set('#fff0d0').multiplyScalar(night ? .24 : L.cone); auto.skip = 90;
}
/** 提前把贴图传给显卡，免得首次出场时卡一下 */
export const upload = t => renderer.initTexture(t);
export function flashLight(x, z, color, intensity, dur = .08, y = 1.6) {
  let l = flashes[0]; for (const f of flashes) if (f.userData.t <= 0) { l = f; break; } else if (f.userData.t < l.userData.t) l = f;
  l.position.set(x, y, z); l.color.set(color); l.userData = { t: dur, max: dur, i: intensity };
}
export const shake = v => cam.shake = Math.min(cam.shake + v, 1.1);
/** 镜头朝某方向猛推一下再弹回：开枪后坐、重击、爆炸 */
export const kick = (a, v) => { if (!G.opt.shake) return; cam.kx += Math.sin(a) * v; cam.kz += Math.cos(a) * v; const l = Math.hypot(cam.kx, cam.kz); if (l > .7) { cam.kx *= .7 / l; cam.kz *= .7 / l; } };
let ab = 0, hurtV = 0;
export const punch = v => ab = Math.min(1.2, Math.max(ab, v)); // 边缘色散脉冲
export const setHurt = v => hurtV = v;

const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), -1.3), hit = new T.Vector3(), v3 = new T.Vector3();
/** 屏幕坐标 -> 枪口高度平面上的世界坐标 */
export function pickGround(px, py) {
  ray.setFromCamera({ x: px / innerWidth * 2 - 1, y: 1 - py / innerHeight * 2 }, camera);
  return ray.ray.intersectPlane(plane, hit) ? hit : null;
}
export function project(x, y, z) {
  v3.set(x, y, z).project(camera);
  return { x: (v3.x + 1) / 2 * innerWidth, y: (1 - v3.y) / 2 * innerHeight, on: v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 };
}
export function snapCam() { cam.x = G.p.x; cam.z = G.p.z; cam.kx = cam.kz = cam.lx = cam.lz = 0; }

/* ---------- 实例化对象池 ---------- */
const D = new T.Object3D(), C = new T.Color(), WHITE = new T.Color(1, 1, 1);
function inst(geo, mat, n, shadow) {
  const m = new T.InstancedMesh(geo, mat, n);
  m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
  m.frustumCulled = false; m.count = 0; m.castShadow = !!shadow; return m;
}
const basic = o => new T.MeshBasicMaterial(o);
function canvasTex(n, f) { const c = document.createElement('canvas'); c.width = c.height = n; f(c.getContext('2d')); return new T.CanvasTexture(c); }
/** 溅射状污渍：中心一滩，四周甩出细点 */
function splatTex() { return canvasTex(256, x => { const dot = (r, s) => { const a = rand(0, TAU), v = rand(70, 235) | 0; x.fillStyle = `rgba(${v},${v},${v},.75)`; x.beginPath(); x.ellipse(128 + Math.sin(a) * r, 128 + Math.cos(a) * r, s, s * rand(.6, 1.6), -a, 0, TAU); x.fill(); }; for (let i = 0; i < 40; i++) dot(rand(0, 42), rand(12, 28)); for (let i = 0; i < 70; i++) { const r = rand(50, 120); dot(r, rand(1, 9) * (1.3 - r / 125)); } }); }
const MAXG = 1100, MAXP = 900, MAXS = 500, MAXB = 90, MAXD = 420;
const shotMesh = inst(new T.SphereGeometry(.62, 10, 8), basic({}), MAXS);
const soft = canvasTex(64, x => { const q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.35, 'rgba(255,255,255,.75)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); });
const partMesh = inst(new T.PlaneGeometry(1.5, 1.5), basic({ map: soft, transparent: true, depthWrite: false }), MAXP);
const glowMesh = inst(new T.PlaneGeometry(1.5, 1.5), basic({ map: soft, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), MAXG); // 火焰、火花、光晕：发光叠加
const waveMesh = inst(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), basic({ map: canvasTex(128, x => { const q = x.createRadialGradient(64, 64, 34, 64, 64, 63); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.72, 'rgba(255,255,255,.85)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }), 40);
/** 手电光柱：俯视时就是一片扇形的光 */
const cone = new T.Mesh(new T.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(0, 0, 4.5), basic({ map: canvasTex(256, x => { const im = x.createImageData(256, 256); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const dx = (i - 128) / 256, dy = (j + 1) / 256, a = Math.abs(Math.atan2(dx, dy)) / .5, l = Math.hypot(dx, dy), v = Math.max(0, 1 - a * a) ** 1.5 * Math.max(0, 1 - l) ** 1.4 * Math.min(1, l * 9); im.data.set([255, 255, 255, v * 255], (j * 256 + i) * 4); } x.putImageData(im, 0, 0); }), transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
cone.frustumCulled = false; cone.renderOrder = 1;
const beamMesh = inst(new T.BoxGeometry(1, 1, 1).translate(0, 0, .5), basic({ transparent: true, opacity: .85, blending: T.AdditiveBlending, depthWrite: false }), MAXB);
const decalMesh = inst(new T.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: splatTex(), roughness: .38, transparent: true, opacity: .82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), MAXD);

const parts = [], beams = [], waves = [];
/** 贴地冲击波环 */
export const wave = (x, z, r, c, life = .35, k = 1.6) => { if (waves.length < 40) waves.push({ x, z, r, c, life, max: life, k }); };
let decalI = 0, decalN = 0;
/** 粒子：g 重力, grow 尺寸变化率, drag 阻力 */
export function part(o) { if (parts.length < MAXP) parts.push({ y: 1, vx: 0, vy: 0, vz: 0, s: .15, life: .5, g: 0, grow: 0, drag: 1, max: o.life || .5, c: 0xffffff, k: 1, ...o }); }
export function burst(x, y, z, n, c, { spd = 5, s = .16, life = .5, g = 14, k = 1, up = 3, dir = null, cone = .6 } = {}) {
  n = Math.ceil(n * [.5, .8, 1][G.opt.quality]);
  for (let i = 0; i < n; i++) {
    const a = dir === null ? rand(0, TAU) : dir + rand(-cone, cone), v = rand(.25, 1) * spd;
    part({ x, y, z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rand(0, up), s: s * rand(.5, 1.3), life: life * rand(.6, 1.3), g, c, k });
  }
}
/** 刀光：一片扇形弧，沿挥砍方向扫过后消散。side 为 1 从右往左，-1 反向 */
const slashG = (() => { const g = new T.RingGeometry(.52, 1, 28, 4, -Math.PI / 2, Math.PI), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), t = Math.atan2(y, x) / Math.PI + .5, v = t ** 3 * Math.max(0, (r - .52) / .48) ** 1.7 * (t > .97 ? .3 : 1); c.set([v, v, v], i * 3); } g.setAttribute('color', new T.BufferAttribute(c, 3)); return g.rotateX(-Math.PI / 2).rotateY(-Math.PI / 2); })();
const slashes = Array.from({ length: 6 }, () => { const m = new T.Mesh(slashG, basic({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false })); m.visible = false; m.frustumCulled = false; scene.add(m); return { m, t: 0, max: 1 }; });
export function slash(x, z, a, arc, r, c, side = 1, dur = .2) { const s = slashes.reduce((p, q) => q.t < p.t ? q : p); Object.assign(s, { t: dur, max: dur, a, side, c, r, arc }); s.m.position.set(x, 1.18, z); s.m.scale.set(r * side * Math.min(1.15, .6 + arc * .4), 1, r); s.m.visible = true; }
export function beam(x1, z1, x2, z2, w, c, life = .08, y1 = 1.1, y2 = y1) { if (beams.length < MAXB) beams.push({ x1, z1, x2, z2, w, c, life, max: life, y1, y2 }); }
export function bolt(x1, z1, x2, z2, c) {
  const n = 4; let px = x1, pz = z1;
  for (let i = 1; i <= n; i++) {
    const t = i / n, j = i < n ? .35 : 0, nx = lerp(x1, x2, t) + rand(-j, j), nz = lerp(z1, z2, t) + rand(-j, j);
    beam(px, pz, nx, nz, .09, c, .1); px = nx; pz = nz;
  }
}
export function decal(x, z, s, c) {
  D.position.set(x, .02 + (decalI % 40) * .0006, z); D.rotation.set(0, rand(0, TAU), 0); D.scale.set(s * rand(.7, 1.2), 1, s * rand(.7, 1.2)); D.updateMatrix();
  decalMesh.setMatrixAt(decalI, D.matrix); decalMesh.setColorAt(decalI, C.set(c));
  decalI = (decalI + 1) % MAXD; decalN = Math.min(decalN + 1, MAXD); decalMesh.count = decalN;
  decalMesh.instanceMatrix.needsUpdate = decalMesh.instanceColor.needsUpdate = true;
}
/** 预警图形池：圆形或长条，填充进度提示命中时刻 */
const teles = [];
const ringG = new T.RingGeometry(.93, 1, 40).rotateX(-Math.PI / 2), discG = new T.CircleGeometry(1, 36).rotateX(-Math.PI / 2), barG = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, .5);
export function tele(o) { // {x,z,r} 或 {x,z,a,len,w}；dur
  let t = teles.find(t => t.dead);
  if (!t) {
    const mk = op => basic({ transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide });
    t = { a: new T.Mesh(ringG, mk(.75)), b: new T.Mesh(discG, mk(.2)), c: new T.Mesh(discG, mk(.1)) };
    t.g = new T.Group(); t.g.add(t.a, t.b, t.c); for (const m of t.g.children) m.renderOrder = 2; /* 设在组上会排到半透明墙之后，被墙的深度挡掉 */ scene.add(t.g); teles.push(t);
  }
  Object.assign(t, { r: 0, len: 0, w: 0, ang: 0, c0: 0xff4a2a, own: null, dead: false, t: 0 }, o);
  const line = !!t.len; t.a.visible = !line;
  t.b.geometry = t.c.geometry = line ? barG : discG;
  for (const m of [t.a, t.b, t.c]) m.material.color.set(t.c0);
  t.g.visible = true; placeTele(t); return t;
}
function placeTele(t) {
  const f = clamp(t.t / t.dur, .02, 1); t.g.position.set(t.x, .06, t.z); t.g.rotation.y = t.ang;
  if (t.len) { t.c.scale.set(t.w, 1, t.len); t.b.scale.set(t.w, 1, t.len * f); }
  else { t.a.scale.set(t.r, 1, t.r); t.c.scale.set(t.r, 1, t.r); t.b.scale.set(t.r * f, 1, t.r * f); }
}
export const endTele = t => { if (t) { t.dead = true; t.own = t.src = null; t.g.visible = false; } };

export function clearFx() {
  for (const s of slashes) { s.t = 0; s.m.visible = false; } parts.length = beams.length = waves.length = 0; ab = hurtV = 0; decalI = decalN = decalMesh.count = 0; cam.shake = 0;
  teles.forEach(endTele); for (const l of flashes) { l.userData.t = 0; l.intensity = 0; }
}
export function updateFx(dt) {
  let j = 0;
  for (const p of parts) {
    if ((p.life -= dt) <= 0) continue;
    const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vz *= dr; p.vy = (p.vy - p.g * dt);
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s = Math.max(0, p.s + p.grow * dt);
    if (p.y < .05 && p.g > 0) { p.y = .05; p.vy *= -.35; p.vx *= .6; p.vz *= .6; }
    parts[j++] = p;
  }
  parts.length = j;
  j = 0; for (const b of beams) if ((b.life -= dt) > 0 || !b.drawn) beams[j++] = b; beams.length = j;
  j = 0; for (const w of waves) if ((w.life -= dt) > 0) waves[j++] = w; waves.length = j; ab = Math.max(0, ab - dt * 4.5);
  for (const s of slashes) if (s.m.visible) { s.t -= dt; const f = 1 - s.t / s.max; if (f >= 1) { s.m.visible = false; continue; } s.m.rotation.y = s.a + s.side * (Math.min(1, f * 2.2) * 1.8 - 2.1); s.m.material.color.set(s.c).multiplyScalar(2.6 * (1 - f) ** 1.6); }
  for (const t of teles) if (!t.dead) { const e = t.src; t.t += dt * (!e || e.dead ? 1 : e.frz > 0 && !e.boss ? 0 : e.slow > 0 ? .55 : 1); /* 出招的敌人被冻住或减速时，预警同步停下或放慢 */ if (t.t >= t.dur) endTele(t); else placeTele(t); }
  for (const l of flashes) { const u = l.userData; u.t -= dt; l.intensity = u.t > 0 ? u.i * u.t / u.max : 0; }
}
const Q = new T.Quaternion(), ZX = new T.Vector3(0, 0, 1), RT = new T.Vector3(), UP = new T.Vector3(), wrap = (v, c, r) => c + ((v - c) % r + r * 1.5) % r - r / 2, frac = v => v - Math.floor(v);
const FLAT = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2); // 平铺：薄雾贴着地面，不会被地面切出硬边
let gi = 0;
function glow(x, y, z, s, c, k, q = camera.quaternion) { if (gi >= MAXG) return; D.position.set(x, y, z); D.quaternion.copy(q); D.scale.setScalar(s); D.updateMatrix(); glowMesh.setMatrixAt(gi, D.matrix); glowMesh.setColorAt(gi++, C.set(c).multiplyScalar(k)); }
function drawPools() {
  let i = 0; gi = 0; RT.set(1, 0, 0).applyQuaternion(camera.quaternion); UP.set(0, 1, 0).applyQuaternion(camera.quaternion);
  for (const p of parts) {
    const f = p.life / p.max, s = p.s * (p.grow > 0 ? Math.min(1, f * 1.6) : Math.min(1, f * 2)), hot = p.k > 1.15;
    if (hot && gi >= MAXG) continue; D.position.set(p.x, p.y, p.z); D.quaternion.copy(camera.quaternion);
    // 高速火花沿运动方向拉成细丝
    const v = hot && p.g > 0 ? Math.hypot(p.vx, p.vy, p.vz) : 0;
    if (v > 1.5) { const a = p.vx * RT.x + p.vy * RT.y + p.vz * RT.z, b = p.vx * UP.x + p.vy * UP.y + p.vz * UP.z; D.quaternion.multiply(Q.setFromAxisAngle(ZX, Math.atan2(b, a))); D.scale.set(s * (1 + v * .38), s * .62, s); } else D.scale.setScalar(s);
    D.updateMatrix(); if (hot) { glowMesh.setMatrixAt(gi, D.matrix); glowMesh.setColorAt(gi++, C.set(p.c).multiplyScalar(p.k * Math.min(1, f * 1.8))); } else { partMesh.setMatrixAt(i, D.matrix); partMesh.setColorAt(i++, C.set(p.c).multiplyScalar(p.k)); }
  }
  // 空气感：漂浮的尘埃或余烬、低处的薄雾，都由时间直接算出，不占粒子池
  const T0 = timeU.value, [mc, mn, mk, ms] = look.mote, low = G.opt.quality ? 1 : .5;
  for (let n = 0; n < mn * low; n++) { const a = frac(n * .618), b = frac(n * .347 + .2), h = frac(b + T0 * (.03 + a * .05)); glow(wrap(a * 90 + T0 * (.5 + b) + Math.sin(T0 * .7 + n) * .6, cam.x, 28), .2 + h * 4.5, wrap(b * 90 + n * 3.1 + Math.sin(T0 * .5 + n * 2) * .8, cam.z, 24), ms * (.6 + a), mc, mk * Math.sin(h * Math.PI) * (.6 + .4 * Math.sin(T0 * 5 + n))); }
  for (let n = 0; n < 7; n++) glow(wrap(n * 9.7 + T0 * .45, cam.x, 34), .5, wrap(n * 6.3 + Math.sin(T0 * .1 + n) * 3, cam.z, 26), 6 + n % 3 * 1.6, look.mist[0], look.mist[1] * airK.mist * (.7 + .3 * Math.sin(T0 * .3 + n * 1.7)), FLAT);
  for (const o of near) { const f = .85 + Math.sin(T0 * 13 + o.x) * .1 + Math.sin(T0 * 31 + o.z) * .06; glow(o.x, 1.2, o.z, 2.6 * f, 0xff6a20, .32); glow(o.x, 1.05, o.z, .75 * f, 0xffc060, 1.1); }
  // 弹体外的光晕：不依赖泛光，低画质下同样醒目
  for (const b of G.bullets) { if (b.kind === 'flame' || i >= MAXP) continue; if (!b.foe) { glow(b.x, b.y, b.z, b.w * 7, b.c, .32); continue; } glow(b.x, b.y, b.z, b.w * 4, b.c, .3); D.position.set(b.x, b.y, b.z); D.quaternion.copy(camera.quaternion); D.scale.setScalar(b.w * 2.6); D.updateMatrix(); partMesh.setMatrixAt(i, D.matrix); partMesh.setColorAt(i++, C.set(b.c)); }
  for (const b of G.lobs) { if (i >= MAXP) break; D.position.set(b.x, b.y, b.z); D.quaternion.copy(camera.quaternion); D.scale.setScalar(.34 + Math.sin(G.time * 30) * .1); D.updateMatrix(); partMesh.setMatrixAt(i, D.matrix); partMesh.setColorAt(i++, C.set(b.c).multiplyScalar(1.5)); } // 抛射物：深色弹体加闪烁引信
  flush(partMesh, i); flush(glowMesh, gi); i = 0;
  for (const w of waves) { const f = 1 - w.life / w.max; D.position.set(w.x, .12, w.z); D.rotation.set(0, 0, 0); D.scale.setScalar(w.r * (.25 + .75 * (1 - (1 - f) ** 3))); D.updateMatrix(); waveMesh.setMatrixAt(i, D.matrix); waveMesh.setColorAt(i++, C.set(w.c).multiplyScalar(w.k * (1 - f) ** 1.5)); }
  flush(waveMesh, i); i = 0;
  for (const b of G.bullets) {
    if (b.kind === 'flame' || i >= MAXS) continue;
    D.position.set(b.x, b.y, b.z); D.rotation.set(0, Math.atan2(b.vx, b.vz), 0); D.scale.set(b.w, b.w, b.l); D.updateMatrix();
    shotMesh.setMatrixAt(i, D.matrix); shotMesh.setColorAt(i++, b.foe ? C.set(b.c).lerp(WHITE, .45).multiplyScalar(1.45) : C.set(b.c).multiplyScalar(b.k));
  }
  for (const b of G.lobs) {
    if (i >= MAXS) break;
    D.position.set(b.x, b.y, b.z); D.rotation.set(G.time * 9, G.time * 7, 0); D.scale.setScalar(.27); D.updateMatrix();
    shotMesh.setMatrixAt(i, D.matrix); shotMesh.setColorAt(i++, C.set(b.c).multiplyScalar(.22));
  }
  flush(shotMesh, i); i = 0;
  for (const b of beams) {
    b.drawn = true;
    const dx = b.x2 - b.x1, dz = b.z2 - b.z1, dy = b.y2 - b.y1, len = Math.hypot(dx, dz, dy), w = b.w * clamp(b.life / b.max, .25, 1);
    D.position.set(b.x1, b.y1, b.z1); D.rotation.set(0, 0, 0); D.lookAt(b.x2, b.y2, b.z2); D.scale.set(w, w, len); D.updateMatrix();
    beamMesh.setMatrixAt(i, D.matrix); beamMesh.setColorAt(i++, C.set(b.c).multiplyScalar(1.5));
  }
  flush(beamMesh, i);
}
function flush(m, n) { m.count = n; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }

export function updateCam(dt) {
  const p = G.p; if (!p) return;
  // 跟随要紧，瞄准方向的偏移要缓，两者分开平滑：主角不拖镜头，换目标时也不晃
  const kl = 1 - Math.exp(-4.5 * dt), k = 1 - Math.exp(-15 * dt), q = Math.exp(-13 * dt);
  cam.lx = lerp(cam.lx, clamp((G.input.ax - p.x) * .18, -3, 3), kl); cam.lz = lerp(cam.lz, clamp((G.input.az - p.z) * .18, -2.3, 2.3), kl);
  cam.x = lerp(cam.x, p.x + cam.lx, k); cam.z = lerp(cam.z, p.z + cam.lz, k); cam.kx *= q; cam.kz *= q;
  cam.shake = Math.max(0, cam.shake - dt * 2.4);
}
let frameN = 0;
let near = []; // 附近的火桶
const frus = new T.Frustum(), PV = new T.Matrix4();
/** 镜头内的分块有变化时，把它们的实例紧挨着排到缓冲开头 */
function fillPools() {
  camera.updateMatrixWorld(); frus.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const p of pools) {
    const v = p.bins.filter(b => frus.intersectsBox(b.box)), on = v.map(b => b.i).join(); if (on === p.on) continue; p.on = on; let n = 0;
    const M = p.m.instanceMatrix, K = p.m.instanceColor; for (const b of v) { M.array.set(p.mat.subarray(b.i * 16, (b.i + b.n) * 16), n * 16); K.array.set(p.col.subarray(b.i * 3, (b.i + b.n) * 3), n * 3); n += b.n; }
    p.m.count = n; for (const [a, k] of [[M, 16], [K, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
}
export function render() {
  const p = G.p, s = G.opt.shake ? cam.shake ** 2 * .8 : 0;
  if (p) {
    const z0 = cam.z + view.oz; camera.position.set(cam.x + cam.kx + rand(-s, s), CAM.y * view.k + rand(-s, s) * .5, z0 + cam.kz + CAM.z * view.k + rand(-s, s));
    camera.lookAt(camera.position.x, 0, camera.position.z - CAM.z * view.k - .6);
    if (view.show) { lights.halo.position.set(p.x - 2, 2.6, p.z + 4); const port = camera.aspect < 1, D = port ? 4.5 / Math.min(1, camera.aspect * 1.75) : 4.3, sx = port ? 0 : D * Math.tan(camera.fov * Math.PI / 360) * camera.aspect * .42; camera.position.set(p.x + sx, 1.75, p.z + D); camera.lookAt(p.x + sx, port ? .3 : 1.02, p.z); } // 选人界面：平视主角，给面板让出位置
    cutU.uP.value.set(p.x, .9, p.z);
    // 阴影相机按阴影贴图的像素吸附，避免移动时阴影边缘闪烁
    const sc = lights.sun.shadow.camera, n = lights.sun.shadow.mapSize.x, at = lights.sun.target.position, c = new T.Vector3(cam.x, 0, cam.z); at.set(0, 0, 0);
    [(sc.right - sc.left) / n, (sc.top - sc.bottom) / n, 0].forEach((q, i) => { const d = c.dot(sunAx[i]); at.addScaledVector(sunAx[i], q ? Math.round(d / q) * q : d); });
    lights.sun.position.set(...look.sun[2]).add(at);
    lights.lamp.position.set(p.x, 2.3, p.z);
    lights.lamp.target.position.set(p.x + Math.sin(p.face) * 9, .3, p.z + Math.cos(p.face) * 9);
    lights.halo.position.set(p.x, 3, p.z); cone.visible = !p.dead; cone.position.set(p.x + Math.sin(p.face) * .5, 1.15, p.z + Math.cos(p.face) * .5); cone.rotation.y = p.face;
    for (const m of ghosts) { const b = m.userData.box; m.visible = p.x > b[0] - 4 && p.x < b[2] + 4 && p.z > b[1] - 8 && p.z < b[3] + 1; }
  }
  timeU.value = performance.now() / 1000; grade.uniforms.t.value = timeU.value % 1; grade.uniforms.hurt.value = hurtV; grade.uniforms.ab.value = G.opt.shake ? ab * .12 : 0;
  const fs = (G.world?.props || []).filter(o => o.k === 'firebarrel').map(o => [Math.hypot(o.x - cam.x, o.z - cam.z), o]).sort((a, b) => a[0] - b[0]);
  near = fs.filter(f => f[0] < 20).slice(0, 8).map(f => f[1]);
  fires.forEach((l, i) => { const f = fs[i]; if (!f) return void (l.intensity = 0); l.position.set(f[1].x, 2.1, f[1].z); l.intensity = look.fire * clamp((19 - f[0]) / 6, 0, 1) * (.85 + Math.sin(timeU.value * 11 + i * 2) * .08 + Math.sin(timeU.value * 27 + i) * .07); });
  renderer.shadowMap.needsUpdate = frameN++ % TIER[auto.t].sh === 0; drawPools(); fillPools();
  renderer.setRenderTarget(rt); renderer.render(scene, camera); bloom.render(renderer, null, rt); renderer.setRenderTarget(null); quad.render(renderer);
}
/** 把一个武器几何体拍成透明底的小图，背包里用 */
let shotRT, shotS, shotC, shotM;
export function shotOf({ geometry: geo, material }, w = 128, h = 64) {
  if (!shotRT) { shotRT = new T.WebGLRenderTarget(w, h, { samples: 4 }); shotS = new T.Scene(); shotS.add(new T.HemisphereLight('#e8f0ff', '#6a5a48', 3)); const d = new T.DirectionalLight('#fff0d8', 4); d.position.set(2, 4, 3); shotS.add(d); shotC = new T.OrthographicCamera(); shotM = new T.Mesh(geo, material); shotS.add(shotM); }
  shotM.geometry = geo; shotM.material = material; geo.computeBoundingBox(); const b = geo.boundingBox.clone(), thin = b.max.x - b.min.x < (b.max.z - b.min.z) * .15 && b.max.y - b.min.y < b.max.x - b.min.x + .02 ? 2.4 : 1; /* 细长的刀在小格子里加宽才看得清 */ shotM.scale.x = thin; b.min.x *= thin; b.max.x *= thin; const c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3()); if (s.z > 1.2) { c.z += s.z * .27; s.z *= .42; } const flat = s.y < s.x * .6, k = Math.max(s.z / w, (flat ? s.x : s.y) / h) * .56; Object.assign(shotC, { left: -w * k, right: w * k, top: h * k, bottom: -h * k, near: .1, far: 20 }); shotC.updateProjectionMatrix();
  shotC.position.copy(c).add(flat ? new T.Vector3(0, 5, .01) : new T.Vector3(-5, 0, 0)); shotC.up.set(flat ? 1 : 0, flat ? 0 : 1, 0); shotC.lookAt(c); shotS.environment = scene.environment;
  const old = renderer.getClearColor(new T.Color()), oa = renderer.getClearAlpha(), sh = renderer.shadowMap.needsUpdate, px = new Uint8Array(w * h * 4), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), im = x.createImageData(w, h);
  renderer.setRenderTarget(shotRT); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(shotS, shotC); renderer.readRenderTargetPixels(shotRT, 0, 0, w, h, px); renderer.setRenderTarget(null); renderer.setClearColor(old, oa); renderer.shadowMap.needsUpdate = sh;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = ((h - 1 - j) * w + i) * 4, o = (j * w + i) * 4; for (let q = 0; q < 3; q++) im.data[o + q] = 255 * Math.min(1, (px[a + q] / 255 * 2.1) ** .4545); im.data[o + 3] = px[a + 3]; } x.putImageData(im, 0, 0); return cv.toDataURL();
}
export const gfxInfo = () => ({ ...renderer.info.render, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures, parts: parts.length });
