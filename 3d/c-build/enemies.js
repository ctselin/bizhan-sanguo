// 黃巾步兵：照流場走、撞牆就拆或繞、被呆木人騙、掉進坑、被樹砸。人物用 chars/bandit.glb（群體合批）。
import { THREE, clamp } from '../core/engine.js';
import * as zh from '../core/zh.js';
import { cry } from './data/glyphs.js';
import { TUNE } from './data/level1.js';
import { bow, ride, mount, off, fall } from './troops.js';
import { loadHorses } from './horse.js';
import { height } from './world.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), T = TUNE.foot;
const TINT = new THREE.Color();                                     // 超過 1＝比原色亮，遠處和夜裡才看得清楚
const GAIT = { foot: { idle: 'idleSpear', run: 'runSpear' }, bow: { idle: 'idleBow', run: 'runBow' }, horse: { idle: 'idleSpear', run: 'runSpear' } }, PLAIN = { idle: 'idle', run: 'run' };      // PLAIN：動作檔沒載到時，替代動作只有這兩個
export class Foes {
  constructor(g) { this.g = g; this.list = []; this.kills = 0; this.trapKills = 0; this.passed = []; this.horses = []; this.known = new Set(); }
  // 兵種：步兵拿長矛、弓手拿弓、騎兵拿槍；站姿和跑姿各自不同，俯視縮小也分得出來
  async load() { const C = this.g.chars; await loadHorses(this.g); const fat = async (f, x, y, z) => { const o = await C._gear(`gear/${f}.glb`); o?.traverse(m => { if (m.isMesh) { m.geometry = m.geometry.clone(); m.geometry.scale(x, y, z); } }); return o; };      // 俯視看得清楚：兵器加粗
    await Promise.all([['foot', 'bandit-spear.glb', 24, 'main', ['en_spear', 2, 1.08, 2]], ['bow', 'bandit-archer.glb', 8, 'offhand', ['en_bow', 1.9, 1.2, 1.2]], ['horse', 'bandit-rider.glb', 10, 'main', ['en_lance', 2, 1, 2]]].map(async ([id, url, max, slot, w]) => C.define(id, { url, crowd: true, max, gear: { [slot]: await fat(...w) }, dummy: { gear: 'soldier', oneMaterial: true, color: 0x3c5a78 } }))); for (const id of ['foot', 'bow', 'horse']) for (const m of C.types.get(id).crowd.meshes) { const u = m.material.userData.u?.uRim; if (u) u.value *= 1.8; } }
  spawn(x, z, o = {}) {
    const g = this.g, r = g.engine.rng, K = o.kind === 'bow' || o.kind === 'horse' ? o.kind : 'foot', c = g.chars.spawn(K, { x, z, yaw: Math.atan2(-x, -z), tint: TINT.set(r.pick([0xffffff, 0xf2dfb0, 0xd6e2f0])).multiplyScalar(g.night.on ? 2 : 1.45), scale: r.range(.97, 1.05) }); c.attach({ group: g.G.ENEMY, mass: 1 }); c.foe = true; Object.assign(c.data, { sn: this.sn = (this.sn || 0) + 1, hp: TUNE[K].hp, stun: 0, cd: .3, ink: 0, aggro: 0, roll: false, tint: TINT.clone(), from: z, tr: [], trT: 0, gait: g.chars.meta[GAIT[K].run] ? GAIT[K] : PLAIN, ...o }); c.play(c.data.gait.idle, { fade: 0 }); this.list.push(c); c.ring = g.marks.add({ kind: 'foe', follow: c, r: .62, k: .85 });
    c.on('hit', e => { if (e.clip === 'poleAtk1') this._strike(c); }); c.on('step', () => { if (r.chance(.3)) g.sfx.step('dirt', c.pos, .4); }); if (K === 'horse') mount(this, c); return c;
  }
  squad(n, x, z, o = {}) { const L = []; for (let i = 0; i < n; i++) L.push(this.spawn(x + (i % 3 - 1) * 1.1, z - Math.floor(i / 3) * 1.4 - (i % 2) * .5, o)); this.g.sfx.play('hey', { pos: V(x, 1, z) }); this.g.log('spawn', { n, x, z }); return L; }
  // ── 受傷 ──
  hurt(c, d, nx, nz, { power = 1, push = 3, heavy = false, by = '', soft = false } = {}) {
    const g = this.g, D = c.data; if (g.over) return; if (D.boss) return D.boss.hurt(d, nx, nz, { by, heavy }); if (D.hp <= 0 || !c.alive) return; D.hp -= d; D.lastBy = by; g.fx.number(d, V(c.pos.x, 2 - (c.sink || 0), c.pos.z), { key: c.uid, crit: heavy }); if (by === 'hero' || by === 'shot') D.aggro = T.aggroSec;
    if (D.hp <= 0) return this._die(c, nx, nz, heavy); c.flash(soft ? 0xff9040 : 0xffffff); if (soft) return; D.wind?.end(); D.wind = null; D.draw = 0; if (D.mounted) { if (heavy && by !== 'hero') return fall(this, c, by, 0); if (D.st === 'warn') D.st = ''; return; } if (D.stun > 0) return; if (!D.pit) { this._reel(c, nx, nz, power, heavy); c.body.push(nx, nz, push); }
  }
  // 挨打往哪邊歪：從背後、左邊、右邊來的各有動作，重的往外退一大步
  _reel(c, x, z, power, heavy) { const l = Math.hypot(x, z) || 1, s = Math.sin(c.yaw), k = Math.cos(c.yaw), lx = (x * k - z * s) / l, lz = (x * s + z * k) / l; c.react(x, z, { power, anim: lz > .5 ? 'hitB' : heavy ? 'hitOut' : power > 1.4 ? 'hitLow' : lx > 0 ? 'hitL' : 'hitR' }); }
  // 同一種陷阱 1.2 秒內打倒三個以上＝「一次」
  _many(by, p) { const g = this.g, t = g.engine.time.world.t, L = this.multi ||= {}, q = (L[by] || []).filter(x => x <= t && t - x < 1.2); q.push(t); L[by] = q; if (q.length >= 3 && g.boom('轟', p)) L[by] = []; }
  _die(c, nx, nz, heavy) {
    const g = this.g, D = c.data, p = V(c.pos.x, 1.1, c.pos.z); if (D.mounted) off(this, c, 'hit', .5); D.wind?.end(); c.ring.remove(); c.body.noHit = c.body.noPush = true; if (!D.pit) c.body.push(nx || .01, nz || .01, heavy ? 6 : 5); this.kills++; const trap = /^(tree|rock|fire|pit|jian|lubu)$/.test(D.lastBy) || !!D.pit; if (trap) { this.trapKills++; this._many(D.pit ? 'pit' : D.lastBy, p); } g.ink(/tree|rock/.test(D.lastBy) ? 10 : trap ? 6 : 3); c.play(heavy ? 'knockdown' : 'death', { fade: .05, next: null }); g.fx.kill(p, V(nx, .4, nz), { level: heavy ? 3 : 2, cloth: '#e6b02c' }); g.sfx.play('kill', { pos: p, level: heavy ? 4 : 2 }); g.log('kill', { by: D.lastBy, id: c.uid }); g.emit('kill', c);
    const sn = D.sn, same = () => c.alive && c.data.sn === sn;      // 人偶會回收再用：重來以後同一個人偶可能已經是下一個敵人，舊的「倒地收走」不能把他收掉
    g.later(heavy ? 1.1 : 1.3, () => { if (!same()) return; g.fx.inkMark(V(c.pos.x, 0, c.pos.z), { r: 1, life: 3 }); const s0 = c.sink || 0; g.tween(.45, k => { if (same()) c.sink = s0 + k * .7; }, { done: () => { const i = same() ? this.list.indexOf(c) : -1; if (i < 0) return; this.list.splice(i, 1); c.remove(); } }); }, g.engine.time.world);
  }
  clear() { for (const c of this.list) { c.data.wind?.end(); c.ring.remove(); c.remove(); } this.list.length = 0; for (const h of this.horses) if (!h.dead) h.dispose(); this.horses.length = 0; this.known.clear(); this.order = null; }
  // 暗坑蓋著草，看起來像路：前面 4 公尺、左右 2.4 公尺內有暗坑就往上面走過去
  _lure(c, q) { for (const p of this.g.build.pits) { if (p.open || p.left <= 0) continue; const x = p.x - c.pos.x, z = p.z - c.pos.z, a = x * q.x + z * q.z, s = Math.abs(x * q.z - z * q.x); if (a > .2 && a < 4 && s < 2.4 && s > .4) { const l = Math.hypot(x, z), k = { x: q.x + x / l * 1.4, z: q.z + z / l * 1.4 }, m = Math.hypot(k.x, k.z) || 1; k.x /= m; k.z /= m; return k; } } return q; }
  // 這一點上有沒有立著的拒馬
  jianAt(x, z) { const o = this.g.build.grid.at(x, z); return o && o.name === '尖' && o.built >= 1 ? o : null; }
  // 撤退：每個人往自己的入口跑，化成墨煙
  retreat() { for (const c of [...this.list]) if (!c.data.boss && c.data.hp > 0) this.flee(c); }
  flee(c) { const g = this.g, D = c.data; if (D.mounted) off(this, c, 'gallop', 0); D.stun = 0; D.pit = 0; c.body.fixed = false; c.body.ghost = true; c.body.gravity = 0; let t = 1.4 + Math.random() * 1.6; const l = Math.hypot(c.pos.x, c.pos.z) || 1, x = c.pos.x / l, z = c.pos.z / l; D.script = (c, dt) => { c.body.vel.y = 0; c.body.pos.y = height(c.pos.x, c.pos.z); c.body.vel.x = x * 4.6; c.body.vel.z = z * 4.6; c.face(x, z, 8); c.locomote(c.body.vel.x, c.body.vel.z, c.data.gait); if ((t -= dt) <= 0) { D.script = () => {}; D.hp = 0; g.fx.kill(V(c.pos.x, 1.1, c.pos.z), V(x, .4, z), { level: 2, cloth: '#e6b02c' }); c.ring.remove(); g.engine.after(.05, () => { const i = this.list.indexOf(c); if (i >= 0) { this.list.splice(i, 1); c.remove(); } }); } }; if (!c.base.loop) c.play('idle', { fade: .1 }); }
  see(a, b) { const p = this.g.physics, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return !p.ray(a.x, 1.3, a.z, dx / l, 0, dz / l, l, { mask: 0, ground: false, seeOnly: true }); }
  frame(dt) { for (const c of this.list) { const M = c.data.horse; if (M && c.data.mounted) { M.frame(dt, c); c.sink = -M.seat; } } for (let i = this.horses.length; i--;) { const h = this.horses[i]; if (h.dead || h.free !== undefined && !h.frame(dt)) this.horses.splice(i, 1); } }
  // 路口沒牆擋、一路衝進來的那一隊，會更多人一起砍旗
  flagRoom(c) { return this._crew(this.flagO, c.data.squad?.rush ? TUNE.rushCrew : TUNE.flagCrew, c); }
  // 這座牆（或帥旗）還擠得下一個人來拆嗎
  _crew(o, max, c) { const U = o._us ||= new Map(), T = this._n; for (const [q, t] of U) if (T - t > 2.4 || q.data.hp <= 0 || !q.alive) U.delete(q); if (!U.has(c) && U.size >= max) return false; U.set(c, T); return true; }
  // 掉進坑裡：−30（一般步兵血 30，留 12 讓他卡著，看得到人在坑裡掙扎），卡 6 秒
  trap(c, p) {
    const g = this.g, D = c.data; if (D.boss) return D.boss.pit(); if (D.mounted) { return fall(this, c, 'pit'); } D.pit = 6; D.wind?.end(); D.wind = null; D.script = null; c.body.warp(p.x + (p.left - 1) * .55, c.pos.y, p.z + (p.left % 2 ? .35 : -.35)); c.body.fixed = true; g.fx.dustRing(V(p.x, .1, p.z), 1.6); g.fx.debris(V(p.x, .3, p.z), UP, 12, 4.5, 'wood', 1.8, 1); g.sfx.play('bodyHit', { pos: c.pos, level: 3 }); g.sfx.play('hey', { pos: c.pos, pitch: 5 }); c.play('hitF', { fade: .04 }); g.tween(.22, k => { c.sink = k * .7; }); g.later(.6, () => { if (D.pit && D.hp > 0) this.say(c, '救命！', 'white', 2.2); }, g.engine.time.world); this.hurt(c, 18, 0, 0, { by: 'pit', heavy: true });
    if (!this.pitted) { this.pitted = true; g.focus = { x: p.x, z: p.z, k: .4, t: .9 }; g.engine.time.slow(.3, .4); g.fx.word(cry('坑！'), V(p.x, 2.2, p.z), { size: 1.1, color: 'gold', hold: .6 }); g.log('trapKill', { ch: '坑' }); }
  }
  // ── 揮刀那一下 ──
  _strike(c) {
    const g = this.g, D = c.data, t = D.hitT; if (c.base?.name === 'poleAtk1') c.base.speed = 1; D.wind = null; if (!t || D.hp <= 0) return; const f = c.fwd; g.sfx.swing(1, c.pos);
    if (t === 'hero') { const h = g.hero.h, w = D.sw, x = h.pos.x - w.x, z = h.pos.z - w.z, d = Math.hypot(x, z); if (d <= T.fan.r && x * w.fx + z * w.fz >= Math.cos(T.fan.a) * d) g.hero.hurt(T.dmg, f.x, f.z); }
    else if (t === 'flag') g.hitFlag(TUNE.flagHit, c); else if (t.name === 'trunk') { if (t.live) g.world.hitTrunk(t, T.bdmg); g.sfx.play('hitWood', { pos: c.pos, level: 2 }); } else if (t.name === '明坑') { if (g.build.pits.includes(t.pit)) g.build.fillPit(t.pit, T.bdmg); }
    else if (g.build.grid.items.has(t.id)) { t.fooled = (t.fooled || 0) + 1; g.build.hurt(t, T.bdmg, f.x, f.z, true); if (t.ch === '呆') g.sfx.play('hitWood', { pos: V(t.x, 1, t.z), level: 3, pitch: 3 }); }
  }
  _swing(c, what) { const g = this.g, D = c.data, f = c.fwd; D.cd = T.cd; D.hitT = what; c.play('poleAtk1', { fade: .1, speed: .125 / T.wind }); if (what !== 'hero') return; D.sw = { x: c.pos.x, z: c.pos.z, fx: f.x, fz: f.z }; D.wind = g.fx.warn({ shape: 'fan', pos: V(c.pos.x, 0, c.pos.z), dir: V(f.x, 0, f.z), r: T.fan.r, ang: T.fan.a * 2, time: T.wind, clock: c }); g.log('telegraph', { id: c.uid }); }
  say(c, t, color = 'gold', sec = 1.3) { const q = this.g.fx.tag(cry(t), () => V(c.pos.x, 2.55 - (c.sink || 0), c.pos.z), { h: .5, color }); this.g.engine.after(sec, () => q.remove()); }
  tick(dt) {
    this._n = (this._n || 0) + dt; this.flagO ||= {}; if (this.order && (this.order.t -= dt) <= 0) this.order = null; const g = this.g, h = g.hero.h, now = g.engine.time.world.t, dais = g.build.dais; for (const o of dais) { if (o.fooled && !o.f0) o.f0 = now; if (o.f0 && now - o.f0 > 6 && !o.known) { o.known = true; g.fx.word(cry('假的！'), V(o.x, 2.8, o.z), { size: .7, color: 'red' }); g.log('daiKnown', {}); } }
    for (const c of this.list) {
      const D = c.data, b = c.body, stop = () => { b.vel.x = b.vel.z = 0; }; if (D.boss) { if (g.night.on) { if ((D.trT -= dt) <= 0) { D.trT = .35; D.tr.push([c.pos.x, c.pos.z]); } } D.boss.tick(dt); continue; } if (D.hp <= 0 || !c.alive) { stop(); continue; } c.ring.x = c.pos.x; c.ring.z = c.pos.z; c.ring.on = !D.pit && !D.busy; D.busy = false; if (D.cd > 0) D.cd -= dt; if (g.night.on) { const f = clamp((20 - Math.hypot(c.pos.x - g.hero.h.pos.x, c.pos.z - g.hero.h.pos.z)) / 3, .22, 1); c.color.copy(D.tint).multiplyScalar(f); } if (D.ink > 0) D.ink -= dt; if ((D.trT -= dt) <= 0 && D.tr.length < 150) { D.trT = .35; D.tr.push([c.pos.x, c.pos.z]); } if (D.aggro > 0) D.aggro -= dt;
      if (D.pit) { stop(); D.pit -= dt; if (D.pit < 5.6) c.sink = .62 + Math.abs(Math.sin(D.pit * 5)) * .16; if (c.base.loop && !c.isPlaying('cheer')) c.play('cheer', { fade: .2, speed: 1.6 }); if (D.pit <= 0) { D.pit = 0; b.fixed = false; g.tween(.35, k => { c.sink = (1 - k) * .7; }); c.play(c.data.gait.idle); b.warp(c.pos.x, c.pos.y, c.pos.z + 1.7); this.kills++; this.trapKills++; D.lastBy = 'pit'; g.ink(6); this.say(c, '我不打了！', 'white', 2.2); g.sfx.play('hey', { pos: c.pos, pitch: 6 }); g.log('quit', { id: c.uid }); this.flee(c); } continue; }
      if (D.script) { D.script(c, dt); continue; } if (D.stun > 0) { D.stun -= dt; stop(); continue; } if (D.mounted) { ride(this, c, dt); continue; } if (!c.base.loop && !(D.draw > 0)) { stop(); continue; } if (D.kind === 'bow') { bow(this, c, dt); continue; }
      const on = g.build.slowAt(c.pos.x, c.pos.z), sp = T.speed * (D.ink > 0 ? .5 : 1) * on * (D.squad?.rush && Math.hypot(c.pos.x, c.pos.z) > 3 ? TUNE.rush : 1); if (on === .5 && (D.prick = (D.prick || 0) + dt) > .5) { D.prick = 0; this.hurt(c, 2, 0, 0, { soft: true, by: 'jian' }); if (D.hp <= 0) continue; }
      // 目標順序：呆木人 → 被惹到就追主角 → 帥旗
      let t = null, tx = 0, tz = 0, reach = 1.35, bd = 8; for (const o of dais) { if (o.known) continue; const d = Math.hypot(o.x - c.pos.x, o.z - c.pos.z); if (d < bd) { bd = d; t = o; tx = o.x; tz = o.z; } } if (t && !D.fool) { D.fool = true; g.log('lured', { id: c.uid }); this.say(c, '？'); g.sfx.play('hey', { pos: c.pos, pitch: 3 }); }
      if (!t) { const d = c.distTo(h.pos); if (d < T.aggro && !D.roll && !D.calm) { D.roll = true; if (D.angry || g.engine.rng.chance(.5)) D.aggro = T.aggroSec; } if (d > T.aggro + 2) D.roll = false; if (D.aggro > 0 && g.hero.down <= 0 && this._clear(c.pos, h.pos)) { t = 'hero'; tx = h.pos.x; tz = h.pos.z; reach = 1.45; } }
      if (!t && this.order?.type === 'gate' && !D.mounted) { const o = g.build.grid.near(c.pos.x, c.pos.z, 7, o => /柵/.test(o.name) && o.built >= 1); if (o) { t = o; tx = o.x; tz = o.z; reach = 1.5; } }
      if (t) {
        D.busy = t !== 'hero';
        const dx = tx - c.pos.x, dz = tz - c.pos.z, d = Math.hypot(dx, dz) || 1; if (d <= reach) { stop(); c.face(dx, dz, 9); if (D.cd <= 0) this._swing(c, t); else c.locomote(0, 0, c.data.gait); continue; }
        if (t === 'hero' || this._clear(c.pos, { x: tx - dx / d, z: tz - dz / d })) { b.vel.x = dx / d * sp; b.vel.z = dz / d * sp; c.face(dx, dz, 9); c.locomote(b.vel.x, b.vel.z, c.data.gait); continue; }
      }
      const q = g.flow.dir('foot', c); if (Math.hypot(c.pos.x, c.pos.z) < 1.7) { stop(); c.face(-c.pos.x, -c.pos.z, 9); if (this.flagRoom(c) && D.cd <= 0) this._swing(c, 'flag'); else c.locomote(0, 0, c.data.gait); continue; }
      if (q.attack) { const o = q.attack, tr = o.name === 'trunk'; b.vel.x = q.x * .5; b.vel.z = q.z * .5; c.face(tr ? q.x : clamp(o.x - c.pos.x, -1, 1), tr ? q.z : o.z - c.pos.z, 8); if (this._crew(o, TUNE.crew, c) && D.cd <= 0) this._swing(c, o); else c.locomote(0, 0, c.data.gait); continue; }
      const v = this._lure(c, q); b.vel.x = v.x * sp; b.vel.z = v.z * sp; c.face(v.x, v.z, 8); c.locomote(b.vel.x, b.vel.z, c.data.gait);
      if (D.from < -9.5 && c.pos.z >= -9.5) { this.passed.push(+c.pos.x.toFixed(2)); g.log('enter', { x: +c.pos.x.toFixed(2) }); } D.from = c.pos.z;
    }
  }
  _clear(a, b) { const p = this.g.physics, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return !p.ray(a.x, .7, a.z, dx / l, 0, dz / l, l, { mask: 0, ground: false, r: .15 }); }
}
