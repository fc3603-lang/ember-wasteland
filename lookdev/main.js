import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { skinMat, wetU, noise, fbm } from '../src/sculpt.js';
import { build } from './models.js';

const $ = q => document.querySelector(q), stage = $('#stage'), R = (a, b) => a + Math.random() * (b - a);
await new Promise(r => setTimeout(r, 30));
const rd = new T.WebGLRenderer({ canvas: $('#c'), powerPreference: 'high-performance' }); rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFSoftShadowMap; rd.toneMapping = T.ACESFilmicToneMapping;
const sc = new T.Scene(), cam = new T.PerspectiveCamera(36, 1, .5, 90); sc.fog = new T.FogExp2(0, .02);
/* 三套方案：同一批模型，只换光照、天气、植被与调色 */
const LOOK = {
  A: { sky: ['#1a222e', '#07090c'], env: 1.3, sun: ['#8fb0dc', 4.2, [-7, 11, -8]], hemi: ['#4a5d7c', '#1c1612', 1.3], fire: 48, fog: ['#0b0e13', .03], wet: .75, grass: .12, sat: .9, tint: [.96, 1, 1.06], con: 1.08, vig: .5, exp: 1.3, haze: ['#6a7788', .05] },
  B: { sky: ['#dfe6e4', '#6e7565'], env: 1.1, sun: ['#fff1d8', 3.1, [7, 13, -5]], hemi: ['#cdd8d4', '#4a4a36', .75], fire: 0, fog: ['#aab3a9', .014], wet: .32, grass: 1, sat: .92, tint: [1, 1.015, .97], con: 1.12, vig: .34, exp: 1.02, haze: ['#dfe6da', .025] },
  C: { sky: ['#d79a5c', '#4d3524'], env: .55, sun: ['#ffb873', 7.5, [-13, 7, -4]], hemi: ['#a88468', '#33241a', .6], fire: 30, fog: ['#a5764c', .018], wet: 0, grass: .22, sat: .8, tint: [1.05, 1, .9], con: 1.1, vig: .5, exp: .92, haze: ['#d9a468', .045] },
};
const pm = new T.PMREMGenerator(rd), envs = {};
for (const k in LOOK) { const s = new T.Scene(), g = new T.SphereGeometry(10, 24, 16), a = new T.Color(LOOK[k].sky[0]), b = new T.Color(LOOK[k].sky[1]), c = new T.Color(), col = []; for (let i = 0; i < g.attributes.position.count; i++) { c.copy(b).lerp(a, T.MathUtils.smoothstep(g.attributes.position.getY(i), -2, 8)).multiplyScalar(1.6); col.push(c.r, c.g, c.b); } g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); s.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide }))); envs[k] = pm.fromScene(s, .04).texture; }
const sun = new T.DirectionalLight(), hemi = new T.HemisphereLight(), fire = new T.PointLight('#ff8a3a', 0, 13, 1.8); sun.castShadow = fire.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = .03; sun.shadow.radius = 4; fire.shadow.mapSize.set(512, 512); fire.shadow.bias = -.004; fire.shadow.radius = 5; Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, far: 45 }); sc.add(sun, hemi, fire);

/* 地面：同一张高度场导出颜色、法线、粗糙度与积水 */
const S = 1024, W = 26, H = new Float32Array(S * S), wetMask = new Float32Array(S * S), cd = new Uint8Array(S * S * 4), nd = new Uint8Array(S * S * 4), rr = new Uint8Array(S * S * 4);
const crack = (x, y) => Math.abs(noise(x, y, 3.3) - .5) + Math.abs(noise(x * 3, y * 3, 8) - .5) * .14;
for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
  const x = i / S * W, y = j / S * W, big = fbm(x * .35, y * .35, 1, 3), f = fbm(x * 4, y * 4, 2, 3), g = noise(x * 17, y * 17, 5), road = big > .4 ? 1 : T.MathUtils.smoothstep(big, .34, .4), cr = crack(x * .55 + 2, y * .55), c = road && cr < .03 ? 1 - cr / .03 : 0, q = j * S + i;
  H[q] = road * .5 + f * (road ? .28 : 1.0) + g * (road ? .22 : .5) - c * .75; wetMask[q] = T.MathUtils.smoothstep(.47 - fbm(x * .5 + 40, y * .5, 9, 3), .0, .06) * (1 - c * .3);
  const v = .42 + f * .7 + g * .3 + (noise(x * 34, y * 34, 6) > .8 ? .16 : 0) - c * .5, a = road ? [78, 75, 70] : [82, 66, 47], o = 1 - .3 * T.MathUtils.smoothstep(fbm(x * .7, y * .7, 20, 4), .42, .58); for (let k = 0; k < 3; k++) cd[q * 4 + k] = Math.min(255, (a[k] * road + [82, 66, 47][k] * (1 - road)) * v * o); cd[q * 4 + 3] = 255; rr[q * 4 + 1] = 200 + f * 60;
}
for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const q = j * S + i, h = (a, b) => H[((b + S) % S) * S + (a + S) % S], p = 1 - wetMask[q] * .96, dx = (h(i - 1, j) - h(i + 1, j)) * 1.7 * p, dy = (h(i, j - 1) - h(i, j + 1)) * 1.7 * p, l = Math.hypot(dx, dy, 1); nd.set([(dx / l * .5 + .5) * 255, (-dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, wetMask[q] * 255], q * 4); }
const tx = (d, s) => { const t = new T.DataTexture(d, S, S); if (s) t.colorSpace = T.SRGBColorSpace; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.flipY = false; t.needsUpdate = true; return t; };
const gm = new T.MeshStandardMaterial({ map: tx(cd, 1), normalMap: tx(nd), roughnessMap: tx(rr) }); gm.onBeforeCompile = s => { s.uniforms.uWet = wetU; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat pud = texture2D(normalMap, vNormalMapUv).a * smoothstep(.1, .7, uWet); roughnessFactor = mix(roughnessFactor - uWet * .3, .42, pud); diffuseColor.rgb *= mix(1. - uWet * .35, .32, pud);'); };
const gnd = new T.Mesh(new T.PlaneGeometry(W, W).rotateX(-Math.PI / 2), gm); gnd.receiveShadow = true; sc.add(gnd);

/* 残墙：逐块砖实例化，断口自然参差 */
const mat = skinMat(70, .55), rough = skinMat(16, 1), D = new T.Object3D(), C = new T.Color();
const matOnly = (geo, m, n) => { const i = new T.InstancedMesh(geo, m, n); i.castShadow = i.receiveShadow = true; return i; };
const bricks = [];
const wall = (x, z, len, a, hgt, seed) => { for (let r = 0; r < hgt / .1; r++) for (let i = -(r % 2) * .5; i < len / .3; i++) { const u = i * .3 + .15, y = r * .1 + .05, top = hgt * (.35 + fbm(u * .8 + seed, 1, seed, 3) * 1.15), win = Math.abs(u - len * .55) < .62 && y > .9 && y < 1.9; if (y > top || win || u < 0 || u > len) continue; for (const t of [-.08, .08]) { const e = y > top - .15 ? .05 : .006; bricks.push([x + Math.cos(a) * u + Math.sin(a) * (t + R(-e, e)), y, z - Math.sin(a) * u + Math.cos(a) * (t + R(-e, e)), a + R(-e, e) * 2, R(-e, e)]); } } };
wall(-7.2, -4.6, 6.6, 0, 2.9, 1); wall(-7.2, -4.6, 5.5, -Math.PI / 2, 2.5, 7); wall(2.6, -5.6, 5.6, -.06, 2.7, 13);
const bm = new T.MeshStandardMaterial({ roughness: .93, normalMap: gm.normalMap, normalScale: new T.Vector2(1.2, 1.2) }), bi = matOnly(new T.BoxGeometry(.285, .088, .15), bm, bricks.length);
bricks.forEach(([x, y, z, a, t], i) => { D.position.set(x, y, z); D.rotation.set(t, a, t); D.scale.setScalar(1); D.updateMatrix(); bi.setMatrixAt(i, D.matrix); const n = fbm(x * 1.3, y * 1.6, z * 1.3), pl = n > .52; bi.setColorAt(i, C.set(pl ? '#8c857a' : ['#6d4334', '#5c382c', '#774d3c'][i % 3]).multiplyScalar(R(.6, 1) * (.5 + Math.min(y, 1) * .5))); }); sc.add(bi);
/* 碎石、荒草、藤叶 */
const rocks = [build.rock(0), build.rock(1.7)].map(g => matOnly(g, rough, 230));
rocks.forEach((m, k) => { for (let i = 0; i < 230; i++) { const b = bricks[Math.random() * bricks.length | 0], near = i < 190, s = near ? R(.06, .42) * R(.4, 1) : R(.05, .16); D.position.set(near ? b[0] + R(-1, 1) : R(-11, 11), s * .15, near ? b[2] + R(-.6, 1) : R(-9, 9)); D.rotation.set(R(0, 6), R(0, 6), R(0, 6)); D.scale.setScalar(s); D.updateMatrix(); m.setMatrixAt(i, D.matrix); } sc.add(m); });
const blade = new T.BufferGeometry(); blade.setAttribute('position', new T.Float32BufferAttribute([-.014, 0, 0, .014, 0, 0, -.01, .5, .05, .01, .5, .05, 0, 1, .24], 3)); blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]); blade.setAttribute('normal', new T.Float32BufferAttribute(Array(5).fill([0, 1, .3]).flat(), 3));
const GN = 15000, grass = matOnly(blade, new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .8 }), GN), tuft = []; while (tuft.length < 330) { const x = R(-11, 11), z = R(-9, 9), n = fbm(x * .35 + 13, z * .35 + 13, 1, 3); if (n < .43 && Math.random() < .8 || Math.hypot(x, z) < 1.3) continue; tuft.push([x, z]); }
for (let i = 0; i < GN; i++) { const t = tuft[(i * 7) % tuft.length], a = R(0, 6.3), r = R(0, .4) ** .8; D.position.set(t[0] + Math.sin(a) * r, 0, t[1] + Math.cos(a) * r); D.rotation.set(R(-.3, .3), R(0, 6.3), R(-.3, .3)); const h = R(.16, .62) * (1 - r * .8); D.scale.set(R(.8, 1.5), h, h); D.updateMatrix(); grass.setMatrixAt(i, D.matrix); grass.setColorAt(i, C.set(['#5d6e30', '#75793a', '#8a8048', '#4b5f2c'][i % 4]).multiplyScalar(R(.6, 1.1))); } sc.add(grass);
const leaf = new T.CircleGeometry(.062, 5), LN = 2600, ivy = matOnly(leaf, new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .55 }), LN); let ln = 0; for (let t = 0; ln < LN && t < 60000; t++) { const b = bricks[Math.random() * bricks.length | 0]; if (fbm(b[0] * .7 + 5, b[1] * .4, b[2] * .7, 3) < .47) continue; D.position.set(b[0] + R(-.1, .1), b[1] + R(-.06, .1), b[2] + (Math.random() < .5 ? .1 : -.1) + R(-.05, .05)); D.rotation.set(R(-1, .3), R(-.8, .8), R(0, 6)); D.scale.setScalar(R(.6, 1.5)); D.updateMatrix(); ivy.setMatrixAt(ln, D.matrix); ivy.setColorAt(ln++, C.set(['#3f5a26', '#51682c', '#2f4720'][ln % 3]).multiplyScalar(R(.7, 1.2))); } sc.add(ivy);
/* 角色与道具 */
const put = (g, x, z, a, s = 1, m = mat) => { const o = new T.Mesh(g, m); o.position.set(x, .02, z); o.rotation.y = a; o.scale.setScalar(s); o.castShadow = o.receiveShadow = true; sc.add(o); return o; };
const hero = put(build.survivor(), 0, .7, 2.6), zg = build.zombie(); put(zg, -2.3, -1.3, .75); put(zg, -3.5, -.2, 1.1, 1.05); put(build.brute(), 2.5, -2.4, -.55); put(build.raider(), 3.7, .9, -1.15); put(build.robot(), -3.1, 2.4, 1.5); put(build.car(), 6.6, -1.6, .45, 1, rough); const barrel = put(new T.CylinderGeometry(.29, .27, .85, 20, 6, true).translate(0, .43, 0), -.9, -2.6, 0, 1, new T.MeshStandardMaterial({ color: '#5a3320', roughness: .85, metalness: .3, side: T.DoubleSide, normalMap: gm.normalMap, normalScale: new T.Vector2(2, 2) })); barrel.castShadow = false;
/* 火焰与雾气贴片 */
const soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.4, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
const flames = [...Array(26)].map((_, i) => { const s = new T.Sprite(new T.SpriteMaterial({ map: soft, blending: T.AdditiveBlending, depthWrite: false })); s.userData.o = i / 26; sc.add(s); return s; }), haze = [...Array(12)].map(() => { const s = new T.Sprite(new T.SpriteMaterial({ map: soft, transparent: true, depthWrite: false, depthTest: false, fog: false })); s.position.set(R(-10, 10), R(.6, 2), R(-8, 6)); s.scale.setScalar(R(6, 11)); sc.add(s); return s; });
/* 后期：对比、饱和、色偏、暗角、颗粒 */
const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, sat: { value: 1 }, con: { value: 1 }, vig: { value: .4 }, tint: { value: new T.Vector3() }, t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float sat, con, vig, t; uniform vec3 tint; varying vec2 u; void main(){ vec3 c = texture2D(tDiffuse, u).rgb; c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, sat) * tint; c = (c - .4) * con + .4; vec2 d = u - .5; c *= 1. - vig * smoothstep(.08, .55, dot(d, d) * 1.7); c += (fract(sin(dot(u + t, vec2(12.9898, 78.233))) * 43758.5) - .5) * .028; gl_FragColor = vec4(c, 1.); }' });
const comp = new EffectComposer(rd, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 })), bloom = new UnrealBloomPass(new T.Vector2(1, 1), .32, .6, 1); comp.addPass(new RenderPass(sc, cam)); comp.addPass(bloom); comp.addPass(new OutputPass()); comp.addPass(grade);

let L, near = false;
function look(k) { L = LOOK[k]; sc.environment = envs[k]; sc.environmentIntensity = L.env; sc.background = new T.Color(L.fog[0]); sc.fog.color.set(L.fog[0]); sc.fog.density = L.fog[1]; sun.color.set(L.sun[0]); sun.intensity = L.sun[1]; sun.position.set(...L.sun[2]); hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2]; wetU.value = L.wet; grass.count = GN * L.grass; ivy.count = ln * L.grass; rd.toneMappingExposure = L.exp; const u = grade.uniforms; u.sat.value = L.sat; u.con.value = L.con; u.vig.value = L.vig; u.tint.value.set(...L.tint); flames.forEach(f => f.visible = L.fire > 0); fire.visible = L.fire > 0; haze.forEach(h => { h.material.color.set(L.haze[0]); h.material.opacity = L.haze[1]; }); document.querySelectorAll('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === k)); }
/* 横竖屏：按舞台实际比例切换布局，不重建场景 */
let port = false;
function fit() { const w = stage.clientWidth, h = stage.clientHeight; port = h > w; stage.classList.toggle('port', port); stage.classList.toggle('land', !port); const p = Math.min(devicePixelRatio, 2); rd.setPixelRatio(p); rd.setSize(w, h, false); comp.setPixelRatio(p); comp.setSize(w, h); cam.aspect = w / h; cam.fov = port ? 52 : 36; cam.updateProjectionMatrix(); }
new ResizeObserver(fit).observe(stage);
const stick = (id, f) => { const e = $(id), k = e.firstElementChild; let on = null; const mv = v => { if (on !== v.pointerId) return; const b = e.getBoundingClientRect(); let x = (v.clientX - b.left) / b.width * 2 - 1, y = (v.clientY - b.top) / b.height * 2 - 1; const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; k.style.transform = `translate(${x * 36}px,${y * 36}px)`; f(x, y); }; e.onpointerdown = v => { on = v.pointerId; e.setPointerCapture(on); mv(v); }; e.onpointermove = mv; e.onpointerup = e.onpointercancel = () => { on = null; k.style.transform = ''; f(0, 0); }; };
const inp = { x: 0, y: 0, a: null }; stick('#ml', (x, y) => { inp.x = x; inp.y = y; }); stick('#mr', (x, y) => inp.a = x || y ? Math.atan2(x, y) : null);
document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => look(b.dataset.s)); const tog = (q, f) => $(q).onclick = e => f(e.target.classList.toggle('on'));
tog('#near', v => near = v); tog('#tc', v => $('.touch').hidden = !v); tog('#pt', v => stage.classList.toggle('frame', v));
let last = 0, cx = 0, cz = 0; const aim = new T.Vector3();
function draw(t) {
  const dt = Math.min(.05, (t - last) / 1000); last = t; hero.position.x = T.MathUtils.clamp(hero.position.x + inp.x * 3 * dt, -6, 6); hero.position.z = T.MathUtils.clamp(hero.position.z + inp.y * 3 * dt, -3.5, 5); const a = inp.a ?? (inp.x || inp.y ? Math.atan2(inp.x, inp.y) : null); if (a !== null) hero.rotation.y += Math.atan2(Math.sin(a - hero.rotation.y), Math.cos(a - hero.rotation.y)) * Math.min(1, dt * 12);
  const k = near ? .5 : 1; cx += (hero.position.x - cx) * .12; cz += (hero.position.z - cz) * .12; const oz = port ? 1.1 : -.7; aim.set(cx, near ? .7 : .2, cz + oz); cam.position.set(cx, aim.y + 13 * k * (near ? .72 : 1), cz + oz + 8.6 * k); cam.lookAt(aim);
  for (const s of flames) { const q = (t / 750 + s.userData.o) % 1, o = s.userData.o * 40; s.position.set(-.9 + Math.sin(o * 3 + t / 300) * .13 * (1 - q), .82 + q * .85, -2.6 + Math.cos(o * 5) * .12 * (1 - q)); s.scale.setScalar((1 - q) * .42 + .04); s.material.color.setRGB(1.6, .55 * (1 - q) + .1, .1 * (1 - q)); s.material.opacity = (1 - q) * .5; }
  fire.position.set(-.9, 1.5, -2.6); fire.intensity = L.fire * (.86 + noise(t / 110, 0, 0) * .3); haze.forEach((h, i) => h.position.x += Math.sin(i) * .002); grade.uniforms.t.value = t % 1000 / 1000; comp.render();
}
look(new URLSearchParams(location.search).get('s') || 'A'); fit(); $('#load').remove(); const loop = t => { draw(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
window.__look = { look, info: () => rd.info.render, draw, T, hero, rd };
