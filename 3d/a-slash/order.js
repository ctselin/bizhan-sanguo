// 關羽的軍令（全關一次）：喊一個你打出過的成語，八秒內打出來。剛喊完那兩秒沒有人會出手；第一次玩按法直接出現，他就衝進來合擊。按法晚 1.5 秒才出現，提示前就打出來算「秒懂」。
import * as zh from '../core/zh.js';
import * as SAVE from '../core/save.js';
import { ORDER } from './tune.js';
import { ico } from './icon.js';

export class Order {
  constructor(g) { this.g = g; this.used = false; this.cur = null; this.wait = 0; const e = this.el = document.createElement('div'); e.className = 'h-ord'; g.hud.openEl.before(e); }
  get shown() { return this.cur?.hintShown ? this.cur.word : ''; }
  reset(used = false) { this.used = used; this.cur = null; this.wait = 0; this.el.className = 'h-ord'; }
  // 挑一個打出過的成語；都沒打出過就教「勢如破竹」，按法馬上出現
  pick() { const w = ORDER.list.find(w => zh.heard(w) > 0); return w ? { w, teach: !SAVE.load().best.a } : { w: '勢如破竹', teach: true }; }
  give() {
    const g = this.g, { w, teach } = this.pick(), nz = g.engine.nozh, K = g.chain.keysOf(w).keys, e = zh.word(w), c = this.cur = { word: w, t: ORDER.sec, hint: teach ? 0 : ORDER.hint, hintShown: false, teach, keys: K }; this.used = true; g.calm = g.engine.time.world.t + ORDER.calm; zh.seen(w); g.hud.hideShow();
    this.el.innerHTML = `<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/><circle class="t" cx="22" cy="22" r="19"/></svg><i>${nz ? ico('flag', 26) : zh.show('關羽')}</i><div><b${nz ? '' : ` data-zh="${w}"`}>${nz ? [...w].map(k => zh.icon(k) || '').join('') || ico('flag', 34) : `<s>${zh.show(zh.fill('{name}'))}，</s>${zh.show(w)}！`}</b><small>${e.en}</small></div><p>${[...K].map(k => `<u class="${k}">${nz ? ico(k === 'L' ? 'sword' : 'axe', 22) : zh.show(k === 'L' ? '斬' : '劈')}</u>`).join('')}</p>`;
    this.ring = this.el.querySelector('.t'); this.el.className = 'h-ord on'; if (teach) this.show(); g.sfx.play('drumroll', { vol: .7 }); g.sfx.play('hey'); if (!nz) zh.speak?.(w); window.__t.log('call', { word: w, teach });
  }
  show() { const c = this.cur; c.hintShown = true; this.el.classList.add('tip'); this.g.hud.show(c.keys, 'order' + c.word); }
  // 打出成語而且打到人：g.idiom 會叫這裡
  word(w, foe) {
    const g = this.g, c = this.cur; if (!c || w !== c.word) return false; const fast = !c.hintShown && !c.teach; this.cur = null; this.el.classList.remove('tip'); this.el.classList.add('ok'); if (fast) { this.el.insertAdjacentHTML('beforeend', `<em>${g.engine.nozh ? ico('star', 26) : zh.show('秒懂')}</em>`); SAVE.update(o => { const x = o.words[w]; if (x) x.fast = (x.fast || 0) + 1; }); }
    g.hud.hideShow('order' + w); g.run.order = fast ? 2 : 1; window.__t.log('callOk', { word: w, fast }); g.sfx.play('perfect'); g.after(.12, () => g.friend.assist(foe || g.hero.nearest(8), fast)); g.after(.95, () => { if (!this.cur) this.el.className = 'h-ord'; }, g.engine.time.real); return true;
  }
  // 真實時間倒數；暫停時不走
  tick(dt) {
    const g = this.g, c = this.cur; if (c) { c.t -= dt; if (!c.hintShown && ORDER.sec - c.t >= c.hint) this.show(); this.ring.style.strokeDashoffset = 119.4 * (1 - Math.max(0, c.t) / ORDER.sec); if (c.t <= 0 || g.hero.st === 'dead') { this.cur = null; this.el.className = 'h-ord'; g.hud.hideShow('order' + c.word); window.__t.log('callMiss', { word: c.word }); } return; }
    if (this.used || g.section !== 'wave3' || g.hero.st === 'dead' || g.hero.st === 'musou' || g.friend.on || g.props.rolling || !g.waves.elite) return; if (g.waves.alive < ORDER.min || g.waves.queue.length) { this.wait = 0; return; } if ((this.wait += dt) > .8 && !g.foes.some(f => f.st === 'tell' || f.st === 'strike')) this.give();
  }
}
