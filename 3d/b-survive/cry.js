// 我的戰吼：三句英文挑一句（或自己打一句）→ 張飛照字面大喊、大家聽不懂 → 關羽改成四個字。存進 player.cry，二十連殺和打倒鄧茂時全寨跟著喊。
// 自己打的那一句只拿來比對關鍵字，不顯示、不存檔、不送出去。看不懂的就換成「這句我不會翻」＋三個現成的四字口號，選一個就好。
import * as SAVE from '../core/save.js';
import { THREE } from '../core/engine.js';
import { icon } from '../core/icons.js';
import { cancelTaps, onTap, shield } from './tap.js';

// [代號, 卡片上的英文, 照字面翻, 大家的反應, 反應的英文, 改好的四個字, 英文意思, 字面（有才寫）]
const L = [
  ['pizza', 'For pizza!', '為了披薩', '披薩是哪位將軍？', 'Which general is Pizza?', '吃飽再戰', 'Eat first, then fight!'],
  ['storm', 'I am the storm!', '我是暴風雨', '要下雨了？誰有斗笠？', 'Rain? Who has a hat?', '風起雲湧', 'The wind rises, the clouds surge!'],
  ['go', "Let's goooo!", '走吧', '要回家了？等等我！', 'Going home? Wait for me!', '一鼓作氣', 'Finish it in one go!'],
  ['never', 'Never give up!', '絕不放棄', '放棄什麼？晚飯嗎？', 'Give up what? Dinner?', '百折不回', 'Never give up, whatever happens!', 'bend a hundred times, never turn back'],
  ['fire', 'Burn it up!', '全部燒掉', '別燒！那是我們的糧倉！', "Don't! That's OUR granary!", '火燒連營', 'Fire from camp to camp!'],
  ['win', 'Easy win!', '輕鬆贏了', '打完了？我可以睡了？', 'Is it over? Can I sleep?', '旗開得勝', 'Win the very first battle!'],
  ['team', 'Squad up!', '大家站在一起', '站這麼近，好熱！', "Standing this close is hot!", '同心協力', 'One heart, one strength!'],
];
// 自己打的句子怎麼對：一小句一小句看，只認完整的單字，不看單字裡面的一段（great 不是 eat）。片語 5 分、單字 2 分、常見的弱字 1 分，最高分的贏，同分照這個順序。
// 有否定的小句不猜（We never win）；放棄、投降要有明確的「不」才算絕不放棄（I give up 不是）。猜不準就讓他挑中文
const w = s => new Set(s.split(' ')), RULE = {
  pizza: [['lunch time', 'dinner time', 'hot dog', 'hot dogs', 'ice cream'], w('pizza pizzas taco tacos burger burgers hamburger hamburgers cheeseburger nugget nuggets snack snacks food hungry eat eats eating ate cookie cookies noodle noodles ramen dumpling dumplings boba rice lunch dinner breakfast chicken fries sushi cheese bacon sandwich hotdog candy cake chocolate donut donuts yummy'), w('')],
  storm: [[], w('storm storms thunder thunderstorm lightning wind winds windy tornado tornadoes tornados hurricane rain raining rains wave waves dragon dragons typhoon tsunami earthquake cloud clouds'), w('')],
  go: [["let's go", 'lets go', 'here we go', 'bring it on', 'come on', 'move out'], w('charge rush yeet attack forward onward gogo gogogo'), w("let's lets move fight")],
  never: [['stand strong', 'stay strong', 'hold the line', 'hold on', 'keep fighting', 'keep going'], w('survive survives survivor alive strong stronger strongest tough tougher unbreakable unstoppable'), w('again')],
  fire: [['on fire', 'blow up', 'blow it up'], w('fire fires burn burns burned burning flame flames lava blaze blazing lit boom bomb bombs explode explosion explosions explosive kaboom inferno ignite'), w('hot')],
  win: [['number one'], w('win wins winning winner winners won victory victorious victor gg ggs ez easy champ champs champion champions goat legend legends legendary undefeated king kings'), w('best')],
  team: [['we got this', 'one team', 'all for one', 'one for all'], w('squad team teams teammate teammates teamwork friend friends friendship bro bros brother brothers sister sisters together family crew buddy buddies united'), w('')],
};
const NO = "never|not|no|don't|dont|won't|wont|can't|cant|cannot|nothing can|no one can|nobody can", STAND = new RegExp(`\\b(?:${NO}) (?:ever |gonna |going to |will |just )*(?:give up|giving up|quit|quitting|surrender|surrendering|back down|retreat|run away|kneel|yield|stop(?! \\w+ing))\\b`), YIELD = /\b(?:give up|giving up|gave up|quit|quits|quitting|surrender|surrenders|surrendering|lose|loses|losing|lost|losers?|retreat|run away|running away|coward|afraid|scared|die|dying)\b/, DENY = /\b(?:no|not|never|none|nothing|nobody|without|cannot|dont|cant|wont|isnt|\w+n't)\b/;
const match = text => {
  const sum = {}, part = text.toLowerCase().replace(/[\u2018\u2019]/g, "'").split(/[^a-z' ]+| but /).map(p => p.match(/[a-z']+/g) || []).filter(l => l.length); let best = null, top = 0, yields = false;
  for (const l of part) { const line = l.join(' '), pad = ` ${line} `; if (STAND.test(line) && !/\bwhy (?:not|don't|dont|can't|cant|won't|wont)\b/.test(line)) { sum.never = (sum.never || 0) + 5; continue; } if (YIELD.test(line)) yields = true; if (DENY.test(line)) continue; for (const k in RULE) { const [phrase, strong, weak] = RULE[k]; sum[k] = (sum[k] || 0) + 5 * phrase.filter(p => pad.includes(` ${p} `)).length + l.reduce((a, x) => a + (strong.has(x) || k === 'go' && /^go+$/.test(x) ? 2 : weak.has(x) ? 1 : 0), 0); } }
  if (yields && !(sum.never >= 5)) return null; for (const q of L) if (sum[q[0]] > top) { top = sum[q[0]]; best = q; } return best;
};
// 看不懂的時候給現成的四字口號。最後一格是字面的意思（跟主解釋不一樣才寫）
const known = (...q) => ['own', '', '', '', '', ...q], MORE = [known('勢如破竹', 'Nothing can stop us!', 'like splitting bamboo'), known('萬夫莫敵', "Ten thousand men can't beat me!"), known('雷霆萬鈞', 'As powerful as thunder!'), ...L.filter(q => q[0] !== 'pizza')];
const ASKS = 2;          // 一直跳過的人最多問兩次

export class Cry {
  constructor(S) {
    this.S = S; const el = this.el = document.createElement('div'); el.className = 'b-pick'; S.engine.root.append(el); this.on = false; this.busy = false;
    addEventListener('keydown', e => { if (!this.on || e.repeat || this.S.engine.paused || e.target?.matches?.('input')) return; const n = /^Digit([123])$/.exec(e.code); if (n) { e.stopImmediatePropagation(); this.pick(this.set[n[1] - 1]); } });          // 只有最上面這一層收到
    // 打字的時候按 Esc 也要能暫停；暫停中整頁停用，按到一半的不算，回來原樣還在
    el.addEventListener('keydown', e => { if (e.code === 'Escape' && !e.isComposing && e.target.matches('input')) { e.preventDefault(); e.stopPropagation(); S.engine.pause(); } });
    S.engine.on('pause', () => { cancelTaps(); if (el.contains(document.activeElement)) document.activeElement.blur(); el.inert = true; }); S.engine.on('resume', () => { el.inert = false; }); S.engine.on('resize', () => { this.place(); requestAnimationFrame(() => this.place()); });
  }
  // 這一頁蓋住整個畫面，所以自己放一顆看不見的暫停鈕，剛好疊在原來那顆上面
  place() { const b = this.el.querySelector('.ps'), r = this.S.input.button('pause')?.el?.getBoundingClientRect(), o = this.S.engine.root.getBoundingClientRect(); if (b && r) b.style.cssText = `left:${r.left - o.left}px;top:${r.top - o.top}px;width:${r.width}px;height:${r.height}px`; }
  reset() { this.close(); this.busy = false; this.done = false; this.n = 0; const { zh } = this.S, P = zh.getPlayer(), q = !P.cryEn && MORE.concat(L).find(q => q[5] === P.cry); if (q) zh.setPlayer({ ...P, name: P.zh, cryEn: q[6] }); }          // 舊存檔只有中文：查回英文
  close() { if (this.on) { this.on = false; this.hold?.cancel(); this.hold = null; this.S.engine.root.classList.remove('picking'); } this.el.classList.remove('on'); this.el.replaceChildren(); }
  get text() { return this.S.zh.getPlayer().cry; }
  // 挑過一次以後，重玩不再問；跳過的下次再問一次
  ask() {
    const { S } = this, E = S.engine; if (this.on || this.done) return; this.done = true; const was = SAVE.load().mode.b; if (was.cry || was.asks >= ASKS) { log('cry', { ev: 'keep', cry: this.text }); return; } SAVE.update(o => { o.mode.b.asks = (o.mode.b.asks || 0) + 1; });
    this.on = true; this.fixed = false; this.hold = E.time.slow(0, 1e9); E.root.classList.add('picking'); S.input.releaseAll(); const { zh } = S, nz = zh.nozh();
    this.open(L, nz ? 'What do you yell?' : `<span data-zh="戰吼">${zh.show('你的戰吼')}</span><small>Pick your war cry. Zhang Fei will yell it for you.</small>`, q => q[1], `<input maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="Or type your own in English" aria-label="Type your own war cry"><button type="submit" class="ok" aria-label="OK">${icon('check', { size: 24 })}</button>`);
    const form = this.el.querySelector('form'), input = form.querySelector('input'), own = e => { e.preventDefault?.(); if (E.paused || !input.isConnected || !input.value.trim()) return; const q = match(input.value); if (q) this.pick(q, e); else { shield(e, E.root); this.lost(); } }; form.addEventListener('submit', own); onTap(form.querySelector('.ok'), own); input.addEventListener('pointerup', e => e.target.focus());
  }
  // 打的那句看不懂：張飛先認輸，再給三個現成的口號
  lost() {
    const { zh, sfx } = this.S, nz = zh.nozh(); document.activeElement?.blur?.(); this.fixed = true; sfx.play('hey', { vol: .8 }); log('cry', { ev: 'lost' });
    this.open(MORE, nz ? "I can't translate that one!<small>Pick one that Zhang Fei knows.</small>" : `${zh.show('這句我不會翻！')}<small>I can't translate that one! Pick one I know.</small>`, q => nz ? q[6] : `<b data-zh="${q[5]}">${zh.show(q[5])}</b><i>${zh.word(q[5])?.pinyin || zh.reading(q[5]).pinyin}</i><small>${q[6]}</small>${q[7] ? `<em>Literally: ${q[7]}</em>` : ''}`);
  }
  open(from, title, face, more = '') {
    const { S } = this, { zh, sfx } = S, el = this.el, l = from.slice(); for (let i = l.length; i-- > 1;) { const j = Math.floor(S.engine.rng.next() * (i + 1));[l[i], l[j]] = [l[j], l[i]]; } this.set = l.slice(0, 3);
    el.innerHTML = `<h2>${title}</h2><div class="r${this.fixed ? ' zi' : ''}">${this.set.map((q, i) => `<button data-i="${i}"><u>${i + 1}</u>${face(q)}</button>`).join('')}</div><form>${more}<button type="button" class="no">${zh.nozh() ? 'Skip' : zh.show('跳過')}</button></form><button type="button" class="ps" aria-label="Pause"></button>`;
    for (const b of el.querySelectorAll('.r button')) onTap(b, e => this.pick(this.set[b.dataset.i], e)); this.place(); onTap(el.querySelector('.ps'), () => S.engine.pause()); onTap(el.querySelector('.no'), e => { if (S.engine.paused) return; shield(e, S.engine.root); sfx.play('uiBack'); log('cry', { ev: 'skip' }); this.close(); }); el.classList.add('on'); sfx.play('uiCard'); log('cry', { ev: 'ask', set: this.set.map(q => this.fixed ? q[5] : q[0]) });
  }
  pick(q, e) {
    if (!this.on || !q || this.S.engine.paused) return; shield(e, this.S.engine.root); const { S } = this, { zh, sfx, director, ally, input } = S, at = (s, f) => S.after(s, () => { if (!S.over) f(); }, S.engine.time.real); document.activeElement?.blur?.(); this.close(); this.busy = true; sfx.play('uiOk'); log('cry', { ev: 'pick', id: this.fixed ? 'own' : q[0], cry: q[5] });
    SAVE.update(o => { o.player.cry = q[5]; o.player.cryEn = q[6]; o.mode.b.cry = this.fixed ? 'own' : q[0]; }); const P = zh.getPlayer(); zh.setPlayer({ ...P, name: P.zh, cry: q[5], cryEn: q[6] }); const D = (t, en) => zh.dialog(t, { en, ink: false });
    if (this.fixed) { director.say(D('這句我會！', 'That one I know!'), 3, { sec: 1.2 }); sfx.play('shout', { vol: 1 }); ally.shout(); at(1.25, () => { sfx.play('hornCharge', { vol: .8 }); this.shout(false); input.vibrate(30); }); at(2.6, () => { this.busy = false; }); return; }
    director.say(D(q[2] + '！！', q[1]), 3, { sec: 1.6 }); sfx.play('shout', { vol: 1 }); ally.shout(); S.rig.shakePx(4, .2);
    at(1.65, () => { director.say(D('……' + q[3], '...' + q[4]), 3, { sec: 1.9, who: 'men' }); sfx.play('crowd', { vol: .5, pitch: 3 }); });
    at(3.6, () => { director.say(D(`改成這樣：${q[5]}！`, `Let's make it: ${q[6]}`), 3, { sec: 2.2, who: 'guan' }); sfx.play('hey', { vol: .8 }); });
    at(4.7, () => { sfx.play('hornCharge', { vol: .8 }); this.shout(false); input.vibrate(30); }); at(6, () => { this.busy = false; });
  }
  // 主角喊、全寨跟著喊：大字從主角頭上跳出來
  shout(big = true) {
    const { S } = this, { fx, zh, sfx, hero, ally } = S, t = zh.show(this.text).replace(/[！!]/g, ''), p = hero.pos; this.n++; if (zh.nozh()) S.director.lane('', zh.getPlayer().cryEn || 'CHARGE!', 1.6); else fx.idiom(t, new THREE.Vector3(p.x, 3.1, p.z), { size: big ? 1.15 : .9, color: 'gold', hold: big ? .9 : .6 }); sfx.play('shout', { vol: 1, pitch: 3 }); S.after(.18, () => sfx.play('crowd', { vol: 1 }), S.engine.time.real); if (!hero.st && !hero.reload && hero.lastAim > .4) hero.c.play('cheer', { part: 'upper', fade: .1, loop: false }); ally.shout(); log('chant', { cry: t });
  }
}
const log = (e, o) => window.__t.log(e, o);
