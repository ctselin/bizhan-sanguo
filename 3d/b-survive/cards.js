// 經驗球、升級、小卡牌列。卡牌列開著的時候戰鬥照常進行。
import { THREE, Instances, clamp } from '../core/engine.js';
import { T } from './tune.js';
import { orbGeo } from './models.js';

// 首版 12 張：[編號, 最多拿幾次]。5 是進化，不進牌堆，兩張前置拿齊才出現
const DECK = [[1, 2], [2, 1], [3, 1], [4, 1], [6, 1], [7, 2], [10, 1], [11, 1], [18, 1], [20, 1], [24, 1]], BUN = 28, EVO = 5;
const STYLE = { bow: ['#3f8fe0', '弩'], fire: ['#e0482c', '火'], move: ['#3fae62', '身'], zi: ['#d9a52e', '字'], kick: ['#c07a34', '踢'], food: ['#c9a36a', '食'] };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Cards {
  constructor(S) {
    this.S = S; this.orbs = []; this.row = document.createElement('div'); this.row.className = 'b-cards'; S.engine.root.append(this.row);
    S.input.on('lookup', e => { const c = e.el?.closest?.('.b-card'); if (c) this.flip(c); }); S.input.on('looking', v => { if (!v) for (const c of this.row.children) c.classList.remove('flip'); });
  }
  load() { const { engine: E } = this.S, m = this.mesh = new Instances(orbGeo(), new THREE.MeshBasicMaterial({ color: new THREE.Color(...(E.art.name === 'real' ? [.9, 3, 1.7] : [.55, 1.15, .8])), toneMapped: false }), T.xp.max, { dynamic: true, receive: false }); m.castShadow = false; m.frustumCulled = false; m.userData.artSkip = true; E.stage.add(m); }
  reset() { Object.assign(this, { dropped: 0, got: 0, level: 0, picked: 0, want: false, isOpen: false, nextAt: 0, set: null, picks: [], slow: null }); this.orbs.length = 0; this.row.replaceChildren(); this.row.classList.remove('on'); this.S.engine.root.classList.remove('cards'); this.badge(); }
  get owed() { return this.level - this.picked; }
  // ── 經驗球 ──
  drop(x, z, n) { for (let i = 0; i < n; i++) { this.dropped++; if (this.orbs.length >= T.xp.max) { this.orbs[0].n++; continue; } const a = Math.random() * 6.28, v = 1.5 + Math.random() * 2; this.orbs.push({ x, y: .9, z, vx: Math.cos(a) * v, vy: 4 + Math.random() * 1.5, vz: Math.sin(a) * v, t: 0, n: 1, go: false, k: Math.random() * 6 }); } }
  vacuum() { for (const o of this.orbs) o.go = true; }
  gain(n) {
    const { sfx } = this.S; this.got += n; if ((this._snd || 0) <= 0) { this._snd = .05; this._pit = Math.min(12, (this._pit || 0) + 1); sfx.play('pickup', { vol: .45, pitch: this._pit }); } this._pt = .5; window.__t.log('xp', { total: this.got });
    let need = 0, l = 0; while (this.got >= (need += T.xp.need(l + 1))) l++; if (l > this.level) { this.level = l; const h = this.S.hero.pos; this.S.fx.levelUp(new THREE.Vector3(h.x, 0, h.z), { ch: this.S.zh.show('升') }); sfx.play('levelup'); this.S.input.vibrate(25); this.badge(); window.__t.log('level', { level: l }); if (this.S.director.done || this.S.foes.count === 0) this.want = true; }
    this.S.hud.xp();
  }
  progress() { let a = 0; for (let i = 1; i <= this.level; i++) a += T.xp.need(i); return clamp((this.got - a) / T.xp.need(this.level + 1)); }
  tick(dt) {
    const h = this.S.hero.pos, dead = this.S.hero.dead; if (this._snd > 0) this._snd -= dt; if ((this._pt = (this._pt || 0) - dt) <= 0) this._pit = 0;
    for (let i = this.orbs.length; i--;) { const o = this.orbs[i]; o.t += dt; const dx = h.x - o.x, dy = 1 - o.y, dz = h.z - o.z, d = Math.hypot(dx, dz); if (!o.go && o.t > .35 && d < T.xp.magnet && !dead) o.go = true;
      if (o.go && o.t > .3) { o.s = Math.min(26, (o.s || 3) + 38 * dt); const l = Math.hypot(dx, dy, dz) || .01, k = Math.min(1, o.s * dt / l); o.x += dx * k; o.y += dy * k; o.z += dz * k; if (l < .5) { this.orbs.splice(i, 1); this.gain(o.n); } }
      else if (o.y > .25 || o.vy > 0) { o.vy -= 18 * dt; o.x += o.vx * dt; o.z += o.vz * dt; o.y += o.vy * dt; if (o.y < .25) { o.y = .25; o.vy = o.vy < -2.5 ? -o.vy * .4 : 0; o.vx *= .5; o.vz *= .5; } } }
    this.auto();
  }
  frame(dt) { const m = this.mesh, t = this.S.engine.time.real.t; let n = 0; for (const o of this.orbs) { _q.setFromAxisAngle(UP, t * 3 + o.k); m.setMatrixAt(n++, _m.compose(_p.set(o.x, o.y + (o.go ? 0 : Math.sin(t * 4 + o.k) * .06 + .06), o.z), _q, _s.setScalar(1 + (o.n > 1 ? .4 : 0)))); } m.count = n; m.visible = n > 0; m._dirty = false; m.instanceMatrix.needsUpdate = true; }
  // ── 卡牌列 ──
  squadCleared() { this.vacuum(); this.want = true; }
  auto() {
    const { foes, hero, engine: E } = this.S, now = E.time.real.t; if (hero.dead || this.S.hud.mode) return; if (foes.count && !this.isOpen && foes.list.some(f => f.st === 'run' && Math.hypot(f.c.pos.x - hero.pos.x, f.c.pos.z - hero.pos.z) < T.cards.clear)) { if (now - (this.wantAt || 0) > 3) this.want = false; return; }
    if (this.want && this.owed > 0 && !this.isOpen && now >= this.nextAt) { this.want = false; this.open(true); }
    if (this.isOpen && !this.set && this.owed > 0 && now >= this.nextAt) this.deal();
  }
  toggle() { if (this.isOpen) this.close(); else if (this.owed > 0) this.open(false); }
  open(auto) { this.isOpen = true; this.row.classList.add('on'); this.S.engine.root.classList.add('cards'); if (!this.set) this.deal(); else this.show(); if (auto) this.slow = this.S.engine.time.slow(T.cards.slow, T.cards.slowSec, { out: .4 }); if (auto) window.__t.log('slow', { why: 'cards' }); window.__t.log('cardOpen', { auto, cards: this.set }); }
  close() { this.isOpen = false; this.row.classList.remove('on'); this.S.engine.root.classList.remove('cards'); this.slow?.cancel(); this.slow = null; }
  deal() {
    const { hero, engine: E } = this.S, left = DECK.filter(([n, max]) => (hero.cards[n] || 0) < max).map(d => d[0]), l = left.slice(); for (let i = l.length; i-- > 1;) { const j = Math.floor(E.rng.next() * (i + 1));[l[i], l[j]] = [l[j], l[i]]; } let s = l.slice(0, 3);
    if (this.picked >= 1 && !s.some(n => n < 3 && !hero.cards[n])) { const n = left.find(n => n < 3 && !hero.cards[n]); if (n) s[2] = n; } while (s.length < 3) s.push(BUN); if (hero.cards[1] && hero.cards[2] && !hero.cards[EVO]) s = [s[0], EVO, s[1]]; this.set = s; this.show();
  }
  show() {
    const { zh, sfx } = this.S; this.row.replaceChildren(...this.set.map((no, i) => {
      const c = zh.card(no), [col, tag] = STYLE[c.style], el = document.createElement('div'), nz = zh.nozh(); el.className = 'b-card' + (no === EVO ? ' evo' : ''); el.dataset.zh = c.zh; el.dataset.i = i; el.style.setProperty('--c', col); el.style.animationDelay = i * 50 + 'ms'; el._zhKey = () => '';
      el.innerHTML = `<div class="f"><b><i>${zh.show(tag)}</i>${nz ? c.en : zh.show(c.zh)}</b><p>${nz ? c.textEn : zh.show(c.text)}</p></div><div class="k"><b>${c.en}</b><small>${c.pinyin}　${c.zhuyin || ''}</small><p>${c.textEn}</p></div><u>${i + 1}</u>`; this.press(el, i); return el;
    })); sfx.play('uiCard', { vol: .7 });
  }
  // 選卡：按下放開才算；長按是查字（翻面），滑開就取消
  press(el, i) {
    let id = null, x = 0, y = 0; el.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; x = e.clientX; y = e.clientY; el.looked = this.S.input.looking; el.classList.add('dn'); try { el.setPointerCapture(id); } catch { } });
    el.addEventListener('pointermove', e => { if (e.pointerId === id && Math.hypot(e.clientX - x, e.clientY - y) > 10) { id = null; el.classList.remove('dn'); this.unflip(el); } });
    el.addEventListener('pointerup', e => { if (e.pointerId !== id) return; id = null; el.classList.remove('dn'); if (el.looked) return this.unflip(el); this.pick(i); }); el.addEventListener('pointercancel', e => { if (e.pointerId === id) { id = null; el.classList.remove('dn'); this.unflip(el); } });
  }
  flip(el) { el.looked = true; el.classList.add('flip'); window.__t.log('cardFlip', {}); }
  unflip(el) { if (!el.classList.contains('flip')) return; const tap = this.S.input.looking && performance.now(); setTimeout(() => { el.classList.remove('flip'); if (!tap) this.S.input.endLookup(); }, tap ? 2500 : 0); if (!tap) return; }
  pick(i) {
    const { hero, sfx, fx, zh, engine: E, input } = this.S, no = this.set?.[i]; if (no === undefined || !this.isOpen || this.owed <= 0 || hero.dead) return; const el = this.row.children[i], c = zh.card(no); this.picked++; this.picks.push(no); this.set = null; this.nextAt = E.time.real.t + T.cards.next;
    if (no === BUN) hero.heal(20); else { hero.cards[no] = (hero.cards[no] || 0) + 1; hero.onCard?.(no); } const h = this.S.rig.toScreen(new THREE.Vector3(hero.pos.x, 1.2, hero.pos.z)), r = el.getBoundingClientRect(), o = E.root.getBoundingClientRect(); el.classList.add('go'); el.style.setProperty('--x', h.x + o.left - r.left - r.width / 2 + 'px'); el.style.setProperty('--y', h.y + o.top - r.top - r.height / 2 + 'px'); for (const q of this.row.children) if (q !== el) q.classList.add('no');
    sfx.play('uiOk'); input.vibrate(15); const run = this.S.run; setTimeout(() => { if (this.S.run !== run) return; const p = new THREE.Vector3(hero.pos.x, 1.2, hero.pos.z); fx.dustRing(new THREE.Vector3(p.x, 0, p.z), 1.4); if (this.S.flash('card')) E.art.pulse?.(p.x, p.z, 4, 1.6, .25); this.cry(zh.nozh() ? c.en : zh.show(c.zh), p); sfx.play('equip'); if (!this.set) this.row.replaceChildren(); if (this.owed <= 0) this.close(); }, T.cards.fly * 1000 + 30); this.badge(); window.__t.log('cardPick', { no, zh: c.zh });
  }
  // 卡名大字：橫式用立體字；直式的立體字會被共用模組撐到至少畫面高的一成（三個字就超出畫面），改用介面字
  cry(text, p) { const { hud, fx, engine: E } = this.S; if (hud.fuseEl.classList.contains('on')) return void this.S.after(1, () => this.cry(text, p), E.time.real); { const n = E.time.real.t, gap = n - (this._cryAt ?? -9); if (gap >= 0 && gap < 1) return void this.S.after(1.05 - gap, () => this.cry(text, p), E.time.real); this._cryAt = n; } if (E.size.portrait) hud.cry(text, this.S.rig.toScreen(new THREE.Vector3(p.x, 0, p.z)).y + 46); else fx.word(text, new THREE.Vector3(p.x, 2.7, p.z), { size: .6, color: 'gold', hold: .8 }); }
  badge() { const b = this.S.input.button('cards'), n = this.owed; if (!b) return; b.set({ badge: n > 0 ? n : '', glow: n > 0, disabled: n <= 0 }); }
}
