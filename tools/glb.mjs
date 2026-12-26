// 读取 GLB：返回按材质分组的网格（已按骨架姿势蒙皮到世界坐标）、骨骼世界矩阵与内嵌贴图
import { readFileSync } from 'node:fs';
import * as T from '../vendor/three/three.module.js';
const TY = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export function readGlb(file) {
  const b = readFileSync(file); if (b.toString('latin1', 0, 4) !== 'glTF') throw new Error('不是 GLB：' + file);
  const n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n)), bin = b.subarray(28 + n), view = i => { const v = j.bufferViews[i]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  const acc = i => { const a = j.accessors[i], C = NC[a.type], A = TY[a.componentType], s = A.BYTES_PER_ELEMENT, v = j.bufferViews[a.bufferView], st = v.byteStride || C * s, d = view(a.bufferView), o = a.byteOffset || 0, r = new Float64Array(a.count * C), dv = new DataView(d.buffer, d.byteOffset, d.byteLength), get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType], k = a.normalized ? 1 / (2 ** (s * 8 - (a.componentType % 2 ? 0 : 1)) - 1) : 1; for (let e = 0; e < a.count; e++) for (let c = 0; c < C; c++) r[e * C + c] = dv[get](o + e * st + c * s, true) * k; return r; };
  const nodes = j.nodes.map(d => { const o = new T.Object3D(); o.name = d.name || ''; if (d.matrix) { o.matrix.fromArray(d.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale); } else { if (d.translation) o.position.fromArray(d.translation); if (d.rotation) o.quaternion.fromArray(d.rotation); if (d.scale) o.scale.fromArray(d.scale); } return o; });
  j.nodes.forEach((d, i) => (d.children || []).forEach(c => nodes[i].add(nodes[c]))); const root = new T.Group(); nodes.forEach(o => o.parent || root.add(o));
  const names = sk => sk.joints.map(x => nodes[x].name.replace(/^mixamorig:/, '').replace(/_0?\d+$/, ''));
  return { j, nodes, root, acc, view, image: t => view(j.images[j.textures[t].source].bufferView),
    /** 原始绑定姿势：图元同 prims，另返回骨骼名 -> 绑定位置 */
    bind() {
      const at = {}, out = []; j.nodes.forEach((d, ni) => { if (d.mesh === undefined || d.skin === undefined) return; const sk = j.skins[d.skin], ib = acc(sk.inverseBindMatrices), nm = names(sk); sk.joints.forEach((x, k) => at[nm[k]] = new T.Vector3().setFromMatrixPosition(new T.Matrix4().fromArray(ib, k * 16).invert()).toArray());
        for (const pr of j.meshes[d.mesh].primitives) { const A = pr.attributes, J = acc(A.JOINTS_0), W = acc(A.WEIGHTS_0), w = []; for (let k = 0; k < J.length; k += 4) { const s = W[k] + W[k + 1] + W[k + 2] + W[k + 3] || 1; w.push([0, 1, 2, 3].filter(e => W[k + e] > 0).map(e => [nm[J[k + e]], W[k + e] / s])); } out.push({ mat: pr.material, name: nodes[ni].name, p: [...acc(A.POSITION)], n: [...acc(A.NORMAL)], u: [...acc(A.TEXCOORD_0)], i: [...acc(pr.indices)], w }); } }); return { at, prims: out };
    },
    /** 当前姿势下的全部图元：{ mat, name, p, n, u, i, w:[[骨骼名, 权重]…] } */
    prims() {
      root.updateMatrixWorld(true); const out = [], v = new T.Vector3(), q = new T.Vector3();
      j.nodes.forEach((d, ni) => { if (d.mesh === undefined) return; const sk = d.skin === undefined ? null : j.skins[d.skin], ib = sk && acc(sk.inverseBindMatrices), nm = sk && names(sk), JM = sk && sk.joints.map((x, k) => new T.Matrix4().multiplyMatrices(nodes[x].matrixWorld, new T.Matrix4().fromArray(ib, k * 16)));
        for (const pr of j.meshes[d.mesh].primitives) { const A = pr.attributes, P = acc(A.POSITION), N = acc(A.NORMAL), c = P.length / 3, w = [], J = sk && acc(A.JOINTS_0), W = sk && acc(A.WEIGHTS_0), M = new T.Matrix4(), p = [], n = [];
          for (let k = 0; k < c; k++) { if (sk) { M.elements.fill(0); const l = []; let s = 0; for (let e = 0; e < 4; e++) s += W[k * 4 + e]; for (let e = 0; e < 4; e++) { const g = W[k * 4 + e] / (s || 1); if (!g) continue; l.push([nm[J[k * 4 + e]], g]); JM[J[k * 4 + e]].elements.forEach((x, z) => M.elements[z] += x * g); } w.push(l); } else M.copy(nodes[ni].matrixWorld);
            v.fromArray(P, k * 3).applyMatrix4(M); q.fromArray(N, k * 3).transformDirection(M); p.push(v.x, v.y, v.z); n.push(q.x, q.y, q.z); }
          out.push({ mat: pr.material, name: nodes[ni].name, p, n, u: A.TEXCOORD_0 === undefined ? null : [...acc(A.TEXCOORD_0)], i: pr.indices === undefined ? [...Array(c).keys()] : [...acc(pr.indices)], w: sk ? w : null }); } }); return out; } };
}
/** 材质里的颜色贴图序号与颜色系数（两种 PBR 写法都支持） */
export const baseOf = m => { const s = m.extensions?.KHR_materials_pbrSpecularGlossiness, p = m.pbrMetallicRoughness || {}; return { tex: (s?.diffuseTexture || p.baseColorTexture)?.index, col: s?.diffuseFactor || p.baseColorFactor || [1, 1, 1, 1] }; };
