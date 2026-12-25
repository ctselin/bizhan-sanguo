// 關羽：劈開拒馬、聽到軍令就衝進來合擊、最後和主角一起打倒程遠志。整關只有一個人偶，用完藏起來。
import * as THREE from 'three';
import { clamp } from '../core/engine.js';
import { MODEL, ORDER } from './tune.js';
import { Jolt } from './react.js';
import { openGate } from './stage.js';
import { slim } from './slim.js';

export class Friend {
  constructor(g) { this.g = g; const c = this.c = slim(g.chars.spawn('guan', { x: 0, z: -60, scale: 1.1 })); c.autoMove = false; c.hidden = true; c.root.visible = false; c.j = Jolt.on(c); c.blade = [.98, 1.42]; c.equip('main', MODEL.guanBlade); this.job = null; this.on = false; }
  show(x, z, yaw) { const c = this.c; this.on = true; c.hidden = false; c.root.visible = true; c.warp(x, 0, z, yaw); this.y = 0; c.stopUpper(0); this.g.fx.dust({ x, y: 0, z }, { r: .7, n: 6 }); return c; }
  // 走掉：散成墨點
  gone(ink = true) { if (!this.on) return; this.on = false; this.job = null; this.tr?.stop(); this.tr = null; if (ink) { this.g.fx.kill({ x: this.c.pos.x, y: 1, z: this.c.pos.z }, { x: 0, y: 1, z: 0 }, { level: 1, cloth: null }); } this.c.hidden = true; this.c.root.visible = false; this.c.pos.z = -60; }
  get pos() { return this.c.pos; }
  // 往一點跑過去，回傳還剩幾公尺
  go(x, z, v, dt, stop = 0) { const c = this.c, p = c.pos, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), s = Math.min(v * dt, Math.max(0, d - stop)); if (d > .01) { p.x += dx / d * s; p.z += dz / d * s; c.face(dx, dz, 14); } if (c.base?.name !== 'run') c.play('run', { fade: .08 }); c.base.speed = clamp(v / 5.6, 1, 1.7); if ((this.stepT = (this.stepT || 0) - dt) <= 0) { this.stepT = .2; this.g.fx.step(p, { power: 1.2, dir: c.fwd }); this.g.sfx.step('dirt', p, .8); } return d - s - stop; }
  swing(power = 5, dur = .3) { const g = this.g, c = this.c; this.tr?.stop(); this.tr = g.fx.trail((a, b) => c.weaponLine(a, b), { power, dur, color: '#9fe07a', life: .26 }); g.sfx.swing(3, c.pos); }

  // ── 清光一段：從麥田衝出來，一刀劈開拒馬，叫你跟上 ──
  gate(i) {
    this.said = false; const g = this.g, G = g.stage.gates[i]; if (G.open) return; const h = g.hero.pos, s = h.x > 0 ? -1 : 1, c = this.show(s * 11.6, G.z + 6.4, -s * Math.PI / 2); let ph = 0, t = 0; const hit = g.chars.meta.poleHeavy.hits[0][0]; g.sfx.play('hey', { pos: c.pos }); window.__t.log('guan', { do: 'gate' });
    this.job = dt => {
      t += dt; if (ph === 0) { if (this.go(s * .4, G.z + 2.1, 10.5, dt) < 1.6) { ph = 1; t = 0; c.play('poleHeavy', { fade: .06 }); c.base.speed = 1; this.y0 = 0; } return; }
      if (ph === 1) { c.faceTo({ x: 0, z: G.z - 2 }, 12); const k = clamp(t / hit); c.pos.z += (G.z + 1.7 - c.pos.z) * Math.min(1, dt * 6); c.pos.y = Math.sin(k * Math.PI) * .7; if (t > hit - .07 && !this.tr) this.swing(5.5, .3); if (t >= hit) { ph = 2; t = 0; c.pos.y = 0; openGate(g.engine, g.physics, g.W, G, g.fx, g.sfx); g.rig.hit('l', { x: 0, z: -1 }); g.engine.time.hitstop([c], .12); g.input.vibrate(30); } return; }
      if (ph === 2) { this.tr = t > .25 ? null : this.tr; if (t > .5 && !this.said) { this.said = true; c.play('poleIdle', { fade: .2 }); g.hud.sub('關羽', i ? '{name}，搶糧車！' : '{name}，跟上！', i ? '{name}, take their grain carts!' : '{name}, keep up!', 1.8); } if (t > .5) c.faceTo(g.hero.pos, 9); if (t > 1.5) { ph = 3; t = 0; this.said = false; } return; }
      if (this.go(s * 3, G.z - 12, 8.5, dt) < .3 || t > 1.3) this.gone();
    };
  }
  // ── 軍令成功：0.3 秒衝到敵人旁邊，一刀掃開一圈 ──
  assist(T, fast) {
    // 砍人最多的那一堆；鏡頭帶過去看他這一刀
    const g = this.g, h = g.hero, L = g.foes.filter(f => f.hittable && f.dist < 11), W = f => L.reduce((a, e) => a + (Math.hypot(e.pos.x - f.pos.x, e.pos.z - f.pos.z) < 3.4 ? 1 : 0), 0) + (f === T ? .5 : 0) - f.dist * .08; const M = L.sort((a, b) => W(b) - W(a))[0], at = M ? { x: M.pos.x, z: M.pos.z } : { x: h.pos.x + h.c.fwd.x * 1.6, z: h.pos.z + h.c.fwd.z * 1.6 }, md = Math.hypot(at.x - h.pos.x, at.z - h.pos.z); if (md > 1) g.rig.shot({ target: { pos: { x: h.pos.x + (at.x - h.pos.x) * .72, y: 0, z: h.pos.z + (at.z - h.pos.z) * .72 } }, yaw: Math.atan2(at.x - h.pos.x, at.z - h.pos.z) * 180 / Math.PI + 24, dist: 5.4 + md * .35, pitch: 15, look: 1.05, fov: 50, orbit: 0, dur: .95, in: .16, out: .45 }); const y = g.rig._shot ? g.rig._shot.yaw / 180 * Math.PI : g.rig.yaw, s = -1, sx = clamp(at.x - Math.cos(y) * s * 6 - Math.sin(y) * 1, -11.5, 11.5), sz = clamp(at.z + Math.sin(y) * s * 6 - Math.cos(y) * 1, g.zone.z0 + .5, g.zone.z1 + 6), c = this.show(sx, sz, Math.atan2(at.x - sx, at.z - sz)); let ph = 0, t = 0; const hit = g.chars.meta.poleAtk3.hits[0][0]; g.fx.dash(c.pos, c.fwd); g.sfx.play('dash', { pos: c.pos }); g.sfx.play('drum', { level: 4 });
    this.job = dt => {
      t += dt; if (ph === 0) { const d = this.go(at.x, at.z, 24, dt, 1.5); if ((this.gh = (this.gh || 0) - dt) <= 0) { this.gh = .07; g.fx.ghost(c.root, { max: 3, life: .3 }); } if (d <= .05 || t > .34) { ph = 1; t = 0; c.play('poleAtk3', { fade: .04, speed: 1.25 }); this.swing(6, .3); } return; }
      if (ph === 1) { if (t * 1.25 >= hit) { ph = 2; t = 0; this.sweep(at, fast); } return; }
      if (ph === 2) { if (t > .7 && !this.said) { this.said = true; c.play('poleIdle', { fade: .2 }); g.hud.sub('關羽', fast ? '{name}，你聽懂了！' : '不錯。', fast ? '{name}, you understood!' : 'Not bad.', 1.6); } if (t > .6) c.faceTo(h.pos, 8); if (t > 1.7) { this.said = false; this.gone(); } }
    };
  }
  sweep(at, fast) {
    const g = this.g, h = g.hero, c = this.c, p = { x: at.x, y: .2, z: at.z }, dmg = Math.round(ORDER.dmg * (fast ? ORDER.fast : 1)), hitList = []; let sum = 0; for (const e of [...g.foes]) { if (!e.hittable) continue; const dx = e.pos.x - at.x, dz = e.pos.z - at.z, d = Math.hypot(dx, dz); if (d > ORDER.r) continue; const ax = e.pos.x - c.pos.x, az = e.pos.z - c.pos.z, l = Math.hypot(ax, az) || 1, dir = { x: ax / l, y: .4, z: az / l }, q = { x: e.pos.x, y: e.pos.y + 1, z: e.pos.z }, r = e.hurt({ poise: 99, react: 'down', push: 4, up: 1.2, lv: 4, breaks: 1 }, { key: '合擊', dir, dmg, at: q }); if (!r.dmg) continue; sum += r.dmg; hitList.push(e); g.fx.hit(q, { x: -dir.x, y: .3, z: -dir.z }, 3, 'flesh', { dir }); if (g.opt.num) g.fx.number(r.dmg, { x: q.x, y: q.y + .9, z: q.z }, { crit: true }); }
    g.fx.crack(p, { r: 2.6, level: 4 }); g.fx.dustRing(p, 3.2); g.rig.hit('l'); g.input.vibrate(50); g.sfx.hit('flesh', 5, p); g.sfx.play('crack', { pos: p, level: 5 }); g.engine.time.hitstop([c, h.c, ...hitList.map(e => e.c)], .14); g.engine.time.slow(.3, .4, { out: .2 }); g.bigWord('同心協力', 1, .7); g.sfx.play('idiom'); g.fx.screen({ flash: .3, lines: .5, dur: .2, at: p });
    if (hitList.length) g.score.hit({}, '合擊', hitList.length, { first: true, dmg: sum }); h.hp = Math.min(1000, h.hp + ORDER.heal); h.ink = Math.min(100, h.ink + ORDER.ink); g.fx.heal(h.pos, { ch: '' }); g.score.add(ORDER.rank); g.zh.use('同心協力'); window.__t.log('assist', { n: hitList.length, dmg });
  }
  tick(dt) { if (!this.on) return; this.c.j.tick(dt); this.job?.(dt); }
}
