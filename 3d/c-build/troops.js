// 弓手和騎兵的腦袋。步兵在 enemies.js；騎兵落馬以後就變成步兵。
import { THREE, clamp } from '../core/engine.js';
import { cry } from './data/glyphs.js';
import { TUNE } from './data/level1.js';
import { Horse } from './horse.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), B = TUNE.bow, H = TUNE.horse;
// ── 弓手：找得到射線就停下來拉弓（紅線 0.8 秒），柵欄擋得住箭 ──
export function bow(F, c, dt) {
  const g = F.g, D = c.data, b = c.body, h = g.hero.h, stop = () => { b.vel.x = b.vel.z = 0; };
  if (D.draw > 0) { stop(); D.draw -= dt; if (D.draw <= 0) { const t = D.aim; c.play('bowShoot', { fade: .04 }); shootBow(F, c, t); } return; }
  let t = null; for (const o of g.build.dais) if (!o.known && Math.hypot(o.x - c.pos.x, o.z - c.pos.z) < 9) { t = { x: o.x, z: o.z, o }; break; } if (!t && g.hero.down <= 0 && c.distTo(h.pos) < B.range && F.see(c.pos, h.pos)) t = { x: h.pos.x, z: h.pos.z, hero: 1 }; const fd = Math.hypot(c.pos.x, c.pos.z); if (!t && fd < B.range - 1 && F.see(c.pos, { x: c.pos.x / fd * 1.2, z: c.pos.z / fd * 1.2 })) t = { x: 0, z: 0 };
  if (t) { stop(); const dx = t.x - c.pos.x, dz = t.z - c.pos.z, l = Math.hypot(dx, dz) || 1; c.face(dx, dz, 9); if (D.cd <= 0) { D.cd = B.cd; D.draw = B.draw; const len = t.hero ? l + 2.5 : l; D.aim = { ...t, dx: dx / l, dz: dz / l, len }; c.play('bowDraw', { fade: .1 }); D.wind = g.fx.warn({ shape: 'line', pos: V(c.pos.x, 0, c.pos.z), dir: V(dx, 0, dz), len, w: ARROW * 2, time: B.draw, fill: 'out' }); g.log('telegraph', { id: c.uid, k: 'bow' }); } else if (c.base.loop) c.locomote(0, 0, c.data.gait); return; }
  const q = g.flow.dir('foot', c); if (q.attack) { stop(); c.face(q.x, q.z, 6); c.locomote(0, 0, c.data.gait); return; } const sp = B.speed * g.build.slowAt(c.pos.x, c.pos.z); b.vel.x = q.x * sp; b.vel.z = q.z * sp; c.face(q.x, q.z, 8); c.locomote(b.vel.x, b.vel.z, c.data.gait);
}
// 箭只飛到紅線的盡頭；紅線的寬度＝箭加上主角的身體
const ARROW = .46;
function shootBow(F, c, t) {
  const g = F.g, D = c.data, n = g.round, p = V(c.pos.x + t.dx * .6, c.pos.y + 1.3, c.pos.z + t.dz * .6); D.wind = null; g.sfx.play('bow', { pos: p, vol: .7 });
  g.physics.shoot({ x: p.x, y: p.y, z: p.z, vx: t.dx * 20, vy: 0, vz: t.dz * 20, r: .1, life: t.hero ? (t.len - .6) / 20 : .9, mask: g.G.PLAYER, owner: c.body, onHit: q => { if (g.round !== n || g.over) return; if (q.body) { if (q.body === g.hero.h.body) g.hero.hurt(B.dmg, t.dx, t.dz, 1.5); return; } const o = q.owner || q.solid?.owner; g.sfx.play('arrowHit', { pos: V(q.x, q.y, q.z), vol: .6 }); if (Math.hypot(q.x, q.z) < 1) g.hitFlag(B.flag, c); else if (o?.ch === '呆') g.build.hurt(o, 6, t.dx, t.dz); } });
}
// ── 騎兵 ──
// 主角在不在衝撞線裡：跟畫出來的紅線同一組起點、方向、半寬、長度
export const inLane = (h, x, z, dx, dz, L) => { const a = (h.x - x) * dx + (h.z - z) * dz, s = Math.abs((h.x - x) * dz - (h.z - z) * dx); return a >= 0 && a <= L.len && s <= L.r; };
const LANE = { r: 1.5, len: 11.7 };
export function mount(F, c) { const D = c.data; D.horse = new Horse(F.g); D.horse.yaw = c.yaw; D.mounted = true; F.horses.push(D.horse); c.body.mass = 4; c.body.noPush = false; c.play('rideIdle', { fade: 0, part: 'full' }); c.long = 1; }
export function ride(F, c, dt) {
  const g = F.g, D = c.data, b = c.body, h = g.hero.h, M = D.horse, go = (x, z, s) => { b.vel.x = x * s; b.vel.z = z * s; c.face(x, z, 7); const n = s > .5 ? 'gallop' : 'idle'; M.play(n, .15, s > .5 ? clamp(s / 7, .6, 1.5) : 1); if (c.base.loop && !c.isPlaying(s > .5 ? 'rideGallop' : 'rideIdle')) c.play(s > .5 ? 'rideGallop' : 'rideIdle', { fade: .12 }); };
  // 前面有拒馬＝撞上（坑由 build._pit 處理）
  const s = Math.hypot(b.vel.x, b.vel.z); if (s > 2) { const o = F.jianAt(c.pos.x + b.vel.x / s * 1.9, c.pos.z + b.vel.z / s * 1.9) || F.jianAt(c.pos.x + b.vel.x / s * 1.1, c.pos.z + b.vel.z / s * 1.1); if (o && !F.known.has(o.id)) { F.known.add(o.id); g.flow.touch('horse'); g.build.hurt(o, 20, b.vel.x / s, b.vel.z / s); return fall(F, c, 'jian'); } }
  if (D.st === 'warn') { b.vel.x = b.vel.z = 0; if ((D.stT -= dt) <= 0) { D.st = 'dash'; D.stT = .85; D.did = false; M.play('gallop', .06, 1.6); g.sfx.play('dash', { pos: c.pos, pitch: -4 }); } return; }
  if (D.st === 'dash') { b.vel.x = D.dx * 12; b.vel.z = D.dz * 12; if (!D.did && c.distTo(h.pos) < LANE.r && inLane(h.pos, D.x0, D.z0, D.dx, D.dz, LANE)) { D.did = true; g.hero.hurt(H.dmg, D.dx, D.dz, 8); } if ((D.stT -= dt) <= 0 || b.wall) { D.st = ''; D.cd = 3.2; } return; }
  if (D.st === 'slash') { b.vel.x = b.vel.z = 0; const t0 = D.stT; D.stT -= dt; if (t0 > .5 && D.stT <= .5) { g.sfx.swing(2, c.pos); g.hitFlag(H.flag, c); } if (D.stT <= 0) { D.st = ''; D.cd = 1; } return; }
  const d = c.distTo(h.pos); if (D.cd <= 0 && g.hero.down <= 0 && d > 3 && d < 10 && F._clear(c.pos, h.pos)) { D.st = 'warn'; D.stT = .6; D.dx = (h.pos.x - c.pos.x) / d; D.dz = (h.pos.z - c.pos.z) / d; c.yaw = Math.atan2(D.dx, D.dz); M.play('rearUp', .06); g.sfx.play('shout', { pos: c.pos, level: 2 }); D.x0 = c.pos.x; D.z0 = c.pos.z; D.wind = g.marks.lane({ pos: c.pos, dir: V(D.dx, 0, D.dz), len: LANE.len, w: LANE.r * 2, time: .6, keep: .5 }); g.log('telegraph', { id: c.uid, k: 'horse' }); return; }
  if (Math.hypot(c.pos.x, c.pos.z) < 2.3) { go(0, 0, 0); c.face(-c.pos.x, -c.pos.z, 8); if (F.flagRoom(c) && D.cd <= 0) { D.st = 'slash'; D.stT = 1.3; c.play('rideSlash', { fade: .1 }); } return; }
  const q = g.flow.dir('horse', c); if (!q.stuck && q.dist < Infinity) return go(q.x, q.z, H.speed);
  // 完全沒有路：騎到牆邊就下馬，變成步兵
  const f = g.flow.dir('foot', c); if (f.attack || f.stuck) { off(F, c); c.play(D.gait.idle, { fade: .2 }); return; } go(f.x, f.z, H.speed * .7);
}
// 人和馬分開；馬自己跑掉
export function off(F, c, clip = 'idle', hold = .4) { const D = c.data, M = D.horse; D.mounted = false; D.horse = null; D.st = ''; c.body.mass = 1; D.wind?.end(); D.wind = null; const s0 = M.seat, far = Math.abs(c.pos.x) > Math.abs(c.pos.z) ? [Math.sign(c.pos.x), 0] : [0, Math.sign(c.pos.z)]; M.leave(clip, far[0], far[1], hold); F.g.tween(.22, k => { c.sink = -s0 * (1 - k); }, { done: () => { c.sink = 0; } }); return M; }
// 撞拒馬、掉坑：−40、落馬暈 2 秒
export function fall(F, c, by, dmg = 40) {
  const g = F.g, D = c.data, p = V(c.pos.x, 1.1, c.pos.z), f = c.fwd; off(F, c, by === 'pit' ? 'fall' : 'blocked', by === 'pit' ? 1.3 : 1.75); D.stun = 2.3; c.body.vel.x = c.body.vel.z = 0; g.sfx.play('horseFall', { pos: p, level: 4 }); g.fx.debris(p, V(f.x, 1, f.z), 14, 5, 'wood', 2, 1); g.fx.dustRing(V(p.x, .05, p.z), 2); g.rig.shakePx(6, .25); g.log('unhorse', { id: c.uid, by }); g.emit('unhorse', c, by);
  if (!F.thrown) { F.thrown = true; g.focus = { x: p.x, z: p.z, k: .5, t: 1.1 }; g.engine.time.slow(.3, .5); } g.fx.word(cry('落馬！'), V(p.x, 2.6, p.z), { size: 1, color: 'gold', hold: .7 }); F.hurt(c, dmg, f.x, f.z, { by, soft: true }); if (D.hp > 0) c.play('dismountFall', { fade: .06 });
}
