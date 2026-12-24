// 戰馬：小兵用 horse_lod（約 1 千面），波才用完整的馬＋將軍鞍。人坐在 h_rider 上：人的高度跟著馬背走，影子交給 shade。
import { THREE } from '../core/engine.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { height } from './world.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), w = V(); let SRC = null;
// 載入一次：馬的模型和動作、騎乘動作（加進共用動作庫，要在 define 小兵之前）
export async function loadHorses(g) {
  if (SRC) { for (const c of SRC.ride) g.chars._addClip(c.name, c.clone(), SRC.meta[c.name]); return SRC; } const L = g.engine.load, b = g.chars.base, [full, lod, tack, ride, info] = await Promise.all([L.try('gltf', b + 'horse.glb'), L.try('gltf', b + 'horse_lod.glb'), L.try('gltf', b + 'horse_tack_general.glb'), L.try('gltf', b + 'ride.glb'), L.try('json', b + 'horse.json')]);
  const meta = info?.clips || {}; SRC = { full: full.scene, lod: lod.scene, tack: tack.scene, clips: full.animations, ride: ride.animations, meta }; for (const c of SRC.ride) g.chars._addClip(c.name, c.clone(), meta[c.name]); for (const s of [SRC.full, SRC.lod, SRC.tack]) g.engine.art.applyCharacter?.(s, { outline: false }); return SRC;
}
export const warmHorses = () => SRC ? [SRC.full, SRC.tack, SRC.lod].map(s => skClone(s)) : [];
// 每個複製出來的人馬都有自己的骨頭貼圖，拿掉時要一起丟
export const freeBones = r => r.traverse(o => { if (o.isSkinnedMesh) o.skeleton?.dispose(); });
export class Horse {
  constructor(g, general = false) {
    this.g = g; const r = this.root = skClone(general ? SRC.full : SRC.lod); this.bones = {}; r.traverse(o => { if (o.isBone) this.bones[o.name] = o; }); this.meshes = [];
    if (general) { const T = skClone(SRC.tack), M = []; T.traverse(o => { if (o.isSkinnedMesh) M.push(o); }); r.traverse(o => { if (o.isMesh && /tack/.test(o.name + (o.parent?.name || ''))) o.visible = false; }); for (const m of M) { const s = m.skeleton; m.bind(new THREE.Skeleton(s.bones.map(b => this.bones[b.name] || b), s.boneInverses), m.bindMatrix); r.add(m); } }
    r.traverse(o => { if (o.isMesh) { o.frustumCulled = false; this.meshes.push(o); } }); g.shade.off(r); g.engine.stage.add(r); this.mix = new THREE.AnimationMixer(r); this.acts = {}; this.seat = 1; this.pos = V(); this.yaw = 0; this.draw = s => { if (this.root.visible) s._horse(this); }; g.shade.extra.add(this); this.play('idle', 0);
  }
  get x() { return this.pos.x; } get z() { return this.pos.z; }
  play(n, fade = .12, speed = 1) { if (this.cur === n) { if (this.act) this.act.timeScale = speed; return; } const a = this.acts[n] ||= this.mix.clipAction(SRC.clips.find(c => c.name === n)); this.cur = n; a.reset(); const loop = SRC.meta[n]?.loop; a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = true; a.timeScale = speed; a.enabled = true; a.setEffectiveWeight(1); if (this.act && fade) { this.act.fadeOut(fade); a.fadeIn(fade); } else this.act?.stop(); a.play(); this.act = a; }
  // 騎著：每格由騎士帶著走；沒人騎：自己跑掉
  frame(dt, c) {
    if (c) { const a = this.g.engine.alpha ?? 1; this.pos.lerpVectors(c._pp, c.pos, a); let d = c.yaw - c._py; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw = c._py + d * a; }
    else if (this.free !== undefined) { this.free -= dt; if (this.free <= 0) { if (this.cur !== 'gallop') this.play('gallop', .2); const s = 8 * dt, wy = Math.atan2(this.to.x, this.to.z); let d = wy - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 5); this.pos.x += Math.sin(this.yaw) * s; this.pos.z += Math.cos(this.yaw) * s; this.pos.y = height(this.pos.x, this.pos.z); if (this.free < -3.2) { this.g.fx.poof(V(this.pos.x, .8, this.pos.z), { r: 1.6 }); this.dispose(); return false; } } }
    this.mix.update(dt); this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; const f = this.g.engine.focus; this.root.visible = !f || Math.hypot(f.x - this.pos.x, f.z - this.pos.z) < 30; this.root.updateMatrixWorld(true); w.setFromMatrixPosition(this.bones.h_rider.matrixWorld); this.seat = w.y - this.pos.y; return true;
  }
  // 騎士落馬後：倒完動作再往外跑掉
  leave(clip, x, z, hold = 1.7) { this.play(clip, .06); this.free = hold; const l = Math.hypot(x, z) || 1; this.to = { x: x / l, z: z / l }; }
  dispose() { this.dead = true; this.g.shade.extra.delete(this); this.mix.stopAllAction(); this.root.removeFromParent(); freeBones(this.root); }
}
