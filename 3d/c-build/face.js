// 說話的人的頭像：用畫面上那個 3D 人真的拍一張（換模型、換美術都會自動跟著變），剪下臉放進台詞框。每個人只拍一次，跟著下一張畫面一起畫。
import { THREE } from '../core/engine.js';
const P = new THREE.Vector3(), Q = new THREE.Quaternion(), H = new THREE.Vector3(), D = Math.PI / 180;
export class Faces {
  constructor(g) { this.g = g; this.want = []; this.got = {}; }
  ask(who, c, o = {}) { if (!this.got[who] && !this.want.some(q => q.who === who)) this.want.push({ who, c, wait: o.wait || 0, turn: o.turn ?? 18, size: o.size ?? .62, up: o.up ?? .04 }); }
  // 在正式畫面之前叫：先拍臉，馬上就會被正式的畫面蓋掉，玩家看不到
  frame(dt) {
    const q = this.want[0]; if (!q || this.g.engine._busy) return; if (!q.c.alive) { this.want.shift(); return; } if ((q.wait -= dt) > 0) return; this.want.shift(); const E = this.g.engine, cam = E.camera, { w, h } = E.size, fov = cam.fov, m = Math.min(w, h), px = Math.min(devicePixelRatio || 1, 3) * 56, c = document.createElement('canvas'); c.width = c.height = Math.round(px);
    P.copy(cam.position); Q.copy(cam.quaternion); q.c.root.updateMatrixWorld(true); q.c.boneWorld('head', H); H.y += q.up; const a = q.c.yaw + q.turn * D, s = q.size * q.c.scale, d = 2.6; cam.position.set(H.x + Math.sin(a) * d, H.y + .12, H.z + Math.cos(a) * d); cam.lookAt(H); cam.fov = 2 * Math.atan(s * h / m / 2 / d) / D; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    try { E.render(0); const src = E.renderer.domElement, k = src.height / h, S = m * k; c.getContext('2d').drawImage(src, (src.width - S) / 2, (src.height - S) / 2, S, S, 0, 0, c.width, c.height); c.className = 'c-face'; this.got[q.who] = c; this.g.ui.faceIn(q.who, c); } finally { cam.position.copy(P); cam.quaternion.copy(Q); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
  }
}
