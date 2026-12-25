// 敵人：步兵、盾兵、弓手、油罐兵。走路（流場）、圍攻位、預兆、受傷、著火、擊飛、倒地。
import { THREE, Instances, clamp, wrapPi } from '../core/engine.js';
import { G } from '../core/physics.js';
import { Flow } from '../core/flow.js';
import { T } from './tune.js';
import { club, doorShield, pick, stuckGeo, boltGeo } from './models.js';

const D = Math.PI / 180, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), COLORS = { inf: ['#ffffff', '#e6d3b4', '#cfd6c4', '#e0c2a8'], shield: ['#c9b6a6', '#bfb29a'], archer: ['#cfe0c0', '#dbe6cc'], bomber: ['#ffd2a8', '#f6c08c'] }, RED = [3.4, .5, .36], ORANGE = [3.6, 1.5, .3], MELEE = new Set(['inf', 'shield']);
// 兵種站姿：縮小看也分得出來。盾兵舉盾、弓手持弓、油罐兵抱著重東西；盾被打掉就回到一般站姿
const GAIT = { shield: { idle: 'idleShield', run: 'runShield' }, archer: { idle: 'idleBow', run: 'runBow' }, bomber: { idle: 'idleHeavy', run: 'runHeavy' } }, WALK = { idle: 'idleShield', run: 'walk' };
export const LIFT = { real: 2.5, paint: 1.9, cel: 1.9 };                       // 夜裡把敵人提亮，一眼看得到
let uid = 0;

export class Foes {
  constructor(S) { this.S = S; this.list = []; this.corpses = []; this.stuck = []; }
  async load() {
    const { chars, engine: E, physics } = this.S, url = k => pick([`bandit${k}.glb`, 'bandit.glb']), art = E.art.name;
    await chars.define('inf', { url: await url(''), crowd: true, max: 30, gear: { main: club() } });
    await chars.define('shield', { url: await url('-shield'), crowd: true, max: 14, scale: 1.06, gear: { main: club(), chest: doorShield() } });
    await chars.define('bare', { url: await url('-shield'), crowd: true, max: 14, scale: 1.06, gear: { main: club() } });       // 盾被燒掉以後
    await chars.define('archer', { url: await url('-archer'), crowd: true, max: 14, gear: { offhand: 'gear/en_bow.glb' } });
    await chars.define('bomber', { url: await url('-bomber'), crowd: true, max: 14, gear: { main: 'gear/en_torch.glb', offhand: 'gear/en_jar.glb' } });
    await chars.define('flee', { url: await url(''), crowd: true, max: 26, gear: {} });          // 打贏以後丟下兵器逃跑的人
    // 弓手的箭：紅尾，和自己的箭分得開
    { const m = physics.view('earrow', boltGeo(1.1, .06), new THREE.MeshBasicMaterial({ color: new THREE.Color(...(art === 'real' ? [3, .7, .45] : [1.2, .32, .22])), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), 30); m.userData.artSkip = true; m.renderOrder = 4; }
    // 瞄準線（弓手）和橘色虛線（油罐兵衝糧倉）：同一片長方形，各 1 個 draw call
    const strip = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, .5), flat = o => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
    const lay = (max, o, ord) => { const m = new Instances(strip(), flat(o), max, { dynamic: true, receive: false, color: true }); m.castShadow = false; m.frustumCulled = false; m.userData.artSkip = true; m.renderOrder = ord; E.stage.add(m); return m; };
    this.laser = lay(14, { opacity: .85, blending: THREE.AdditiveBlending }, 7); this.dash = lay(64, { opacity: .85, depthTest: false }, 3); this.warm = new THREE.Color(art === 'real' ? 0xff8a1c : 0xff9a2a);          // 地上的虛線：橘色是油罐兵的路，藍色是「往這邊走」
    this.arrows = new Instances(stuckGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, emissive: 0x3a2c1c }), 40, { dynamic: true, receive: false }); this.arrows.frustumCulled = false; E.stage.add(this.arrows);
    // 流場：1 公尺一格
    const f = this.flow = new Flow(E, { size: 56, cell: 1, x0: -28, z0: -28 }), hw = T.camp.w / 2, hd = T.camp.d / 2;
    for (const s of [-1, 1]) { f.terrain(s * 11.5, -hd, 19, 2, Infinity); f.terrain(s * 11.5, hd, 19, 2, Infinity); f.terrain(hw, s * 8.5, 2, 13, Infinity); f.terrain(-hw, s * 8.5, 2, 13, Infinity); }
    f.terrain(0, 0, 6, 5, Infinity); for (const s of physics.solids) if (!s.box && s.R < 2 && s.R > .5 && Math.abs(s.x) < hw && Math.abs(s.z) < hd) f.terrain(s.x, s.z, s.R * 2, s.R * 2, Infinity);
    f.type('hero', { goal: { x: 6, z: 0 }, speed: 3.2, dps: 0 }); f.type('gran', { goal: [{ x: 3.5, z: 0 }, { x: -3.5, z: 0 }, { x: 0, z: 3.5 }, { x: 0, z: -3.5 }], speed: 4.4, dps: 0 }); f.type('out', { goal: Object.values(T.gates).map(g => ({ x: g.x - g.nx, z: g.z - g.nz })), speed: 4.4, dps: 0 });
  }
  pathChanged() { const f = this.flow; for (const [x, z] of T.sacksAt) f.terrain(x, z, 2, 2, this.S.camp.sacks.some(s => s.alive && s.x === x && s.z === z) ? Infinity : 1); }
  reset() { for (const f of [...this.list]) this.remove(f); for (const c of this.corpses) c.c.remove(); this.corpses.length = 0; this.stuck.length = 0; this.pathChanged(); this._goal = 0; this._sort = 0; this._gx = null; this.beepT = 0; this.way = null; this.hush = 0; }
  // 油罐兵點火的地方畫圈，倒下、飛走就收掉
  unmark(f) { f.mark?.end(); f.mark = null; }
  // 箭被盾擋住：地上畫一條彎的虛線，從你腳下繞到他背後。這條線只在走過去安全的時候才畫：有弓手正在瞄、或他盾後方還擠著兩個以上的人（哪一種兵都算），就先不畫
  risky(f) { if (this.aiming) return true; const p = f.c.pos, s = Math.sin(f.c.yaw), k = Math.cos(f.c.yaw); let n = 0; for (const g of this.list) { if (g === f || g.gone || g.st === 'die') continue; const x = g.c.pos.x - p.x, z = g.c.pos.z - p.z; if (x * s + z * k < 0 && Math.hypot(x + s * 1.7, z + k * 1.7) < T.packed && ++n > 1) return true; } return false; }
  flank(f) { if (this.risky(f)) return; const t = this.S.engine.time.real.t; if (this.way && this.way.f !== f && this.way.until - t > .5) return; this.way = { f, until: t + 1.5 }; }
  remove(f) { this.unmark(f); const i = this.list.indexOf(f); if (i >= 0) this.list.splice(i, 1); if (f.boss) { f.gone = true; f.flame?.stop(); this.stuck = this.stuck.filter(s => s.f !== f); return this.S.boss.show(false); } f.tag?.remove(); f.flame?.stop(); f.gone = true; this.stuck = this.stuck.filter(s => s.f !== f); f.c.remove(); }
  get count() { return this.list.length; }
  // ── 進場 ── 從門外黑處跑進來，剛好在 at 秒後跨過門檻
  spawn(type, gate, lane, at, squad, goal = null) {
    const { chars, engine: E, zh, fx } = this.S, K = T.foes[type], g = T.gates[gate], pace = goal === 'g' && K.gspeed || K.speed, out = pace * at + .4, l = [-1.05, .1, 1.1, -.5, .6][lane % 5], x = g.x + g.nx * out + (g.nz ? l : 0), z = g.z + g.nz * out + (g.nx ? l : 0);
    const c = chars.spawn(type, { x, z, yaw: Math.atan2(-g.nx, -g.nz), anim: type === 'shield' ? 'walk' : 'run' });
    const f = { id: ++uid, type, K, c, gate, squad, goal, hp: this.S.director?.hpOf(type) ?? K.hp, shield: K.shield || 0, hot: 0, lookT: 0, sees: false, cdT: E.rand(.2, 1.1), st: 'enter', t: 0, near: false, tint: new THREE.Color(E.rng.pick(COLORS[type])).multiplyScalar(LIFT[E.art.name] || 1), slow: 0, burn: 0, bt: .5 }; c.data = f; c.setTint(f.tint);
    this.body(f); f.speed = pace * E.rand(.94, 1.07); this.list.push(f);
    if (type === 'shield') f.tag = fx.tag(zh.show('背'), () => { const r = f.c.root, y = r.rotation.y; return _t.set(r.position.x - Math.sin(y) * .62, r.position.y + 1.35, r.position.z - Math.cos(y) * .62); }, { h: .58, color: 'gold', bob: false });          // 字就貼在背上：那裡才打得穿
    if (type === 'bomber') f.tag = fx.tag(zh.show('爆'), () => _t.set(f.c.pos.x, f.c.pos.y + 2.2, f.c.pos.z), { h: .5, color: 'gold' });
    return f;
  }
  body(f) { const b = f.c.attach({ group: G.ENEMY, mass: f.type === 'shield' ? 2.2 : 1, r: .36 }); b.onWall = (s, nx, nz) => this.hitWall(f, s, nx, nz); return b; }
  // 盾燒掉：換成沒有盾的身體，位置、方向、速度照舊
  unshield(f, dir) {
    const { chars, fx, sfx, engine: E } = this.S, o = f.c; if (f.bare) return; f.shield = 0; f.bare = true; const p = v3(o.pos.x + Math.sin(o.yaw) * .5, o.pos.y + 1, o.pos.z + Math.cos(o.yaw) * .5); fx.shieldBreak(p, v3(dir?.x || Math.sin(o.yaw), .3, dir?.z || Math.cos(o.yaw)), { r: .6 }); fx.debris(p, v3(0, 1, 0), 8, 4, 'wood', 1.6, .9); sfx.play('shieldBreak', { pos: p });
    window.__t.log('shieldBreak', { id: f.id }); if (f.st === 'die') return; const v = o.body, kb = v.kb.clone(), fly = f.st === 'fly'; this.stuck = this.stuck.filter(s => s.f !== f);
    const c = chars.spawn('bare', { x: o.pos.x, y: o.pos.y, z: o.pos.z, yaw: o.yaw, anim: 'idle' }); c.data = f; c.setTint(f.isRed ? new THREE.Color(...RED) : f.tint); f.c = c; const b = this.body(f); b.kb.copy(kb); b.vel.copy(v.vel); b.noPush = v.noPush; chars.remove(o); f.speed = f.K.bare * E.rand(.95, 1.05);
    if (fly || f.st === 'down') { c.moveScale = 0; c.play('knockdown', { fade: 0, from: fly ? .1 : .7 }); if (fly) b.grounded = false; } else { f.st = 'stun'; f.t = 0; f.dur = .5; this.red(f, false); c.play('hitF', { fade: 0 }); }
  }
  red(f, on) { if (on) f.c.color.setRGB(...(f.type === 'bomber' ? ORANGE : RED)); else f.c.color.copy(f.tint); f.isRed = on; }
  // ── 每次邏輯 ──
  tick(dt) {
    const h = this.S.hero.pos; this.hush = Math.max(0, (this.hush || 0) - dt); this.follow(dt);
    if ((this._goal -= dt) <= 0) { this._goal = .2; if (!this._gx || Math.hypot(this._gx.x - h.x, this._gx.z - h.z) > .4) this.flow.goal('hero', this._gx = { x: h.x, z: h.z }); }
    // 圍主角的攻擊位最多 6 個，近的先
    if ((this._sort -= dt) <= 0) { this._sort = .15; const l = this.list.filter(f => MELEE.has(f.type) && (f.st === 'run' || f.st === 'wind' || f.st === 'rec')); for (const f of l) f.d = Math.hypot(f.c.pos.x - h.x, f.c.pos.z - h.z) - (f.near ? .8 : 0); l.sort((a, b) => a.d - b.d).forEach((f, i) => { f.near = i < T.slots; }); }
    for (const f of this.list.slice()) if (!f.gone) this.think(f, f.c.clock.dt, h);
    for (let i = this.corpses.length; i--;) { const q = this.corpses[i]; if ((q.t -= dt) < 0) { const many = this.list.length > T.corpses.busy, far = many ? T.corpses.sink : .75; q.c.sink = (q.c.sink || 0) + dt * .825 / far; if (q.t < -far) { q.c.remove(); this.corpses.splice(i, 1); this.stuck = this.stuck.filter(s => s.f.c !== q.c); } } }
    for (const s of this.stuck) s.t -= dt; while (this.stuck.length && (this.stuck[0].t <= 0 || this.stuck.length > 40)) this.stuck.shift();
  }
  gait(f, sp = f.speed) { return f.bare ? undefined : f.type === 'shield' && sp <= 2.4 ? WALK : GAIT[f.type]; }
  // 盾兵是用走的：腳走路，上半身照樣舉盾
  hold(f) { const c = f.c, on = f.type === 'shield' && !f.bare && c.base?.name === 'walk'; if (on) { if (!c.over) c.play('idleShield', { part: 'upper', fade: .12 }); } else if (c.over?.name === 'idleShield') c.stopUpper(.12); }
  // 挨打：照受力方向挑左右，只動上半身，腳照跑。出招中不蓋掉，才看得到預備動作
  wince(f, x, z, power, src) {
    const c = f.c, t = this.S.engine.time.world.t; if (!['run', 'enter', 'rec', 'stun'].includes(f.st) || t - (f.wt ?? -9) < .16 || !c.base?.loop) return; f.wt = t; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), clip = power >= 2 ? /kick|crash|wall|dengmao/.test(src) ? 'hitLow' : 'hitOut' : x * s + z * k > .5 ? 'hitB' : x * k - z * s > 0 ? 'hitL' : 'hitR'; c.play(clip, { part: 'upper', fade: .02 });
  }
  think(f, dt, h) {
    if (!dt) return; let c = f.c, b = c.body; const K = f.K, S = this.S; f.t += dt; if (f.slow > 0) f.slow -= dt; if (f.hot > 0) f.hot -= dt; if (f.burn > 0) this.burning(f, dt); if (f.gone || f.st === 'die') return; if (f.boss) return S.boss.think(f, dt, h);
    c = f.c; b = c.body; const dx = h.x - c.pos.x, dz = h.z - c.pos.z, d = Math.hypot(dx, dz) || .01, sp = f.speed * (f.slow > 0 ? 1 - T.repeater.slow : 1), go = (x, z, s) => { b.vel.x = x * s; b.vel.z = z * s; }, gait = this.gait(f, sp); this.hold(f);
    if (f.st === 'flee') return this.fleeing(f, dt, go);
    if (f.st === 'enter') { const g = T.gates[f.gate], inside = g.nx ? (g.x - c.pos.x) * g.nx : (g.z - c.pos.z) * g.nz; go(-g.nx, -g.nz, sp); c.face(-g.nx, -g.nz, 8); c.locomote(b.vel.x, b.vel.z, gait); if (inside > 1.4) { f.st = 'run'; f.t = 0; } return; }
    if (f.st === 'run' && f.type === 'archer') return this.archer(f, dt, h, dx, dz, d, go);
    if (f.st === 'run' && f.type === 'bomber') return this.bomber(f, dt, h, dx, dz, d, go);
    if (f.st === 'run') {
      const alive = !S.hero.dead, sees = d < 6 && S.physics.sees(c.pos.x, 1, c.pos.z, h.x, 1, h.z); if (alive && f.near && d < K.reach && sees && !(this.hush > 0 && this.hushF === f)) return this.windup(f);
      let x = dx / d, z = dz / d, s = sp;
      if (sees && (!f.near && d < T.ring + 1.2) || !alive) { const k = clamp((d - T.ring) * 1.2, -1, 1), side = f.id & 1 ? 1 : -1; x = dx / d * k - dz / d * side * .55; z = dz / d * k + dx / d * side * .55; s *= .62; }      // 沒排到位置：在 3 公尺外繞
      else if (!sees || d > 4.5) { const q = this.flow.dir('hero', c); if (!q.stuck && (q.x || q.z)) { x = q.x; z = q.z; } } else if (d < K.reach * .92) s = 0;
      go(x, z, s); if (f.type === 'shield') c.face(d < 9 ? dx : x, d < 9 ? dz : z, K.turn); else if (d < 3.4) c.faceTo(h, 9); else c.face(x, z, 9); c.locomote(b.vel.x, b.vel.z, gait); return;
    }
    if (f.st === 'wind' && f.type === 'archer') {        // 瞄準 1 秒：細紅線跟著你，最後 0.25 秒鎖住。你正照藍線走（去拼字、繞到盾兵背後）的話，還沒鎖住的多瞄 0.45 秒（一箭只多一次）
      f.wind ||= K.wind; if (S.parts.onWay > 0 && f.wind === K.wind && f.t < K.wind - K.lock) f.wind = K.wind + T.parts.calm; const w = f.wind; go(0, 0, 0); if (f.t < w - K.lock) { f.aim = Math.atan2(dx, dz); c.face(dx, dz, 12); } if (c.base.loop) c.locomote(0, 0, gait); c.aimAt(f.aim); c.color.lerpColors(f.tint, _red, .25 + .75 * Math.min(1, f.t / w)); if (f.t >= w) this.loose(f); return;
    }
    if (f.st === 'wind' && f.type === 'bomber') {        // 0.7 秒（糧倉旁邊 1.6 秒）：全身閃橘、嗶聲越來越快。被箭推開、被人擠走，地上的紅圈跟著他
      f.mark?.move(c.pos); go(0, 0, 0); c.locomote(0, 0, gait); const w = f.wind || K.wind, k = f.t / w; if ((f.beep = (f.beep ?? 0) - dt) <= 0) { f.beep = .17 - .11 * k; f.lit = !f.lit; S.sfx.play('ding', { pos: f.goal === 'g' ? null : c.pos, vol: .6, pitch: 4 + k * 8 }); } if (f.lit) c.color.setRGB(...ORANGE); else c.color.copy(f.tint); if (f.tag) f.tag.h = .5 + .35 * k + (f.lit ? .12 : 0); if (f.t >= w) this.detonate(f); return;
    }
    if (f.st === 'wind') { go(0, 0, 0); if (f.t < K.wind - .14) c.faceTo(h, 5); c.color.setRGB(RED[0] * (.75 + .25 * Math.sin(f.t * 40)), RED[1], RED[2]); if (f.t >= K.wind) this.strike(f); return; }
    if (f.st === 'rec') { go(0, 0, 0); if (f.t > .3) c.faceTo(h, 4); if (c.base.loop) c.locomote(0, 0, gait); if (f.t >= K.rec) { f.st = 'run'; f.t = 0; } return; }
    if (f.st === 'stun') { go(0, 0, 0); if (c.base.loop) c.locomote(0, 0, gait); if (f.t >= f.dur) { f.st = 'run'; f.t = 0; } return; }
    if (f.st === 'fly') return this.flying(f, dt);
    if (f.st === 'down') { go(0, 0, 0); if (f.t >= f.dur) { f.st = 'up'; f.t = 0; c.moveScale = 1; c.play('getup', { fade: .1, speed: 1.25 }); } return; }
    if (f.st === 'up' && f.t >= .52) { f.st = 'run'; f.t = 0; b.noPush = false; }
  }
  // 打贏以後：丟下兵器，往最近的門逃
  rout(f) {
    const { chars, fx, sfx, engine: E } = this.S, o = f.c; if (f.st === 'die' || f.gone || f.boss) return; this.unmark(f); const p = v3(o.pos.x, o.pos.y + 1.1, o.pos.z); fx.debris(p, v3(0, 1, 0), 5, 4, f.type === 'shield' ? 'wood' : 'metal', 1.4, .9); sfx.play('equip', { pos: p, vol: .5, pitch: 3 }); f.tag?.remove(); f.tag = null; f.flame?.stop(); f.flame = null; f.burn = f.shield = 0; f.fly = null; this.stuck = this.stuck.filter(s => s.f !== f);
    const c = chars.spawn('flee', { x: o.pos.x, y: 0, z: o.pos.z, yaw: o.yaw, anim: 'run' }); c.data = f; f.c = c; f.tint = new THREE.Color(1, 1, 1).multiplyScalar(LIFT[E.art.name] || 1); c.setTint(f.tint); this.body(f); c.body.noPush = true; chars.remove(o); f.type = 'flee'; f.K = T.foes.inf; f.hp = 10; f.st = 'flee'; f.t = 0; f.wait = E.rand(.05, .5); f.speed = T.end.flee * E.rand(.9, 1.15);
  }
  fleeing(f, dt, go) {
    const c = f.c, p = c.pos; if (f.t < f.wait) { go(0, 0, 0); c.locomote(0, 0); return; } let x, z; if (!f.exit) for (const k in T.gates) { const g = T.gates[k]; if (Math.hypot(p.x - g.x + g.nx, p.z - g.z + g.nz) < 1.9 || Math.abs(p.x) > 19.4 || Math.abs(p.z) > 13.4) { f.exit = Math.abs(p.x) > 19.4 ? T.gates[p.x > 0 ? 'east' : 'west'] : Math.abs(p.z) > 13.4 ? T.gates[p.z > 0 ? 'south' : 'north'] : g; break; } }
    if (f.exit) { x = f.exit.nx || -p.x * .4; z = f.exit.nz || -p.z * .4; const l = Math.hypot(x, z); x /= l; z /= l; if (Math.abs(p.x) > 20 + T.end.out || Math.abs(p.z) > 14 + T.end.out) return this.remove(f); } else { const q = this.flow.dir('out', c); x = q.x; z = q.z; if (q.stuck || !x && !z) { x = Math.sign(p.x || 1); z = 0; } }
    go(x, z, f.speed); c.face(x, z, 9); c.locomote(c.body.vel.x, c.body.vel.z); if ((f.puff = (f.puff || 0) - dt) <= 0) { f.puff = .22; this.S.fx.dust(v3(p.x, 0, p.z), { r: .4, n: 1, dir: v3(-x, 0, -z) }); }
  }
  // 弓手：保持 9～12 公尺，有視線才瞄；你靠太近就逃
  archer(f, dt, h, dx, dz, d, go) {
    const c = f.c, K = f.K, S = this.S, b = c.body; f.cdT -= dt; if (f.type === 'archer' && f.cdT <= 0 && this.hush > 0) f.cdT = this.hush + f.id % 4 * .3; if ((f.lookT -= dt) <= 0) { f.lookT = .2; f.sees = d < K.see + 2 && (d < K.blind || S.rig.sees(c.pos, -.02)) && S.physics.sees(c.pos.x, 1.15, c.pos.z, h.x, 1.15, h.z); }          // 玩家看不到他的時候不射，先走進畫面；很近了才例外（直式左右窄）
    const alive = !S.hero.dead, ux = dx / d, uz = dz / d, side = f.id & 1 ? 1 : -1; let x = 0, z = 0, s = f.speed;
    if (d < K.near) { x = -ux; z = -uz; s = K.flee; f.run = 1; }                                                              // 逃
    else if (!f.sees || d > K.keep[1]) { const q = this.flow.dir('hero', c); if (!q.stuck && (q.x || q.z)) { x = q.x; z = q.z; } else { x = ux; z = uz; } }
    else if (alive && f.cdT <= 0 && this.aiming < 5 && Math.abs(c.pos.x) < 18.6 && Math.abs(c.pos.z) < 12.6 && (d < K.blind || S.rig.sees(c.pos, -.02))) { f.st = 'wind'; f.t = 0; f.wind = K.wind; f.aim = Math.atan2(dx, dz); c.play('bowDraw', { part: 'upper', fade: .1, speed: .8 / (K.wind - .1) }); S.sfx.play('reload', { pos: c.pos, vol: .35, pitch: -4 }); window.__t.log('windup', { id: f.id, foe: 'archer' }); return; }
    else if (d < K.keep[0]) { x = -ux * .8 - uz * side * .5; z = -uz * .8 + ux * side * .5; s *= .7; } else { x = -uz * side; z = ux * side; s *= .35; }
    // 不要退到牆角：靠牆時往場內帶
    if (Math.abs(c.pos.x) > 16.8 && x * c.pos.x > 0) { x *= .1; z += -Math.sign(c.pos.z || side) * .7; } if (Math.abs(c.pos.z) > 11 && z * c.pos.z > 0) { z *= .1; x += -Math.sign(c.pos.x || side) * .7; } const l = Math.hypot(x, z) || 1; x /= l; z /= l;
    go(x, z, s); if (d < K.near || !f.sees) c.face(x, z, 9); else c.face(dx, dz, 9); c.locomote(b.vel.x, b.vel.z, GAIT.archer);
  }
  get aiming() { let n = 0; for (const f of this.list) if (f.type === 'archer' && f.st === 'wind') n++; return n; }
  // 箭被震飛：一點火花，箭往上往外翻
  ping(p, x, z) { const { fx } = this.S; fx.p?.(fx.K.cross, p.x, p.y, p.z, 0, 0, 0, .8, .7); for (let i = 0; i < 4; i++) fx.p?.(fx.K.spark, p.x, p.y, p.z, x * 4 + (Math.random() - .5) * 4, 2 + Math.random() * 2, z * 4 + (Math.random() - .5) * 4, .9, .8); fx.arrow?.({ pos: v3(p.x, p.y, p.z), vel: v3(x * 5, 6, z * 5), g: -14, life: .7, stick: 0, gust: false }); }
  loose(f) {
    const { physics, sfx, hero, camp } = this.S, c = f.c, K = f.K, x = Math.sin(f.aim), z = Math.cos(f.aim); f.st = 'rec'; f.t = 0; f.cdT = K.cd; this.red(f, false); c.aimAt(null); c.play('bowShoot', { part: 'upper', fade: .02 }); sfx.play('bow', { pos: c.pos, vol: .7 }); let hit = false;
    physics.shoot({ x: c.pos.x + x * .7, y: 1.25, z: c.pos.z + z * .7, vx: x * K.arrow, vy: 0, vz: z * K.arrow, r: .1, life: 20 / K.arrow, mask: G.PLAYER, kind: 'earrow', onHit: (q, s) => q.body ? void hero.hurt(K.dmg, s.dir, 'archer', 1.6) : void camp.shot(q.solid?.owner, q, s.dir, true) }); window.__t.log('strike', { id: f.id, foe: 'archer', hit });
  }
  // 油罐兵：衝糧倉（'g'）或衝你，貼近後 0.7 秒爆
  far(f) { const p = f.c.pos, g = T.camp.granary; return Math.hypot(Math.max(0, Math.abs(p.x) - g.w / 2), Math.max(0, Math.abs(p.z) - g.d / 2)); }
  bomber(f, dt, h, dx, dz, d, go) {
    const c = f.c, K = f.K, g = f.goal === 'g'; if (g ? this.far(f) < 1.15 : !this.S.hero.dead && d < K.reach) { f.st = 'wind'; f.t = 0; f.beep = 0; f.wind = g ? K.gwind : K.wind; this.unmark(f); if (g) f.mark = this.S.fx.warn({ shape: 'circle', pos: c.pos, r: K.r, time: f.wind, clock: c.clock }); this.S.fx.tell(v3(c.pos.x, 2, c.pos.z), 'danger'); window.__t.log('windup', { id: f.id, foe: 'bomber', at: g ? 'granary' : 'hero' }); return; }
    let x = dx / d, z = dz / d; if (g || d > 3) { const q = this.flow.dir(g ? 'gran' : 'hero', c); if (!q.stuck && (q.x || q.z)) { x = q.x; z = q.z; } else if (g) { const l = Math.hypot(c.pos.x, c.pos.z) || 1; x = -c.pos.x / l; z = -c.pos.z / l; } }
    go(x, z, f.speed * (f.slow > 0 ? 1 - T.repeater.slow : 1)); c.face(x, z, 10); c.locomote(c.body.vel.x, c.body.vel.z, GAIT.bomber);
  }
  detonate(f) {                                       // 自己點爆：只有這一種會傷到糧倉
    const K = f.K, p = f.c.pos, x = p.x, z = p.z, near = this.far(f) < K.r; window.__t.log('strike', { id: f.id, foe: 'bomber', granary: near }); this.S.onGone(f); this.remove(f); this.S.jars.blow({ x, z, r: K.r, dmg: K.foes, hero: K.dmg, by: 'bomber', granary: near ? K.granary : 0 });
  }
  windup(f) {
    const c = f.c, K = f.K, { chars, fx, sfx } = this.S; f.st = 'wind'; f.t = 0; this.red(f, true); c.stopUpper(0); c.moveScale = .35;
    const clip = f.type === 'shield' && !f.bare ? 'push' : f.id % 3 ? 'atk1' : 'heavy', hit = chars.meta[clip].hits[0]?.[0] || .15; c.play(clip, { fade: .06, speed: hit / K.wind });        // 動作的命中那一格剛好落在預兆結束
    fx.tell(v3(c.pos.x, c.pos.y + 2, c.pos.z), 'danger'); sfx.play('hum', { pos: c.pos, vol: .35, pitch: 1.5 }); window.__t.log('windup', { id: f.id, foe: f.type });
  }
  strike(f) {
    const { hero, sfx } = this.S, c = f.c, K = f.K, h = hero.pos, dx = h.x - c.pos.x, dz = h.z - c.pos.z, d = Math.hypot(dx, dz), a = Math.abs(wrapPi(Math.atan2(dx, dz) - c.yaw)), sh = f.type === 'shield';
    f.st = 'rec'; f.t = 0; this.red(f, false); if (c.base) c.base.speed = 1; sfx.play(sh ? 'swingMid' : 'swingLight', { pos: c.pos, vol: .6, pitch: .8 });
    const hit = d < K.reach + .55 && a < 1.15 && hero.hurt(K.dmg, { x: dx, z: dz }, f.type, sh ? K.push * 6 : 2.6); window.__t.log('strike', { id: f.id, foe: f.type, hit: !!hit });
  }
  // ── 受傷 ── dir 是力往哪推
  damage(f, v, dir, { src = 'bolt', p = null, weak = false, stop = 0, power = 1, push = 0, crit = weak, quiet = false } = {}) {
    if (f.st === 'die' || f.gone) return 0; const { fx, engine: E } = this.S, c = f.c, l = Math.hypot(dir.x, dir.z) || 1, x = dir.x / l, z = dir.z / l; if (f.squad?.fast > 0) v *= 1 + T.heard.bonus; let dull = false; if (f.boss) { if (f.open > 0) { if (!weak) { v *= T.boss.weak; crit = true; } } else { const A = T.boss.armor, t = E.time.world.t; f.heat = Math.max(0, (f.heat || 0) - (t - (f.heatT ?? t)) * A.rate); f.heatT = t; if (f.heat > A.full) { v *= A.k; dull = src !== 'burn' && src !== 'pool'; } f.heat += v; } if (f.st === 'kneel' && this.S.boss.stage === 2) v = Math.max(.1, Math.min(v, f.hp - T.boss.hp * T.boss.stages[1] - 1)); } /* 他有甲：沒有破綻時，打再快也只算一部分；破綻才吃滿 */ v = Math.round(v * 10) / 10; f.hp -= v;
    if (!quiet) fx.number(Math.max(1, Math.round(v)), p || v3(c.pos.x, c.pos.y + (f.boss ? 2.7 : 1.9), c.pos.z), dull ? { key: 'armor', color: '#8d98a6' } : { crit, key: f.id }); if (dull) this.S.boss.clank(p, x, z);          /* 被甲彈開：灰色數字、火花、噹一聲 */
    if (f.boss) { if (src !== 'burn') { if (f.st !== 'wind') c.flash(0xffffff, .05); c.flinch(x, z, power * .3); } } else if (src !== 'burn') { c.flash(0xffffff, .06); c.flinch(x, z, power * .8); this.wince(f, x, z, power, src); if (stop) E.time.hitstop([c], stop); if (push) c.body.push(x, z, push * 6); }
    window.__t.log('hit', { id: f.id, foe: f.type, src, dmg: v, hp: Math.max(0, +f.hp.toFixed(1)), weak }); if (weak) window.__t.log('weak', { id: f.id }); if (f.hp <= 0) this.kill(f, { x, z }, src); else if (f.boss) this.S.boss.onHurt(f); return v;
  }
  // 打到哪一面：盾兵正面 120° 擋、背後 120° 弱點
  side(f, dir) { if (f.boss) return f.open > 0 ? 'back' : 'body'; if (f.type !== 'shield') return 'body'; const a = Math.abs(wrapPi(Math.atan2(-dir.x, -dir.z) - f.c.yaw)) / D; return a <= f.K.front + .001 && f.shield > 0 && !['fly', 'down', 'up'].includes(f.st) ? 'shield' : a >= 180 - f.K.back - .001 ? 'back' : 'body'; }
  // 連弩的箭打到人
  bolt(f, shot, hit) {
    const { fx, sfx, rig, hero } = this.S, d = shot.data, dir = { x: shot.dir.x, z: shot.dir.z }, p = v3(hit.x, hit.y, hit.z), n = v3(-dir.x, .15, -dir.z), side = this.side(f, dir), vary = 1 + (Math.random() - .5) * .12;
    if (side === 'shield') { fx.block(v3(p.x - dir.x * .25, p.y, p.z - dir.z * .25), n, 1, {}); fx.debris(p, n, 3, 3.4, 'wood', .8); sfx.play('hitShield', { pos: p, vol: .7, pitch: vary }); f.c.flinch(dir.x, dir.z, .35); window.__t.log('block', { id: f.id }); this.S.onBlocked?.(f); return; }
    const weak = side === 'back'; if (weak) { sfx.play('clang', { pos: p, vol: .8, pitch: 1.5 }); rig.shakePx(4, .1, dir); }
    fx.hit(p, n, 1, 'flesh', { dir: v3(dir.x, 0, dir.z), ink: false, crit: weak });          /* 弱點：共用檔 0.6 秒內只跳一次「破！」，後面併成「幾連」 */
    fx.debris(p, n, 4, 3, 'wood', .9); sfx.play('arrowHit', { pos: p, vol: .8, pitch: vary }); if (d.fire) this.ignite(f); f.slow = T.repeater.slowSec; hero.hits++;
    const oil = hero.cards[6] && this.onFire(f) ? 2 : 1; if (oil > 1 || d.hot) this.flare(p, dir); if (weak && hero.cards[4] && !d.back) { d.back = true; hero.refund(d.lot, p); } const thru = (d.n = (d.n || 0) + 1) > 1 && d.ten ? T.ten.through : f.boss && d.ten ? T.boss.ten : 1;
    this.stick(f, p, dir); this.damage(f, d.dmg * (weak ? T.weak : 1) * oil * thru, dir, { src: 'bolt', p: v3(p.x, p.y + .55, p.z), weak, stop: .04 + (weak ? .03 : 0), push: d.push ?? T.repeater.knock, crit: weak || oil > 1 || d.hot }); this.triple(f, d, p);
  }
  // 加倍的箭打中：噴一團火
  flare(p, dir) { const { fx, sfx, engine: E } = this.S; for (let i = 0; i < 5; i++) fx.p?.(fx.K.fball, p.x, p.y, p.z, dir.x * 2 + (Math.random() - .5) * 4, 1 + Math.random() * 2, dir.z * 2 + (Math.random() - .5) * 4, .34, .7); const t = E.time.real.t; if (t - (this.flT ?? -9) > .12) { this.flT = t; sfx.play('ignite', { pos: p, vol: .55, pitch: 3 }); } }
  // 一箭射倒三個：砰
  triple(f, d, p) { if (f.hp <= 0 && (d.down = (d.down || 0) + 1) === 3) this.S.big('砰', p, .4); }
  // 火箭弓的箭：盾擋得住人、擋不住火
  farrow(f, shot, hit) {
    const { fx, sfx, rig, hero } = this.S, d = shot.data, dir = { x: shot.dir.x, z: shot.dir.z }, p = v3(hit.x, hit.y, hit.z), n = v3(-dir.x, .2, -dir.z), side = this.side(f, dir), weak = side === 'back'; hero.hits++; fx.p?.(fx.K.flash, p.x, p.y, p.z, 0, 0, 0, .9, .8);
    if (side === 'shield') { fx.block(p, n, 2, {}); sfx.play('hitShield', { pos: p }); this.ignite(f); f.c.flinch(dir.x, dir.z, 1.2); f.c.body.push(dir.x, dir.z, d.knock * 3); shot.pierce = 0; window.__t.log('block', { id: f.id, fire: true }); this.S.onBlocked?.(f); return; }
    const was = this.onFire(f); if (d.hot || was && hero.cards[6]) this.flare(p, dir); fx.hit(p, n, d.k > .9 ? 3 : 2, 'flesh', { dir: v3(dir.x, 0, dir.z), ink: false, crit: weak }); sfx.play('arrowHit', { pos: p, pitch: -3 }); sfx.play('ignite', { pos: p, vol: .7 }); rig.shakePx(2 + 3 * d.k, .12, dir); hero.pierced = (hero.pierced || 0) + 1; this.ignite(f);
    this.damage(f, d.dmg * (weak ? T.weak : 1) * (hero.cards[6] && was ? 2 : 1), dir, { src: 'arrow', p: v3(p.x, p.y + .6, p.z), weak, stop: d.k > .9 ? T.bow.freeze : .045, push: d.knock, power: 1.6, crit: weak || d.good || d.hot || !!hero.cards[6] && was }); this.triple(f, d, p);
  }
  onFire(f) { return f.burn > 0 || f.hot > 0; }
  stick(f, p, dir) { const c = f.c, co = Math.cos(c.yaw), si = Math.sin(c.yaw), x = p.x + dir.x * .12 - c.pos.x, z = p.z + dir.z * .12 - c.pos.z, r = () => (Math.random() - .5) * .3; this.stuck.push({ f, x: x * co - z * si, y: p.y - c.pos.y + r(), z: x * si + z * co, a: Math.atan2(dir.x, dir.z) - c.yaw + r(), b: r(), t: 1.5 }); }
  ignite(f, sec = T.parts.burnSec) { if (f.gone || f.st === 'die') return; if (!f.flame) f.flame = this.S.fx.fire(v3(f.c.pos.x, 1.1, f.c.pos.z), { size: f.shield > 0 ? 1.1 : .8, smoke: false }); f.burn = Math.max(f.burn, sec); f.flameEnd = false; }
  // 盾還在：火先燒盾（×3 算在盾的耐久上），本體不痛
  scorch(f, v) { if (f.shield <= 0) return; f.shield = Math.max(0, f.shield - v * T.parts.shieldBurn); window.__t.log('shieldBurn', { id: f.id, left: +f.shield.toFixed(1) }); if (f.shield <= 0) this.unshield(f); }
  burning(f, dt) {
    f.burn -= dt; const s = f.shield > 0 ? .45 : 0; f.flame?.pos.set(f.c.pos.x + Math.sin(f.c.yaw) * s, f.c.pos.y + 1.05, f.c.pos.z + Math.cos(f.c.yaw) * s);
    if ((f.bt -= dt) <= 0) { f.bt = .5; const v = T.parts.burn * .5; if (f.shield > 0) this.scorch(f, v); else this.damage(f, v, { x: 0, z: 0 }, { src: 'burn' }); } if (f.burn <= 0) { f.flame?.stop(); f.flame = null; }
  }
  // 站在火池裡：本體照算，盾也著火
  burnArea(x, z, r, dmg) { for (const f of this.list.slice()) if (Math.hypot(f.c.pos.x - x, f.c.pos.z - z) < r) { f.hot = .4; if (f.shield > 0) this.scorch(f, dmg); if (!f.gone) this.damage(f, dmg, { x: 0, z: 0 }, { src: 'pool' }); } }
  blast(x, z, r, dmg, { src = 'oil', push = 0, quiet = false } = {}) {
    let n = 0; for (const f of this.list.slice()) {
      const dx = f.c.pos.x - x, dz = f.c.pos.z - z, d = Math.hypot(dx, dz) || .1; if (d > r + .3) continue; n++; if (f.shield > 0) this.ignite(f);
      this.launch(f, dx / d, dz / d, { speed: 5.5 + Math.max(0, r - d) * 1.6, up: 5.5, sec: .5, down: 1 }); this.damage(f, dmg, { x: dx, z: dz }, { src, power: 2, crit: true, quiet }); } return n;
  }
  // ── 踢飛、撞人、撞牆 ──
  kicked(f, dir) {
    const { fx, sfx, rig, hero, engine: E } = this.S, K = T.hero.kick, c = f.c, p = v3(c.pos.x - dir.x * .3, 1.05, c.pos.z - dir.z * .3), up = v3(p.x, 2, p.z); fx.bump(p, v3(dir.x, .1, dir.z), 2); sfx.play('bodyHit', { pos: p }); rig.shakePx(4, .14, dir); E.time.hitstop([c, hero.c], .06); if (hero.cards[14]) this.flare(p, dir);
    const B = this.S.hero.bracer ? 2 : 1, far = this.S.hero.bracer ? 1.5 : 1; if (f.boss) { this.damage(f, K.dmg * B, dir, { src: 'kick', p: v3(p.x, 2.2, p.z), power: 2, crit: true }); this.S.drift(f, dir); return; }
    if (f.type === 'bomber') { f.goal = null; this.red(f, true); this.launch(f, dir.x, dir.z, { speed: f.K.kick / .5 * far, up: 5.4, sec: .5, down: 1, bowl: true, bomb: true }); window.__t.log('hit', { id: f.id, foe: 'bomber', src: 'kick', dmg: 0, hp: f.hp }); return; }      // 油罐兵：踢飛 6 公尺，落地爆
    if (f.type === 'shield' && !f.bare && f.hp > K.dmg * B) { this.damage(f, K.dmg * B, dir, { src: 'kick', p: up, power: 2, push: 1.1 * far }); this.S.drift(f, dir); this.red(f, false); f.st = 'stun'; f.t = 0; f.dur = f.K.show; c.yaw = Math.atan2(dir.x, dir.z); c.moveScale = 1; c.play('hitB', { fade: .03 }); sfx.play('hitShield', { pos: p }); fx.dustRing(v3(c.pos.x, 0, c.pos.z), .7); return; }      // 盾兵：轉身露背
    this.launch(f, dir.x, dir.z, { speed: K.knock / K.fly * far, up: 2.4, sec: K.fly, down: K.down, bowl: true }); this.damage(f, K.dmg * B, dir, { src: 'kick', p: up, power: 2 }); this.S.drift(f, dir);
  }
  launch(f, x, z, { speed, up = 0, sec, down, bowl = false, bomb = false }) {
    const c = f.c, b = c.body; if (!b || f.st === 'die' || f.boss) return; this.unmark(f); if (!bomb) this.red(f, false); c.aimAt?.(null); f.st = 'fly'; f.t = 0; f.fly = { x, z, sp: speed, sec, hit: new Set([f.id]), dust: 0, bowl, bomb }; f.dur = down;
    c.yaw = Math.atan2(-x, -z); c.moveScale = 0; c.stopUpper(0); c.play('knockdown', { fade: .04, speed: 1.15 }); b.vel.x = x * speed; b.vel.z = z * speed; b.kb.set(0, 0, 0); if (up) { b.vel.y = up; b.grounded = false; } b.noPush = true;
  }
  flying(f, dt) {
    const F = f.fly, c = f.c, b = c.body, k = F.sec > .3 && !F.bomb ? 1 - clamp(f.t / F.sec) * .6 : 1; b.vel.x = F.x * F.sp * k; b.vel.z = F.z * F.sp * k;
    if (F.bowl) for (const o of this.list.slice()) if (!F.hit.has(o.id) && o.st !== 'enter' && Math.hypot(o.c.pos.x - c.pos.x, o.c.pos.z - c.pos.z) < .95) { F.hit.add(o.id); if (F.bomb) return this.burst(f); this.crash(f, o, F); if (f.gone || f.st === 'die') return; }
    if ((F.dust -= dt) <= 0 && c.pos.y < .2) { F.dust = .05; this.S.fx.dust(c.pos, { r: .5, n: 2, dir: v3(-F.x, 0, -F.z) }); }
    if (F.bomb && f.t >= F.sec * .8 && c.pos.y < .12) return this.burst(f);
    if (f.t >= F.sec && c.pos.y < .1) { b.vel.x = b.vel.z = 0; f.st = 'down'; f.t = 0; f.fly = null; this.S.fx.dustRing(v3(c.pos.x, 0, c.pos.z), .6); }
  }
  // 被踢飛的油罐兵：落地、撞人、撞牆就爆，不傷糧倉
  burst(f) { const p = f.c.pos, x = p.x, z = p.z, K = f.K; f.fly = null; this.kill(f, { x: 0, z: 0 }, 'kickbomb', true); this.S.jars.blow({ x, z, r: K.r * (this.S.hero.cards[14] ? 2 : 1), dmg: K.foes, hero: this.S.hero.cards[14] ? 0 : K.dmg, by: 'jar', granary: 0 }); }
  crash(f, o, F) {
    const { fx, sfx, rig, engine: E } = this.S, K = T.hero.kick, p = v3((f.c.pos.x + o.c.pos.x) / 2, 1, (f.c.pos.z + o.c.pos.z) / 2), dx = o.c.pos.x - f.c.pos.x, dz = o.c.pos.z - f.c.pos.z, l = Math.hypot(dx, dz) || 1, d = { x: F.x * .7 + dx / l * .5, z: F.z * .7 + dz / l * .5 };
    fx.bump(p, v3(d.x, .2, d.z), 1); sfx.play('bodyHit', { pos: p, pitch: 1.15 }); rig.shakePx(5, .14, d); E.time.hitstop([f.c, o.c], .05); window.__t.log('crash', { a: f.id, b: o.id }); F.sp *= .75;
    this.launch(o, d.x, d.z, { speed: 8, up: 2, sec: .2, down: K.down }); if (o.type === 'bomber' && !o.gone && o.st !== 'die') this.damage(o, K.bump, d, { src: 'crash', power: 2 }); else this.damage(o, K.bump, d, { src: 'crash', p: v3(p.x, 2, p.z), power: 2 }); this.damage(f, K.bump, d, { src: 'crash', power: 2 }); this.S.drift(o, d); this.S.drift(f, d);
  }
  hitWall(f, s, nx, nz) {
    const F = f.fly; if (!F || f.st !== 'fly' || F.wall || F.x * nx + F.z * nz > -.4) return; F.wall = true; F.sp = 0; if (F.bomb) return this.burst(f); const { fx, sfx, rig, camp } = this.S, p = v3(f.c.pos.x - nx * .4, 1, f.c.pos.z - nz * .4);
    fx.bump(p, v3(nx, .2, nz), 2); fx.debris(p, v3(nx, .5, nz), 6, 3.5, 'wood', 1.1); sfx.play('bodyHit', { pos: p, pitch: .85 }); rig.shakePx(6, .18, { x: F.x, z: F.z }); const o = s.owner; if (o?.kind === 'box') camp.smash(o, F); this.damage(f, T.hero.kick.wall, { x: nx, z: nz }, { src: 'wall', power: 2 }); if (o?.kind === 'oil') camp.boom(o);
  }
  // ── 倒下 ──
  kill(f, dir, src, quiet = false) {
    if (f.st === 'die') return; if (f.boss) { f.flame?.stop(); f.flame = null; f.burn = 0; f.c.body.noHit = f.c.body.noPush = true; window.__t.log('kill', { id: f.id, foe: 'boss', src }); return this.S.boss.fall(f, dir); } const lit = this.onFire(f), wild = this.S.hero.cards[7];
    const { fx, sfx, rig, engine: E } = this.S, c = f.c, b = c.body, p = v3(c.pos.x, c.pos.y + 1.2, c.pos.z); f.st = 'die'; this.unmark(f); this.red(f, false); b.noHit = b.noPush = true; f.tag?.remove(); f.tag = null; f.flame?.stop(); f.flame = null; c.stopUpper(0); c.aimAt?.(null);
    if (lit && wild) this.wildfire(f, wild > 1 ? 3 : 2); if (f.type === 'bomber' && !quiet) this.S.jars.drop(c.pos.x, c.pos.z);
    fx.kill(p, v3(dir.x, .35, dir.z), { level: 1, cloth: '#ffbf32' }); sfx.play('arrowKill', { pos: p, pitch: 1 + (Math.random() - .5) * .1 }); rig.shakePx(2, .08);
    if (f.fly) { const F = f.fly; b.vel.x = F.x * F.sp * .7; b.vel.z = F.z * F.sp * .7; this.S.after(.22, () => { if (c.alive && c.body) c.body.vel.x = c.body.vel.z = 0; }); }          // 飛行中倒下：繼續飛完
    else { b.vel.x = b.vel.z = 0; const front = dir.x * Math.sin(c.yaw) + dir.z * Math.cos(c.yaw) < .25; if (front) { c.yaw = Math.atan2(-dir.x, -dir.z); c.moveScale = .35; c.play('knockdown', { fade: .04, speed: 1.2 }); } else { c.moveScale = .3; c.play('death', { fade: .05, speed: 1.7 }); b.push(dir.x, dir.z, 4.2); } }
    const i = this.list.indexOf(f); if (i >= 0) this.list.splice(i, 1); this.corpses.push({ c, t: T.corpses.sec + .35 }); const live = this.corpses.filter(q => q.t > 0); while (live.length > (this.list.length > T.corpses.busy ? T.corpses.few : T.corpses.max)) live.shift().t = 0;
    window.__t.log('kill', { id: f.id, foe: f.type, src }); this.S.onKill(f, src);
  }
  // 卡「野火」：火跳到最近的兩個人身上
  wildfire(f, n) { const p = f.c.pos, l = this.list.filter(o => o !== f && !(o.burn > 0)).map(o => ({ o, d: Math.hypot(o.c.pos.x - p.x, o.c.pos.z - p.z) })).filter(q => q.d < T.cards.spread).sort((a, b) => a.d - b.d).slice(0, n); for (const { o } of l) { const a = v3(p.x, 1.1, p.z), b = v3(o.c.pos.x, 1.1, o.c.pos.z), { fx } = this.S; for (let i = 0; i < 7; i++) { const k = i / 6; fx.p?.(fx.K.flame, a.x + (b.x - a.x) * k, 1.1 + Math.sin(k * 3.14) * .7, a.z + (b.z - a.z) * k, 0, .6, 0, 1.1, .7, k * .12); } this.ignite(o); } if (l.length) { this.S.sfx.play('ignite', { pos: f.c.pos }); window.__t.log('wildfire', { n: l.length }); } }
  // 瞄準線、衝糧倉的虛線
  lines() {
    const L = this.laser, W = this.dash, t = this.S.engine.time.real.t; let n = 0, k = 0;
    for (const f of this.list) if (f.type === 'archer' && f.st === 'wind' && n < 14) { const c = f.c.root.position, lock = f.t > (f.wind || f.K.wind) - f.K.lock, w = lock ? .1 : .035 + .02 * f.t; let l = 20; const q = this.S.physics.ray(c.x, 1.15, c.z, Math.sin(f.aim), 0, Math.cos(f.aim), 20, { mask: G.PLAYER, seeOnly: true }); if (q) l = q.dist; _q.setFromAxisAngle(_up, f.aim); L.setMatrixAt(n, _m.compose(_t.set(c.x, 1.15, c.z), _q, _s.set(w, 1, l))); L.setColorAt(n++, _c.setRGB(lock ? 3 : 1.1, lock ? .5 : .12, lock ? .3 : .08)); }
    L.count = n; L.visible = n > 0; L._dirty = false; if (n) { L.instanceMatrix.needsUpdate = true; L.instanceColor.needsUpdate = true; }
    for (const id in T.gates) { if (!this.list.some(f => f.goal === 'g' && f.gate === id)) continue; const g = T.gates[id], a = Math.abs(g.x + g.z), b = g.nx ? T.camp.granary.w / 2 + .3 : T.camp.granary.d / 2 + .3, step = .95; _q.setFromAxisAngle(_up, Math.atan2(-g.nx, -g.nz)); for (let r = a - (t * 3 % 1) * step; r > b && k < 64; r -= step) { W.setMatrixAt(k, _m.compose(_t.set(g.nx * r, .07, g.nz * r), _q, _s.set(.2, 1, .55))); W.setColorAt(k++, _c.copy(this.warm).multiplyScalar(.75 + .25 * Math.sin(t * 9 + r))); } }
    const put = (x, z, a, w = .22) => { if (k >= 64) return; W.setMatrixAt(k, _m.compose(_t.set(x, .08, z), _q.setFromAxisAngle(_up, a), _s.set(w, 1, .6))); W.setColorAt(k++, _c.copy(GO).multiplyScalar(.85 + .3 * Math.sin(t * 9 - k))); }; this.S.parts.guide(put, t); this.round(put, t);
    W.count = k; W.visible = k > 0; W._dirty = false; if (k) { W.instanceMatrix.needsUpdate = true; W.instanceColor.needsUpdate = true; }
  }
  // 拼成字那一下：貼在身邊（near 的一半內）的兵全部往外推，不扣血；步兵、盾兵正要打的那一下取消，油罐兵的引信照樣倒數。far 公尺內正在瞄準的弓手嚇一跳，放下弓、等一輪才再瞄。回傳嚇到幾個弓手
  startle(h, near, far) {
    let n = 0; for (const f of this.list) {
      if (f.boss || f.gone || ['die', 'fly', 'down', 'up', 'flee'].includes(f.st)) continue; const c = f.c, dx = c.pos.x - h.x, dz = c.pos.z - h.z, d = Math.hypot(dx, dz) || 1, by = d < near / 2, bow = f.type === 'archer' && f.st === 'wind' && d < far; if (by) c.body.push(dx / d, dz / d, 5); if (!bow && !(by && MELEE.has(f.type) && ['run', 'wind', 'rec'].includes(f.st))) continue;
      if (bow) { n++; f.cdT = f.K.cd; c.aimAt(null); } f.st = 'stun'; f.t = 0; f.dur = .5; this.red(f, false); c.stopUpper(.05); c.play('hitF', { part: 'upper', fade: .03 });
    } return n;
  }
  // 站在 (x, z) 時，繞到盾兵背後的彎線：at(k) 是第 k 段的位置，d0 是離他多遠，turn 是還要繞多少
  curve(p, yaw, x, z) { const d0 = Math.hypot(x - p.x, z - p.z), a0 = Math.atan2(x - p.x, z - p.z), turn = wrapPi(yaw + Math.PI - a0); return { d0, turn, at: k => { const a = a0 + turn * Math.min(1, k * 1.05), d = d0 + (1.7 - d0) * Math.min(1, k * 1.25); return [p.x + Math.sin(a) * d, p.z + Math.cos(a) * d]; } }; }
  // 正照著彎線往盾兵背後繞嗎：自己走的路讓彎線連著 0.1 秒越來越短才算（往後斜退不算）。繞的時候和之後 hush 秒，弓手不會開始瞄（怕射到自己人），被你繞的那個盾兵也不推你
  follow(dt) {
    const w = this.way, f = w?.f, h = this.S.hero.pos; if (!f || f.gone || f.st === 'die' || this.S.engine.time.real.t > w.until || !(dt > 0)) { this.wayA = null; return; } if (this.risky(f)) { this.way = this.wayA = null; return; }
    const c = f.c, was = this.wayA, now = this.curve(c.pos, c.yaw, h.x, h.z); if (now.d0 < .6 || Math.abs(now.turn) < 1) { this.wayA = null; return; } const len = q => { let l = 0, [x, z] = q.at(0); for (let i = 1; i <= 8; i++) { const [X, Z] = q.at(i / 8); l += Math.hypot(X - x, Z - z); x = X; z = Z; } return l; };
    const old = was?.f === f && this.S.hero.moveYaw !== null && this.curve(c.pos, c.yaw, was.x, was.z), on = old && Math.abs(old.turn) - Math.abs(now.turn) > .1 * dt && len(old) - len(now) > .1 * dt; this.wayA = { f, x: h.x, z: h.z, t: on ? was.t + dt : 0 }; if (this.wayA.t + 1e-9 >= .1) { this.hush = T.hush; this.hushF = f; }          // 盾兵自己轉身、走動不算：兩次都用他現在的樣子量
  }
  // 繞背後的彎線
  round(put, t) {
    const w = this.way, f = w?.f; if (!f || t > w.until || f.gone || f.st === 'die' || f.bare || this.S.held() || this.risky(f)) { this.way = null; return; } const h = this.S.hero.c.root.position, r = f.c.root, { d0, turn, at } = this.curve(r.position, r.rotation.y, h.x, h.z); if (d0 < .6 || Math.abs(turn) < 1) return;
    const n = Math.min(12, Math.max(5, Math.round((d0 + Math.abs(turn) * 2) / 1.1))); for (let i = 0; i < n; i++) { const k = (i + t * 3 % 1) / n, [x, z] = at(k), [X, Z] = at(k + .03); if (k > .08) put(x, z, Math.atan2(X - x, Z - z), .3); }
  }
  // 插在身上的箭跟著人走
  frame() {
    this.lines();
    const m = this.arrows; let n = 0; for (const s of this.stuck) { const c = s.f.c, r = c.root; if (s.t <= 0 || n >= 40 || /knockdown|death|getup/.test(c.playing)) continue; const y = r.rotation.y, co = Math.cos(y), si = Math.sin(y); _q.setFromEuler(_e.set(s.b, y + s.a, 0, 'YXZ')); m.setMatrixAt(n++, _m.compose(_t.set(r.position.x + s.x * co + s.z * si, r.position.y + s.y, r.position.z - s.x * si + s.z * co), _q, _s.setScalar(Math.min(1, s.t * 5)))); }
    m.count = n; m.visible = n > 0; m._dirty = false; m.instanceMatrix.needsUpdate = true;
  }
  // 最近的敵人；half 是左右各幾度
  nearest(x, z, range, yaw = 0, half = 180, sees = false) { let best = null, bd = range; for (const f of this.list) { const dx = f.c.pos.x - x, dz = f.c.pos.z - z, d = Math.hypot(dx, dz); if (d > bd || half < 180 && Math.abs(wrapPi(Math.atan2(dx, dz) - yaw)) > half * D) continue; if (sees && !this.S.physics.sees(x, 1.2, z, f.c.pos.x, 1.2, f.c.pos.z)) continue; best = f; bd = d; } return best; }
}
const GO = new THREE.Color(.25, 1.25, 1.5), _t = v3(), _s = v3(), _up = v3(0, 1, 0), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _red = new THREE.Color(...RED);
