// 只畫畫面裡的：樹、草、石頭、柵欄都是整批畫的，原本連背後的也照算。這裡替每一批做一個替身，每格只把看得到的抄進去。
// 本尊照舊給別人加、改、刪（只是不畫）；一個都看不到的那批連 draw call 也省掉。
import { THREE } from '../core/engine.js';
const F = new THREE.Frustum(), M4 = new THREE.Matrix4(), S = new THREE.Sphere(), PAD = 1.6;
export class Cull {
  constructor(g) { this.g = g; this.L = []; this.cam = new Float32Array(16); }
  add(...list) {
    for (const m of list) {
      const max = m.instanceMatrix.count, d = new THREE.InstancedMesh(m.geometry, m.material, max); d.count = 0; d.name = m.name; d.frustumCulled = false; d.castShadow = false; d.receiveShadow = m.receiveShadow; d.renderOrder = m.renderOrder; d.userData = m.userData; d.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.parent.add(d); m.layers.mask = 0; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); const b = m.geometry.boundingSphere;
      this.L.push({ m, d, y: b.center.y, r: b.radius + Math.hypot(b.center.x, b.center.z) + PAD, v: -1, n: -1 }); this.g.own(d);
    }
  }
  frame() {
    const c = this.g.engine.camera; c.updateMatrixWorld(); M4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); const e = M4.elements; let same = true; for (let i = 0; i < 16; i++) if (Math.abs(this.cam[i] - e[i]) > 1e-5) { same = false; this.cam.set(e); break; } if (!same) F.setFromProjectionMatrix(M4);
    for (const q of this.L) {
      const m = q.m, d = q.d; if (same && q.v === m.instanceMatrix.version && q.n === m.count) continue; q.v = m.instanceMatrix.version; q.n = m.count; d.material = m.material; const a = m.instanceMatrix.array, b = d.instanceMatrix.array; let n = 0;
      for (let i = 0; i < m.count; i++) { const k = i * 16; S.center.set(a[k + 12], a[k + 13] + q.y, a[k + 14]); S.radius = q.r; if (!F.intersectsSphere(S)) continue; const t = n++ * 16; for (let j = 0; j < 16; j++) b[t + j] = a[k + j]; }
      d.count = n; d.visible = n > 0; if (n) { d.instanceMatrix.clearUpdateRanges(); d.instanceMatrix.addUpdateRange(0, n * 16); d.instanceMatrix.needsUpdate = true; }
    }
  }
}
// 碎片：每種建築挑 2 塊形狀，合批畫。以前每塊碎片一次 draw call，三段牆同時斷就多 24 次
const Q = new THREE.Quaternion(), E3 = new THREE.Euler(), P = new THREE.Vector3(), K = new THREE.Vector3();
export class Shards {
  constructor(g, ids) { this.g = g; this.by = new Map(); this.L = []; for (const id of ids) { const s = g.world.W.shards(id).slice(0, 8); if (!s.length) continue; const pick = s.length > 2 ? [0, 5].map(i => s[Math.min(i, s.length - 1)]) : s, ms = pick.map(({ mesh }) => { const m = new THREE.InstancedMesh(mesh.geometry, mesh.material, 36); m.count = 0; m.name = 'shards'; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.engine.stage.add(m); g.own(m); return m; }); this.by.set(id, { ms, homes: s.map(q => q.home) }); } }
  // fn(home, i) 回傳 { x, y, z, vx, vy, vz, wx, wz, yaw }
  burst(id, fn) { const b = this.by.get(id); if (!b) return; b.homes.forEach((h, i) => { this.L.push({ m: b.ms[i % b.ms.length], t: 0, rx: 0, rz: 0, ...fn(h, i) }); }); if (this.L.length > 72) this.L.splice(0, this.L.length - 72); }
  frame(dt) {
    if (!this.L.length) { if (this.some !== false) { this.some = false; for (const b of this.by.values()) for (const m of b.ms) m.count = 0, m.visible = false; } return; } this.some = true; for (const b of this.by.values()) for (const m of b.ms) m.count = 0;
    for (let i = this.L.length; i--;) { const s = this.L[i]; s.t += dt; if (s.t > 1.45) { this.L.splice(i, 1); continue; } s.vy -= 14 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < .08) { s.y = .08; s.vx *= .5; s.vz *= .5; s.vy *= -.25; s.wx *= .5; s.wz *= .5; } s.rx += s.wx * dt; s.rz += s.wz * dt; if (s.m.count >= 36) continue; const k = s.t > 1.1 ? Math.max(.001, 1 - (s.t - 1.1) / .35) : 1; s.m.setMatrixAt(s.m.count++, M4.compose(P.set(s.x, s.y, s.z), Q.setFromEuler(E3.set(s.rx, s.yaw, s.rz)), K.setScalar(k))); s.m.instanceMatrix.needsUpdate = true; }
    for (const b of this.by.values()) for (const m of b.ms) m.visible = m.count > 0;
  }
}
