// 經驗球、升級、三選一。卡牌打開時戰鬥暫停（整個世界的時間停住），選完用半秒接回來。
import { THREE, Instances, clamp } from '../core/engine.js';
import { T } from './tune.js';
import { orbGeo } from './models.js';

// [編號, 最多拿幾次]。5 是進化，不進牌堆，兩張前置拿齊才出現
const DECK = [[1, 2], [2, 1], [3, 1], [4, 1], [6, 1], [7, 2], [8, 1], [9, 1], [10, 1], [11, 1], [14, 1], [18, 1], [19, 1], [20, 1], [24, 1]], BUN = 28, EVO = 5;
// 卡片第一行：拿了會怎樣，一眼看完。第二個是再拿一次時的說法
const DO = {
  1: [['每5發|多射2箭', 'Every 5th shot: +2 arrows'], ['每3發|多射2箭', 'Every 3rd shot: +2 arrows']], 2: [['按越久，|射越快', 'Hold fire: faster and faster']], 3: [['裝填|快一倍', 'Reload twice as fast']], 4: [['打弱點|不花箭', 'Weak-point hits cost no ammo']], 5: [['一次射|10支箭！', '10 arrows at once!']],
  6: [['箭射火敵|傷害2倍', 'Arrows do 2x damage to burning enemies']], 7: [['火敵倒下|火跳2人', 'When a burning enemy falls, fire jumps to 2 more'], ['火敵倒下|火跳3人', 'When a burning enemy falls, fire jumps to 3 more']], 8: [['每支箭|都點火', 'Every arrow sets fire']], 9: [['火油罐多燒|4秒，更大', 'Jar fire: +4 sec, bigger']], 10: [['站在火裡|不會痛', "Fire can't hurt you"]], 11: [['站在火裡|攻擊2倍', 'Stand in fire: 2x damage']],
  14: [['一直踢，|不用等', 'Kick nonstop. No cooldown']], 18: [['翻滾|就裝滿', 'Roll = full reload']], 19: [['滾完1秒|射速2倍', 'After a roll: 2x fire rate, 1 sec']], 20: [['打倒10人|補5血', '+5 health every 10 KOs']], 24: [['合字效果|2倍久', 'Characters you make last twice as long']], 28: [['補20血', '+20 health']],
};
const STYLE = { bow: ['#3f8fe0', '弩'], fire: ['#e0482c', '火'], move: ['#3fae62', '身'], zi: ['#d9a52e', '字'], kick: ['#c07a34', '踢'], food: ['#c9a36a', '食'] };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Cards {
  constructor(S) {
    this.S = S; this.orbs = []; this.row = document.createElement('div'); this.row.className = 'b-cards'; S.engine.root.append(this.row);
    S.input.on('lookup', e => { const c = e.el?.closest?.('.b-card'); if (c) this.flip(c, S.input.looking ? undefined : e.pid); });
  }
  load() { const { engine: E } = this.S, m = this.mesh = new Instances(orbGeo(), new THREE.MeshBasicMaterial({ color: new THREE.Color(...(E.art.name === 'real' ? [.9, 3, 1.7] : [.55, 1.15, .8])), toneMapped: false }), T.xp.max, { dynamic: true, receive: false }); m.castShadow = false; m.frustumCulled = false; m.userData.artSkip = true; E.stage.add(m); }
  reset() { Object.assign(this, { dropped: 0, got: 0, level: 0, picked: 0, want: false, isOpen: false, nextAt: 0, wantAt: null, set: null, picks: [] }); this.hold?.cancel(); this.hold = null; this.orbs.length = 0; this.row.replaceChildren(); this.row.classList.remove('on'); this.S.engine.root.classList.remove('cards'); this.badge(); }
  get owed() { return this.level - this.picked; }
  // ── 經驗球 ──
  drop(x, z, n) { if (this.S.won) return; for (let i = 0; i < n; i++) { this.dropped++; if (this.orbs.length >= T.xp.max) { this.orbs[0].n++; continue; } const a = Math.random() * 6.28, v = 1.5 + Math.random() * 2; this.orbs.push({ x, y: .9, z, vx: Math.cos(a) * v, vy: 4 + Math.random() * 1.5, vz: Math.sin(a) * v, t: 0, n: 1, go: false, k: Math.random() * 6 }); } }
  vacuum() { for (const o of this.orbs) o.go = true; }
  gain(n) {
    const { sfx } = this.S; this.got += n; if ((this._snd || 0) <= 0) { this._snd = .05; this._pit = Math.min(12, (this._pit || 0) + 1); sfx.play('pickup', { vol: .45, pitch: this._pit }); } this._pt = .5; window.__t.log('xp', { total: this.got });
    let need = 0, l = 0; while (this.got >= (need += T.xp.need(l + 1))) l++; if (l > this.level) { this.level = l; const h = this.S.hero.pos; this.S.fx.levelUp(new THREE.Vector3(h.x, 0, h.z), { ch: this.S.zh.show('升') }); sfx.play('levelup'); this.S.input.vibrate(25); this.badge(); window.__t.log('level', { level: l }); this.want = true; }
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
    // 自動打開：手上沒有在翻滾、踢，也沒有人正要打到你的時候。敵將出招中一定不打開
    const { foes, hero, boss, cry, engine: E, won, over } = this.S, now = E.time.real.t; if (hero.dead || over || won || this.S.hud.mode || cry.on || cry.busy) return;
    if (this.want && this.owed > 0 && !this.isOpen && now >= this.nextAt) { this.wantAt ??= now; const d = f => Math.hypot(f.c.pos.x - hero.pos.x, f.c.pos.z - hero.pos.z), risky = hero.st || hero.reload || hero.inv > 0 || hero.draw > 0 || boss.busy || boss.on && boss.t < 3 || foes.list.some(f => f.st === 'wind' && d(f) < 6 || f.st === 'run' && d(f) < 2.6); if (risky && (now - this.wantAt < 9 || boss.busy || hero.st)) return; this.want = false; this.wantAt = null; this.open(true); }
  }
  toggle() { if (this.isOpen) this.close(); else if (this.owed > 0) this.open(false); }
  open(auto) { this.isOpen = true; this.row.classList.add('on'); this.S.engine.root.classList.add('cards'); this.hold ||= this.S.engine.time.slow(0, 1e9); if (!this.set) this.deal(); else this.show(); window.__t.log('cardOpen', { auto, cards: this.set }); }
  // 關掉：世界從慢動作接回原速，手才跟得上
  close() { const was = this.isOpen, [k, s] = T.cards.after; this.isOpen = false; this.row.classList.remove('on'); this.row.replaceChildren(); this.S.engine.root.classList.remove('cards'); this.hold?.cancel(); this.hold = null; if (was && !this.S.over && !this.S.won) this.S.engine.time.slow(k, s, { out: s }); }
  deal() {
    const { hero, engine: E } = this.S, left = DECK.filter(([n, max]) => (hero.cards[n] || 0) < max).map(d => d[0]), l = left.slice(); for (let i = l.length; i-- > 1;) { const j = Math.floor(E.rng.next() * (i + 1));[l[i], l[j]] = [l[j], l[i]]; } const kind = n => this.S.zh.card(n).style; let s = []; for (const n of l) if (s.length < 3 && !s.some(q => kind(q) === kind(n))) s.push(n); for (const n of l) if (s.length < 3 && !s.includes(n)) s.push(n);          // 三張盡量是三種打法
    if (this.picked >= 1 && !s.some(n => n < 3 && !hero.cards[n])) { const n = left.find(n => n < 3 && !hero.cards[n]); if (n) s[2] = n; } while (s.length < 3) s.push(BUN); if (hero.cards[1] && hero.cards[2] && !hero.cards[EVO]) s = [s[0], EVO, s[1]]; this.set = s; this.show();
  }
  show() {
    const { zh, sfx, hero } = this.S; this.row.replaceChildren(...this.set.map((no, i) => {
      const c = zh.card(no), [col, tag] = STYLE[c.style], el = document.createElement('div'), nz = zh.nozh(), [act, actEn] = DO[no][Math.min(DO[no].length - 1, this.S.hero.cards[no] || 0)]; const duo = no < 3 && !hero.cards[EVO] ? hero.cards[3 - no] ? 2 : hero.cards[no] ? 0 : 1 : 0; el.className = 'b-card' + (no === EVO ? ' evo' : duo > 1 ? ' duo' : '');          /* 1 和 2 湊齊就變十支箭：卡上寫還差幾張 */ el.dataset.zh = c.zh; el.dataset.i = i; el.style.setProperty('--c', col); el.style.animationDelay = i * 50 + 'ms'; el._zhKey = () => '';
      el.innerHTML = `<div class="f"><p>${nz ? actEn : act.split('|').map(t => zh.show(t)).join('<wbr>')}</p>${nz ? '' : `<small>${actEn}</small>`}<b><i>${zh.show(tag)}</i>${nz ? c.en : zh.show(c.zh)}</b></div><div class="k"><b>${c.en}</b><small>${c.pinyin}　${c.zhuyin || ''}</small><p>${c.textEn}</p></div><u>${i + 1}</u>${duo ? `<em>${duo}/2 → ${nz ? '10 arrows!' : zh.show('十矢') + ' x10'}</em>` : ''}`; this.press(el, i); return el;
    })); this.shownAt = performance.now(); sfx.play('uiCard', { vol: .7 });
  }
  // 選卡：按下放開才算；長按是查字（翻面），滑開就取消
  press(el, i) {
    let id = null, x = 0, y = 0, look = false; el.addEventListener('pointerdown', e => { if (id !== null || performance.now() - this.shownAt < T.cards.guard * 1000) return; id = e.pointerId; x = e.clientX; y = e.clientY; look = this.S.input.looking; el.classList.add('dn'); try { el.setPointerCapture(id); } catch { } });
    el.addEventListener('pointermove', e => { if (e.pointerId === id && Math.hypot(e.clientX - x, e.clientY - y) > 10) { id = null; el.classList.remove('dn'); } });
    el.addEventListener('pointerup', e => { if (e.pointerId !== id) return; id = null; el.classList.remove('dn'); if (look) this.flip(el); else this.pick(i); });          // 「字」模式的點是查字，查字事件還沒到手指就放開也一樣
    el.addEventListener('pointercancel', e => { if (e.pointerId === id) { id = null; el.classList.remove('dn'); } });
  }
  // 翻到背面看解釋。長按：等那根手指放開就翻回來；「字」模式點的：2.5 秒後自己翻回來
  flip(el, pid) {
    el._back?.(); el.classList.add('flip'); window.__t.log('cardFlip', {}); let t = 0; const up = e => { if (e.pointerId === pid) end(); }, off = () => { clearTimeout(t); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); el._back = null; }, end = () => { off(); el.classList.remove('flip'); this.S.input.endLookup(); }; el._back = off;
    if (pid === undefined) t = setTimeout(end, 2500); else { addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true); }
  }
  pick(i) {
    const { hero, sfx, fx, zh, engine: E, input } = this.S, no = this.set?.[i]; if (no === undefined || !this.isOpen || this.owed <= 0 || hero.dead || E.paused) return; const el = this.row.children[i], c = zh.card(no); this.picked++; this.picks.push(no); this.set = null; this.nextAt = E.time.real.t + T.cards.next;
    if (no === BUN) hero.heal(20); else { hero.cards[no] = (hero.cards[no] || 0) + 1; hero.onCard?.(no); } const h = this.S.rig.toScreen(new THREE.Vector3(hero.pos.x, 1.2, hero.pos.z)), r = el.getBoundingClientRect(), o = E.root.getBoundingClientRect(); el.classList.add('go'); el.style.setProperty('--x', h.x + o.left - r.left - r.width / 2 + 'px'); el.style.setProperty('--y', h.y + o.top - r.top - r.height / 2 + 'px'); for (const q of this.row.children) if (q !== el) q.classList.add('no');
    sfx.play('uiOk'); input.vibrate(15); this.S.after(T.cards.fly + .03, () => { if (this.S.over) return; const p = new THREE.Vector3(hero.pos.x, 1.2, hero.pos.z); fx.dustRing(new THREE.Vector3(p.x, 0, p.z), 1.4); if (this.S.flash('card')) E.art.pulse?.(p.x, p.z, 4, 1.6, .25); this.cry(zh.nozh() ? c.en : zh.show(c.zh), p); sfx.play('equip'); if (!this.isOpen) return; if (this.set) return; if (this.owed > 0) this.deal(); else this.close(); }, E.time.real); this.badge(); window.__t.log('cardPick', { no, zh: c.zh });
  }
  // 卡名大字：橫式用立體字；直式的立體字會被共用模組撐到至少畫面高的一成（三個字就超出畫面），改用介面字
  cry(text, p) { const { hud, fx, engine: E } = this.S; { const n = E.time.real.t, gap = n - (this._cryAt ?? -9); if (gap >= 0 && gap < 1) return void this.S.after(1.05 - gap, () => this.cry(text, p), E.time.real); this._cryAt = n; } if (E.size.portrait) hud.cry(text, this.S.rig.toScreen(new THREE.Vector3(p.x, 0, p.z)).y + 46); else fx.word(text, new THREE.Vector3(p.x, 2.7, p.z), { size: .6, color: 'gold', hold: .8 }); }
  // 還有卡要挑（或正在挑）
  get pending() { return this.isOpen || this.want && this.owed > 0; }
  badge() { const b = this.S.input.button('cards'), n = this.owed; if (!b) return; b.set({ badge: n > 0 ? n : '', glow: n > 0, disabled: n <= 0 }); }
}
