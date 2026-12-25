// 整關的流程：第一波 → 第二波 → 第三波（糧車、盾兵隊長、火車）→ 下戰書 → 敵將登場 → 一階 → 轉階 → 二階 → 收尾。數字在 tune.js 的 WAVES、BOSS。
import { clamp } from '../core/engine.js';
import { FIELD, WAVES, MAX_FOES, BOSS, PROPS, MUSOU } from './tune.js';
import * as SAVE from '../core/save.js';
import { openGate, closeGate, clearSpot, MOUNDS } from './stage.js';
import { Boss } from './boss.js';
import { Mid } from './mid.js';

export const ZONES = [{ z0: FIELD.gates[0], z1: FIELD.start }, { z0: FIELD.gates[1], z1: FIELD.gates[0] + 14 }, { z0: FIELD.end, z1: FIELD.gates[1] + 1 }];
const HOME = { wave1: 23.5, wave2: 4.5, wave3: -15, more: 4.5, chase: -16, ring: 17, wall: 19, boss1: -17, boss2: -17 };
// 重來的時候哪幾道拒馬還是關著的；第三波第一組人站在哪裡
const SHUT = { wave1: 0, wave2: 1, more: 1 }, POST = [[-1.8, -21], [2.6, -21.6], [.3, -23.4]], KEEP = ['wave2', 'wave3', 'chase', 'ring', 'wall', 'boss1'];
export function makeWaves(g) {
  const { engine, physics, rig, sfx } = g, T = s => g.zh.show(s), gate = i => { const G = g.stage.gates[i]; if (!G.open) openGate(engine, physics, g.W, G, g.fx, sfx); };
  return {
    name: '', set: 0, wait: 0, queue: [], off: false, deaths: {}, men: 0, elite: null, pre: false,
    get lost() { return (this.deaths.boss1 || 0) + (this.deaths.boss2 || 0); },      // 在敵將這段倒過幾次；贏了、從頭開始就歸零
    get cp() { return this.name === 'bossIntro' || this.name === 'letter' ? 'boss1' : this.name; },
    start(name, o = {}) {
      if (name !== 'wave1') g.dropOpen?.(); { const B = name === 'wave3' || name === 'letter' || name === 'bossIntro' || name === 'boss1' || name === 'boss2'; for (const m of g.stage.back) m.visible = !B; if (B) g.flag.at(-6.4, -10.6); else g.flag.at(-6.2, 18.4); }
      this.keep(name); this.name = name; this.queue = []; this.done = this.going = false; this.wait = 0; this.set = 0; g.goOn = false; this.W = WAVES[name] || null; g.section = name; this.elite = null; if (name !== 'wave3') this.pre = false; window.__t.log('section', { name }); if (Mid.has(name)) { gate(0); gate(1); return g.mid.start(name); } g.mid.stop(); if (name === 'letter') return g.letter(); if (name === 'bossIntro' || name === 'boss1' && !o.keep) g.props.place(PROPS.bossJars, []); if (name === 'boss2' && !o.keep) g.props.clear(); if (name === 'bossIntro') return this.intro(o); if (name === 'boss1' || name === 'boss2') return this.bossGo(name, o);
      const z = this.W.zone; if (z > 0) gate(0); if (z > 1) gate(1); g.zone = ZONES[z]; g.order.reset(name !== 'wave3');
      if (name === 'wave3' && !this.pre) this.stage3(false); if (name === 'wave3') { this.pre = false; for (const f of g.foes) f.wake(); this.set = 1; g.glyphs('萬眾一心同協力落荒逃'); g.after(.5, () => { const a = g.foes.find(f => f.home?.cart); if (a) g.shout(a, '守住糧車！'); }); } else this.release();
      if (this.W.meat) g.dropMeat(); g.count();
    },
    // 存檔點：重新整理之後從這一段接著打
    keep(name) { if (g.noSave) return; const n = name === 'bossIntro' ? 'boss1' : name; if (name === 'wave1') g.newRun(); if (n === 'boss2') return; this.snap = JSON.stringify(g.run); if (KEEP.includes(n)) SAVE.update(o => { o.mode.a.cp = { at: n, run: JSON.parse(this.snap) }; if (n === 'boss1' && this.lost) o.mode.a.cp.lost = this.lost; }); },
    // 第三波的場地：拒馬一破就看得到糧車、油罐和站在上面的弓手；人先不動，走進來才開打
    stage3(nap) { this.pre = nap; g.props.place(); let i = 0; for (const [kind, n, ways] of WAVES.wave3.sets[0].list) for (let k = 0; k < n; k++) { const c = kind === 'archer' ? g.props.carts[k] : null, p = c ? { x: c.x, z: c.z, home: { x: c.x, z: c.z, cart: c } } : { x: POST[i][0], z: POST[i++][1] }; g.spawn(kind, p.x, p.z, { home: p.home, y: c ? PROPS.top : 0, nap }); } g.count(); },
    // 每一組進場時的新東西
    event(ev) {
      if (ev === 'elite') g.after(.55, () => { const f = this.elite = g.foes.find(f => f.type === 'elite' && f.alive); if (!f) return; g.hud.banner(T('盾兵隊長')); g.shoutCd = 0; g.shout(f, '想碰糧車？先過我！'); sfx.play('drumroll', { vol: .7 }); sfx.play('gong', { vol: .5 }); sfx.music.intensity(.8); });
      if (ev === 'cart') g.after(.7, () => { if (this.name !== 'wave3' || g.hero.st === 'dead') return; g.props.roll(); this.carted = true; });
    },
    // 火車撞完還沒放過無雙：墨氣補滿，每個人都看得到
    gift() { if (this.name !== 'wave3' || !this.carted || g.props.rolling || g.run.musou || g.hero.ink >= MUSOU.need || this.alive < 3) return; this.carted = false; g.hero.ink = MUSOU.need; g.hud.sub('關羽', '喊出來！', 'Let it all out!', 1.8); },
    // 往前方、兩側或土坡放人；從鏡頭外跑進來
    place(way, i) {
      const h = g.hero.pos, r = engine.rng, zn = g.zone, near = this.name === 'wave1' && this.set === 0; if (way === 'm') { const m = MOUNDS.find(m => !g.foes.some(f => f.alive && f.home === m)) || MOUNDS[i % 2]; return { x: m.x, z: m.z, home: m }; } if (way === 'l' || way === 'r') { let z = clamp(h.z - 2.5 + r.range(-2.5, 2.5), zn.z0 + 1, zn.z1 - 1); for (const q of FIELD.gates) if (Math.abs(z - q) < 1.6 || h.z < q !== z < q) z = h.z < q ? Math.min(z, q - 1.6) : Math.max(z, q + 1.6); return clearSpot({ x: (way === 'l' ? -1 : 1) * 11.2, z }, zn.z0, zn.z1); }
      if (this.name === 'wave3') return { x: clamp(h.x * .4 + (i % 4 - 1.5) * 2.6, -10, 10), z: zn.z0 + 1 }; const d = near ? 7.6 : 11; return { x: clamp(near ? (i % 3 - 1) * 2.1 : h.x + r.range(-5, 5), -10.5, 10.5), z: clamp(h.z - d + (near && i === 0 ? .7 : r.range(-.6, .8)), zn.z0 + 1.2, zn.z1 - 1) };
    },
    release() { const S = this.W.sets[this.set]; if (!S) return; if (S.ev) this.event(S.ev); let i = 0; for (const [kind, n, ways] of S.list) for (let k = 0; k < n; k++) { const way = ways[k % ways.length]; this.queue.push({ kind, way, i: i++, t: this.set || this.name !== 'wave1' ? i * .16 : 0 }); } this.set++; },
    dead(f) { if (g.boss) this.men--; g.count(); }, get alive() { return g.foes.filter(f => f.alive && !f.dying && !f.dummy && f !== g.boss).length; },
    // 打敵將時拒馬的缺口有一道看不見的邊：敵將追不出去，主角也不能被打出去，不然兩個人永遠碰不到
    fence: null,
    pen() { const on = this.name === 'bossIntro' || this.name === 'boss1' || this.name === 'boss2', z = FIELD.gates[1]; if (on && !this.fence && g.hero.pos.z < z - .6) this.fence = physics.box({ x: 0, z: z + .5, w: FIELD.x * 2 + 1, d: 1, h: 4, see: false, walk: false }); else if (!on && this.fence) { physics.remove(this.fence); this.fence = null; } },
    tick(dt) {
      this.pen();
      if (this.off || g.hero.st === 'dead') return;
      for (let i = this.queue.length; i--;) { const q = this.queue[i]; if ((q.t -= dt) <= 0 && g.foes.filter(f => f.alive).length < MAX_FOES) { this.queue.splice(i, 1); const p = this.place(q.way, q.i), f = g.spawn(q.kind, p.x, p.z, { home: p.home }); f.extra = q.extra; g.count(); } }
      if (this.going) { const h = g.hero.pos; this.gt += dt; if (h.z < this.going.z - 1.6 || this.gt > this.going.sec) { const n = this.going.to; this.going = false; g.goOn = false; this.start(n); if (this.W) g.hud.banner(T(n === 'wave3' ? '搶糧車！' : '第二波')); } return; }
      if (this.name === 'wave3') this.gift(); if (this.queue.length || !this.W) return; const n = this.alive; if (this.set < this.W.sets.length) { if (n <= this.W.sets[this.set].when && (this.wait += dt) > .45) { this.wait = 0; this.release(); sfx.play('crowd', { vol: .5 }); } return; }
      if (!n && !this.done) { this.done = true; engine.time.slow(.3, .4, { out: .2 }); sfx.music.stinger('wave'); rig.punch(-2, .5); g.after(this.name === 'wave3' ? 1.5 : .5, () => this.next(), engine.time.real); }
    },
    next() {
      if (g.hero.st === 'dead' || !this.done) return; if (this.name === 'wave3' && (g.props.rolling || g.hero.st === 'musou')) return g.after(.15, () => this.next());      // 火車還在跑、無雙還沒收，等它們結束
      if (this.name === 'wave3' || this.name === 'more') return this.start(this.name === 'more' ? 'letter' : 'chase'); const i = this.name === 'wave1' ? 0 : 1; if (i) this.stage3(true);
      // 關羽衝出來把拒馬劈開（約 2 秒，這段時間照樣能動）
      g.friend.gate(i); rig.bias({ x: 0, z: FIELD.gates[i] + 2 }, .5, 1.9); g.zone = { z0: i ? FIELD.end : FIELD.gates[1], z1: g.zone.z1 };
      this.going = { z: FIELD.gates[i], to: i ? 'wave3' : 'wave2', sec: 14 }; this.gt = 0; g.after(1.6, () => { g.goOn = !!this.going; }, engine.time.real); if (!i) g.hud.show('LHH', 'qian');
    },

    // ── 敵將 ──
    makeBoss(o = {}) { g.boss?.remove(); { const i = g.foes.indexOf(g.boss); if (i >= 0) g.foes.splice(i, 1); } const b = g.boss = new Boss(g, o.x ?? 0, o.z ?? -25.5, o); g.foes.push(b); return b; },
    // 登場 1.5 秒：鏡頭帶過去就回來；玩家無敵、可以走，按攻擊鍵馬上開打
    intro(o) {
      gate(0); gate(1); g.zone = ZONES[2]; const L = g.letterOut || {}, b = this.makeBoss({ tone: L.tone }), h = g.hero; b.pos.z = -28.4; g.hud.bossBar(b); h.inv = 1.8; h.target = null; b.c.play('walk', { fade: 0 }); b.enter = 1.5; sfx.play('drumroll', { vol: .8 }); sfx.music.intensity(.9);
      rig.shot({ target: b.c, dist: engine.size.portrait ? 5 : 4.1, pitch: 1.5, side: 24, orbit: -16, fov: 46, look: 1.42, dur: 1.15, in: .22, out: .4 }); g.hud.sub('程遠志', '那面「{flag}」字旗，是誰的？', engine.nozh ? 'Whose banner is that?' : 'Whose banner is that, with {flag} on it?', 2.4); this.it = 0; const off = engine.onTick(() => { if (g.boss !== b || g.section !== 'bossIntro') return off(); const dt = 1 / 60; this.it += dt; if (b.enter > 0) { b.enter -= dt; b.b.vel.z = 0; b.b.shift.z += 1.7 * dt; b.c.base.name !== 'walk' && this.it < 1.1 && b.c.play('walk', { fade: .1 }); } if (this.it > 1.1 && b.c.base.name === 'walk') b.c.play('poleIdle', { fade: .2 }); const hit = g.input._find(['L', 'H', 'D', 'B'], { L: .1, H: .1, D: .1, B: .1 }, 'down').length > 0; if (this.it >= 1.5 || hit && this.it > .05) { off(); rig.cancelShot(); if (hit && rig._shot) rig._shot.out = .1, rig._shot.dur = 0, rig._shot.t = 0; this.start('boss1', { keep: true }); } }, -800);
    },
    bossGo(name, o = {}) {
      gate(0); gate(1); g.zone = ZONES[2]; const two = name === 'boss2'; let b = g.boss; if (!o.keep || !b) b = this.makeBoss(two ? { hp: BOSS.hp * BOSS.half, phase: 2 } : {}); g.hud.bossBar(b); g.count(); b.enter = 0; if (o.keep && two) return; b.tone = two ? '' : b.tone; if (two) this.troops(b);
      if (!two) { const L = g.letterOut; if (L && !L.used) { L.used = true; if (L.tone === 'taunt') { b.first = '突刺'; b.rage = true; } if (L.tone === 'polite') g.hero.ink = Math.min(100, g.hero.ink + 50); if (L.tone === 'joke') { b.go(); b.set('stun', 2.2); b.c.play('think', { fade: .2 }); } if (L.tone === 'polite') g.hud.banner(g.zh.show('先禮後兵')); g.after(L.tone === 'joke' ? .1 : .6, () => b.alive && g.hud.sub('程遠志', L.reply, L.replyEn, 2.6)); } } b.go();
    },
    // 血剩一半：喊「來人！」，先跑進來兩個步兵，過一陣子再來兩個
    phase2(b) { this.name = 'boss2'; g.section = 'boss2'; window.__t.log('section', { name: 'boss2' }); g.hud.call(b, { zh: '來人！', en: 'To me!', kind: 'call' }, 1.6); sfx.play('shout', { pos: b.pos }); sfx.music.intensity(1); const n = this.troops(b); if (n < BOSS.men) g.after(1.8, () => g.hud.sub('小兵', '他說得對……我想回家！', 'He has a point... I want to go home!', 2)); },
    // 二階叫來的人：先 2 個，9 秒後再 2 個。從二階重來也一樣，不會一次全上；在敵將這段倒過，第二批就不來
    troops(b) { this.men = 0; const n = BOSS.men - (g.letterOut?.tone === 'persuade' ? 2 : 0), first = Math.min(2, n), come = k => this.name === 'boss2' && g.boss === b && b.alive && !b.dying && g.hero.alive && this.reinforce(k); g.after(.5, () => come(first)); if (n > first && !this.lost) g.after(BOSS.late, () => come(n - first)); return n; },
    reinforce(n, extra = false) { this.men += n; for (let i = 0; i < n; i++) this.queue.push({ kind: 'foot', way: 'lrfl'[i % 4], i, t: i * .22, extra }); g.count(); },
    more() { const top = this.lost ? BOSS.more : BOSS.men; if (this.off || this.alive + this.queue.length >= top) return; this.reinforce(Math.min(BOSS.more, top - this.alive), true); },
    bossDown(b, dir) { g.hud.uncall(b); this.queue.length = 0; g.finish(b, dir); },

    // 從存檔點重來。同一段倒兩次：關羽幫忙，受傷 ×0.7、多一個肉包。敵將那段另外算（lost），不說
    restart(cp = this.cp) {
      g.mid.stop(); g.noArrows(); g.fin = null; for (const f of g.foes) f.remove(); g.foes.length = 0; g.boss = null; g.hud.bossBar(null); this.off = false; this.going = false; g.goOn = false; g.over = ''; g.epoch++; g.noMeat(); g.props.clear(); g.friend.gone(false); g.order.reset(true); if (cp in SHUT) g.stage.gates.forEach((G, i) => i >= SHUT[cp] && closeGate(physics, G)); if (this.snap && cp !== 'wave1') g.run = { ...JSON.parse(this.snap), sec: g.run.sec, hits: g.run.hits }; this.pre = false; this.carted = false; g.hero.revive(HOME[cp] ?? 23.5); rig._shot = null; rig.lock(null); rig.yaw = Math.PI; rig.look(g.hero.c, true); g.camBack(); const boss = cp === 'boss1' || cp === 'boss2'; g.easy = !boss && (this.deaths[cp] || 0) >= 2; g.soft = boss && this.lost >= 2; this.start(cp); if (g.easy) { g.after(.4, () => g.hud.sub('關羽', '我來幫你！', "I've got you!", 2)); g.dropMeat(); }
    },
  };
}
