// 每一隊一面比人高的大旗：旗桿和旗面一起，全部一次畫完（四種旗面在同一張圖上）。永遠正對鏡頭左右方向，字不會反。
import { THREE } from '../core/engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as zh from '../core/zh.js';
import { UNIT } from './data/waves.js';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
const LOOK = { foot: ['#c9a02a', '#1c120c', '#7a5510'], bow: ['#d8c79a', '#1c120c', '#8a6a30'], horse: ['#3f6fae', '#fff6dd', '#1d3a63'], boss: ['#a32418', '#ffe08a', '#e8b23a'] };
export class Flags {
  constructor(g, max = 10) {
    this.g = g; const E = g.engine; this.list = []; const all = [], A = document.createElement('canvas'), ax = A.getContext('2d'); A.width = 512; A.height = 160; this.cell = {};
    Object.keys(UNIT).forEach((k, i) => { this.cell[k] = i; const [bg, fg, bd] = LOOK[k], c = document.createElement('canvas'), nz = zh.nozh(); c.width = 128; c.height = 160; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 128, 160); x.strokeStyle = bd; x.lineWidth = k === 'boss' ? 14 : 9; x.strokeRect(5, 5, 118, 150); if (nz) { x.fillStyle = fg; x.beginPath(); ({ foot: () => { x.moveTo(64, 34); x.lineTo(78, 100); x.lineTo(50, 100); x.fillRect(40, 100, 48, 9); x.fillRect(58, 109, 12, 22); }, bow: () => { x.arc(48, 80, 44, -1.4, 1.4); }, horse: () => { x.moveTo(40, 128); x.lineTo(44, 70); x.lineTo(74, 34); x.lineTo(98, 78); x.lineTo(80, 86); x.lineTo(84, 128); }, boss: () => { x.moveTo(30, 112); x.lineTo(30, 52); x.lineTo(50, 80); x.lineTo(64, 42); x.lineTo(78, 80); x.lineTo(98, 52); x.lineTo(98, 112); } })[k](); x.fill(); } else { const t = zh.drawText(UNIT[k].flag, { w: 118, h: 130, size: 100, color: fg }); x.drawImage(t, 5, 15); }
      ax.drawImage(c, i * 128, 0); });
    const t = g.own(new THREE.CanvasTexture(A)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const geo = new THREE.PlaneGeometry(1.15, 1.45, 5, 1).translate(.6, 2.95, 0), p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 4.6) * .07); const rod = new THREE.CylinderGeometry(.05, .06, 3.7, 6).translate(0, 1.85, 0), ru = rod.attributes.uv; for (let i = 0; i < ru.count; i++) ru.setXY(i, .5, -1); const full = mergeGeometries([geo, rod]);      // 旗桿併進旗面（uv 給 -1，著色器畫成深木色）
    const mt = g.own(new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, toneMapped: false })); mt.onBeforeCompile = s => { s.vertexShader = 'attribute float cell;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x=(vMapUv.x*.98+.01+cell)*.25;'); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'if(vMapUv.y<-.5) diffuseColor.rgb*=vec3(.07,.035,.016); else {\n#include <map_fragment>\n}'); }; mt.customProgramCacheKey = () => 'c-flags'; this.kind = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); this.kind.setUsage(THREE.DynamicDrawUsage); full.setAttribute('cell', this.kind); const m = this.cloth = new THREE.InstancedMesh(full, mt, max); m.userData.artSkip = true; all.push(m);
    for (const m of all) { m.frustumCulled = false; m.count = 0; m.name = 'flags'; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); E.stage.add(m); } this.all = all; this.dim = 1;
  }
  // who()：回傳扛旗的人的位置 {x,y,z}，沒人了就回 null
  add(kind, who) { const f = { kind, who, t: Math.random() * 9, down: 0, p: new THREE.Vector3(), lamp: this.g.engine.art.lamp(new THREE.Object3D(), { size: .85, radius: 7 }) }; this.g.engine.stage.add(f.lamp); this.list.push(f); return f; }
  _off(f) { this.g.engine.art.untrackFire(f.lamp); f.lamp.removeFromParent(); }
  clear() { this.list.forEach(f => this._off(f)); this.list.length = 0; }
  frame(dt) {
    const cam = this.g.engine.camera, yaw = Math.atan2(cam.matrixWorld.elements[8], cam.matrixWorld.elements[10]); for (const m of this.all) m.count = 0; const k = .62 + .38 * this.dim; this.cloth.material.color.setScalar(k);
    for (let i = this.list.length; i--;) { const f = this.list[i], p = f.who(); f.t += dt; if (p) f.p.set(p.x, p.y, p.z); else if ((f.down += dt * 2.2) > 1.6) { this._off(f); this.list.splice(i, 1); continue; } f.lamp.position.copy(f.p); Q.setFromAxisAngle(UP, yaw + Math.sin(f.t * 1.7) * .12); if (f.down) Q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -(Math.min(1, f.down) ** 2) * 1.5)); M.compose(f.p, Q, S); if (this.cloth.count < this.kind.count) { this.kind.setX(this.cloth.count, this.cell[f.kind]); this.cloth.setMatrixAt(this.cloth.count++, M); } } this.kind.needsUpdate = true;
    for (const m of this.all) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
  }
}
