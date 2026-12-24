// 無雙「萬眾一心」：墨氣滿了才有鈕。六連擊：前五下把人越拉越近，字一個一個蓋上去，最後一下全部轟飛。全程無敵。
import { MUSOU as M, COMIC } from './tune.js';

export class Musou {
  constructor(g) { this.g = g; this.b = g.input.button('M'); this.on = false; }
  get ready() { return this.g.hero.ink >= M.need && this.g.hero.alive; }
  tick() {
    const g = this.g, h = g.hero, on = this.ready && h.st !== 'musou' && !g.scene; if (on !== this.on) { this.on = on; this.b.set({ hidden: !on, glow: on }); if (on) { g.sfx.play('chargeReady'); this.b.el.classList.remove('pop'); void this.b.el.offsetWidth; this.b.el.classList.add('pop'); if (!g.run.musou) { g.hud.hint('M', 'musou', 3); } window.__t.log('musouReady', {}); } }
    if (on && !['air', 'down', 'dead'].includes(h.st)) { const e = g.input._find(['M'], { M: .3 }, 'down')[0]; if (e) { h.use(e); this.go(); } }
    if (h.st === 'musou') this.run();
  }
  go() {
    const g = this.g, h = g.hero, c = h.c; g.lowOut(); h.drop0(); h.st = 'musou'; this.live = true; h.t = 0; h.ink = 0; h.mv = null; h.key = '無雙'; h.inv = 9; h.b.kb.set(0, 0, 0); this.i = 0; this.t = 0; this.tr = null; this.trI = -1; this.swept = new Set(); c.stopUpper(0); const T = h.nearest(6); if (T) c.faceTo(T.pos); c.play('special', { fade: .08 }); h._pk = c.base; h._pt = 0; this.hits = g.chars.meta.special.hits; this.trT = g.chars.meta.special.raw.trail.t; this.px = 0; g.run.musou = (g.run.musou || 0) + 1; g.run.moves['萬眾一心'] = 1; g.hud.done('musou'); g.hud.railSet([]); g.hud.hush(); g.order.cur || g.hud.hideShow();
    this.slow = g.engine.time.slow(.12, M.wind + .05, { except: c, out: .1 }); g.fx.edge(undefined, 1, 1); g.sfx.play('musou'); g.sfx.play('drum', { level: 4 }); g.fx.dustRing(h.pos, 2.2); g.hud.shoutHero(g.zh.getPlayer()?.cry || '我不退！', 1.1); g.rig.set({ dist: 3.9, pitch: 10, portrait: { dist: 5 } }, .22); g.after(.46, () => h.st === 'musou' && g.rig.set({ dist: 6.4, pitch: 17, portrait: { dist: 8.4 } }, .5), g.engine.time.real); g.zh.seen('萬眾一心'); window.__t.log('move', { move: '無雙', clip: 'special' });
  }
  run() {
    const g = this.g, h = g.hero, c = h.c, dt = h.clock.dt; if (c.base.name !== 'special') return this.end(); const t = c.base.t; g.rig.yaw += dt * .5; const m = g.rig.dir(g.input.move, h.d); if (g.input.move.len > .2) { h.b.vel.x = m.x * 2.6; h.b.vel.z = m.z * 2.6; }
    for (let k = 0; k < this.trT.length; k++) if (k > this.trI && t >= this.trT[k][0]) { this.trI = k; this.tr?.stop(); this.tr = g.fx.trail(h.blade, { power: k === 5 ? 7 : 5.2, life: .26, dur: this.trT[k][1] - this.trT[k][0] + .04, color: '#ffc83a' }); g.sfx.swing(k === 5 ? 3 : 2, h.pos); g.fx.ghost(h.root, { max: 2, life: .28 }); }
    if (c.base.ended || c.base.loop || t > 2.12) this.end();
  }
  // 物理算完之後才判定（main 的 late）
  strike() {
    const g = this.g, h = g.hero, c = h.c; if (h.st !== 'musou' || h.clock.dt === 0 || c.base.name !== 'special') return; const H = this.hits[this.i]; if (!H || c.base.t < H[0]) return; const i = this.i++, end = i === 5, p = h.pos, R = end ? M.rEnd : M.r, l = g.physics.circle(p.x, p.y, p.z, R, { above: 3 }).filter(q => q.owner?.foe?.hittable), dmg = end ? M.end : M.dmg, ids = [], ds = []; let sum = 0, kills = 0;
    h.hits = new Set(); g.props?.strike(h, { shape: 'circle', r: R - .6, lv: 4 }); g.fx.dustRing(p, end ? 4.4 : 2.2, 0, end ? .5 : .3);
    for (const q of l) { const e = q.owner.foe, dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz) || 1, out = end || d < 1.5 ? 1 : -1, sd = i % 2 ? 1 : -1, dir = end ? { x: dx / d, y: .5, z: dz / d } : { x: (dx / d * out + dz / d * sd * .7) / 1.22, y: .2, z: (dz / d * out - dx / d * sd * .7) / 1.22 }, r = e.hurt(end ? { poise: 99, react: 'down', push: 4, up: 1.5, lv: 5, breaks: 1 } : { poise: 99, react: 'stun', stun: .55, push: d > 1.8 ? Math.min(.7, (d - 1.4) * .3) : .1, lv: 2 }, { key: '無雙', dir, dmg, at: q, keep: !end, big: end }); if (!r.dmg) continue; ids.push(e.id); ds.push(r.dmg); sum += r.dmg; if (r.killed) kills++; this.swept.add(e); const at = { x: q.x, y: e.pos.y + 1.15, z: q.z }; if (ids.length < 6) g.fx.hit(at, { x: -dir.x, y: .25, z: -dir.z }, end ? 4 : 2, r.mat, { dir, ink: ids.length < 3 }); if (g.opt.num && (end || ids.length < 4)) g.fx.number(r.dmg, { x: at.x, y: at.y + .7, z: at.z }, { crit: end, key: end ? null : e.id }); }
    const stop = ids.length ? end ? M.stopEnd : M.stop : 0; if (stop) g.engine.time.hitstop([c, ...l.map(q => q.owner)], stop / 1000); if (ids.length) { g.score.hit({}, '無雙', ids.length, { first: true, dmg: sum }); g.sfx.hit('flesh', end ? 5 : 3, p); } g.rig.hit(end ? 'l' : 's'); g.input.vibrate(end ? 50 : 15); window.__t.log('hit', { move: '無雙', i, targets: ids, dmg: ds, hitstop: stop, shake: end ? 'l' : 's', kills });
    const w = M.words[i], nz = g.engine.nozh; if (w && !end) { const k = { 0: 0, 2: 1, 4: 2 }[i]; g.fx.char(nz ? g.icons(w) : w, { x: p.x, y: p.y + 2.3, z: p.z }, { level: 4, i: k, n: 4, color: 'gold' }); g.sfx.play('glyph'); g.sfx.play('drum', { level: 2 + k }); }
    if (end) { g.fx.crack(p, { r: 3.4, level: 4 }); g.fx.inkMark(p, { r: 3 }); g.sfx.play('crack', { pos: p, level: 5 }); g.sfx.play('gong'); g.fx.finale(nz ? g.icons('萬眾一心') : '萬眾一心', { p: { x: p.x, y: 1.5, z: p.z } }); g.comic(COMIC.musou, true); g.after(.62, () => { const k = g.fx.fin; if (k && k.t < k.slam + .7) k.t = k.slam + .7; }, g.engine.time.real); g.zh.use('萬眾一心'); g.engine.time.slow(.3, .55, { except: c, out: .25 }); g.fx.screen({ flash: .35, lines: .6, dur: .18, at: p }); window.__t.log('word', { word: '萬眾一心' }); }
  }
  // 收尾：刀光、慢動作、鏡頭。不管是打完還是被別的事打斷都走這裡，重複叫也沒關係
  stop() { if (!this.live) return; this.live = false; this.tr?.stop(); this.tr = null; this.slow?.cancel(); this.slow = null; this.g.camBack(); }
  end() { const g = this.g, h = g.hero; this.stop(); h.inv = .5; h.free(); window.__t.log('musouEnd', { foes: this.swept.size }); }
}
