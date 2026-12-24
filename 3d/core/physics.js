// 筆戰三國 v3 物理：膠囊角色、地面高度、擋牆、互推、命中判定（扇形／膠囊／射線）、彈道。
// 角色一律是直立膠囊（半徑 r、身高 h，pos 是腳底）。障礙物只有兩種：可轉向的方盒、圓柱。
import * as THREE from 'three';
import { STEP, Pool, Instances, clamp } from './engine.js';

export const G = { PLAYER: 1, ALLY: 2, ENEMY: 4, PROP: 8, SOLID: 16, ALL: 0xffff };
const CELL = 4, STEP_UP = .45, key = (x, z) => (x + 4096) * 8192 + z + 4096;
const V = () => new THREE.Vector3();

export class Body {
  constructor(o = {}) {
    this.pos = V().set(o.x || 0, o.y || 0, o.z || 0); this.vel = V();       // vel.x/z：每次邏輯由遊戲設定想走多快；vel.y：跳躍
    this.kb = V(); this.kbDrag = 6;                                          // 擊退速度，會自己慢下來
    this.shift = V();                                                        // 這一次邏輯額外位移（動作自帶的前衝）
    this.r = o.r ?? .35; this.h = o.h ?? 1.8; this.mass = o.mass ?? 1; this.group = o.group ?? G.ENEMY; this.owner = o.owner || null; this.clock = o.clock || null;
    this.gravity = o.gravity ?? 1; this.fixed = !!o.fixed; this.ghost = false; this.noPush = false; this.noHit = false;   // ghost：完全不碰撞；noPush：不跟人互推；noHit：打不到（無敵）
    this.grounded = true; this.floor = 0; this.onLand = o.onLand || null; this.onWall = o.onWall || null; this.onBump = o.onBump || null; this.wall = false;
  }
  push(dx, dz, speed) { const l = Math.hypot(dx, dz) || 1; this.kb.x += dx / l * speed; this.kb.z += dz / l * speed; return this; }   // 往 (dx,dz) 擊退；大約滑 speed/kbDrag 公尺
  launch(vy) { this.vel.y = vy; this.grounded = false; return this; }                                                                   // 挑空：高度 = vy²/(2×重力)
  warp(x, y, z) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.kb.set(0, 0, 0); return this; }
}

export class Physics {
  // ground：(x,z)=>高度，地形用這個；bounds：{x0,x1,z0,z1} 場地邊界
  constructor(engine, { gravity = 24, ground = null, bounds = null, order = 50 } = {}) {
    this.engine = engine; this.g = gravity; this.ground = ground || (() => 0); this.bounds = bounds; this.bodies = []; this.solids = new Set(); this.grid = new Map(); this._stamp = 0;
    this.shots = new Pool(() => ({ pos: V(), prev: V(), vel: V(), dir: V(), hit: new Set() }), { max: 256 }); if (engine) { engine.onTick(() => this.tick(), order, { keep: true }); engine.on('exit', () => this.clear()); }
  }
  add(o) { const b = o instanceof Body ? o : new Body(o); b.pos.y = Math.max(b.pos.y, this.floorAt(b.pos.x, b.pos.z, b.pos.y + STEP_UP)); this.bodies.push(b); return b; }
  remove(b) { const i = this.bodies.indexOf(b); if (i >= 0) { this.bodies[i] = this.bodies[this.bodies.length - 1]; this.bodies.pop(); } else if (this.solids.delete(b)) this._grid(b, false); }
  clear() { this.bodies.length = 0; this.solids.clear(); this.grid.clear(); this.shots.clear(); }
  // ── 障礙物 ──（walk:false＝頂面不能站；see:false＝不擋鏡頭和箭）
  box({ x, z, w = 1, d = 1, h = 1, y = 0, yaw = 0, walk = true, see = true, owner = null, group = G.SOLID }) { return this._solid({ box: true, x, z, hx: w / 2, hz: d / 2, y0: y, y1: y + h, c: Math.cos(yaw), s: Math.sin(yaw), R: Math.hypot(w, d) / 2, walk, see, owner, group }); }
  cyl({ x, z, r = .5, h = 2, y = 0, walk = true, see = true, owner = null, group = G.SOLID }) { return this._solid({ box: false, x, z, r, y0: y, y1: y + h, R: r, walk, see, owner, group }); }
  _solid(s) { s._st = 0; this.solids.add(s); this._grid(s, true); return s; }
  _grid(s, on) { for (let i = Math.floor((s.x - s.R) / CELL); i <= Math.floor((s.x + s.R) / CELL); i++) for (let j = Math.floor((s.z - s.R) / CELL); j <= Math.floor((s.z + s.R) / CELL); j++) { const k = key(i, j); let l = this.grid.get(k); if (on) { if (!l) this.grid.set(k, l = []); l.push(s); } else if (l) { const n = l.indexOf(s); if (n >= 0) l.splice(n, 1); } } }
  _near(x, z, r, fn) { if (!this.solids.size) return; const st = ++this._stamp; for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const l = this.grid.get(key(i, j)); if (l) for (const s of l) if (s._st !== st) { s._st = st; fn(s); } } }
  // 站得上去的最高地面（只看 maxY 以下）
  floorAt(x, z, maxY = 1e9) { let y = this.ground(x, z); this._near(x, z, .01, s => { if (!s.walk || s.y1 > maxY || s.y1 <= y) return; const dx = x - s.x, dz = z - s.z; if (s.box) { if (Math.abs(dx * s.c - dz * s.s) <= s.hx && Math.abs(dx * s.s + dz * s.c) <= s.hz) y = s.y1; } else if (dx * dx + dz * dz <= s.r * s.r) y = s.y1; }); return y; }
  // 建造用：這塊地放不放得下（撞到障礙物或角色就 false）
  free(x, z, r, { bodies = true } = {}) { let ok = true; this._near(x, z, r, s => { if (ok && this._pen(s, x, z, r, _o)) ok = false; }); if (ok && bodies) for (const b of this.bodies) if (Math.hypot(b.pos.x - x, b.pos.z - z) < r + b.r) return false; return ok; }
  // 圓和障礙物重疊多少；o 填推出方向和深度
  _pen(s, x, z, r, o) {
    const dx = x - s.x, dz = z - s.z; if (!s.box) { const d = Math.hypot(dx, dz), p = r + s.r - d; if (p <= 0) return false; o.x = d > 1e-6 ? dx / d : 1; o.z = d > 1e-6 ? dz / d : 0; o.p = p; return true; }
    const lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c, qx = clamp(lx, -s.hx, s.hx), qz = clamp(lz, -s.hz, s.hz); let nx = lx - qx, nz = lz - qz, d = Math.hypot(nx, nz), p; if (d > r) return false;
    if (d > 1e-6) { nx /= d; nz /= d; p = r - d; } else { const ex = s.hx - Math.abs(lx), ez = s.hz - Math.abs(lz); if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; p = ex + r; } else { nx = 0; nz = Math.sign(lz) || 1; p = ez + r; } }
    o.x = nx * s.c + nz * s.s; o.z = -nx * s.s + nz * s.c; o.p = p; return p > 1e-6;
  }
  _walls(b) { const p = b.pos; b.wall = false; this._near(p.x, p.z, b.r + .05, s => { if (s.y1 <= p.y + STEP_UP * (s.walk ? 1 : 0) + .01 || s.y0 >= p.y + b.h) return; if (this._pen(s, p.x, p.z, b.r, _o)) { p.x += _o.x * _o.p; p.z += _o.z * _o.p; b.wall = true; b.wallN = { x: _o.x, z: _o.z }; b.onWall?.(s, _o.x, _o.z); } }); const B = this.bounds; if (B) { const x = clamp(p.x, B.x0 + b.r, B.x1 - b.r), z = clamp(p.z, B.z0 + b.r, B.z1 - b.r); if (x !== p.x || z !== p.z) { p.x = x; p.z = z; b.wall = true; } } }
  // ── 每次邏輯 ──
  tick() {
    const world = this.engine?.time.world, L = this.bodies, n = L.length;
    for (let i = 0; i < n; i++) {
      const b = L[i]; if (b.fixed) continue; const dt = (b.clock || world)?.dt ?? STEP; if (dt === 0) continue; const p = b.pos, v = b.vel, k = b.kb; let mx = (v.x + k.x) * dt + b.shift.x, mz = (v.z + k.z) * dt + b.shift.z; b.shift.set(0, 0, 0); const f = Math.exp(-b.kbDrag * dt); k.x *= f; k.z *= f; if (Math.abs(k.x) + Math.abs(k.z) < .02) k.x = k.z = 0;
      const len = Math.hypot(mx, mz), sub = Math.max(1, Math.ceil(len / (b.r * .8))); mx /= sub; mz /= sub;                      // 衝很快時切小段，不會穿牆
      for (let s = 0; s < sub; s++) { const ox = p.x, oz = p.z; p.x += mx; p.z += mz; if (b.ghost) continue; if (len && b.grounded) { const up = this.ground(p.x, p.z) - p.y; if (up > STEP_UP) { p.x = ox; p.z = oz; b.wall = true; } } this._walls(b); }
      const fl = b.floor = b.ghost ? -1e9 : this.floorAt(p.x, p.z, p.y + STEP_UP); if (b.gravity) { if (!b.grounded || v.y > 0 || p.y > fl + .32) { if (b.grounded && v.y <= 0) v.y = 0; b.grounded = false; v.y -= this.g * b.gravity * dt; p.y += v.y * dt; if (p.y <= fl && v.y <= 0) { const imp = -v.y; p.y = fl; v.y = 0; b.grounded = true; b.onLand?.(imp); } } else { p.y = fl; v.y = 0; } }
    }
    // 互推：40 隻也才 780 對，直接兩兩比最快
    for (let i = 0; i < n; i++) { const a = L[i]; if (a.ghost || a.noPush) continue; for (let j = i + 1; j < n; j++) { const b = L[j], dx = b.pos.x - a.pos.x, R = a.r + b.r; if (dx > R || dx < -R) continue; const dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz; if (d2 >= R * R || b.ghost || b.noPush || b.pos.y > a.pos.y + a.h || a.pos.y > b.pos.y + b.h) continue; const d = Math.sqrt(d2) || .001, ia = a.fixed ? 0 : 1 / a.mass, ib = b.fixed ? 0 : 1 / b.mass, w = ia + ib; if (!w) continue; const q = (R - d) * .6 / w, nx = d2 ? dx / d : 1, nz = dz / d; a.pos.x -= nx * q * ia; a.pos.z -= nz * q * ia; b.pos.x += nx * q * ib; b.pos.z += nz * q * ib; a._mv = b._mv = true; a.onBump?.(b, nx, nz); b.onBump?.(a, -nx, -nz); } }
    for (let i = 0; i < n; i++) { const b = L[i]; if (b._mv) { b._mv = false; if (!b.fixed && !b.ghost) { this._walls(b); if (b.grounded) b.pos.y = this.floorAt(b.pos.x, b.pos.z, b.pos.y + STEP_UP); } } }
    this._shots(world?.dt ?? STEP);
  }
  // ── 命中判定。回傳 [{ body, dist, x, y, z, nx, nz }]，近的在前。nx,nz 是從攻擊者指向對方（受力方向）──
  _ok(b, mask, skip) { return (b.group & mask) && !b.noHit && (!skip || (b !== skip && b.owner !== skip)); }
  _res(b, x, z, d, y) { const l = d || 1; return { body: b, owner: b.owner, dist: d, x: b.pos.x - (b.pos.x - x) / l * b.r, y: clamp(y ?? b.pos.y + b.h * .6, b.pos.y, b.pos.y + b.h), z: b.pos.z - (b.pos.z - z) / l * b.r, nx: (b.pos.x - x) / l, nz: (b.pos.z - z) / l }; }
  // 扇形：刀劍橫掃。range 從角色中心算、half 是半角（弧度）。已經把對方身體半徑算進去
  fan(x, y, z, dirX, dirZ, range, half, { mask = G.ENEMY, below = .6, above = 2.2, skip = null } = {}) {
    const out = [], yaw = Math.atan2(dirX, dirZ); for (const b of this.bodies) { if (!this._ok(b, mask, skip) || b.pos.y > y + above || b.pos.y + b.h < y - below) continue; const dx = b.pos.x - x, dz = b.pos.z - z, d = Math.hypot(dx, dz); if (d - b.r > range) continue; if (half < Math.PI && d > b.r) { let a = Math.abs(Math.atan2(dx, dz) - yaw); if (a > Math.PI) a = Math.PI * 2 - a; if (a - Math.asin(Math.min(1, b.r / d)) > half) continue; } out.push(this._res(b, x, z, d, y + 1.1)); } return out.sort((a, b) => a.dist - b.dist);
  }
  circle(x, y, z, r, o) { return this.fan(x, y, z, 0, 1, r, Math.PI, o); }                                              // 全圓：爆炸、旋風
  // 膠囊：突刺、衝撞、長槍。a→b 線段加半徑
  capsule(ax, ay, az, bx, by, bz, r, { mask = G.ENEMY, skip = null } = {}) { const out = [], ux = bx - ax, uy = by - ay, uz = bz - az, L2 = ux * ux + uz * uz; for (const b of this.bodies) { if (!this._ok(b, mask, skip)) continue; const p = b.pos, t = L2 ? clamp(((p.x - ax) * ux + (p.z - az) * uz) / L2) : 0, qx = ax + ux * t, qy = ay + uy * t, qz = az + uz * t, d = Math.hypot(p.x - qx, p.z - qz); if (d > r + b.r || qy < p.y - r || qy > p.y + b.h + r) continue; const h = this._res(b, qx, qz, d, qy); h.dist = Math.sqrt(L2) * t; const l = Math.sqrt(L2); if (l) { h.nx = ux / l; h.nz = uz / l; } out.push(h); } return out.sort((a, b) => a.dist - b.dist); }
  // 射線：回傳最近一個 { dist, x, y, z, nx, ny, nz, body|solid|ground } 或 null。dir 要是單位向量；r 可加粗
  ray(ox, oy, oz, dx, dy, dz, max = 100, { mask = G.ENEMY, solids = true, ground = true, r = 0, skip = null, seeOnly = false } = {}) {
    let best = max, hit = null; const h2 = dx * dx + dz * dz;
    if (mask) for (const b of this.bodies) { if (!this._ok(b, mask, skip)) continue; const R = b.r + r, fx = ox - b.pos.x, fz = oz - b.pos.z, B = fx * dx + fz * dz, C = fx * fx + fz * fz - R * R; let t; if (C <= 0) t = 0; else { if (!h2 || B >= 0) continue; const D = B * B - h2 * C; if (D < 0) continue; t = (-B - Math.sqrt(D)) / h2; } if (t > best) continue; let y = oy + dy * t; if (y > b.pos.y + b.h + r && dy < 0) { t = (b.pos.y + b.h + r - oy) / dy; y = b.pos.y + b.h; if (t > best || Math.hypot(ox + dx * t - b.pos.x, oz + dz * t - b.pos.z) > R) continue; } if (y < b.pos.y - r || y > b.pos.y + b.h + r) continue; best = t; hit = { body: b, owner: b.owner, nx: 0, ny: 0, nz: 0 }; }
    if (solids && this.solids.size) this._walk(ox, oz, dx, dz, best, s => { if (seeOnly && !s.see) return; const t = this._raySolid(s, ox, oy, oz, dx, dy, dz, r, best); if (t !== null && t < best) { best = t; hit = { solid: s, owner: s.owner, nx: _n.x, ny: _n.y, nz: _n.z }; } });
    if (ground) { let t = null; if (oy <= this.ground(ox, oz)) t = 0; else { let a = 0; const st = dy < -.5 ? .4 : .8; while (a < best) { const b = Math.min(best, a + st), y = oy + dy * b; if (y <= this.ground(ox + dx * b, oz + dz * b) + r) { let lo = a, hi = b; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; oy + dy * m <= this.ground(ox + dx * m, oz + dz * m) + r ? hi = m : lo = m; } t = hi; break; } if (dy >= 0 && y > 60) break; a = b; } } if (t !== null && t < best) { best = t; hit = { ground: true, nx: 0, ny: 1, nz: 0 }; } }
    if (!hit) return null; hit.dist = best; hit.x = ox + dx * best; hit.y = oy + dy * best; hit.z = oz + dz * best; if (hit.body) { const l = Math.hypot(hit.x - hit.body.pos.x, hit.z - hit.body.pos.z) || 1; hit.nx = (hit.x - hit.body.pos.x) / l; hit.nz = (hit.z - hit.body.pos.z) / l; } return hit;
  }
  sees(ax, ay, az, bx, by, bz) { const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz) || 1; return !this.ray(ax, ay, az, dx / l, dy / l, dz / l, l, { mask: 0, seeOnly: true }); }     // 兩點之間有沒有牆或土坡擋住
  rayAll(ox, oy, oz, dx, dy, dz, max, r = 0) { const out = []; this._walk(ox, oz, dx, dz, max, s => { if (this._raySolid(s, ox, oy, oz, dx, dy, dz, r, max) !== null) out.push(s); }); return out; }
  _walk(ox, oz, dx, dz, max, fn) { const st = ++this._stamp; let i = Math.floor(ox / CELL), j = Math.floor(oz / CELL); const si = Math.sign(dx), sj = Math.sign(dz), tx = dx ? CELL / Math.abs(dx) : 1e9, tz = dz ? CELL / Math.abs(dz) : 1e9; let nx = dx ? ((i + (si > 0 ? 1 : 0)) * CELL - ox) / dx : 1e9, nz = dz ? ((j + (sj > 0 ? 1 : 0)) * CELL - oz) / dz : 1e9, t = 0; for (let g = 0; g < 200 && t <= max; g++) { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const l = this.grid.get(key(i + a, j + b)); if (l) for (const s of l) if (s._st !== st) { s._st = st; fn(s); } } if (nx < nz) { t = nx; nx += tx; i += si; } else { t = nz; nz += tz; j += sj; } if (!si && !sj) break; } }
  _raySolid(s, ox, oy, oz, dx, dy, dz, r, max) {
    const fx = ox - s.x, fz = oz - s.z; let t0 = 0, t1 = max, ax = 1; const slab = (o, d, lo, hi, a) => { if (Math.abs(d) < 1e-9) return o >= lo && o <= hi; let a0 = (lo - o) / d, a1 = (hi - o) / d; if (a0 > a1) [a0, a1] = [a1, a0]; if (a0 > t0) { t0 = a0; ax = a; } if (a1 < t1) t1 = a1; return t0 <= t1; };
    if (!slab(oy, dy, s.y0 - r, s.y1 + r, 1)) return null; if (s.box) { const lx = fx * s.c - fz * s.s, lz = fx * s.s + fz * s.c, ux = dx * s.c - dz * s.s, uz = dx * s.s + dz * s.c; if (!slab(lx, ux, -s.hx - r, s.hx + r, 0) || !slab(lz, uz, -s.hz - r, s.hz + r, 2)) return null; if (ax === 1) _n.set(0, -Math.sign(dy) || 1, 0); else if (ax === 0) _n.set(-Math.sign(ux) * s.c, 0, Math.sign(ux) * s.s); else _n.set(-Math.sign(uz) * s.s, 0, -Math.sign(uz) * s.c); return t0; }
    const R = s.r + r, A = dx * dx + dz * dz, B = fx * dx + fz * dz, C = fx * fx + fz * fz - R * R; if (C > 0) { if (!A) return null; const D = B * B - A * C; if (D < 0 || B >= 0) return null; const a = (-B - Math.sqrt(D)) / A, b = (-B + Math.sqrt(D)) / A; if (a > t0) { t0 = a; ax = 0; } if (b < t1) t1 = b; if (t0 > t1) return null; } if (ax === 0) _n.set((fx + dx * t0) / R, 0, (fz + dz * t0) / R); else _n.set(0, -Math.sign(dy) || 1, 0); return t0;
  }
  // ── 彈道 ──
  // onHit 打到人時 hit.body 有值，打到牆或地時 hit.solid／hit.ground 有值
  // shoot({ x,y,z, vx,vy,vz, g:重力倍率, r:粗細, life, mask, pierce:可穿幾個, owner, kind:'arrow', data, onHit(hit, shot), onEnd(shot, why) })
  // onHit 回傳 true＝繼續飛（例如無效命中）；穿透數自己會扣
  shoot(o) { const p = this.shots.get(); p.pos.set(o.x, o.y, o.z); p.prev.copy(p.pos); p.vel.set(o.vx, o.vy, o.vz); p.dir.copy(p.vel).normalize(); p.hit.clear(); p.g = o.g ?? 0; p.r = o.r ?? .08; p.life = o.life ?? 3; p.mask = o.mask ?? G.ENEMY; p.pierce = o.pierce ?? 0; p.owner = o.owner || null; p.kind = o.kind || 'arrow'; p.data = o.data; p.onHit = o.onHit; p.onEnd = o.onEnd; p.clock = o.clock || null; p.solids = o.solids ?? true; p.scale = o.scale ?? 1; return p; }
  _shots(wdt) {
    this.shots.each(p => {
      const dt = p.clock ? p.clock.dt : wdt; p.prev.copy(p.pos); if (!dt) return; if ((p.life -= dt) <= 0) { p.onEnd?.(p, 'time'); return this.shots.free(p); } p.vel.y -= this.g * p.g * dt; let left = p.vel.length() * dt; p.dir.copy(p.vel).normalize(); const d = p.dir;
      for (let k = 0; k < 8 && left > 1e-6; k++) {
        const o = p.pos; let best = null; for (const b of this.bodies) { if (!this._ok(b, p.mask, p.owner) || p.hit.has(b) || Math.abs(b.pos.x - o.x) > left + b.r + p.r || Math.abs(b.pos.z - o.z) > left + b.r + p.r) continue; const save = this._one(b, o, d, left, p.r); if (save !== null && (!best || save < best.dist)) best = { body: b, dist: save }; }
        const w = p.solids ? this.ray(o.x, o.y, o.z, d.x, d.y, d.z, best ? best.dist : left, { mask: 0, r: p.r * .5, seeOnly: true }) : null; if (w) { p.pos.addScaledVector(d, w.dist); const go = p.onHit?.(w, p); if (go && this.shots.live[p._pi] === p) { p.pos.addScaledVector(p.dir, .02); return; } if (p._pi !== undefined) { p.onEnd?.(p, 'wall'); this.shots.free(p); } return; }
        if (!best) { p.pos.addScaledVector(d, left); break; } p.pos.addScaledVector(d, best.dist); left -= best.dist; p.hit.add(best.body); const go = p.onHit?.({ body: best.body, owner: best.body.owner, dist: best.dist, x: p.pos.x, y: p.pos.y, z: p.pos.z, nx: d.x, ny: d.y, nz: d.z }, p); if (p._pi === undefined) return; if (go === true) continue; if (p.pierce-- <= 0) { p.onEnd?.(p, 'hit'); return this.shots.free(p); }
      }
    });
  }
  _one(b, o, d, max, r) { const R = b.r + r, fx = o.x - b.pos.x, fz = o.z - b.pos.z, A = d.x * d.x + d.z * d.z, B = fx * d.x + fz * d.z, C = fx * fx + fz * fz - R * R; let t = 0; if (C > 0) { if (!A || B >= 0) return null; const D = B * B - A * C; if (D < 0) return null; t = (-B - Math.sqrt(D)) / A; } const y = o.y + d.y * t; return t > max || y < b.pos.y - r || y > b.pos.y + b.h + r ? null : t; }
  // 用一個 InstancedMesh 畫同一種飛行物（模型要朝 +Z）。整種只花 1 個 draw call
  view(kind, geo, mat, max = 120, opt = {}) { const m = new Instances(geo, mat, max, { dynamic: true, receive: false, ...opt }); m.frustumCulled = false; this.engine.stage.add(m); this.engine.onFrame((dt, a) => { let n = 0; this.shots.each(p => { if (p.kind !== kind || n >= max) return; _q.setFromUnitVectors(_z, p.dir); m.setMatrixAt(n++, _m.compose(_v.lerpVectors(p.prev, p.pos, a), _q, _s.setScalar(p.scale))); }); m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }, 40); return m; }
}
const _o = { x: 0, z: 0, p: 0 }, _n = V(), _v = V(), _s = V(), _z = V().set(0, 0, 1), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

// 算出丟到 to 需要的初速。speed 給定時算仰角（high＝高拋）；打不到就用 45 度。g 是實際重力（24×倍率）
export function aimArc(from, to, speed, g, high = false) { const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || .001, h = to.y - from.y, s2 = speed * speed, D = s2 * s2 - g * (g * d * d + 2 * h * s2), a = D < 0 ? Math.PI / 4 : Math.atan((s2 + (high ? 1 : -1) * Math.sqrt(D)) / (g * d)); return { vx: dx / d * Math.cos(a) * speed, vy: Math.sin(a) * speed, vz: dz / d * Math.cos(a) * speed, ok: D >= 0 }; }
// 固定飛行時間的拋物線（火油罐、跳劈最好用）
export function lob(from, to, time, g) { return { vx: (to.x - from.x) / time, vy: (to.y - from.y) / time + g * time / 2, vz: (to.z - from.z) / time }; }
// 預告軌跡：回傳 n 個點
export function arcPoints(from, v, g, n = 16, dt = .06) { const a = []; for (let i = 0; i < n; i++) { const t = i * dt; a.push(new THREE.Vector3(from.x + v.vx * t, from.y + v.vy * t - g * t * t / 2, from.z + v.vz * t)); } return a; }
// 打移動目標的提前量：回傳要瞄準的點
export function lead(from, target, vel, speed) { const dx = target.x - from.x, dz = target.z - from.z, a = vel.x * vel.x + vel.z * vel.z - speed * speed, b = 2 * (dx * vel.x + dz * vel.z), c = dx * dx + dz * dz, D = b * b - 4 * a * c; let t = 0; if (D >= 0 && Math.abs(a) > 1e-6) { const r = Math.sqrt(D), t1 = (-b - r) / (2 * a), t2 = (-b + r) / (2 * a); t = Math.min(t1 > 0 ? t1 : 1e9, t2 > 0 ? t2 : 1e9); if (t > 3) t = 0; } return { x: target.x + vel.x * t, y: target.y, z: target.z + vel.z * t, t }; }
