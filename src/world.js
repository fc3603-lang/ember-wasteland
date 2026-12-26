// 关卡生成、网格碰撞、视线、流场寻路
import * as T from 'three';
import { G, rand, irand, pick, shuffle, chance, weighted } from './state.js';
import { BIOMES, CONTAINERS } from './data.js';
import { scene } from './gfx.js';
import { mesh, propGeo } from './models.js';
import { realProp } from './assets.js';
import { dress, ground } from './scenery.js';

export const TS = 1.6; // 每格米数
// 格子类型：0 可走 1 墙 2 高障碍(挡子弹) 3 低障碍(只挡移动)
export const WALL = 1, SOLID = 2, LOW = 3;
const DIR8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const cx = i => (i + .5) * TS;
export const toI = x => Math.floor(x / TS);
export const at = (i, j) => { const w = G.world; return i < 0 || j < 0 || i >= w.N || j >= w.N ? WALL : w.g[j * w.N + i]; };

export function genWorld(level, route) {
  const bi = Math.floor((level - 1) / 2) % 4, bio = BIOMES[bi], boss = level % 2 === 0;
  for (let tries = 0; tries < 30; tries++) { const w = tryGen(level, route, bio, boss); if (w) { w.biome = bi; return w; } }
  throw new Error('关卡生成失败');
}
function tryGen(level, route, bio, boss) {
  const N = boss ? 46 : 50 + Math.min(level, 8), g = new Uint8Array(N * N), indoor = new Uint8Array(N * N), door = new Uint8Array(N * N), haz = new Uint8Array(N * N);
  const id = (i, j) => j * N + i, inb = (i, j) => i > 1 && j > 1 && i < N - 2 && j < N - 2;
  for (let i = 0; i < N; i++) for (let k = 0; k < 2; k++) g[id(i, k)] = g[id(i, N - 1 - k)] = g[id(k, i)] = g[id(N - 1 - k, i)] = WALL;
  // 起点在下边，目标点在上半区
  const start = { i: irand(8, N - 9), j: N - 6 }, goal = boss ? { i: N >> 1, j: 13 } : { i: irand(8, N - 9), j: irand(6, 11) };
  const keep = [{ x: start.i - 4, y: start.j - 3, w: 9, h: 7 }, boss ? { x: goal.i - 9, y: goal.j - 8, w: 19, h: 17 } : { x: goal.i - 4, y: goal.j - 4, w: 9, h: 9 }];
  const rooms = [], hits = (a, b, m) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
  for (let t = 0; t < 260 && rooms.length < bio.bdens; t++) {
    const w = irand(7, 13), h = irand(7, 11), r = { x: irand(4, N - 5 - w), y: irand(4, N - 5 - h), w, h };
    if (rooms.some(o => hits(r, o, 3)) || keep.some(o => hits(r, o, 1))) continue;
    rooms.push(r);
  }
  rooms.forEach((r, n) => {
    for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) {
      const edge = i === r.x || j === r.y || i === r.x + r.w - 1 || j === r.y + r.h - 1;
      g[id(i, j)] = edge ? (chance(.05) ? LOW : WALL) : 0; indoor[id(i, j)] = n + 1;
    }
    let px = -1;
    if (r.w >= 10) { // 中间隔墙，留两格缺口
      px = r.x + (r.w >> 1); const gap = irand(r.y + 1, r.y + r.h - 3);
      for (let j = r.y + 1; j < r.y + r.h - 1; j++) if (j === gap || j === gap + 1) door[id(px, j)] = 1; else g[id(px, j)] = WALL;
    }
    for (const s of shuffle([0, 1, 2, 3]).slice(0, chance(.45) ? 3 : 2)) {
      let i, j;
      if (s < 2) { do i = irand(r.x + 1, r.x + r.w - 3); while (px >= 0 && (i === px || i + 1 === px)); j = s ? r.y : r.y + r.h - 1; }
      else { j = irand(r.y + 1, r.y + r.h - 3); i = s === 2 ? r.x : r.x + r.w - 1; }
      for (let k = 0; k < 2; k++) { const c = s < 2 ? id(i + k, j) : id(i, j + k); g[c] = 0; door[c] = 1; }
    }
  });
  const nearDoor = (i, j) => { for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (door[id(i + a, j + b)]) return true; return false; };
  const inKeep = (i, j) => keep.some(k => i >= k.x && i < k.x + k.w && j >= k.y && j < k.y + k.h);
  const props = [], taken = new Uint8Array(N * N);
  // 道具四周必须空出一圈，这样永远不会堵死通路
  const clear = (i, j, w, h) => { for (let b = -1; b <= h; b++) for (let a = -1; a <= w; a++) if (!inb(i + a, j + b) || g[id(i + a, j + b)] || taken[id(i + a, j + b)]) return false; return true; };
  const put = (k, i, j, w, h, type, o = {}) => {
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { g[id(i + a, j + b)] = type; taken[id(i + a, j + b)] = 1; }
    const p = { k, i, j, w, h, x: (i + w / 2) * TS, z: (j + h / 2) * TS, rot: 0, ...o }; props.push(p); return p;
  };
  const scatter = (n, f) => { for (let t = 0, c = 0; t < n * 30 && c < n; t++) if (f(irand(3, N - 4), irand(3, N - 4))) c++; };
  const outdoor = (i, j) => !indoor[id(i, j)] && !inKeep(i, j);
  const bi = BIOMES.indexOf(bio);
  scatter([9, 4, 7, 3][bi], (i, j) => { const v = chance(.5), w = v ? 1 : 3, h = v ? 3 : 1; return outdoor(i, j) && clear(i, j, w, h) && put('car', i, j, w, h, SOLID, { rot: (v ? 0 : Math.PI / 2) + (chance(.5) ? Math.PI : 0) + rand(-.08, .08), v: irand(0, 3) }); });
  const deco = [['wreck', 'rubble', 'tree', 'tree'], ['mushroom', 'mushroom', 'tree', 'rubble'], ['sandbag', 'sandbag', 'wreck', 'rubble'], ['machine', 'machine', 'wreck', 'rubble']][bi];
  scatter(34, (i, j) => { const k = pick(deco); return outdoor(i, j) && clear(i, j, 1, 1) && put(k, i, j, 1, 1, k === 'machine' ? SOLID : LOW, { rot: k === 'machine' ? 0 : k === 'sandbag' ? irand(0, 1) * Math.PI / 2 : rand(0, 6) }); });
  scatter(5, (i, j) => outdoor(i, j) && clear(i, j, 1, 1) && put('firebarrel', i, j, 1, 1, LOW));
  scatter(boss ? 12 : 15, (i, j) => !(inKeep(i, j) && !boss) && !nearDoor(i, j) && clear(i, j, 1, 1) && Math.hypot(i - goal.i, j - goal.j) > 5 && put('barrel', i, j, 1, 1, SOLID, { hp: 20 }));
  scatter(16, (i, j) => !inKeep(i, j) && !nearDoor(i, j) && clear(i, j, 1, 1) && put('box', i, j, 1, 1, SOLID, { hp: 30, rot: rand(-.2, .2) }));
  // 容器：室内靠墙，面向房间内侧
  const conts = [];
  const contW = Object.fromEntries(Object.entries(CONTAINERS).map(([k, c]) => [k, c.w])); if (bi >= 2) contW.arms *= 2.5;
  const placeCont = (k, i, j) => {
    if (!indoor[id(i, j)] || g[id(i, j)] || taken[id(i, j)] || nearDoor(i, j)) return false;
    const s = [[0, -1, 0], [0, 1, Math.PI], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]].find(([a, b]) => g[id(i + a, j + b)] === WALL && [-1, 0, 1].every(q => { const x = i - a + (b ? q : 0), y = j - b + (a ? q : 0); return !g[id(x, y)] && !taken[id(x, y)]; }) && !taken[id(i + b, j + a)] && !taken[id(i - b, j - a)]);
    if (!s) return false;
    const p = put(k, i, j, 1, 1, LOW, { rot: s[2] }); p.x += s[0] * .3; p.z += s[1] * .3; conts.push(p); return true;
  };
  // 合法位置很稀少，直接打乱全部室内格子逐个尝试；工作台和幸存者优先
  const want = ['bench', ...(!boss && chance(.6) ? ['survivor'] : [])];
  for (let n = Math.round((boss ? 6 : 12) * (route === 'storm' ? 1.5 : 1)); n > 0; n--) want.push(weighted(contW));
  for (const q of shuffle([...indoor.keys()].filter(q => indoor[q] && !g[q]))) { if (!want.length) break; if (placeCont(want[0], q % N, q / N | 0)) want.shift(); }
  if (bio.haz) scatter(11, (i, j) => {
    if (!outdoor(i, j)) return false; const r = rand(1.6, 3.2);
    for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (inb(i + a, j + b) && Math.hypot(a, b) < r + rand(-.4, .4) && outdoor(i + a, j + b) && !g[id(i + a, j + b)]) haz[id(i + a, j + b)] = 1;
    return true;
  });
  const w = { N, g, indoor, door, haz, props, conts, start: { x: cx(start.i), z: cx(start.j) }, goal: { x: cx(goal.i), z: cx(goal.j) }, bio, boss, rooms,
    flow: new Uint16Array(N * N), flowT: 0, seen: new Uint8Array(N * N), size: N * TS };
  // 连通性校验：目标与所有容器必须可达
  const d = new Uint16Array(N * N); bfs(w, start.i, start.j, d);
  if (d[id(goal.i, goal.j)] === 65535 || conts.some(c => !DIR8.some(([a, b]) => d[id(c.i + a, c.j + b)] < 65535))) return null;
  w.reach = d;
  return w;
}

const queue = new Int32Array(80 * 80);
function bfs(w, si, sj, out) {
  const { N, g } = w; out.fill(65535); let h = 0, t = 0; queue[t++] = sj * N + si; out[sj * N + si] = 0;
  while (h < t) {
    const c = queue[h++], i = c % N, j = c / N | 0, nd = out[c] + 1;
    for (let k = 0; k < 4; k++) { const a = i + DIR8[k][0], b = j + DIR8[k][1]; if (a < 0 || b < 0 || a >= N || b >= N) continue; const q = b * N + a; if (!g[q] && out[q] === 65535) { out[q] = nd; queue[t++] = q; } }
  }
}
/** 玩家为目标的流场，敌人沿距离下降方向移动 */
export function updateFlow(dt) {
  const w = G.world; if ((w.flowT -= dt) > 0) return; w.flowT = .2;
  bfs(w, toI(G.p.x), toI(G.p.z), w.flow);
}
export function flowDir(x, z) {
  const w = G.world, i = toI(x), j = toI(z), N = w.N; let best = at(i, j) ? 65535 : w.flow[j * N + i], bi = 0, bj = 0;
  for (const [a, b] of DIR8) {
    if (at(i + a, j + b) || (a && b && (at(i + a, j) || at(i, j + b)))) continue;
    const v = w.flow[(j + b) * N + i + a]; if (v < best) { best = v; bi = a; bj = b; }
  }
  if (!bi && !bj) return null;
  const dx = cx(i + bi) - x, dz = cx(j + bj) - z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l];
}
/** 圆与网格碰撞，返回是否碰到墙 */
export function collide(o, r) {
  let hit = false;
  for (let n = 0; n < 2; n++) {
    const i0 = toI(o.x - r), i1 = toI(o.x + r), j0 = toI(o.z - r), j1 = toI(o.z + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (!at(i, j)) continue;
      const nx = Math.max(i * TS, Math.min(o.x, (i + 1) * TS)), nz = Math.max(j * TS, Math.min(o.z, (j + 1) * TS)), dx = o.x - nx, dz = o.z - nz, d = Math.hypot(dx, dz);
      if (d >= r) continue; hit = true;
      if (d > 1e-5) { o.x += dx / d * (r - d); o.z += dz / d * (r - d); }
      else { // 圆心已在格内：沿最近的边推出
        const l = o.x - i * TS, t = o.z - j * TS, m = Math.min(l, TS - l, t, TS - t);
        if (m === l) o.x = i * TS - r; else if (m === TS - l) o.x = (i + 1) * TS + r; else if (m === t) o.z = j * TS - r; else o.z = (j + 1) * TS + r;
      }
    }
  }
  return hit;
}
/** 视线：max 为视为遮挡的格子类型上限（2=墙与高障碍，3=含低障碍，用于直线行走判断） */
export function los(x1, z1, x2, z2, max = SOLID) {
  const d = Math.hypot(x2 - x1, z2 - z1), n = Math.ceil(d / .5);
  for (let k = 1; k < n; k++) { const t = k / n, c = at(toI(x1 + (x2 - x1) * t), toI(z1 + (z2 - z1) * t)); if (c && c <= max) return false; }
  return true;
}
/** 沿方向找到第一处遮挡，返回距离 */
export function castRay(x, z, a, max) {
  const s = Math.sin(a), c = Math.cos(a);
  for (let d = .3; d < max; d += .3) { const t = at(toI(x + s * d), toI(z + c * d)); if (t === WALL || t === SOLID) return d; }
  return max;
}
/** 随机可达空地；minD/maxD 为与玩家距离 */
export function freeSpot(x, z, minD, maxD, f) {
  const w = G.world;
  for (let t = 0; t < 120; t++) {
    const i = irand(2, w.N - 3), j = irand(2, w.N - 3), q = j * w.N + i, d = Math.hypot(cx(i) - x, cx(j) - z);
    if (!w.g[q] && w.reach[q] < 65535 && d >= minD && d <= maxD && (!f || f(cx(i), cx(j)))) return { x: cx(i), z: cx(j) };
  }
  return null;
}
export function reveal() {
  const w = G.world, pi = toI(G.p.x), pj = toI(G.p.z), R = 9;
  for (let j = pj - R; j <= pj + R; j++) for (let i = pi - R; i <= pi + R; i++) if (i >= 0 && j >= 0 && i < w.N && j < w.N && (i - pi) ** 2 + (j - pj) ** 2 <= R * R) w.seen[j * w.N + i] = 1;
}
export function removeProp(p) {
  const w = G.world; for (let b = 0; b < p.h; b++) for (let a = 0; a < p.w; a++) w.g[(p.j + b) * w.N + p.i + a] = 0;
  w.props.splice(w.props.indexOf(p), 1); if (p.mesh) w.group.remove(p.mesh);
}
export const propAt = (i, j) => G.world.props.find(p => p.hp && i >= p.i && i < p.i + p.w && j >= p.j && j < p.j + p.h);

/* ---------- 网格与地面 ---------- */
export function buildWorld(w) {
  const grp = w.group = new T.Group(); w.stale = true; grp.updateMatrixWorld = f => { if (w.stale || f) { w.stale = false; T.Group.prototype.updateMatrixWorld.call(grp, f); } }; // 场景不动，位置只算一次；动了里面的东西要把 stale 设回 true
  const { N, g } = w, strip = dress(w, grp, WALL, TS);
  // 残墙缺口
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) if (g[j * N + i] === LOW && !w.props.some(p => p.i === i && p.j === j)) { const m = mesh(propGeo('rubble')); m.position.set(cx(i), 0, cx(j)); m.rotation.y = rand(0, 6); grp.add(m); }
  for (const p of w.props) {
    const box = p.k === 'crate' || p.k === 'arms', m = p.mesh = realProp(p.k === 'wreck' ? 'wreck_' + (p.i + p.j) % 3 : p.k === 'car' ? 'car_' + p.v : p.k) || mesh(propGeo(p.k, p.v || 0)); m.position.set(p.x, 0, p.z); m.rotation.y = p.rot; grp.add(m);
    if (box) { const real = realProp(p.k + '_lid'), l = p.lid = real || mesh(propGeo('lid')); l.position.set(0, real ? .5 : p.k === 'arms' ? .55 : .6, real ? -.36 : -.41); m.add(l); }
    if (p.k === 'firebarrel' && m.isGroup) m.add(mesh(propGeo('ember')));
  }
  const [tex, mask] = paintGround(w), fl = ground(tex, w.size, mask), oc = document.createElement('canvas'), ox = oc.getContext('2d'); oc.width = oc.height = 4; ox.fillStyle = w.bio.ground; ox.fillRect(0, 0, 4, 4);
  const otex = new T.CanvasTexture(oc), out = ground(otex, w.size + 90); otex.colorSpace = T.SRGBColorSpace; out.position.set(w.size / 2, -.05, w.size / 2); grp.add(fl, out); // 围墙外的荒地，避免竖屏时露出地图边界
  w.dispose = () => { scene.remove(grp); strip(); fl.geometry.dispose(); fl.material.dispose(); tex.dispose(); mask.dispose(); out.geometry.dispose(); out.material.dispose(); otex.dispose(); };
  w.map = document.createElement('canvas'); w.map.width = w.map.height = N;
  scene.add(grp);
}
function paintGround(w) {
  const { N, bio } = w, S = 2560, k = S / N, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  const mc = document.createElement('canvas'), M = 512, q0 = M / S, y = mc.getContext('2d'); mc.width = mc.height = M; y.fillRect(0, 0, M, M); y.fillStyle = '#f00'; // 硬质地面遮罩：路面与室内
  x.fillStyle = bio.ground; x.fillRect(0, 0, S, S);
  const R = (a, b) => rand(a, b), blob = (px, py, r, col, a) => { const gr = x.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, col); gr.addColorStop(1, 'transparent'); x.globalAlpha = a; x.fillStyle = gr; x.fillRect(px - r, py - r, r * 2, r * 2); x.globalAlpha = 1; };
  for (let i = 0; i < 90; i++) blob(R(0, S), R(0, S), R(80, 320), chance(.5) ? '#000' : bio.sand ? '#e0bd84' : '#a8977c', .16);
  // 十字主路
  const rv = irand(N * .3 | 0, N * .7 | 0) * k, rh = irand(N * .35 | 0, N * .65 | 0) * k, rw = k * 4.4;
  x.fillStyle = bio.road; x.fillRect(rv - rw / 2, 0, rw, S); x.fillRect(0, rh - rw / 2, S, rw); y.fillRect((rv - rw / 2) * q0, 0, rw * q0, M); y.fillRect(0, (rh - rw / 2) * q0, M, rw * q0);
  x.fillStyle = '#c9a94a'; x.globalAlpha = .5;
  for (let i = 0; i < S; i += k * 2) { if (chance(.75)) x.fillRect(rv - 3, i, 6, k * R(.7, 1.1)); if (chance(.75)) x.fillRect(i, rh - 3, k * R(.7, 1.1), 6); } x.globalAlpha = 1;
  for (let i = 0; i < 260; i++) { const v = chance(.5), q = R(0, S), e = (chance(.5) ? 1 : -1) * rw / 2 + R(-14, 14); blob(v ? rv + e : q, v ? q : rh + e, R(18, 70), bio.ground, .85); } // 路沿被泥土侵蚀
  // 室内地砖
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (w.indoor[j * N + i]) {
    x.fillStyle = bio.floor; x.fillRect(i * k, j * k, k + 1, k + 1); y.fillRect(i * k * q0, j * k * q0, k * q0 + 1, k * q0 + 1);
    x.fillStyle = chance(.5) ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.04)'; x.fillRect(i * k, j * k, k / 2, k / 2); x.fillRect((i + .5) * k, (j + .5) * k, k / 2, k / 2);
    x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 1.5; x.strokeRect(i * k, j * k, k / 2, k / 2); x.strokeRect((i + .5) * k, (j + .5) * k, k / 2, k / 2);
  }
  // 墙脚污渍（假环境光遮蔽）
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = w.g[j * N + i]; if (t) blob((i + .5) * k, (j + .5) * k, k * (t === WALL ? 1.25 : 1), '#000', t === WALL ? .4 : .32); }
  // 毒池
  for (const [c, r, n] of [['rgba(38,50,16,.5)', 1.05, 2], ['rgba(62,82,20,.38)', .8, 2], ['rgba(98,122,30,.22)', .5, 2]]) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (w.haz[j * N + i]) for (let q = 0; q < n; q++) { x.fillStyle = c; x.beginPath(); x.ellipse((i + R(.25, .75)) * k, (j + R(.25, .75)) * k, k * r * R(.7, 1.1), k * r * R(.6, 1), R(0, 3), 0, 7); x.fill(); } // 毒沼：多层半透明叠出浑浊的积液
  for (let i = 0; i < N * N; i++) if (w.haz[i] && chance(.4)) { x.fillStyle = 'rgba(178,204,84,.55)'; x.beginPath(); x.arc((i % N + R(.2, .8)) * k, (Math.floor(i / N) + R(.2, .8)) * k, R(1.5, 4), 0, 7); x.fill(); }
  // 裂缝、碎屑
  x.strokeStyle = 'rgba(0,0,0,.3)';
  for (let i = 0; i < 170; i++) { let a = R(0, 7), px = R(0, S), py = R(0, S); x.lineWidth = R(.6, 1.5); x.beginPath(); x.moveTo(px, py); for (let n = 0; n < 7; n++) { a += R(-.7, .7); px += Math.cos(a) * 17; py += Math.sin(a) * 17; x.lineTo(px, py); } x.stroke(); }
  for (let i = 0; i < 9000; i++) { x.fillStyle = chance(.5) ? 'rgba(0,0,0,.24)' : 'rgba(255,240,210,.15)'; const s = R(1, 4); x.fillRect(R(0, S), R(0, S), s, s); }
  // 危险条纹圈出目标点
  x.save(); x.translate(w.goal.x / TS * k, w.goal.z / TS * k); x.lineWidth = k * .16; x.setLineDash([k * .6, k * .4]); x.strokeStyle = 'rgba(206,198,176,.34)'; x.beginPath(); x.arc(0, 0, k * (w.boss ? 6.5 : 3), 0, 7); x.stroke(); x.restore();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return [t, new T.CanvasTexture(mc)];
}
