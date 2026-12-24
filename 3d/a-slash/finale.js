// 收尾：程遠志撐不住 → 關羽喊「同心協力！」→ 你把他挑上天、關羽一刀劈下來 → 小兵丟下武器跑光 → 結算。約 4 秒，照真的時間走。
import { STEP, clamp } from '../core/engine.js';
import { FIELD, RULE } from './tune.js';

const HIGH = 2.3, FALL = .78, END = 2.7;
export class Finale {
  constructor(g, b, dir) {
    this.g = g; this.b = b; this.t = 0; this.ph = 0; const h = g.hero, l = Math.hypot(dir.x, dir.z) || 1; this.d = { x: b.pos.x - h.pos.x, z: b.pos.z - h.pos.z }; const L = Math.hypot(this.d.x, this.d.z); if (L < .3) this.d = { x: dir.x / l, z: dir.z / l }; else { this.d.x /= L; this.d.z /= L; }
    h.drop0(); h.st = 'free'; h.inv = 99; h.b.kb.set(0, 0, 0); h.b.noPush = true; h.c.stopUpper(.05); g.order.reset(true); g.friend.gone(false); g.props.stopRoll(); g.hud.uncall(); g.hud.open(false); g.hud.hush(); g.hud.railSet();
    // 他單膝跪下；其他人看呆了，不再出手
    b.b.kb.set(0, 0, 0); b.b.push(this.d.x, this.d.z, 3); b.c.faceTo(h.pos); b.c.play('scoop', { fade: .12, speed: .9, stopAt: .3 }); b.j.hit(this.d.x, this.d.z, { tw: .6, back: .5, arm: 1 });
    // 鏡頭：站在靠場中央那一邊，側面看兩個人
    const A = Math.atan2(this.d.x, this.d.z), side = s => { const y = A + s * 1.2; return { y, d: Math.hypot(b.pos.x - Math.sin(y) * 6, b.pos.z - Math.cos(y) * 6 + 21.5) }; }, a = side(1), c = side(-1); this.yaw = (a.d < c.d ? a : c).y; this.cam = { pos: { x: 0, y: 0, z: 0 } }; this.aim(1); const tall = g.engine.size.portrait; g.rig.lock(null); g.rig.shot({ target: this.cam, yaw: this.yaw * 180 / Math.PI, dist: tall ? 7.6 : 5.4, pitch: 7, look: 1.25, fov: 46, orbit: 0, dur: 99, in: .22, out: .01 });
    for (const f of g.foes) if (f !== b && f.alive) { f.cancelAtk(); f.wake(); f.home = null; if (f.st !== 'air' && f.st !== 'down') f.set('move'); f.run = { t: 0, wait: 99, x: 0, z: 1 }; }
    // 至少三個小兵在後面看，等一下要逃給你看
    let n = g.foes.filter(f => f !== b && f.alive).length; for (let i = 0; n < 3; n++, i++) { const k = (i - 1) * 2.6, y = this.yaw, f = g.spawn('foot', clamp(b.pos.x + Math.sin(y) * 5.5 - Math.cos(y) * k, -10.5, 10.5), clamp(b.pos.z + Math.cos(y) * 5.5 + Math.sin(y) * k, FIELD.end + 1.5, FIELD.gates[1] - 1)); f.run = { t: 0, wait: 99, x: 0, z: 1 }; f.c.faceTo(b.pos); }
    this.slow = g.engine.time.slow(.3, 1.02, { out: .05 }); g.fx.p(g.fx.K.flash, b.pos.x, 1.2, b.pos.z, 0, 0, 0, 1.2); g.sfx.play('gong'); g.sfx.music.intensity(.3); g.hud.sub('關羽', '同心協力！', 'Together, now!', 1.5); g.sfx.play('hey'); g.input.vibrate(50); for (const id of ['D', 'B', 'M']) g.input.button(id).set({ hidden: true, glow: false }); for (const id of ['L', 'H']) g.input.button(id).set({ glow: true });
    g.scene = this;
  }
  aim(k) { const h = this.g.hero.pos, b = this.b.pos, p = this.cam.pos; p.x += ((h.x + b.x) / 2 - p.x) * k; p.z += ((h.z + b.z) / 2 - p.z) * k; p.y += (Math.min(1, b.y * .45) - p.y) * k; }
  tick(dt) {
    const g = this.g, h = g.hero, b = this.b, c = h.c; this.t += STEP; this.pt = (this.pt || 0) + STEP; this.aim(.12); if (dt) { b.j.tick(dt); g.friend.tick(dt); g.props.tick(dt); for (let i = g.foes.length; i--;) { const f = g.foes[i]; if (f === b) continue; f.tick(dt); if (f.gone) { f.remove(); g.foes.splice(i, 1); } } }
    const dx = b.pos.x - h.pos.x, dz = b.pos.z - h.pos.z, d = Math.hypot(dx, dz) || .01;
    if (this.ph === 0) {
      // 站好位置：離他 1.7 公尺
      const v = clamp((d - 1.7) * 9, -5, d > 3.4 ? 30 : 9); h.b.vel.x = dx / d * v; h.b.vel.z = dz / d * v; c.faceTo(b.pos, 10); c.locomote(h.b.vel.x, h.b.vel.z);
      const e = this.t > .16 && g.input._find(['L', 'H'], { L: .3, H: .3 }, 'down')[0]; if (e || this.t >= 1) { if (e) h.use(e); this.pressed = !!e; this.go(); } return;
    }
    h.b.vel.x = h.b.vel.z = 0; if (this.ph === 1) return this.lift(); if (this.ph === 2) return this.after();
  }
  // 斬或劈：挑起來
  go() {
    const g = this.g, h = g.hero, b = this.b; this.ph = 1; this.pt = 0; this.slow.cancel(); this.slow = null; g.input.show(false); g.hud.el.classList.add('fin'); g.hud.bossBar(null); h.c.faceTo(b.pos); h.c.play('launch', { fade: .03 }); this.hit = g.chars.meta.launch.hits[0][0]; this.tr = g.fx.trail(h.blade, { power: 4.5, dur: .3, life: .24, color: '#ffc83a' }); g.sfx.swing(3, h.pos);
    // 關羽從他背後那一邊衝進來；太靠邊就換到主角這一邊
    const F = g.friend, s = this.d; let x = b.pos.x + s.x * 8.5, z = b.pos.z + s.z * 8.5; if (Math.abs(x) > 11.4 || z < FIELD.end + .5 || z > FIELD.gates[1] - .5) { const y = this.yaw, k = Math.sin(y - Math.atan2(s.x, s.z)) > 0 ? 1 : -1; x = clamp(b.pos.x + Math.sin(y) * 7 - s.x * 2 * k, -11.4, 11.4); z = clamp(b.pos.z + Math.cos(y) * 7 - s.z * 2 * k, FIELD.end + .5, FIELD.gates[1] - .5); } F.show(x, z, Math.atan2(b.pos.x - x, b.pos.z - z)); F.c.play('run', { fade: 0 }); this.gph = 0; g.sfx.play('dash', { pos: F.c.pos }); window.__t.log('finale', { pressed: this.pressed, t: +this.t.toFixed(2) });
  }
  lift() {
    const g = this.g, h = g.hero, b = this.b, B = b.b, F = g.friend, c = F.c, dt = h.clock.dt, H = this.hit; this.lt = (this.lt || 0) + (dt || 0);
    if (!this.up && this.lt >= H) { this.up = true; const p = { x: b.pos.x - this.d.x * .35, y: 1.1, z: b.pos.z - this.d.z * .35 }; g.fx.hit(p, { x: -this.d.x, y: .4, z: -this.d.z }, 2, 'flesh', { dir: { x: this.d.x, y: 1, z: this.d.z }, floor: false }); g.fx.launch(g.behind(b.pos, .5), { h: 2.6 }); g.after(.08, () => g.burst(p, { x: this.d.x * .3, y: 1, z: this.d.z * .3 }, 4, 'flesh', true), g.engine.time.real); g.engine.time.hitstop([h.c, b.c], .09); g.sfx.hit('flesh', 4, p); g.sfx.play('launch', { pos: p }); g.rig.hit('m'); g.input.vibrate(30); B.gravity = 1; B.launch(Math.sqrt(2 * RULE.gravity * HIGH)); b.c.play('knockdown', { fade: .05, speed: .45, stopAt: .24 }); b.j.hit(this.d.x, this.d.z, { back: .9, arm: 1.3 }); }
    if (this.up && !this.held && this.lt > H + Math.sqrt(2 * HIGH / RULE.gravity)) { this.held = true; B.gravity = 0; B.vel.y = 0; }
    // 關羽：衝到跟前，跳起來一刀劈下
    const hit = g.chars.meta.poleHeavy.hits[0][0], start = FALL - hit; if (this.gph === 0) { const at = { x: b.pos.x, z: b.pos.z }, left = Math.max(.02, start - this.lt), gap = Math.hypot(at.x - c.pos.x, at.z - c.pos.z) - 1.5; if (dt) F.go(at.x, at.z, clamp(gap / left, 6, 30), dt, 1.5); if ((this.gh = (this.gh || 0) - STEP) <= 0) { this.gh = .07; g.fx.ghost(c.root, { max: 3, life: .28 }); } if (this.lt >= start) { this.gph = 1; c.play('poleHeavy', { fade: .05 }); c.base.speed = 1; g.sfx.play('jump'); } }
    else if (this.gph === 1) { c.faceTo(b.pos, 20); const k = clamp((this.lt - start) / hit); c.pos.y = Math.sin(Math.min(1, k) * Math.PI * .92) * 1.7; if (k > .55 && !F.tr) F.swing(7, .32); if (k >= 1) { this.gph = 2; c.pos.y = 0; F.tr = null; this.slam(); } }
  }
  slam() {
    const g = this.g, b = this.b, B = b.b, h = g.hero, c = g.friend.c; this.ph = 2; this.pt = 0; B.gravity = 1; B.launch(-26); const p = { x: b.pos.x, y: Math.max(.9, b.pos.y * .6), z: b.pos.z }, q = { x: b.pos.x, y: .1, z: b.pos.z }; b.c.play('death', { fade: .04, from: .35 }); g.fx.hit(p, { x: 0, y: 1, z: 0 }, 3, 'armor', { dir: { x: 0, y: -1, z: 0 }, floor: false }); g.fx.crack(q, { r: 2.6, level: 4 }); g.fx.dustRing(q, 3.4); g.after(.09, () => { g.burst(p, { x: 0, y: .8, z: 0 }, 5, 'armor', true); g.fx.inkMark(q, { r: 2.8 }); }, g.engine.time.real); g.fx.screen({ flash: .3, lines: .6, dur: .18, at: p });
    g.engine.time.hitstop([c, b.c, h.c], .18); g.engine.time.slow(.25, .5, { out: .3 }); g.rig.hit('l'); g.input.vibrate(80); g.sfx.hit('armor', 5, p); g.sfx.play('crack', { pos: q, level: 5 }); g.sfx.play('gong'); window.__t.log('slay', {});
  }
  after() {
    const g = this.g, b = this.b, t = this.pt, nz = g.engine.nozh; if (b.pos.y < 0) b.pos.y = 0;
    if (!this.big && t > .85) { this.big = true; g.hud.hush(); g.fx.finale(nz ? g.icons('落荒而逃') : '落荒而逃', { p: { x: b.pos.x, y: 1.6, z: b.pos.z } }); g.zh.seen('落荒而逃'); }
    if (!this.said && t > .12) { this.said = true; g.sfx.music.stinger('win'); g.sfx.play('crowd', { vol: .8 }); let i = 0; for (const f of g.foes) { if (f === b || !f.alive) continue; const s = i % 2 ? 1 : -1, y = this.yaw + s * (.55 + i * .12); f.run ||= { t: 0 }; Object.assign(f.run, { t: 0, wait: .12 * i, x: Math.sin(y), z: Math.cos(y) }); if (i === 0) { g.shoutCd = 0; g.shout(f, '快逃！'); } i++; } g.friend.c.play('poleIdle', { fade: .25 }); g.hero.c.play('cheer', { fade: .25 }); }
    if (t > END) { this.ph = 3; g.scene = { tick: dt => { if (dt) { b.j.tick(dt); g.friend.tick(dt); } } }; g.result.show(); }
  }
}
