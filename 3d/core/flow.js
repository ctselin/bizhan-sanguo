// 筆戰三國 v3 流場尋路（規則照 design/c-build.md 5.4）：60×60 格，每個兵種一張「到目標還要幾秒」的圖，幾十個敵人共用。
// 建築不是死路，是「要花幾秒拆」的路，一座只算一次。缺口會去擠、全封會挑最划算的地方拆、dps:0 的兵（騎兵）不拆只繞。
// 重算分格進行（一次邏輯最多 1800 格，約 0.2～2 毫秒），算完才整張換上，敵人和墨線永遠看同一張。
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1], DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2], SLICE = 1800;

export class Flow {
  // size 幾格、cell 一格幾公尺、x0,z0 左上角世界座標
  constructor(engine, { size = 60, cell = 1, x0 = -size * cell / 2, z0 = -size * cell / 2 } = {}) {
    const n = this.n = size, N = n * n; Object.assign(this, { engine, cell, x0, z0 }); this.ground = new Float32Array(N).fill(1); this.owner = new Array(N).fill(null); this.types = new Map(); this.version = 0; this.ms = 0; this.latency = 0; this._u = 0; this._job = null;
    this._H = new Int32Array(N * 8 + 16); this._K = new Float32Array(N * 8 + 16); this._hn = 0; this._off = engine?.onTick(() => this._work(SLICE), -30);
  }
  // 兵種。speed 公尺／秒；dps 對建築每秒傷害（0＝完全不拆）。
  // rule(建築, 兵種) 可以改規則，回傳 { free:true 當空地 | block:true 不能走 | wall:秒數 固定拆除時間 | slow:.5 走在上面只有 0.5 倍速、不用拆 }，不回傳＝照血量拆
  type(name, { goal, speed = 3, dps = 10, rule = null, cost = null } = {}) { if (!rule && cost) rule = o => { const c = cost(o); return c === undefined || c === null ? null : c === Infinity ? { block: true } : { wall: c / speed }; };      // cost 是舊寫法（格數）
    const N = this.n * this.n, t = { name, goals: [].concat(goal || []), speed, dps, rule, dist: new Float32Array(N).fill(Infinity), next: new Float32Array(N), wall: new Float32Array(N), step: new Float32Array(N), wall2: new Float32Array(N), step2: new Float32Array(N), dirty: false, since: 0, version: 0 }; this.types.set(name, t); for (let i = 0; i < (this._warm ? 1 : 6); i++) this.update(name); this._warm = true; return t; }      // 第一次多算幾遍，讓瀏覽器先編譯好，開打後才不會頓
  goal(name, ...g) { this.types.get(name).goals = g; this.touch(name); }
  idx(x, z) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i; }
  center(k, out = { x: 0, z: 0 }) { out.x = this.x0 + (k % this.n + .5) * this.cell; out.z = this.z0 + ((k / this.n | 0) + .5) * this.cell; return out; }
  // 地形：Infinity 不能走（河、大石），2＝要花兩倍時間（樹林）
  terrain(x, z, w, d, cost) { this._each(x, z, w, d, k => { this.ground[k] = cost; }); this.touch(); }
  // 建築佔地。owner 要有 hp（現在的血量）；null＝清掉。BuildGrid 會自己呼叫
  put(x, z, w, d, owner) { this._each(x, z, w, d, k => { this.owner[k] = owner; }); this.touch(); }
  _each(x, z, w, d, fn) { const c = this.cell, e = 1e-4; for (let zz = z - d / 2 + c / 2; zz < z + d / 2 - e; zz += c) for (let xx = x - w / 2 + c / 2; xx < x + w / 2 - e; xx += c) { const k = this.idx(xx, zz); if (k >= 0) fn(k); } }
  // 規則變了、血量變很多時叫一次。同一格裡叫很多次只會重算一次
  touch(name) { const now = this.engine ? this.engine.tickNo : 0; for (const t of this.types.values()) if (!name || t.name === name) { if (!t.dirty && this._job?.t !== t) t.since = now; t.dirty = true; } }
  update(name) { for (const t of this.types.values()) if (!name || t.name === name) { this._begin(t); this._run(Infinity); } }          // 馬上算完（開場用）
  get busy() { return !!this._job || [...this.types.values()].some(t => t.dirty); }
  _work(max) { if (!this._job) for (const t of this.types.values()) if (t.dirty) { this._begin(t); break; } if (this._job) { const t0 = performance.now(); this._run(max, this.engine?._manual ? 0 : t0 + 1.6); this.ms = performance.now() - t0; } }
  _begin(t) {
    const N = this.n * this.n, W = t.wall2, S = t.step2, O = this.owner, G = this.ground, D = t.next, base = this.cell / t.speed; t.dirty = false; D.fill(Infinity); this._hn = 0; this._job = { t }; let lo = null, lw = 0, ls = 1;
    for (let k = 0; k < N; k++) { const o = O[k]; let w = 0, s = G[k]; if (o) { if (o !== lo) { lo = o; const r = t.rule?.(o, t); lw = 0; ls = 1; if (r?.free) { } else if (r?.block) lw = Infinity; else if (r?.slow) ls = 1 / r.slow; else if (r?.wall !== undefined) lw = r.wall; else lw = t.dps > 0 ? (o.hp ?? 60) / t.dps : Infinity; } w = lw; s *= ls; } if (s === Infinity) w = Infinity; W[k] = w; S[k] = w === Infinity ? Infinity : s * base; }
    for (const g of t.goals) { const p = g?.pos || g, k = p ? this.idx(p.x, p.z) : -1; if (k >= 0) { D[k] = 0; this._push(k, 0); } }
  }
  _push(k, v) { const H = this._H, K = this._K; let i = this._hn++; while (i) { const p = (i - 1) >> 1; if (K[p] <= v) break; K[i] = K[p]; H[i] = H[p]; i = p; } K[i] = v; H[i] = k; }
  _run(max, until = 0) {
    const { t } = this._job, H = this._H, K = this._K, D = t.next, W = t.wall2, S = t.step2, O = this.owner, n = this.n; let c = 0;
    while (this._hn && c < max) {
      if (until && !(c & 63) && c && performance.now() > until) return;      // 慢手機：超過 1.6 毫秒就留到下一次
      const k = H[0], top = K[0], v = K[--this._hn], h = H[this._hn], hn = this._hn; let i = 0; for (;;) { let a = i * 2 + 1; if (a >= hn) break; if (a + 1 < hn && K[a + 1] < K[a]) a++; if (K[a] >= v) break; K[i] = K[a]; H[i] = H[a]; i = a; } K[i] = v; H[i] = h;
      if (top > D[k] + 1e-5) continue; c++; const x = k % n, y = (k - x) / n, dk = D[k], wk = W[k], sk = S[k] === Infinity ? this.cell / t.speed : S[k];
      // 敵人是從 q 走到 k：進入 k 那座建築時才加一次拆除時間
      for (let e = 0; e < 8; e++) { const a = x + DX[e], b = y + DZ[e]; if (a < 0 || b < 0 || a >= n || b >= n) continue; const q = b * n + a, wq = W[q]; if (wq === Infinity) continue; if (e > 3 && (wk > 0 || wq > 0 || W[y * n + a] > 0 || W[b * n + x] > 0)) continue; const nd = dk + DL[e] * (sk + S[q]) / 2 + (wk > 0 && wk !== Infinity && O[k] !== O[q] ? wk : 0); if (nd < D[q] - 1e-5) { D[q] = nd; this._push(q, nd); } }
    }
    if (this._hn) return; this._job = null;[t.dist, t.next] = [t.next, t.dist];[t.wall, t.wall2] = [t.wall2, t.wall];[t.step, t.step2] = [t.step2, t.step]; t.version = ++this.version; const E = this.engine; if (E) { this.latency = (E.tickNo - t.since) / 60; if (t.dirty) t.since = E.tickNo; E.emit('flow', t.name); }
  }
  // 這個人該往哪走。u 是單位物件（會在 u._flow 記住方向和卡住多久），每次邏輯叫一次。
  // 回傳 { x,z 單位方向, eta 還要幾秒, dist 約幾公尺, attack 要拆的建築或 null, stuck 完全沒有路 }
  dir(name, u, pos = u.pos || u) {
    const t = this.types.get(name), D = t.dist, n = this.n, now = this.engine ? this.engine.time.world.t : 0, f = u._flow ||= { x: 0, z: 0, dist: 0, eta: 0, attack: null, stuck: false, ax: 0, az: 0, lane: ((u.uid ?? this._u++) * .618 % 1) * 2 - 1, px: pos.x, pz: pos.z, pt: now, stall: 0 }; let k = this.idx(pos.x, pos.z); f.attack = null; f.stuck = false;
    if (k < 0) { const cx = this.x0 + n * this.cell / 2 - pos.x, cz = this.z0 + n * this.cell / 2 - pos.z, l = Math.hypot(cx, cz); f.x = cx / l; f.z = cz / l; f.dist = l; f.eta = l / t.speed; return f; }
    if (D[k] === Infinity || t.wall[k] > 0) { let b = Infinity, q = -1; for (let e = 0; e < 8; e++) { const m = this._at(k, DX[e], DZ[e]); if (m >= 0 && !(t.wall[m] > 0) && D[m] + DL[e] * .01 < b) { b = D[m] + DL[e] * .01; q = m; } } if (q < 0 && D[k] === Infinity) { f.stuck = true; f.x = f.z = 0; f.eta = f.dist = Infinity; return f; } if (q >= 0) k = q; }
    f.eta = D[k]; f.dist = D[k] * t.speed; let q = k, tx = pos.x, tz = pos.z, first = -1;
    // 沿著路往前看三格，朝看得到的最遠一格走：直線上不會一格一格折
    for (let s = 0; s < 3; s++) { const m = this.next(t, q); if (m < 0) break; const o = this.owner[m]; if (t.wall[m] > 0 && o !== this.owner[q]) { if (!s || Math.hypot(this.center(m, _c).x - pos.x, _c.z - pos.z) < this.cell * 1.7) f.attack = o; if (s) break; } if (s && !this._line(t, pos, m)) break; first = q = m; this.center(m, _c); tx = _c.x; tz = _c.z; }
    // 每個人走自己的一條線（左右最多偏 1.3 格），旁邊過不去就擠回中間
    if (f.dist > 4 * this.cell && !f.attack && first >= 0) { const ex = tx - pos.x, ez = tz - pos.z, el = Math.hypot(ex, ez) || 1; for (let w = 1.3; w > .3; w -= .5) { const ox = tx - ez / el * f.lane * w * this.cell, oz = tz + ex / el * f.lane * w * this.cell, m = this.idx(ox, oz); if (m >= 0 && !(t.wall[m] > 0) && t.step[m] < Infinity && this._line(t, pos, m)) { tx = ox; tz = oz; break; } } }
    // 0.75 秒前進不到 0.25 公尺：先換邊擠，再不行就打旁邊的障礙
    if (now - f.pt >= .75) { const mv = Math.hypot(pos.x - f.px, pos.z - f.pz); if (mv < .25 && f.dist > 2.5 && !f.attack) { f.stall++; f.lane = -f.lane || .7; } else f.stall = 0; f.px = pos.x; f.pz = pos.z; f.pt = now; } if (f.stall >= 2 && t.dps > 0 && !f.attack) { let b = 1.9 * this.cell; for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const m = this._at(k, a, c); if (m < 0 || !(t.wall[m] > 0) || t.wall[m] === Infinity || !this.owner[m]) continue; this.center(m, _c); const d = Math.hypot(_c.x - pos.x, _c.z - pos.z); if (d < b) { b = d; f.attack = this.owner[m]; tx = _c.x; tz = _c.z; } } }
    let dx = tx - pos.x, dz = tz - pos.z, l = Math.hypot(dx, dz); if (l > 1e-3) { dx /= l; dz /= l; const s = f.ax || f.az ? .18 : 1; f.ax += (dx - f.ax) * s; f.az += (dz - f.az) * s; l = Math.hypot(f.ax, f.az); if (l > .2) { f.x = f.ax / l; f.z = f.az / l; } else { f.x = f.ax = dx; f.z = f.az = dz; } } return f;
  }
  _at(k, a, b) { const n = this.n, i = k % n + a, j = (k / n | 0) + b; return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; }
  // 下一格＝走過去再到目標總秒數最少的鄰格（跟算流場用同一條規則，所以墨線和實際走法一定一致）
  next(t, k) { const D = t.dist, W = t.wall, S = t.step, O = this.owner; let b = D[k] === Infinity ? Infinity : D[k] + 1e-3, q = -1; for (let e = 0; e < 8; e++) { const m = this._at(k, DX[e], DZ[e]); if (m < 0 || D[m] >= D[k] || W[m] === Infinity) continue; if (e > 3 && (W[k] > 0 || W[m] > 0 || W[this._at(k, DX[e], 0)] > 0 || W[this._at(k, 0, DZ[e])] > 0)) continue; const c = D[m] + DL[e] * (S[m] + S[k]) / 2 + (W[m] > 0 && O[m] !== O[k] ? W[m] : 0); if (c < b) { b = c; q = m; } } return q; }
  _line(t, p, m) { this.center(m, _d); const dx = _d.x - p.x, dz = _d.z - p.z, l = Math.hypot(dx, dz) || 1, px = -dz / l * .32, pz = dx / l * .32; for (let s = .4; s < l; s += .4) for (let e = -1; e < 2; e += 2) { const k = this.idx(p.x + dx * s / l + px * e, p.z + dz * s / l + pz * e); if (k < 0 || t.wall[k] > 0) return false; } return true; }
  // 從某點到目標的路（畫墨線用）。回傳 [{x,z,wall:要拆的建築或 null}]，陣列上有 .time 總秒數
  path(name, x, z, max = 240) { const t = this.types.get(name), P = [{ x, z, wall: null }]; let k = this.idx(x, z), last = null; const time = k >= 0 ? t.dist[k] : Infinity; while (k >= 0 && t.dist[k] > 0 && P.length < max) { const m = this.next(t, k); if (m < 0) break; const c = this.center(m), o = t.wall[m] > 0 ? this.owner[m] : null; P.push({ x: c.x, z: c.z, wall: o && o !== last ? o : null }); last = o; k = m; } for (let r = 0; r < 2; r++) for (let i = 1; i < P.length - 1; i++) { P[i].x = (P[i - 1].x + P[i].x * 2 + P[i + 1].x) / 4; P[i].z = (P[i - 1].z + P[i].z * 2 + P[i + 1].z) / 4; } P.time = time; return P; }
  reach(name, x, z) { const k = this.idx(x, z); return k >= 0 && this.types.get(name).dist[k] < Infinity; }
  dispose() { this._off?.(); }
}
const _c = { x: 0, z: 0 }, _d = { x: 0, z: 0 };
