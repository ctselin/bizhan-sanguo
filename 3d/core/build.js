// 筆戰三國 v3 建造格：吸附、能不能放、墨影預覽、每種建築一個 InstancedMesh、蓋的進度、受擊晃動、拆除。自動接上 physics（擋人）和 flow（尋路）。
import * as THREE from 'three';
import { Emitter, clamp } from './engine.js';
const Q90 = Math.PI / 2;
export class BuildGrid extends Emitter {
  // cell 一格幾公尺；can(x,z,kind) 額外規則（河、帥旗附近），回傳字串＝不能放的原因
  constructor(engine, { physics = null, flow = null, cell = 1, rule = null, max = 80 } = {}) { super(); Object.assign(this, { engine, physics, flow, cell, rule, max }); this.kinds = new Map(); this.items = new Map(); this.occ = new Map(); this._id = 1; this.group = new THREE.Group(); this.group.name = 'builds'; engine.stage.add(this.group); this._mv = new Set(); this._ghost = null; engine.onFrame(dt => this._frame(dt), 5); engine.prewarm?.(() => this._warmSet());   // 預覽和墨影是單件，和整批畫的著色器不同，也先準備
    engine.on('exit', () => { this.items.clear(); this.occ.clear(); }); }
  // 墨影和「蓋到一半」是單件，和整批畫的著色器不同。每種各做一件給引擎在載入時畫一次；材質要留著（清掉的話顯示卡會把著色器也丟掉），下一局準備好才清上一局的
  _warmSet() {
    const old = keep, art = this.engine.art; keep = []; const l = [...this.kinds.values()].map(k => { const g = new THREE.Group(); for (const m of k.meshes) { const o = new THREE.Mesh(m.geometry, m.material); o.castShadow = m.castShadow; o.receiveShadow = true; g.add(o); } if (k.meshes.length && art.ghost) { const h = art.ghost(g); h.progress?.(.6); keep.push(h); } return g; });
    this.engine.after(1, () => { for (const h of old) h.done?.(); }, this.engine.time.ui); return l;
  }
  // 登記一種：w,d 佔幾格；h 高（擋人和擋箭的高度，0＝不擋）；parts：[[geometry, material], …] 每塊一個 draw call；join：會互相接的（柵、牆）；ground:true 貼地（油、坑，可以踩）
  kind(name, { w = 1, d = 1, h = 1.6, hp = 60, parts, join = false, ground = false, see = true, walk = false, shadow = true, max = this.max } = {}) {
    const k = { name, w, d, h, hp, join, ground, see, walk, meshes: parts.map(([g, m]) => { const o = new THREE.InstancedMesh(g, m, max); o.count = 0; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.castShadow = shadow && !ground; o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); return o; }), list: [], max }; this.kinds.set(name, k); return k;
  }
  _size(k, rot) { return rot % 2 ? [k.d, k.w] : [k.w, k.d]; }
  key(i, j) { return i + ',' + j; }
  cells(k, x, z, rot) { const [w, d] = this._size(k, rot), c = this.cell, i0 = Math.round(x / c - w / 2), j0 = Math.round(z / c - d / 2), r = []; for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) r.push(this.key(i0 + i, j0 + j)); return r; }
  // 只對齊格子，不管旁邊
  align(name, x, z, rot = 0) { const c = this.cell, [w, d] = this._size(this.kinds.get(name), rot); return { x: (Math.round(x / c - w / 2) + w / 2) * c, z: (Math.round(z / c - d / 2) + d / 2) * c, rot, joined: null }; }
  // 吸附到格子；1 公尺內有同類（join）會貼齊並對齊方向。回傳 { x, z, rot, joined }
  snap(name, x, z, rot = 0) {
    const k = this.kinds.get(name), c = this.cell;
    if (k.join) { let best = null, bd = 1.05 * c; for (const o of this.items.values()) { if (!o.k.join) continue; const [ow, od] = this._size(o.k, o.rot), h = o.rot % 2 === 0; for (const s of [-1, 1]) for (const r of [o.rot, (o.rot + 1) % 4]) { const [w, d] = this._size(k, r); const p = h ? { x: o.x + s * (ow + w) / 2 * c, z: r === o.rot ? o.z : o.z + (d - od) / 2 * c * (z >= o.z ? 1 : -1) } : { x: r === o.rot ? o.x : o.x + (w - ow) / 2 * c * (x >= o.x ? 1 : -1), z: o.z + s * (od + d) / 2 * c }, q = Math.hypot(p.x - x, p.z - z) + (r === rot || r === (rot + 2) % 4 ? 0 : .35); if (q < bd && this.can(name, p.x, p.z, r).ok) { bd = q; best = { x: p.x, z: p.z, rot: r, joined: o }; } } } if (best) return best; }
    return this.align(name, x, z, rot);
  }
  // 能不能放：{ ok, why:'佔到'|'有人'|自訂原因 }
  can(name, x, z, rot = 0) { const k = this.kinds.get(name); if (this.cells(k, x, z, rot).some(c => this.occ.has(c))) return { ok: false, why: '佔到' }; const why = this.rule?.(x, z, k, rot); if (why) return { ok: false, why }; if (k.h > 0 && !k.ground && this.physics) { const [w, d] = this._size(k, rot), c = this.cell; for (const b of this.physics.bodies) if (Math.abs(b.pos.x - x) < w * c / 2 + b.r * .7 && Math.abs(b.pos.z - z) < d * c / 2 + b.r * .7) return { ok: false, why: '有人' }; } if (k.list.length >= k.max) return { ok: false, why: '太多' }; return { ok: true }; }
  // 放下。built 0~1 蓋好多少（0＝墨影，不擋人）。回傳建築物件 { id, name, x, z, rot, hp, built, data } 或 null
  place(name, x, z, rot = 0, { built = 1, force = false, data = {} } = {}) {
    rot = ((rot % 4) + 4) % 4; ({ x, z } = this.align(name, x, z, rot)); if (!force && !this.can(name, x, z, rot).ok) return null; const k = this.kinds.get(name), o = { id: this._id++, name, k, x, z, rot, y: 0, hp: k.hp, max: k.hp, built: 0, show: 0, sx: 0, sz: 0, shake: 0, body: null, data, cells: this.cells(k, x, z, rot) }; if (this.physics) o.y = this.physics.ground(x, z); for (const c of o.cells) this.occ.set(c, o); this.items.set(o.id, o); k.list.push(o); this._mv.add(o); this.progress(o, built, true); this.emit('place', o); return o;
  }
  // 蓋的進度 0~1（敲一下加一點）。到 1 才開始擋人、影響尋路，並發 'done'
  progress(o, v, quiet) { const was = o.built; o.built = clamp(v); this._mv.add(o); if (o.built >= 1 && was < 1) { const k = o.k, [w, d] = this._size(k, o.rot), c = this.cell; if (this.physics && k.h > 0 && !k.ground) o.body = this.physics.box({ x: o.x, z: o.z, w: w * c, d: d * c, h: k.h, y: o.y, see: k.see, walk: k.walk, owner: o }); if (this.flow && !k.ground) this.flow.put(o.x, o.z, w * c, d * c, o); if (!quiet) this.emit('done', o); } return o; }
  // 受擊：扣血、往受力方向晃。血 0 自動移除並發 'destroy'。回傳剩多少血
  hit(o, dmg, dx = 0, dz = 0) { if (!this.items.has(o.id)) return 0; const h0 = o.hp; o.hp = Math.max(0, o.hp - dmg); o.shake = .25; const l = Math.hypot(dx, dz) || 1; o.sx = dx / l; o.sz = dz / l; this._mv.add(o); this.emit('hit', o, dmg); if (o.hp <= 0) { this.emit('destroy', o); this.remove(o); } else if (this.flow && Math.floor(h0 / o.max * 4) !== Math.floor(o.hp / o.max * 4)) this.flow.touch(); return o.hp; }
  remove(o) { if (!this.items.delete(o.id)) return; for (const c of o.cells) if (this.occ.get(c) === o) this.occ.delete(c); o.k.list.splice(o.k.list.indexOf(o), 1); o.k.dirty = true; this._mv.delete(o); if (o.body) this.physics.remove(o.body); if (this.flow && o.built >= 1 && !o.k.ground) { const [w, d] = this._size(o.k, o.rot); this.flow.put(o.x, o.z, w * this.cell, d * this.cell, null); } this.emit('remove', o); }
  at(x, z) { return this.occ.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))) || null; }
  near(x, z, r = 2, ok = null) { let b = null, bd = r; for (const o of this.items.values()) { const d = Math.hypot(o.x - x, o.z - z); if (d < bd && (!ok || ok(o))) { bd = d; b = o; } } return b; }
  // 連鋪：從 a 走到 b 經過哪些格（斜走用階梯補滿），回傳 [{x,z,rot}]
  trail(name, ax, az, bx, bz) { const k = this.kinds.get(name), c = this.cell, step = Math.max(k.w, k.d) * c, dx = bx - ax, dz = bz - az, rot = Math.abs(dx) >= Math.abs(dz) ? 0 : 1, out = [], n = Math.floor(Math.hypot(dx, dz) / step + 1e-6); for (let i = 1; i <= n; i++) { const t = i * step / Math.hypot(dx, dz); out.push(this.snap(name, ax + dx * t, az + dz * t, rot)); } return out; }
  // 墨影預覽。每次邏輯叫一次：grid.ghost('柵', x, z, rot) 回傳 { x, z, rot, ok, why }；grid.ghost(null) 收起來
  ghost(name, x, z, rot = 0) {
    if (this._ghost && this._ghost.name !== name) { this._ghost.group.removeFromParent(); this._ghost = null; } if (!name) return null; const k = this.kinds.get(name);
    if (!this._ghost) { const m = new THREE.MeshBasicMaterial({ color: 0x14110f, transparent: true, opacity: .55, depthWrite: false, toneMapped: false }), g = new THREE.Group(); for (const s of k.meshes) { const o = new THREE.Mesh(s.geometry, m); o.userData.artSkip = true; o.renderOrder = 3; g.add(o); } this.engine.stage.add(g); this._ghost = { name, group: g, mat: m, x: 0, z: 0, rot: 0, ok: true }; }
    const G = this._ghost, s = this.snap(name, x, z, rot), c = this.can(name, s.x, s.z, s.rot); Object.assign(G, s, { ok: c.ok, why: c.why }); G.mat.color.setHex(c.ok ? 0x14110f : 0xd8301c); return G;
  }
  _frame(dt) {
    const G = this._ghost; if (G) { const y = this.physics ? this.physics.ground(G.x, G.z) : 0, j = G.ok ? 0 : Math.sin(performance.now() * .05) * .03; const p = G.group.position, k = 1 - Math.exp(-22 * dt); if (!G.on) { p.set(G.x, y, G.z); G.on = true; } else { p.x += (G.x + j - p.x) * k; p.z += (G.z - p.z) * k; p.y = y; } G.group.rotation.y = -G.rot * Q90; }
    const upd = new Set(); for (const o of this._mv) { o.show += (o.built - o.show) * (1 - Math.exp(-16 * dt)); if (Math.abs(o.show - o.built) < .002) o.show = o.built; if (o.shake > 0) o.shake -= dt; upd.add(o.k); if (o.show === o.built && o.shake <= 0) this._mv.delete(o); }
    for (const k of this.kinds.values()) { if (!upd.has(k) && !k.dirty) continue; k.dirty = false; k.list.forEach((o, i) => { const a = o.shake > 0 ? Math.sin(o.shake * 60) * o.shake * .35 : 0, h = .12 + .88 * o.show; _q.setFromAxisAngle(_y, -o.rot * Q90); if (a) _q.premultiply(_q2.setFromAxisAngle(_v.set(o.sz, 0, -o.sx), a)); _m.compose(_v.set(o.x, o.y, o.z), _q, _s.set(1, h, 1)); for (const m of k.meshes) m.setMatrixAt(i, _m); }); for (const m of k.meshes) { m.count = k.list.length; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; } }
  }
}
let keep = [];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);
