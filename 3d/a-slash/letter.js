// 下戰書：把兩片竹簡拼成一句話，送給程遠志。只嗆本事，不嗆長相和出身。接錯了也不算錯：他會看不懂。沒有 AI。
import * as zh from '../core/zh.js';
import * as SAVE from '../core/save.js';
import { ico } from './icon.js';

// [前半, 後半, 前半英文, 後半英文, 整句英文]
const T = {
  taunt: { zh: '罵', en: 'Taunt', ic: 'saber', hint: 'He gets angry and rushes in.', list: [['土雞', '瓦狗', 'Mud chicken', 'clay dog', 'a mud chicken and a clay dog', 1], ['井底', '之蛙', 'In a well,', 'a frog', 'a frog in a well', 1], ['螳臂', '當車', 'A mantis\'s arm', 'tries to stop a cart', 'a mantis trying to stop a cart', 0], ['不堪', '一擊', 'Can\'t take', 'one hit', 'done in one hit', 0], ['無膽', '鼠輩', 'No guts,', 'a mouse', 'a gutless mouse', 1], ['手下', '敗將', 'By my hand,', 'a beaten general', 'a general I already beat', 1]] },
  persuade: { zh: '勸', en: 'Persuade', ic: 'flag', hint: 'Two of his men run home.', list: [['回家種田', '還來得及', 'Go home and farm.', 'There is still time.', ''], ['放下武器', '不殺你', 'Drop your weapon.', 'I\'ll spare your life.', ''], ['你的兵', '都餓了', 'Your soldiers', 'are all hungry.', '']] },
  joke: { zh: '開玩笑', en: 'Joke', ic: 'star', hint: 'He stops to think. Hit first!', list: [['雞為什麼', '過馬路', 'Why did the chicken', 'cross the road?', ''], ['你的鞋帶', '鬆了', 'Your shoelace', 'is untied.', ''], ['我的盾', '會游泳', 'My shield', 'can swim.', '']] },
  polite: { zh: '客氣', en: 'Polite', ic: 'shield', hint: 'You start with more momentum.', list: [['久仰大名', '請指教', 'I\'ve heard great things.', 'Please teach me.', ''], ['今日一戰', '點到為止', 'We fight today,', 'but nobody gets hurt.', '']] },
};
// 換著接也通順的幾句：一樣算寫對，不能說「沒有人這樣寫」。值是 [罵人用的英文, 是名詞嗎, 整句英文]
const ALSO = { 無膽敗將: ['a gutless loser', 1, 'You are a gutless loser!'], 回家種田不殺你: ['', 0, "Go home and farm. I'll spare your life."], 放下武器還來得及: ['', 0, 'Drop your weapon. There is still time.'], 雞為什麼會游泳: ['', 0, 'Why can the chicken swim?'], 你的鞋帶會游泳: ['', 0, 'Your shoelace can swim.'], 我的盾鬆了: ['', 0, 'My shield is loose.'], 久仰大名點到為止: ['', 0, "I've heard great things about you. Let's spar, and nobody gets hurt."], 今日一戰請指教: ['', 0, 'We fight today. Please teach me.'] };
const R2 = { taunt: q => q[5] ? [`{name}！你說誰是${q[0] + q[1]}！`, `{name}! Who are you calling ${q[4]}?!`] : [`{name}！你說誰${q[0] + q[1]}！`, `{name}! Who's ${q[4]}?!`], persuade: () => ['……少廢話！', '...Enough talk!'], polite: () => ['好！先禮後兵。', 'Good! Manners first, then we fight.'], joke: q => [`「${q[0] + q[1]}」……什麼意思？`, 'Wait... what does this mean?'] };
export const NONE = { tone: '', zh: '', reply: '連戰書都不敢下？', replyEn: 'Too scared to even write to me?' };
export function reply(tone, q) { const [r, e] = R2[tone](q); return { tone, zh: q[0] + q[1], reply: r, replyEn: e }; }

export function writeLetter(g) {
  const { engine, sfx } = g, nz = engine.nozh, rng = engine.rng, R = document.createElement('div'); R.className = 'lt'; engine.root.append(R); const chr = s => nz ? '' : `<b>${zh.ruby(s, { reading: 'none' })}</b>`; let done;
  const out = new Promise(r => { done = r; }), end = v => { R.classList.add('bye'); setTimeout(() => R.remove(), 220); if (v.zh) SAVE.update(o => { o.me.letter = v.zh; }); window.__t.log('letter', { tone: v.tone, text: v.zh }); done(v); };
  const page = (title, en, body) => { R.innerHTML = `<div class="lt-b"><h2>${chr(title)}<span>${en}</span></h2><div class="lt-s"><i class="a"></i><i class="b"></i></div><div class="lt-l">${body}</div><button class="lt-x">${chr('不寫')} No letter</button></div>`; R.querySelector('.lt-x').onclick = () => { sfx.play('uiTap'); end(NONE); }; };
  const card = (id, z, e, x = '') => `<button class="lt-c" data-i="${id}">${x}${chr(z)}<span>${e}</span></button>`, on = fn => R.querySelectorAll('.lt-c').forEach(b => { b.onclick = () => { sfx.play('uiTap'); fn(b.dataset.i); }; }), slip = (n, z) => { const e = R.querySelector('.lt-s .' + n); e.innerHTML = z; e.classList.add('on'); };
  page('下戰書', 'Write to Cheng Yuanzhi', Object.entries(T).map(([k, t]) => card(k, t.zh, t.en + `<small>${t.hint}</small>`, ico(t.ic, 26))).join(''));
  on(tone => {
    const L = rng.shuffle ? rng.shuffle([...T[tone].list]) : [...T[tone].list].sort(() => rng.next() - .5), use = L.slice(0, 3), back = [...use].sort(() => rng.next() - .5); page('拼一句話', 'Pick the first half', use.map((q, i) => card(i, q[0], q[2])).join(''));
    on(i => {
      const a = use[+i]; page('拼一句話', 'Now finish it', back.map((q, n) => card(n, q[1], q[3])).join('')); slip('a', nz ? a[2] : zh.show(a[0]));
      on(n => {
        const b = back[+n], x = ALSO[a[0] + b[1]], ok = a === b || !!x, q = a === b ? a : [a[0], b[1], '', '', x?.[0], x?.[1]], v = reply(ok ? tone : 'joke', q), en = x ? x[2] : ok ? a[4] && a[5] ? `You are ${a[4]}!` : a[4] ? `You're ${a[4]}!` : a[2] + ' ' + a[3] : `${a[2].replace(/[.,]$/, '')} ${b[3].replace(/[.?]$/, '')}?`; page(ok ? '寫好了' : '這樣寫？', ok ? 'Sent!' : 'Nobody has ever written that before...', `<p class="lt-e">${en}</p>`); R.querySelector('.lt-x').remove(); slip('a', nz ? a[2] : zh.show(a[0])); slip('b', nz ? b[3] : zh.show(b[1])); sfx.play(ok ? 'idiom' : 'inkRise'); sfx.play('drum', { level: 2 }); if (!nz) zh.speak?.(q[0] + q[1]); const go = engine.after(1.5, () => end(v), engine.time.real); R.onclick = () => { go(); R.onclick = null; end(v); };
      });
    });
  }); return out;
}
