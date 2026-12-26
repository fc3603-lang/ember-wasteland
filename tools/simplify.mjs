// 网格减面：二次误差边折叠，只在同一贴图区域内折叠，接缝和边界保持不动或沿自身移动
/** p 位置、i 索引，target 目标三角形数。返回新的索引（仍指向原顶点） */
export function simplify(p, idx, target, maxErr = Infinity) {
  const nv = p.length / 3, key = new Map(), G = new Int32Array(nv); // 同位置的顶点归一组
  for (let v = 0; v < nv; v++) { const k = [0, 1, 2].map(a => Math.round(p[v * 3 + a] * 1e5)).join(); if (!key.has(k)) key.set(k, v); G[v] = key.get(k); }
  let I = [...idx]; const Q = new Float64Array(nv * 10), P = v => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const add = (v, n, d, w) => { const o = v * 10, q = [n[0] * n[0], n[0] * n[1], n[0] * n[2], n[0] * d, n[1] * n[1], n[1] * n[2], n[1] * d, n[2] * n[2], n[2] * d, d * d]; for (let k = 0; k < 10; k++) Q[o + k] += q[k] * w; };
  const err = (a, b, x) => { const q = k => Q[a * 10 + k] + Q[b * 10 + k], [X, Y, Z] = x; return q(0) * X * X + 2 * q(1) * X * Y + 2 * q(2) * X * Z + 2 * q(3) * X + q(4) * Y * Y + 2 * q(5) * Y * Z + 2 * q(6) * Y + q(7) * Z * Z + 2 * q(8) * Z + q(9); };
  const clean = () => { const o = []; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [G[I[t]], G[I[t + 1]], G[I[t + 2]]]; if (a !== b && b !== c && a !== c) o.push(I[t], I[t + 1], I[t + 2]); } I = o; };
  clean(); const ek = (a, b) => a < b ? a * nv + b : b * nv + a;
  const edges = () => { const m = new Map(); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], k = ek(G[a], G[b]); (m.get(k) || m.set(k, []).get(k)).push([a, b, t]); } return m; };
  for (let t = 0; t < I.length; t += 3) { const a = P(I[t]), n = cr(sub(P(I[t + 1]), a), sub(P(I[t + 2]), a)), l = Math.hypot(...n); if (!l) continue; const u = n.map(x => x / l); for (let e = 0; e < 3; e++) add(G[I[t + e]], u, -dot(u, a), l); }
  const lines = m => { const hard = new Map(); for (const [k, L] of m) { const s = new Set(L.map(([a, b]) => ek(a, b))); if (L.length !== 2 || s.size > 1) hard.set(k, L); } return hard; };
  for (const [, L] of lines(edges())) for (const [a, b, t] of L) { const A = P(a), d = sub(P(b), A), n = cr(sub(P(I[t + 1]), P(I[t])), sub(P(I[t + 2]), P(I[t]))), c = cr(d, n), l = Math.hypot(...c); if (!l) continue; const u = c.map(x => x / l), w = dot(d, d) * 3; add(G[a], u, -dot(u, A), w); add(G[b], u, -dot(u, A), w); }
  for (let pass = 0; pass < 60 && I.length / 3 > target; pass++) {
    const m = edges(), hard = lines(m), onHard = new Map(); for (const k of hard.keys()) for (const v of [Math.floor(k / nv), k % nv]) onHard.set(v, (onHard.get(v) || 0) + 1);
    const tri = new Map(); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const g = G[I[t + e]]; (tri.get(g) || tri.set(g, []).get(g)).push(t); }
    const C = []; for (const [k, L] of m) for (const [u, v] of [[Math.floor(k / nv), k % nv], [k % nv, Math.floor(k / nv)]]) { const h = onHard.get(u) || 0; if (h && !(h === 2 && hard.has(k))) continue; C.push([err(u, v, P(v)), u, v, L]); }
    C.sort((a, b) => a[0] - b[0]); const lock = new Set(), map = new Map(); let left = I.length / 3, lim = C[Math.min(C.length - 1, C.length * .35 | 0)]?.[0] ?? 0;
    for (const [e, u, v, L] of C) {
      if (left <= target || e > lim * 1.0001 + 1e-12 || e > maxErr) break; if (lock.has(u) || lock.has(v)) continue; const w = new Map(); for (const [a, b] of L) w.set(G[a] === u ? a : b, G[a] === u ? b : a);
      const T = tri.get(u); let ok = true; for (const t of T) { const c = [I[t], I[t + 1], I[t + 2]], at = c.findIndex(x => G[x] === u); if (!w.has(c[at])) { ok = false; break; } if (c.some(x => G[x] === v)) continue; const q = c.map(P), n0 = cr(sub(q[1], q[0]), sub(q[2], q[0])); q[at] = P(v); const n1 = cr(sub(q[1], q[0]), sub(q[2], q[0])); if (dot(n0, n1) < .25 * Math.hypot(...n0) * Math.hypot(...n1)) { ok = false; break; } }
      if (!ok) continue; for (const [a, b] of w) map.set(a, b); for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k]; for (const t of T) for (let e2 = 0; e2 < 3; e2++) lock.add(G[I[t + e2]]); left -= L.length;
    }
    if (!map.size) break; I = I.map(x => map.get(x) ?? x); clean();
  }
  return I;
}
/** 去掉没用到的顶点；attrs：[[数组, 分量数], …] 原地压缩并返回新索引 */
export function compact(I, attrs) { const m = new Map(), o = I.map(v => { if (!m.has(v)) m.set(v, m.size); return m.get(v); }); for (const a of attrs) { const [s, c] = a, r = new Array(m.size * c); for (const [v, n] of m) for (let k = 0; k < c; k++) r[n * c + k] = s[v * c + k]; a[0] = r; } return o; }
/** 位置、贴图坐标相同且法线相近的点并成一个，否则分块导出的模型处处是接缝，减不了面 */
export function weld(m, dotMin) { const map = new Map(), to = []; for (let v = 0; v < m.p.length / 3; v++) { const k = Math.round(m.p[v * 3] * 1e5) + ',' + Math.round(m.p[v * 3 + 1] * 1e5) + ',' + Math.round(m.p[v * 3 + 2] * 1e5) + ',' + Math.round(m.u[v * 2] * 4e4) + ',' + Math.round(m.u[v * 2 + 1] * 4e4), l = map.get(k); if (!l) { map.set(k, [v]); to.push(v); continue; } const h = l.find(e => m.n[v * 3] * m.n[e * 3] + m.n[v * 3 + 1] * m.n[e * 3 + 1] + m.n[v * 3 + 2] * m.n[e * 3 + 2] > dotMin); if (h === undefined) { l.push(v); to.push(v); } else to.push(h); } m.i = m.i.map(v => to[v]); return m; }
