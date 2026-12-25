// 筆戰三國 v3 共用中文系統（A、B、C 三關同一份）。純 ES module，不依賴 three.js。資料在 zh-data.json，存檔走 save.js。
// import * as zh from '../core/zh.js';  await zh.load();  zh.bindInput(input);
//
// 查詢　word(x) phrase(id) annotate(句子) reading(句子) spoken(x) plain(句子) num(23) coverage(句子) common(句子)
// 顯示　set({script:'trad'|'simp', reading:'pinyin'|'zhuyin'|'both'|'none'}) show(字) ruby(字) drawText(字) atlas([字])
// 沒中文測試　nozh(true) 或網址 ?nozh=1：有圖示的字換圖示，其他換成 ▢，語音也關掉（三關同一個開關）
// 熟練度　use(x,{fast}) miss(x) seen(x) heard(x) addHeard(x,±n) mastery(x) hintDelay(x) english(x) nemesis()
// 連字　Chain({...}) 自由接字；Chain({tree:'a_slash'}) 照招式樹
// 喊話　Callout() → say({type,dir,enemy…}) react(line,true) render(line,el)；台詞 dialog(句子)（沒學過的字是墨團）
// 合字　compose(['木','口']) parts('杏') nextParts(['石'])
// 查字　bindInput(input) 接上 input.js 的長按和「字」鈕；沒有 input.js 的頁面用 gloss(el)　結算　startSession() report()
import * as SAVE from './save.js';

const HAN = /\p{Script=Han}/u, HANG = /\p{Script=Han}/gu, BOX = '▢';
const FONT = '"Noto Serif TC","Source Han Serif TC","Songti TC","PMingLiU","MingLiU","Songti SC","SimSun",serif';
const inPage = typeof document !== 'undefined';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, k) => a + (b - a) * k;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '', brief = s => (s || '').split(/[;(]/)[0].trim();
const secs = () => performance.now() / 1000, cut = (s, n) => [...String(s ?? '')].slice(0, n).join('');

let D = null, loading = null, player = null;
const IDX = new Map(), LEX = new Map(), SIMP = new Map(), NOTE = new Map();   // 索引、斷詞、繁簡、斷詞快取
const READ = new Map(), SEG = new Map(); let APART = [];                      // 看前後文決定的讀音、只拿來斷詞的詞（弓箭手、心中）、不能照詞切開的地方
const conf = { script: 'trad', reading: 'pinyin', nozh: false, rude: true, hold: 350, slowMax: 3, slowCooldown: 5, speakOnGloss: true };

// ───────── 事件 ─────────
const ears = new Map();
/** on('gloss'|'levelup'|'setting', fn) → 解除函式。瀏覽器裡同時會發 window 事件 'zh:gloss' 等。 */
export function on(type, fn) { if (!ears.has(type)) ears.set(type, new Set()); ears.get(type).add(fn); return () => ears.get(type).delete(fn); }
function emit(type, e) { for (const f of ears.get(type) || []) f(e); if (inPage) window.dispatchEvent(new CustomEvent('zh:' + type, { detail: e })); }

// ───────── 載入 ─────────
/** load({url, data, save:false 不存檔, script, reading, hold, slowMax, slowCooldown, rude:false 不要好笑的屎}) */
export function load(opt = {}) {
  if (D && !opt.data && !opt.url) { config(opt); return Promise.resolve(D); }
  return loading ||= (async () => {
    try {
      let d = opt.data;
      if (!d) {
        const u = new URL(opt.url || 'zh-data.json', opt.url && inPage ? location.href : import.meta.url);
        if (u.protocol === 'file:' && !inPage) d = JSON.parse(await (await import('node:fs/promises')).readFile(u, 'utf8'));
        else { const r = await fetch(u); if (!r.ok) throw Error(`zh-data.json 載入失敗 ${r.status}`); d = await r.json(); }
      }
      init(d); config(opt); setPlayer();
      if (inPage) { if (/[?&]nozh=1\b/.test(location.search)) nozh(true); unlockSpeech(); addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => document.hidden && flush()); }
      return D;
    } finally { loading = null; }
  })();
}
export const data = () => D;
function init(d) {
  D = d; IDX.clear(); LEX.clear(); SIMP.clear(); NOTE.clear(); RECIPE.clear(); LOOSE.clear(); player = null;
  READ.clear(); SEG.clear(); const put = (m, k, x) => m.has(k) ? m.get(k).push(x) : m.set(k, [x]), rule = (k, v, pre) => put(READ, k[0], [k, v.split(' '), ...pre.split('~'), '']);
  for (const [q, v] of Object.entries(d.read || {})) { const k = q.split('|').at(-1); rule(k, v, q.slice(0, -k.length - 1)); }
  for (const x of (d.seg || '').split(',')) { const [w, v] = x.replace('~', '').split('|'); if (w) { put(SEG, w[0], [w, x[0] === '~' ? 0 : w.length]); if (v) rule(w, v, ''); } }
  APART = (d.apart || []).map(x => x.split('|')).map(([a, b]) => b ? [b, a] : [a, '']);
  const [a, b] = d.simp.map(x => [...x]); a.forEach((c, i) => SIMP.set(c, b[i]));
  addWords([...d.words, ...d.idioms, ...d.cards, ...d.pairs.map(p => ({ ...p, id: 'pair_' + p.zh, en: brief(p.text) }))]);
  for (const r of d.recipes) index(r); for (const p of d.pairs) index(p);
}
/** 加自己的詞，例如 addWords(gear.items)。要有 zh、pinyin、zhuyin、en；已經有的不會蓋掉。 */
export function addWords(list) {
  for (const w of list) {
    const e = { note: w.desc || '', cat: 'extra', lv: 2, ...w, id: String(w.id ?? w.zh), simp: w.simp || toSimp(w.zh) };
    if (!IDX.has(e.zh)) { IDX.set(e.zh, e); if (!IDX.has(e.simp)) IDX.set(e.simp, e); if ([...e.zh].length > 1) { const k = e.zh[0]; if (!LEX.has(k)) LEX.set(k, []); LEX.get(k).push(e); LEX.get(k).sort((x, y) => y.zh.length - x.zh.length); } }
    if (!IDX.has(e.id)) IDX.set(e.id, e);
  }
  NOTE.clear();
}
export function addChars(map) { Object.assign(D.chars, map); NOTE.clear(); }          // {字:[拼音,注音,英文]}
export function setIcons(map) { Object.assign(D.icons, map); }                        // 各關可以換掉 ?nozh=1 的圖示

// ───────── 玩家的名字（story.md 第 0 節） ─────────
const flatTone = s => s.normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').normalize('NFC');
const roman = py => { const p = flatTone(py).split(' '); return [cap(p[0]), cap(p.slice(1).join(''))].filter(Boolean).join(' '); };
/**
 * 不給參數就讀 save.js 的 player。core/name.js 取完名字後呼叫 setPlayer({name, pinyin, zhuyin, en, heard, heardEn, retort, retortEn, why, whyEn, flag, cry, cryEn})。
 * 沒給拼音注音就用字庫的音。setPlayer 不會寫存檔。
 */
export function setPlayer(p = store().player || {}) {
  if (player) { const l = LEX.get(player.zh[0]); if (l?.includes(player)) l.splice(l.indexOf(player), 1); for (const k of [player.zh, 'player']) if (IDX.get(k) === player) IDX.delete(k); }
  NOTE.clear(); const V = D.vars, zh = cut(p.name || p.zh || V.name, 4), n = [...zh].length, own = zh === V.name, look = i => annotate(zh).flatMap(t => i ? t.zy : t.py).join(' '), good = s => typeof s === 'string' && s.trim().split(/\s+/).length === n;
  const pinyin = good(p.pinyin) ? p.pinyin.trim().toLowerCase() : own ? V.namePinyin : look(0), zhuyin = good(p.zhuyin) ? p.zhuyin.trim() : look(1), cry = cut(p.cry || V.cry, 8), heardZh = cut(p.heard || V.heard, 8), std = heardZh === V.heard;
  player = { id: 'player', zh, simp: toSimp(zh), pinyin, zhuyin, en: cut(p.en || V.en, 20), roman: pinyin.split(' ').every(Boolean) ? roman(pinyin) : cut(p.en || V.en, 20), cat: 'player', lv: 1, flag: cut(p.flag || [...zh].at(-1), 1), cry, cryEn: p.cryEn || V.cries[cry] || '', heard: heardZh, heardEn: p.heardEn || (std ? V.heardEn : ''),
    retort: p.retort || (std ? V.retort : V.retortAny), retortEn: p.retort ? p.retortEn || '' : std ? V.retortEn : V.retortAnyEn, why: p.why || (own ? V.why : ''), whyEn: p.whyEn || (own ? V.whyEn : '') }; player.note = player.why;
  IDX.set('player', player); if (!IDX.has(zh)) IDX.set(zh, player); if (n > 1) { if (!LEX.has(zh[0])) LEX.set(zh[0], []); LEX.get(zh[0]).unshift(player); } NOTE.clear(); return player;
}
export const getPlayer = () => player;
/** 把句子裡的 {name} {en} {heard} {retort} {why} {flag} {cry} 換掉。第二個參數 true＝英文句子（name 用拼音名字，例如 Qin Mo）。 */
export function fill(s, english = false) { const p = player, z = { en: p.en, name: p.zh, heard: p.heard, retort: p.retort, why: p.why, flag: p.flag, cry: p.cry }, e = { ...z, name: p.roman, heard: p.heardEn || p.heard, retort: p.retortEn || p.retort, why: p.whyEn, cry: p.cryEn || p.cry }; return String(s).replace(/\{(\w+)\}/g, (m, k) => (english ? e : z)[k] ?? m); }

// ───────── 查詢 ─────────
// 給了 py（這句話裡的讀音），而且不是平常的音，就只解釋那個音的意思：長在樹上的「長」是 zhǎng，to grow
function charEntry(c, py) {
  const t = D.chars[c]; if (!t) return null; const p = t[0].split('/'), z = t[1].split('/'), r = recipe(c), k = Math.max(0, p.indexOf(py));
  return { id: c, zh: c, simp: toSimp(c), pinyin: p[k], zhuyin: z[k], en: k && sense(c, py) || t[2], note: k ? '' : r?.note || '', cat: 'char', lv: 1, alts: p.map((x, i) => ({ pinyin: x, zhuyin: z[i] })).filter((x, i) => i !== k), look: t[3] || '', recipe: k ? null : r };
}
/** 用 id、繁體或簡體查，回傳 {id,zh,simp,pinyin,zhuyin,en,note,todo:'待查' 整詞在教育部辭典查不到,…}；查不到是 null。拼音注音是本調。 */
export function word(x) {
  if (x == null || !D) return null; if (typeof x === 'object') return x.zh ? x : null; x = String(x); const e = IDX.get(x) || charEntry(x); if (e) return e;
  D.back ||= new Map(Object.keys(D.chars).map(c => [toSimp(c), c])); return D.back.has(x) ? charEntry(D.back.get(x)) : null;
}
export const phrase = id => D.phrases.find(p => p.id === id) || null;
export const card = no => D.cards.find(c => c.no === +no) || null;
export function toSimp(s) {
  s = String(s); let o = ''; const keep = D.simpKeep;
  for (let i = 0; i < s.length; i++) { const k = keep.find(w => s.startsWith(w, i)); if (k) { for (const c of k) o += '著瞭乾'.includes(c) ? c : SIMP.get(c) || c; i += k.length - 1; } else o += SIMP.get(s[i]) || s[i]; }
  return o;
}
const apart = (text, i) => APART.some(([w, pre]) => text.startsWith(w, i) && (!pre || (i && pre.includes(text[i - 1]))));
// 先把整句切成完整的詞（字卡的詞＋zh-data.json 的 seg），回傳每一塊從哪裡到哪裡。塊數最少的切法；一樣少就保住穩的詞（大｜將軍，不是 大將｜軍）；再一樣，前面的詞先（弓箭手｜中箭）
function cuts(text) {
  const n = text.length, cost = Array(n + 1).fill(0), to = [];
  for (let i = n - 1; i >= 0; i--) {
    const c = text[i], seg = SEG.get(c) || [], try1 = (w, v) => { const e = i + w.length, k = cost[e] + 1000 - v; if (text.startsWith(w, i) && (k < cost[i] || (k === cost[i] && e > to[i]))) { cost[i] = k; to[i] = e; } };
    to[i] = Math.min(n, i + String.fromCodePoint(text.codePointAt(i)).length); cost[i] = cost[to[i]] + 1000; if (apart(text, i)) continue;
    for (const w of LEX.get(c) || []) try1(w.zh, w === player ? 1e6 : seg.find(x => x[0] === w.zh)?.[1] ?? w.zh.length); for (const [w, v] of seg) try1(w, v);
  }
  return to;
}
// 每個位置的字在這句話裡唸什麼（zh-data.json 的 read；長的先，一樣長的前面先）。規則跨過詞的界線就不算（弓箭手｜中箭 沒有「手中」）。只有不在字卡詞裡的單字用得到
function sounds(text, to) {
  const l = [], m = [], at = new Set([text.length]); for (let i = 0; i < text.length; i = to[i]) at.add(i);
  for (let i = 0; i < text.length; i++) for (const [k, p, one, end] of READ.get(text[i]) || []) if (text.startsWith(k, i) && (!(one || end) || (i && ((at.has(i - 1) && one.includes(text[i - 1])) || end.includes(text[i - 1])))) && at.has(i) && at.has(i + k.length)) l.push([k.length + (one || end ? .5 : 0), i, p]);
  for (const [, i, p] of l.sort((a, b) => b[0] - a[0])) p.forEach((x, j) => m[i + j] ??= x); return m;
}
/** 斷詞：回傳 [{zh, entry, han, py:[…], zy:[…], alt}]，切法看 cuts()。alt 是看前後文決定的讀音（漂了兩天、長在樹上），字卡靠它顯示對的音和意思。 */
export function annotate(text) {
  text = String(text); const hit = NOTE.get(text); if (hit) return hit;
  const out = [], to = cuts(text), say = sounds(text, to); let i = 0, end = 0;
  while (i < text.length) {
    if (i >= end) end = to[i]; const c = String.fromCodePoint(text.codePointAt(i)), e = apart(text, i) ? null : LEX.get(c)?.find(w => i + w.zh.length <= end && text.startsWith(w.zh, i));
    if (e) { out.push({ zh: e.zh, entry: e, han: true, py: e.pinyin.split(' '), zy: e.zhuyin.split(' ') }); i += e.zh.length; continue; }
    if (HAN.test(c)) { const t = charEntry(c, say[i]); out.push({ zh: c, entry: t, han: true, py: [t?.pinyin || ''], zy: [t?.zhuyin || ''], ...(t && t.pinyin === say[i] ? { alt: say[i] } : {}) }); }
    else if (out.length && !out.at(-1).han) out.at(-1).zh += c; else out.push({ zh: c, entry: null, han: false, py: [], zy: [] });
    i += c.length;
  }
  if (NOTE.size > 800) NOTE.clear(); NOTE.set(text, out); return out;
}
/** 整句的拼音、注音（標點省略）。 */
export function reading(text) { const t = annotate(text).filter(x => x.han); return { pinyin: t.map(x => x.py.join(' ')).join(' '), zhuyin: t.map(x => x.zy.join(' ')).join(' ') }; }
/** 不帶聲調的拼音陣列（比對語音、諧音用）；字庫沒有的字是空字串。 */
export const plain = text => annotate(text).filter(x => x.han).flatMap(x => x.py.map(flatTone));
/** 查不到讀音的字。各關可以拿自己的字串來掃，應該是空的。 */
export const coverage = text => [...new Set(String(text).match(HANG) || [])].filter(c => !D.chars[c] && !player?.zh.includes(c));
let COMMON = null;
/** 每個漢字都是常用字嗎（Big5 第一層 5401 字）。檢查 AI 寫的中文用。 */
export function common(text) { if (!COMMON) { const b = []; for (let h = 0xA4; h <= 0xC6; h++) for (let l = 0x40; l <= 0xFE; l++) if ((l < 0x7F || l > 0xA0) && (h < 0xC6 || l < 0x7F)) b.push(h, l); COMMON = new Set(new TextDecoder('big5').decode(new Uint8Array(b))); } return (String(text).match(HANG) || []).every(c => COMMON.has(c)); }
const tone = p => { const m = p.normalize('NFD').match(/[\u0304\u0301\u030c\u0300]/); return m ? '\u0304\u0301\u030c\u0300'.indexOf(m[0]) + 1 : 5; };
/** 連讀：只處理「一」「不」的變調。跟本調一樣就回傳 null。 */
export function spoken(x) {
  const e = word(x); if (!e || !/[一不]/.test(e.zh) || e.zh.length < 2 || e.zh === '舉一反三') return null;
  const c = [...e.zh], base = e.pinyin.split(' '), p = base.slice(), z = e.zhuyin.split(' '); let ch = false;
  c.forEach((k, i) => {
    if (i === c.length - 1) return; const n = tone(base[i + 1]);
    if (k === '一' && !'第十一二三四五六七八九'.includes(c[i - 1] || ' ')) { [p[i], z[i]] = n === 4 ? ['yí', 'ㄧˊ'] : ['yì', 'ㄧˋ']; ch = true; }
    if (k === '不' && n === 4) { [p[i], z[i]] = ['bú', 'ㄅㄨˊ']; ch = true; }
  });
  return ch ? { pinyin: p.join(' '), zhuyin: z.join(' ') } : null;
}
/** 中文數字 0～9999。num(2,true) 用「兩」（後面接量詞時）。 */
export function num(n, count = false) {
  n = Math.floor(Math.abs(n)); const d = '零一二三四五六七八九'; if (n === 2 && count) return '兩'; if (n < 10) return d[n]; if (n < 20) return '十' + (n % 10 ? d[n % 10] : ''); if (n > 9999) return String(n);
  let o = '', zero = false; for (const [u, k] of [[1000, '千'], [100, '百'], [10, '十'], [1, '']]) { const q = Math.floor(n / u) % 10; if (q) { if (zero && o) o += '零'; o += d[q] + k; zero = false; } else zero = true; } return o;
}

// ───────── 顯示 ─────────
export function set(o = {}) { let ch = null; for (const k of ['script', 'reading']) if (o[k] && conf[k] !== o[k]) (ch ||= {})[k] = conf[k] = o[k]; if (ch) { change(s => Object.assign(s.zh ||= {}, ch)); emit('setting', settings()); } return settings(); }
export const settings = () => ({ script: conf.script, reading: conf.reading, nozh: conf.nozh });
const mask = s => D?.icons[s] || s.replace(/\p{Script=Han}+/gu, m => D?.icons[m] || m.replace(HANG, BOX));
/** 所有要畫到畫面上的中文都先過這一關：處理繁簡和 ?nozh=1。 */
export const show = s => { s = String(s ?? ''); return conf.nozh ? mask(s) : conf.script === 'simp' ? toSimp(s) : s; };
export const icon = s => D.icons[s] || '';
const tokText = t => conf.nozh ? mask(t.zh) : conf.script === 'simp' ? t.entry?.simp || toSimp(t.zh) : t.zh;
function tokHTML(t, o = {}) {
  if (!t.han) return esc(t.zh); const cs = [...tokText(t)], r = conf.nozh || t.ink ? 'none' : o.reading || conf.reading;
  const inner = t.ink ? cs.map(() => '<i></i>').join('') : r === 'none' || cs.length !== t.py.length ? esc(cs.join('')) : cs.map((c, i) => `<ruby>${esc(c)}<rt>${r === 'both' ? `<span class="zh-rb"><span>${esc(t.py[i])}</span><span>${esc(t.zy[i])}</span></span>` : esc(r === 'zhuyin' ? t.zy[i] : t.py[i])}</rt></ruby>`).join('');
  const cls = ['zh-w', t.box && 'zh-' + t.box, t.ink && 'zh-ink', t.fresh && 'zh-fresh', t.gold && 'zh-gold', t.box && t.known && 'zh-known'].filter(Boolean).join(' ');
  return `<span class="${cls}" data-zh="${conf.nozh ? '' : esc(t.zh)}"${t.alt ? ` data-py="${esc(t.alt)}"` : ''}${t.blur > .02 ? ` style="filter:blur(${(t.blur * .16).toFixed(3)}em)"` : ''}>${inner}</span>`;
}
/** 帶拼音／注音的 HTML。ruby('東邊有弓手！',{reading:'both'}) */
export const ruby = (text, o) => annotate(text).map(t => tokHTML(t, o)).join('');

// 沒有中文的測試開關
let watcher = null; const masked = new Map();
function maskNode(n) { const p = n.parentNode; if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(p.nodeName) || !HAN.test(n.nodeValue)) return; const v = n.nodeValue, t = v.trim(), m = v.replace(t, () => mask(t)); masked.set(n, [v, m]); n.nodeValue = m; }
function sweep(root) { if (root.nodeType === 3) return maskNode(root); if (root.nodeType !== 1) return; const w = document.createTreeWalker(root, 4), l = []; while (w.nextNode()) l.push(w.currentNode); l.forEach(maskNode); }
export function nozh(onoff) {
  if (onoff === undefined || conf.nozh === !!onoff) return conf.nozh; conf.nozh = !!onoff; closeGloss();
  if (inPage) {
    document.documentElement.classList.toggle('zh-nozh', conf.nozh);
    if (conf.nozh) { const go = () => { if (!conf.nozh) return; sweep(document.body); watcher = new MutationObserver(l => { for (const m of l) if (m.type === 'characterData') maskNode(m.target); else m.addedNodes.forEach(sweep); }); watcher.observe(document.body, { childList: true, characterData: true, subtree: true }); }; document.body ? go() : addEventListener('DOMContentLoaded', go, { once: true }); }
    else { watcher?.disconnect(); watcher = null; for (const [n, [v, m]] of masked) if (n.nodeValue === m) n.nodeValue = v; masked.clear(); }
  }
  emit('setting', settings()); return conf.nozh;
}

/** 把字畫到 canvas（給 CanvasTexture 用：旗、牌、鍵面、大字）。w、h 不給就照字數算。選項：size w h color bg border radius stroke vertical font weight pad */
export function drawText(text, o = {}) {
  if (!inPage) return null; const cs = [...(o.raw ? String(text) : show(text))], size = o.size || 128, pad = o.pad ?? .14, ver = !!o.vertical, n = Math.max(1, cs.length);
  const cv = o.canvas || document.createElement('canvas'), W = cv.width = Math.round(o.w || (ver ? size * (1 + pad * 2) : size * (n + pad * 2))), H = cv.height = Math.round(o.h || (ver ? size * (n + pad * 2) : size * (1 + pad * 2))), g = cv.getContext('2d');
  g.clearRect(0, 0, W, H); paint(g, cs, 0, 0, W, H, { ...o, size, pad, ver }); return cv;
}
function paint(g, cs, x, y, W, H, o) {
  if (o.bg || o.border) { const b = o.border ? o.borderWidth || Math.max(2, H * .03) : 0; g.beginPath(); g.roundRect ? g.roundRect(x + b / 2, y + b / 2, W - b, H - b, o.radius || 0) : g.rect(x + b / 2, y + b / 2, W - b, H - b); if (o.bg) { g.fillStyle = o.bg; g.fill(); } if (o.border) { g.lineWidth = b; g.strokeStyle = o.border; g.stroke(); } }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; let f = o.size; const font = () => g.font = `${o.weight || 900} ${f}px ${o.font || FONT}`; font();
  const room = 1 - o.pad, wide = o.ver ? Math.max(...cs.map(c => g.measureText(c).width), 1) : Math.max(1, g.measureText(cs.join('')).width), tall = o.ver ? f * cs.length : f; f = Math.max(6, Math.floor(f * Math.min(1, W * room / wide, H * room / tall))); font();
  const put = (t, px, py) => { if (o.stroke) { g.lineWidth = o.strokeWidth || f * .14; g.strokeStyle = o.stroke; g.strokeText(t, px, py); } g.fillStyle = o.color || '#111'; g.fillText(t, px, py); };
  if (o.ver) cs.forEach((c, i) => put(c, x + W / 2, y + H / 2 + (i - (cs.length - 1) / 2) * f + f * .04)); else put(cs.join(''), x + W / 2, y + H / 2 + f * .04);
}
/** 字圖集：很多字畫在同一張圖，省 draw call。uv[字]=[u0,v0,u1,v1]（v 向上，照 three.js 的 CanvasTexture）。繁簡或 nozh 切換後 redraw() 再 needsUpdate。 */
export function atlas(list, o = {}) {
  if (!inPage) return null; const cell = o.cell || 128, W = o.width || 1024, items = [...new Set(list)], pos = []; let x = 0, y = 0;
  for (const t of items) { const w = Math.min(W, Math.ceil(cell * Math.max(1, [...t].length) * (o.tight || .9) + cell * .2)); if (x + w > W) { x = 0; y += cell; } pos.push([t, x, y, w]); x += w; }
  const H = 2 ** Math.ceil(Math.log2(Math.max(cell, y + cell))), canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const g = canvas.getContext('2d'), uv = {}, aspect = {};
  const redraw = () => { g.clearRect(0, 0, W, H); for (const [t, px, py, w] of pos) paint(g, [...show(t)], px, py, w, cell, { ...o, size: cell * .8, pad: .12, ...(o.style?.(t) || {}) }); };
  for (const [t, px, py, w] of pos) { uv[t] = [px / W, 1 - (py + cell) / H, (px + w) / W, 1 - py / H]; aspect[t] = w / cell; } redraw(); return { canvas, uv, aspect, redraw };
}

// ───────── 存檔：全部走 save.js 的 'bz3.save'。words 是熟練度；zh 是繁簡、讀音、接字難度、台詞裡亮過的字 ─────────
let cache = null, readAt = -1e9, off = null, skill = .3, skillT = 0;              // off：save:false 時的暫存
function store() { if (off) return off; if (!cache || secs() - readAt > .5) { cache = SAVE.load(); readAt = secs(); } return cache; }     // 半秒重讀一次，遊戲自己呼叫 save.js 也看得到
function change(fn) { if (off) fn(off); else { cache = SAVE.update(fn); readAt = secs(); } }
function mark(k, ev) {
  if (!off) { cache = SAVE.word(k, ev); readAt = secs(); return; }
  const x = off.words[k] ||= { seen: 0, use: 0, fast: 0, miss: 0, en: 2 }; if (ev === 'seen') { x.seen++; if (x.en > 0) x.en--; } if (ev === 'use' || ev === 'fast') { x.use++; x.miss = 0; } if (ev === 'fast') x.fast++; if (ev === 'miss') x.lost = (x.lost || 0) + 1; if (ev === 'miss' && ++x.miss >= 3) { x.miss = 0; x.en = 2; }     // 跟 save.js 的 word() 一樣
}
export const refresh = () => { cache = null; };
export function config(o = {}) {
  for (const k of ['hold', 'slowMax', 'slowCooldown', 'speakOnGloss', 'rude']) if (o[k] !== undefined) conf[k] = o[k];
  if (o.save === false) off ||= { player: { ...SAVE.load().player }, words: {}, zh: {} }; else if (o.save === true) off = null;
  refresh(); const z = store().zh || {}; skill = Number.isFinite(z.skill) ? clamp(z.skill) : .3; conf.script = z.script === 'simp' ? 'simp' : 'trad'; conf.reading = ['pinyin', 'zhuyin', 'both', 'none'].includes(z.reading) ? z.reading : 'pinyin';
  set(o); startSession();
}
export function flush() { if (skillT) { clearTimeout(skillT); skillT = 0; const v = +skill.toFixed(3); change(o => (o.zh ||= {}).skill = v); } }
export function resetWords() { change(o => { o.words = {}; if (o.zh) o.zh.shown = []; }); startSession(); }

const keyOf = x => typeof x === 'string' && x[0] === '#' ? x : word(x)?.zh || String(x?.zh || x);
const peek = k => store().words[k];
const lvOf = k => SAVE.level(peek(k));
/** {uses 用對幾次, fast 秒懂幾次, seen, level:0沒學過 1生 2熟 3精, zh, en, dmg 傷害倍率, gold, stars} */
export function mastery(x) { const r = peek(keyOf(x)), level = SAVE.level(r), L = D.levels[level]; return { uses: r?.use || 0, fast: r?.fast || 0, seen: r?.seen || 0, level, zh: L.zh, en: L.en, dmg: L.dmg, gold: !!L.gold, stars: level }; }
/** 用對、聽懂一次。fast＝提示出現前就做到（秒懂）。回傳 mastery 加上 up（升級了）。 */
export function use(x, { fast = false } = {}) {
  const k = keyOf(x), a = lvOf(k), t = track(k, a); mark(k, fast ? 'fast' : 'use'); t.ok++; const m = mastery(k), up = m.level > a;
  if (up) emit('levelup', { word: word(k), key: k, level: m.level, zh: m.zh, en: m.en }); return { ...m, up };
}
export function seen(x) { const k = keyOf(x); track(k, lvOf(k)).times++; mark(k, 'seen'); return peek(k).seen; }
/** 沒看懂一次。連續 3 次，英文小字再回來 2 次。 */
export function miss(x) { const k = keyOf(x); track(k, lvOf(k)).bad++; mark(k, 'miss'); return peek(k).miss; }
/** 剋星字：累計最常沒看懂的詞 {word, times}，不到 min 次是 null。 */
export function nemesis(min = 3) { const l = Object.entries(store().words).filter(([k, r]) => k[0] !== '#' && r.lost >= min && word(k)).sort((a, b) => b[1].lost - a[1].lost)[0]; return l ? { word: word(l[0]), times: l[1].lost } : null; }
export const heard = x => peek(keyOf(x))?.use || 0;                       // 聽懂次數（就是 use）
export function addHeard(x, n = 1) { const k = keyOf(x); if (n === 1) return use(k).uses; track(k, lvOf(k)).ok += Math.max(0, n); change(o => { const r = o.words[k] ||= { seen: 0, use: 0, fast: 0, miss: 0, en: 2 }; r.use = Math.max(0, r.use + Math.trunc(n)); if (n > 0) r.miss = 0; }); return heard(k); }      // n 可以是負的，最少 0
/** 這次要不要顯示英文小字：每個詞前 2 次要，之後退場。先問 english()，再呼叫 seen()（say() 會自己做）。 */
export const english = x => !conf.nozh && (peek(keyOf(x))?.en ?? 2) > 0;
/** 喊令後幾秒才出現按法提示：頭兩次 0 秒，之後 1.5，熟 3，精 null（不提示）。say() 的回傳裡已經有 hint。 */
export function hintDelay(x) { const m = mastery(x); return m.level < 2 && m.seen < 2 ? 0 : D.levels[m.level].delay; }
/** 學過幾個詞（★ 以上）。主角喊的話跟著變長。 */
export const learned = () => Object.entries(store().words).filter(([k, r]) => k[0] !== '#' && SAVE.level(r) > 0).length;

// ───────── 這一場的紀錄 ─────────
let ses; const track = (k, lv) => { let t = ses.words.get(k); if (!t) ses.words.set(k, t = { times: 0, ok: 0, bad: 0, lv, first: !(peek(k)?.use > 0) }); return t; };
export function startSession() { ses = { t: Date.now(), words: new Map(), chars: new Map(), mix: new Map(), made: new Set(), hits: 0, slips: 0, links: 0, combo: 0 }; }
startSession();
const usedChar = c => ses.chars.set(c, (ses.chars.get(c) || 0) + 1);
/** 結算畫面：這場用到的字詞、變熟的、造過的字、常弄混的字。 */
export function report() {
  const all = [...ses.words].filter(([k]) => k[0] !== '#').map(([k, t]) => { const e = word(k), m = mastery(k); return e && { id: e.id, zh: e.zh, show: show(e.zh), simp: e.simp, pinyin: e.pinyin, zhuyin: e.zhuyin, en: e.en, note: e.note, cat: e.cat, times: Math.max(t.times, t.ok), ok: t.ok, bad: t.bad, uses: m.uses, level: m.level, levelZh: m.zh, levelEn: m.en, stars: m.stars, before: t.lv, up: m.level > t.lv, isNew: t.first && t.ok > 0 }; }).filter(Boolean).sort((a, b) => b.up - a.up || b.ok - a.ok || b.times - a.times);
  const ok = all.reduce((s, w) => s + w.ok, 0), bad = all.reduce((s, w) => s + w.bad, 0) + ses.slips;
  return { secs: Math.round((Date.now() - ses.t) / 1000), chars: [...ses.chars].sort((a, b) => b[1] - a[1]).map(([zh, times]) => ({ zh, times })), words: all.filter(w => w.cat !== 'idiom'), idioms: all.filter(w => w.cat === 'idiom'), leveled: all.filter(w => w.up), fresh: all.filter(w => w.isNew), weak: all.filter(w => w.bad > w.ok).slice(0, 5), made: [...ses.made],
    mixups: [...ses.mix].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, times]) => ({ want: [...k][0], got: [...k][1], times })), heard: ok, accuracy: ok + bad ? ok / (ok + bad) : 1, best: { links: ses.links, combo: ses.combo } };
}

// ───────── 連字引擎 ─────────
let KITS = new Map(), kitsOf = null;
function buildTrie(list) {
  const root = { c: '', path: '', d: 0, kids: new Map(), outs: [], fail: null };
  for (const e of list) { let n = root; for (const c of e.zh) { if (!n.kids.has(c)) n.kids.set(c, { c, path: n.path + c, d: n.d + 1, kids: new Map(), outs: [], fail: root }); n = n.kids.get(c); } n.outs.push(e); }
  const q = [...root.kids.values()]; for (let i = 0; i < q.length; i++) for (const [c, k] of q[i].kids) { let f = q[i].fail; while (f && !f.kids.has(c)) f = f.fail; k.fail = f ? f.kids.get(c) : root; k.outs = [...k.outs, ...k.fail.outs]; q.push(k); }
  root.list = list; return root;
}
function kitTrie(k = 'all') {
  if (kitsOf !== D) { KITS = new Map(); kitsOf = D; } if (typeof k === 'string' && KITS.has(k)) return KITS.get(k);
  let l = Array.isArray(k) ? k.map(word).filter(e => e && [...e.zh].length > 1) : D.kits[k] ? D.kits[k].words.map(word) : []; if (!l.length) l = [...D.words.filter(w => w.fx && [...w.zh].length > 1), ...D.idioms].map(w => word(w.zh));
  const t = buildTrie([...new Set(l)]); if (typeof k === 'string') KITS.set(k, t); return t;
}
/**
 * Chain({kit:'blade'|'spear'|'bow'|'shield'|'fire'|'bond'|'all'|[詞…], onChar,onWord,onIdiom,onBreak, rng})：自由接字
 * Chain({tree:'a_slash', …})：固定招式樹，見 TreeChain
 */
export function Chain(o = {}) { return o.tree ? new TreeChain(o) : new WordChain(o); }

class WordChain {
  constructor(o) { this.o = o; this.rng = o.rng || Math.random; this.sk = o.skill ?? skill; this.recent = []; this.goal = null; this.ver = 0; this.setKit(o.kit || 'all'); }
  /** 換武器就換字庫。 */
  setKit(k) { this.kit = k; this.root = kitTrie(k); if (this.goal && !this.root.list.includes(this.goal)) this.goal = null; this._idle(); return this; }
  /** 指定下一個要練的詞；選項裡一定會出現它的字。打出來以後自動取消。 */
  focus(x) { const e = x ? word(x) : null; this.goal = e && this.root.list.includes(e) ? e : null; this.ver++; return !!this.goal; }
  _idle() { this.node = this.root; this.phase = 'idle'; this.t = 0; this.combo = 0; this.links = 0; this.slipped = false; this.tried = new Set(); this.ver++; }
  get window() { return this.o.window ?? mix(2.8, 1.5, this.sk); }
  get grace() { return this.o.grace ?? mix(1.6, .8, this.sk); }
  get settled() { return this.node === this.root || this.node.outs.length > 0; }
  _cont() { const m = new Map(); for (let n = this.node; n && n !== this.root; n = n.fail) for (const [c, k] of n.kids) if (!m.has(c)) m.set(c, { c, to: k, deep: n === this.node }); return m; }
  _under(k) { if (!k.under) { const l = k.under = [], walk = n => { for (const e of n.outs) if (e.zh.startsWith(k.path)) l.push(e); for (const c of n.kids.values()) walk(c); }; walk(k); } return k.under; }
  _lead(n) { if (this.goal?.zh.startsWith(n.path)) return this.goal; let best = null, bw = -1; for (const e of this._under(n)) { const w = this._weight(e); if (w > bw) { bw = w; best = e; } } return best; }
  _weight(e) { const m = mastery(e.zh), top = 1 + Math.floor(this.sk * 2.99); let w = m.level === 3 ? 1 : m.level === 2 ? 2 : m.level === 1 ? 3 : 2; if ((e.lv || 1) > top) w *= .08; if (this.recent.includes(e.zh)) w *= .1; if ([...e.zh].length > 2) w *= .5 + this.sk; return w; }
  _pick(a, n) { const out = []; a = a.slice(); while (out.length < n && a.length) { let s = 0; for (const x of a) s += x.w; let r = this.rng() * s, i = 0; while (i < a.length - 1 && (r -= a[i].w) > 0) i++; out.push(a.splice(i, 1)[0]); } return out; }
  _shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  _opt(k, start, deep) { const e = this._lead(k.to), i = k.to.d - 1; return { char: k.c, label: show(k.c), simp: toSimp(k.c), pinyin: e.pinyin.split(' ')[i], zhuyin: e.zhuyin.split(' ')[i], en: sense(k.c, e.pinyin.split(' ')[i], e.zh) || brief(D.chars[k.c]?.[2]), good: true, start, link: !start && !deep, plain: false, hint: !start && (this.sk < .35 || !mastery(e.zh).level), lead: { id: e.id, zh: e.zh, label: show(e.zh), en: e.en, done: show(e.zh.slice(0, i)), left: [...e.zh].length - i - 1 } }; }
  _blank(c = '') { const e = c && charEntry(c); return { char: c, label: show(c), simp: e?.simp || '', pinyin: e?.pinyin || '', zhuyin: e?.zhuyin || '', en: brief(e?.en), good: false, start: false, link: false, plain: !c, hint: false, lead: null }; }
  /**
   * 目前每顆按鈕的字。next({slots:3}) 或 next({slots:['light','heavy','skill']})。
   * 每格 {slot, char, label, pinyin, zhuyin, en, good 接得下去, start 開新詞, link 跟上一個詞共用字, hint 要不要發亮, lead 會變成哪個詞, plain 沒有字的普通攻擊}。
   * 至少一格 good，所以不會卡住。同一個狀態重複呼叫，結果不變（可以每格呼叫）。
   */
  next(o = {}) {
    const slots = Array.isArray(o.slots) ? o.slots : Array.from({ length: Math.max(1, o.slots || this.o.slots || 3) }, (_, i) => i), key = this.ver + '|' + slots.join() + conf.script + conf.nozh; if (this.memo?.key === key) return this.memo.list;
    const n = slots.length, cont = [...this._cont().values()], mid = !this.settled, list = [], nd = mid ? Math.min(n - 1, Math.round((n - 1) * clamp(this.sk * 1.35))) : 0, g = this.goal?.zh;
    const must = g?.startsWith(this.node.path) && this.node !== this.root ? cont.find(k => k.deep && k.c === g[this.node.d]) : null; for (const k of cont) k.w = k === must ? 1e9 : this._weight(this._lead(k.to)) * (k.deep ? 3 : 1);
    const wantStart = g && !must && !mid && !this._cont().has(g[0]); if (g && !must && !mid && !wantStart) { const k = cont.find(k => k.c === g[0]); if (k && !this._lead(k.to)?.zh.startsWith(g[0])) k.w = 1; }
    const room = n - (wantStart ? 1 : 0), deep = cont.filter(k => k.deep), good = deep.length && room ? this._pick(deep, 1) : [];
    good.push(...this._pick(cont.filter(k => !good.includes(k)), Math.max(0, Math.min(room, mid ? n - nd : Math.max(1, n - 1)) - good.length))); for (const k of good) list.push(this._opt(k, false, k.deep));
    if (!mid) { const c0 = this._cont(), have = new Set(list.map(x => x.char)), st = []; for (const [c, k] of this.root.kids) if (!have.has(c) && !c0.has(c)) st.push({ c, to: k, w: wantStart && g[0] === c ? 1e9 : Math.max(...this._under(k).map(e => this._weight(e))) }); for (const k of this._pick(st, n - list.length)) list.push(this._opt(k, true, false)); }
    else for (const c of this._decoys(cont, nd, list)) list.push(this._blank(c));
    while (list.length < n) list.push(this._blank()); this._shuffle(list).forEach((x, i) => x.slot = slots[i]); this.memo = { key, list }; return list;
  }
  _decoys(cont, n, list) {                                                         // 長得像、但接了不會變成任何真的詞的字
    if (n <= 0) return []; const bad = new Set([...cont.map(k => k.c), ...this.tried, ...list.map(x => x.char)]), real = c => { const p = this.node.path + c; if (IDX.has(p)) return true; let t = kitTrie('all'); for (const x of p) if (!(t = t.kids.get(x))) return false; return true; };
    const out = [], put = c => { if (out.length < n && D.chars[c] && !bad.has(c) && !out.includes(c) && !real(c)) out.push(c); }; this._shuffle(cont.filter(k => k.deep).flatMap(k => [...(D.chars[k.c]?.[3] || '')])).forEach(put);
    const pool = [...this.root.kids.keys()]; for (let i = 0; i < 40 && out.length < n; i++) put(pool[Math.floor(this.rng() * pool.length)]); return out;
  }
  /**
   * 打出一擊。x 可以是 next() 的一格、按鈕名稱、一個字；不給就自動挑一個接得下去的字。
   * 回傳 {ok, char, slip 接錯但還有一次機會, broke, target, index, of, word|idiom, also, links, combo, mult, dmg, level, up, first, clean, fx}
   */
  hit(x) {
    const opts = this.memo?.list || this.next(), op = x === undefined ? opts.find(v => v.good) : typeof x === 'object' ? x : opts.find(v => v.slot === x) || opts.find(v => v.char && (v.char === x || v.simp === x)), c = op ? op.char : String(x ?? '');
    const base = { ok: true, char: c, label: show(c), plain: false, slip: false, broke: false, word: null, idiom: null, also: [], links: this.links, combo: this.combo, mult: this.mult, dmg: 1, level: 0, fx: '' };
    if (!c) return { ...base, plain: true };                                        // 沒有字的普通攻擊：不接也不斷
    ses.hits++; const to = this._cont().get(c)?.to; if (to || this.settled) return this._go(to || this.root.kids.get(c), base);
    ses.slips++; const want = [...this._cont().values()].find(k => k.deep)?.c || ''; if (want) ses.mix.set(want + c, (ses.mix.get(want + c) || 0) + 1); this._skill(-.04);        // 接錯字
    if (!this.slipped) { this.slipped = true; this.tried.add(c); this.phase = 'grace'; this.t = this.grace; this.ver++; const r = { ...base, ok: false, slip: true, want }; this.o.onChar?.(r); return r; }
    this._break('wrong'); return this._go(this.root.kids.get(c), { ...base, broke: true, links: 0, combo: 0, want });
  }
  _go(to, r) {
    this.ver++; if (!to) { r = { ...r, ok: false, slip: true }; this.o.onChar?.(r); return r; }       // 剛打完一個詞，又按了字庫裡沒有的字：當普通攻擊
    this.node = to; this.phase = 'live'; this.t = this.window; this.combo++; ses.combo = Math.max(ses.combo, this.combo); const clean = !this.slipped; this.tried.clear(); usedChar(to.c);
    const lead = to.outs[0] || this._lead(to), done = to.outs; r = { ...r, combo: this.combo, target: lead.zh, index: to.d, of: [...lead.zh].length };
    if (done.length) {
      const e = done[0]; this.links++; ses.links = Math.max(ses.links, this.links); this.slipped = false; this.recent.push(e.zh); if (this.recent.length > 4) this.recent.shift(); if (done.includes(this.goal)) this.goal = null;
      const m = use(e.zh); for (const x of done.slice(1)) use(x.zh); if (clean) this._skill(e.cat === 'idiom' ? .07 : .03);
      Object.assign(r, { [e.cat === 'idiom' ? 'idiom' : 'word']: e, also: done.slice(1), links: this.links, mult: this.mult, dmg: m.dmg, level: m.level, up: m.up, first: m.uses === 1, clean, fx: e.fx || '', more: to.kids.size > 0 });
    }
    this.o.onChar?.(r); if (r.idiom) this.o.onIdiom?.(r.idiom, r); else if (r.word) this.o.onWord?.(r.word, r); return r;
  }
  get mult() { return 1 + .1 * Math.min(10, Math.max(0, this.links - 1)); }        // 連續打出幾個詞的倍率
  _skill(d) { if (this.o.adapt === false) return; this.sk = clamp(this.sk + d); skill = this.sk; if (!skillT) { skillT = setTimeout(flush, 800); skillT.unref?.(); } }
  _break(reason) { const clean = this.settled, e = { reason, clean, path: this.node.path, target: clean ? '' : this._lead(this.node)?.zh || '', links: this.links, combo: this.combo }; if (!clean && reason === 'time') { this._skill(-.05); if (e.target) miss(e.target); } this._idle(); this.o.onBreak?.(e); }
  /** 每格呼叫一次，dt 是秒（用世界時間，停格和慢動作時就不會斷）。時間到先進入寬限（phase='grace'），寬限過了才斷。 */
  update(dt) { if (this.phase === 'idle') return this.phase; this.t -= dt; if (this.t <= 0 && this.phase === 'live') { this.phase = 'grace'; this.t += this.grace; } if (this.t <= 0) this._break('time'); return this.phase; }
  drop(reason = 'hit') { if (this.phase !== 'idle') this._break(reason); }
  state() { const e = this.node === this.root ? null : this._lead(this.node); return { phase: this.phase, path: show(this.node.path), rail: [...show(this.node.path)], target: e && { id: e.id, zh: e.zh, label: show(e.zh), en: e.en }, left: this.phase === 'idle' ? 0 : clamp(this.t / (this.phase === 'live' ? this.window : this.grace)), combo: this.combo, links: this.links, mult: this.mult, skill: this.sk, slipped: this.slipped }; }
}

/**
 * 招式樹。鍵：L 斬、H 劈、P 按住劈。連段的時間窗口由遊戲管，斷了就呼叫 drop()。
 * press('L') → {ok, move:'L1', seg:'勢' 這一擊蓋上的字, cells:['勢'] 四個字格現在的字, rewrite 前面的字換掉了, done:詞, idiom, first 第一次打出（新招！）, dmg, level}
 * preview() → {L:{zh, label 沒打出過是□□□□（弱點字照樣露出：□□□斷）, chars:[{c,label,lit,color,hot}], lit 亮幾個字, move, known}, H:…, P:…}
 * enter('air'|'pdodge'|'parry'|'dash')：挑空成功、完美閃避、完美格擋、閃避中，換到那個狀態的按鍵。
 */
class TreeChain {
  constructor(o) {
    this.o = o; this.def = typeof o.tree === 'string' ? D.trees[o.tree] : o.tree; if (!this.def) throw Error('沒有這棵招式樹：' + o.tree); this.roots = {}; this.hot = new Set();
    for (const r in this.def.roots) this.roots[r] = { kids: {}, d: 0, lines: [], root: r, hold: !!this.def.roots[r].hold, end: null };
    for (const l of this.def.lines) { let n = this.roots[l.from]; n.lines.push(l); for (const k of l.keys) { n = n.kids[k] ||= { kids: {}, d: n.d + 1, lines: [], root: l.from, hold: n.hold, end: null }; n.lines.push(l); } n.end = l; }
    this.home = this.roots.stand || Object.values(this.roots)[0]; this.keys = [...new Set(this.def.lines.flatMap(l => [...l.keys]))]; this.reset();
  }
  reset() { this.node = this.home; this.cells = []; this.done = false; this.t = 0; }
  _cells(l, d) { return [...[...(l.pre || []), ...l.segs.slice(0, d)].join('')]; }
  _child(k) { const n = this.node, own = n.kids[k] || (k === 'P' && n !== this.home ? n.kids.H : null); return own ? [own, n] : n.hold && Object.keys(n.kids).length ? [null, n] : [this.home.kids[k] || null, this.home]; }
  /** 遊戲狀態改變：不算斷掉。enter('stand') 回到站立。 */
  enter(root) { const r = this.roots[root]; if (!r) throw Error('沒有這個狀態：' + root); this.node = r; this.cells = [...(this.def.roots[root].rail || []).join('')]; this.done = false; return this.preview(); }
  setHot(list) { this.hot = new Set(list); }                                       // 場上敵人頭上的弱點字：預覽裡同一個字會標 hot；還沒打出過的成語也會露出那個字
  preview() {
    const out = {}; for (const k of this.keys) {
      const [c, from] = this._child(k), l = c?.lines[0]; if (!l) { out[k] = null; continue; }
      const e = word(l.w), lit = l.partial ? 0 : this._cells(l, from.d).length, cs = [...l.w], known = cs.length < 4 || l.known === true || heard(l.w) > 0, m = mastery(l.w), chars = cs.map((x, i) => ({ c: x, label: known || this.hot.has(x) ? show(x) : '□', lit: i < lit, color: this.def.colors?.[x] || '', hot: this.hot.has(x) }));
      out[k] = { key: k, icon: this.def.icons?.[k] || k, id: e?.id || l.w, zh: l.w, label: chars.map(x => x.label).join(''), known, en: known ? e?.en || '' : '???', move: l.moves[c.d - 1], next: l.segs[c.d - 1] || l.w[c.d - 1], lit, left: l.keys.length - from.d, partial: !!l.partial, level: m.level, gold: m.gold, chars };
    } return out;
  }
  next() { return Object.values(this.preview()).filter(Boolean).map(p => ({ slot: p.key, char: p.next, good: true, ...p })); }
  press(k) {
    const [c, from] = this._child(k); if (!c) return { ok: false, ignored: true, key: k, cells: this.cells.slice() };
    if (from === this.home && this.node !== this.home) { if (!this.done && this.cells.length && this.node.d) this._broke('restart'); this.cells = []; }
    const l = c.lines[0], was = this.cells, cells = this._cells(l, c.d), seg = l.segs[c.d - 1]; for (const x of seg) usedChar(x); ses.hits++;
    const r = { ok: true, key: k, move: l.moves[c.d - 1], seg, label: show(seg), cells: cells.slice(), rewrite: was.some((x, i) => cells[i] !== x), line: l.w, partial: !!l.partial, done: null, idiom: false, first: false, dmg: 1, level: 0, fx: '' };
    this.cells = cells; this.node = c; this.done = !!c.end; this.t = this.o.window || 0;
    if (c.end) {
      const e = word(c.end.w); r.done = e; r.partial = !!c.end.partial; if (!r.partial) { const m = use(e.zh); Object.assign(r, { idiom: e.cat === 'idiom', first: m.uses === 1, dmg: m.dmg, level: m.level, up: m.up, gold: m.gold, fx: e.fx || '' }); }
      if (c.end.as) { const [root, path] = c.end.as; let n = this.roots[root]; for (const x of path) n = n.kids[x]; this.node = n; this.done = false; }
    }
    this.o.onChar?.(r); if (r.done && !r.partial) (r.idiom ? this.o.onIdiom : this.o.onWord)?.(r.done, r); return r;
  }
  hit(k) { return this.press(typeof k === 'object' ? k.slot : k ?? 'L'); }
  _broke(reason) { this.o.onBreak?.({ reason, clean: this.done, cells: this.cells.slice() }); }
  drop(reason = 'time') { if (this.cells.length) this._broke(reason); this.reset(); }
  update(dt) { if (this.t > 0 && (this.t -= dt) <= 0) this.drop('time'); }        // 有給 window（秒）才會自動斷
  /** 這個成語怎麼按：{from, keys:['L','L','H'], icons:'● ● ◆'} */
  keysOf(x) { const z = word(x)?.zh, l = this.def.lines.find(l => l.w === z && !l.partial); return l ? { from: l.from, keys: [...l.keys], icons: [...l.keys].map(k => this.def.icons?.[k] || k).join(' ') } : null; }
  words() { return [...new Set(this.def.lines.filter(l => !l.partial).map(l => l.w))].map(w => ({ ...word(w), mastery: mastery(w) })); }        // 喊令只挑 mastery.uses>0 的
  state() { return { root: this.node.root, depth: this.node.d, cells: this.cells.map(show), done: this.done }; }
}

// ───────── 喊話（情報字：永遠清楚）和台詞（沒學過是墨團） ─────────
const BOXES = { dir: 'dir', place: 'dir', foe: 'foe', name: 'name', player: 'name', basic: '', char: '', card: '' }, boxOf = c => BOXES[c] ?? 'act';
const tracked = e => e && !['basic', 'char', 'card', 'player', 'extra', 'name'].includes(e.cat);
/** Callout({rng, maxLv 句子最難到幾級, blur:true 生詞要不要模糊（故事規定情報字不模糊，所以預設關）}) */
export function Callout(o = {}) { return new Caller(o); }
class Caller {
  constructor(o) { this.o = o; this.rng = o.rng || Math.random; this.last = new Map(); }
  /**
   * say({type:'spot', dir:'left', enemy:'archer', n:3})。也可以指定 id。其他欄位：dir2 weak item place word char act。
   * 回傳 {id, type, who, act 該做的反應, zh, show, en, showEn 要不要顯示英文小字, hint 幾秒後出按法提示, pinyin, zhuyin, tokens:[{zh,show,box:'dir'|'foe'|'act'|'name',level,known,gold,blur}], keys, speak()}
   * 沒有合適的句子是 null。
   */
  say(ev) {
    const v = this._vars(ev), need = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]), fit = p => need(p.zh).every(k => v.zh[k] !== undefined) && need(p.en).every(k => v.en[k] !== undefined) && !(p.id === 'weak_fire' && D.slots.enemy[ev.enemy]?.noFear) && (!ev.act || p.act === ev.act);
    const n = learned(), tier = n < 10 ? 0 : n < 40 ? 1 : 2; let l = D.phrases.filter(p => ev.id ? p.id === ev.id : p.type === ev.type && (p.tier === undefined || p.tier === tier)).filter(fit); if (!l.length) return null;
    const top = this.o.maxLv || (n < 5 ? 1 : n < 15 ? 2 : 3), score = p => new Set(need(p.zh)).size, most = Math.max(...l.map(score)); l = l.filter(p => score(p) === most); const low = Math.min(...l.map(x => x.lv)); l = l.filter(p => p.lv <= Math.max(top, low)); if (l.length > 1) l = l.filter(p => p.id !== this.last.get(p.type));
    const p = l[Math.floor(this.rng() * l.length)]; this.last.set(p.type, p.id); const put = (s, m) => s.replace(/\{(\w+)\}/g, (_, k) => m[k]), zh = put(p.zh, v.zh), en = cap(put(p.en, v.en));
    const toks = annotate(zh).map(t => { const e = t.entry, tr = !!tracked(e), m = tr ? mastery(e.zh) : null, lv = m?.level || 0; return { ...t, show: t.han ? tokText(t) : t.zh, id: e?.id, en: e?.en, pinyin: t.py.join(' '), zhuyin: t.zy.join(' '), track: tr, box: t.han ? boxOf(e?.cat) : '', level: lv, known: lv > 0, gold: lv === 3, blur: this.o.blur && tr && !lv ? 1 - m.seen / 3 : 0 }; });
    let keys = ev.word ? [word(ev.word).zh] : [...new Set(toks.filter(t => t.track).map(t => t.zh))]; if (!keys.length) keys = ['#' + p.id]; const showEn = keys.some(english), hints = keys.map(hintDelay), hint = hints.every(h => h === null) ? null : Math.max(...hints); keys.forEach(seen);
    return { id: p.id, type: p.type, who: p.who || '', act: p.act, lv: p.lv, zh, show: show(zh), simp: toSimp(zh), en, showEn, hint, ...reading(zh), tokens: toks, keys, ev, speak: () => speak(zh) };
  }
  _vars(ev) {
    const S = D.slots, z = { name: player.zh, flag: player.flag, cry: player.cry, heard: player.heard }, e = { nameEn: player.roman, flag: player.flag, cryEn: player.cryEn || player.cry }, w = id => word(id)?.zh, dir = S.dir[ev.dir], d2 = S.dir[ev.dir2], foe = S.enemy[ev.enemy], wk = S.weak[ev.weak], it = S.item[ev.item], pl = S.place[ev.place], n = ev.n | 0;
    if (dir) { z.dir = w(ev.dir); Object.assign(e, { at: dir.at, from: dir.from, to: dir.to, the: dir.the, Cry: dir.cry, dirCry: dir.cry?.toLowerCase() }); } if (d2) { z.dir2 = w(ev.dir2); e.Cry2 = d2.cry; }
    if (foe) { z.enemy = w(ev.enemy); e.enemy = foe.many; e.Enemy = cap(foe.many); if (n > 0) { z.n = num(n, true); z.mw = foe.mw; e.N = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] || String(n); e.foe = n === 1 ? foe.one : foe.many; } }
    if (wk) { z.weak = w(ev.weak); e.his = e.hisThe = wk.his; } if (it) { z.item = w(ev.item); z.v = it.v; e.V = it.V; e.a = it.a; } if (pl) { z.place = w(ev.place); e.by = pl.by; e.the_place = pl.the; e.The_place = cap(pl.the); }
    if (ev.word && word(ev.word)) { z.word = word(ev.word).zh; e.Word = brief(word(ev.word).en).replace(/^to /, ''); }
    const r = ev.char && recipe(ev.char); if (r?.parts.length === 2) { const g = c => brief(D.chars[c][2]), [a, b] = r.parts; Object.assign(z, { fused: r.char }, a === b ? { twin: a } : { part: a, part2: b }); Object.assign(e, { fused: g(r.char) }, a === b ? { twin: g(a) } : { part: g(a), part2: g(b) }); }
    return { zh: z, en: e };
  }
  /** 玩家做對了沒有。fast＝按法提示出現以前就做對（秒懂）。回傳升級的詞。 */
  react(line, ok, { fast = false } = {}) { const up = []; for (const k of line?.keys || []) if (ok) { if (use(k, { fast }).up) up.push(k); } else miss(k); return up; }
  render(line, el, o) { return render(line, el, o); }
}
/**
 * 開場、營地的台詞：沒學過的詞是墨團，學過的清楚，第一次變清楚的 fresh:true（發金光）。
 * dialog('{name}，跟上！',{en:'{name}, keep up!', ink:['跟上']})。ink 指定哪些詞可以變墨團，不給就是所有要學的詞；ink:false 全部清楚。count:false 不算看過（重看用）。
 */
export function dialog(text, { en = '', ink, count = true } = {}) {
  const zh = fill(text), shown = new Set(store().zh?.shown), fresh = [], list = ink && ink.map(x => word(x)?.zh || x);
  const tokens = annotate(zh).map(t => { const e = t.entry, tr = !!(t.han && ink !== false && e?.cat !== 'player' && (list ? list.includes(t.zh) : tracked(e))), lv = t.han ? mastery(t.zh).level : 0, isNew = tr && lv > 0 && !shown.has(t.zh); if (isNew) { fresh.push(t.zh); shown.add(t.zh); } return { ...t, show: t.han ? tokText(t) : t.zh, en: e?.en, box: '', track: tr, level: lv, known: lv > 0, gold: tr && lv === 3, ink: tr && lv === 0 && !conf.nozh, fresh: isNew, blur: 0 }; });
  const keys = [...new Set(tokens.filter(t => t.track).map(t => t.zh))]; if (fresh.length) change(o => (o.zh ||= {}).shown = [...shown]); if (count) keys.forEach(seen);
  return { zh, show: conf.nozh ? fill(en, true) : tokens.map(t => t.ink ? '●'.repeat([...t.zh].length) : t.show).join(''), en: fill(en, true), showEn: !!en, tokens, keys, fresh, ...reading(zh), speak: () => speak(zh) };
}
/** 把 say() 或 dialog() 的結果畫進一個元素，每個詞都能長按。樣式自己加：.zh-dir .zh-foe .zh-act .zh-name .zh-known .zh-gold .zh-ink .zh-en */
export function render(line, el, o = {}) { css(); el.classList.add('zh-line'); const only = conf.nozh && !line.type; el.innerHTML = only ? esc(line.en) : line.tokens.map(t => tokHTML(t, { reading: o.reading || 'none' })).join('') + (line.showEn && line.en && !conf.nozh ? `<small class="zh-en">${esc(line.en)}</small>` : ''); gloss(el); return el; }

// ───────── 合字（拼字順序，不是筆順） ─────────
const RECIPE = new Map(), LOOSE = new Map();       // 照順序、不照順序
const norm = p => D.alias[p] || p;
const flat = (l, deep = 0) => l.flatMap(p => { p = norm(p); const r = deep < 4 && D.recipes.find(x => x.char === p); return r && r.parts.every(q => q === r.parts[0]) ? flat(r.parts, deep + 1) : [p]; });      // 林→木木、炎→火火
function index(r) { const f = flat(r.parts), k = f.join(''), s = f.slice().sort().join(''); for (const [m, key] of [[RECIPE, k], [LOOSE, s]]) { if (!m.has(key)) m.set(key, []); m.get(key).push(r); } }
export function addRecipes(list) { for (const r of list) { D.recipes.push(r); index(r); } }
const allowed = only => r => (only == null || (typeof only === 'string' ? !!r.sets?.includes(only) : only.includes(r.char))) && !(r.rude && !conf.rude);
/** 查一個字的合字資料 {char, parts, shape 偏旁長相, lay 排列, whole 部件會相連、只能用整字, item, name, mean 意思, note 記法, text}。 */
export function recipe(c) { return D.recipes.find(r => r.char === c) || D.recipes.find(r => r.simp === c || r.item === c) || null; }
/** 反查部件：parts('柵') → ['木','冊']；拆不了是 null。 */
export const parts = c => recipe(c)?.parts.slice() || null;
const how = r => { const [a, b] = r.shape; return r.lay === 'pin' ? `上面一個${a}，下面兩個${a}` : r.char === '武' ? '止、戈' : ({ lr: '左', tb: '上' }[r.lay] || '外') + a + ({ lr: '右', tb: '下' }[r.lay] || '內') + b; };
function find(f, ok) {                                                              // 先比完整正序，再比反序
  const line = (RECIPE.get(f.join('')) || []).filter(r => r.char && (conf.rude || !r.rude)), a = line.find(ok); if (a) return { r: a, order: 'right' };
  if (line.length) return { real: line[0].char };                                   // 正序是別的字，只是這一關沒有：不能偷換成反過來的字
  const b = (LOOSE.get(f.slice().sort().join('')) || []).find(r => r.char && ok(r)); return b ? { r: b, order: 'swapped' } : {};
}
/**
 * compose(['木','口'],{only:'c'}) → {ok:true, kind:'build' 有用|'make' 道具|'odd' 怪東西, char:'杏', item, order:'right'|'swapped', parts 正確順序, how 怎麼拼, mean 意思, note 記法, text 英文說明, more}
 * 順序不同可能是不同的字（木口＝杏、口木＝呆）；反過來沒有別的字就算對，order 會是 'swapped'。
 * more：還能再加哪個部件（木木→{木:['森']}）。不是空的就顯示「完成」鈕和下一件，等玩家選；空的才自動收盤。
 * 成形後請顯示 char 這個標準字形，不要拿 shape 的偏旁硬拼。
 * 字典沒有：{ok:false, kind:'pair'} 是兩個字的詞（木馬），{ok:false, kind:'blob', item:'ink_blob', tip:'本關還沒有這個配方', real:有這個字但這關沒收, near:[差一個部件的字]}。
 * only：'b'、'c'（首版的字）、'b2'、'c2'（以後的字也算）或 [字…]，只在那一套裡找。have：手上有的部件（算 more 用）。peek:true 只看不記錄。
 */
export function compose(list, o = {}) {
  const src = (typeof list === 'string' ? [...list.replace(/[\s＋+,，]/g, '')] : [...(list || [])]).map(norm); if (src.length < 2) return { ok: false, kind: 'none', char: '', item: '', parts: src, near: [], more: nextParts(src, o) };
  const f = flat(src), ok = allowed(o.only), { r, order, real = '' } = find(f, ok), more = nextParts(src, o);
  if (r) {
    if (!o.peek) { use(r.char); ses.made.add(r.char); }
    return { ok: true, kind: r.kind, char: r.char, show: show(r.char), simp: r.simp, pinyin: r.pinyin, zhuyin: r.zhuyin, en: r.en, item: r.item, name: r.name ? word(r.name) : null, order, parts: r.parts.slice(), shape: r.shape.slice(), lay: r.lay, whole: !!r.whole, how: how(r), mean: r.mean || '', way: D.ways[r.way], note: r.note, text: r.text, lv: r.lv, uses: heard(r.char), more };
  }
  const s = f.slice().sort().join(''), p = o.only || real ? null : (LOOSE.get(s) || []).find(r => !r.char); if (p) return { ok: false, kind: 'pair', char: '', item: p.item, zh: p.zh, show: show(p.zh), simp: p.simp, pinyin: p.pinyin, zhuyin: p.zhuyin, text: p.text, parts: src, near: near(f, ok), more };
  let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; const j = D.junk[h % D.junk.length]; return { ok: false, kind: 'blob', char: '', item: 'ink_blob', tip: show('本關還沒有這個配方'), tipEn: 'No recipe for this here yet.', real, name: word('墨團'), zh: j.zh, show: show(j.zh), text: j.text, parts: src, near: near(f, ok), more };
}
function near(f, ok) {                                                              // 多一個、少一個、或換一個部件就對的字
  const out = []; for (const r of D.recipes) { if (!ok(r)) continue; const left = f.slice(), lack = flat(r.parts).filter(p => { const i = left.indexOf(p); if (i < 0) return true; left.splice(i, 1); return false; }); if (lack.length <= 1 && left.length <= 1) out.push({ char: r.char, add: lack, remove: left, cost: lack.length + left.length + r.lv * .1 }); } return out.sort((a, b) => a.cost - b.cost).slice(0, 3);
}
/** 已經選了這些部件，下一個可以選什麼（字盤亮暗用），照順序算：nextParts(['石'],{only:'c', have:[手上有的]}) → {包:['砲'], 石:['磊'], 山:['岩']}。 */
export function nextParts(chosen = [], o = {}) {
  const f = flat(chosen), ok = allowed(o.only), out = {}, add = (p, c) => { const l = out[p] ||= []; if (!l.includes(c)) l.push(c); };
  for (const r of D.recipes) if (ok(r)) {
    const left = flat(r.parts); if (!f.every(p => { const i = left.indexOf(p); if (i < 0) return false; left.splice(i, 1); return true; })) continue;
    for (const p of new Set(left)) if (!o.have || o.have.includes(p)) { if (left.length > 1) add(p, r.char); else { const g = find([...f, p], ok).r; if (g) add(p, g.char); } }
  } return out;
}

// ───────── 朗讀 ─────────
let voice = null;
const findVoice = () => { const l = globalThis.speechSynthesis?.getVoices() || [], g = v => v.lang.replace('_', '-').toLowerCase(); return voice = l.find(v => g(v) === 'zh-tw') || l.find(v => /hant-tw|^cmn-tw/.test(g(v))) || l.find(v => g(v) === 'zh-cn') || l.find(v => /^(zh|cmn)/.test(g(v)) && !/hk|yue/.test(g(v))) || null; };
/** 唸出來。手機要玩家先碰過畫面才會有聲音；沒有中文語音就回傳 false。 */
export function speak(text, { rate = .9 } = {}) { const s = globalThis.speechSynthesis; if (!s || conf.nozh || !findVoice()) return false; try { s.cancel(); const u = new SpeechSynthesisUtterance(String(text)); u.voice = voice; u.lang = voice.lang; u.rate = rate; s.speak(u); return true; } catch { return false; } }
function unlockSpeech() { const s = globalThis.speechSynthesis; if (!s) return; findVoice(); s.addEventListener?.('voiceschanged', findVoice); addEventListener('pointerup', () => { try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; s.speak(u); } catch { } }, { once: true, passive: true }); }

// ───────── 查字 ─────────
let box = null, open = null, slowEnd = -1e9, slowT = 0, bound = null;
function css() {
  if (!inPage || document.getElementById('zh-css')) return; const s = document.createElement('style'); s.id = 'zh-css';
  s.textContent = `.zh-w{display:inline;white-space:nowrap;transition:filter .4s}.zh-w ruby{ruby-align:center}.zh-w rt{font:500 .42em system-ui,sans-serif;text-align:center;user-select:none}.zh-rb{display:inline-flex;flex-direction:column;align-items:center;line-height:1.2;padding:0 .2em}.zh-nozh rt{display:none}.zh-en{display:block;font:500 .4em system-ui,sans-serif;opacity:.9}
.zh-ink i{display:inline-block;width:.86em;height:.8em;margin:0 .07em;vertical-align:-.06em;background:#15110e;border-radius:47% 53% 60% 40%/55% 42% 58% 45%;box-shadow:0 0 .12em .04em #15110ecc,.3em .22em 0 -.3em #15110e}.zh-ink i:nth-child(2n){border-radius:58% 42% 45% 55%/44% 60% 40% 56%;transform:rotate(17deg)}
.zh-gold{text-shadow:0 0 .06em #d9a520,0 0 .12em #d9a520}.zh-fresh{animation:zh-fresh 1.4s ease-out}@keyframes zh-fresh{0%{filter:blur(.28em);color:#ffd34d}30%{filter:none;color:#ffd34d;text-shadow:0 0 .5em #ffc400}100%{filter:none}}
.zh-card{position:fixed;z-index:99999;left:0;top:0;pointer-events:none;max-width:min(320px,86vw);box-sizing:border-box;padding:10px 14px;border-radius:10px;background:#17130ff2;color:#f6efe0;border:1px solid #d9b46a;box-shadow:0 6px 24px #0008;font:15px/1.4 system-ui,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;text-align:left}
.zh-card b{font:900 30px/1.2 ${FONT};letter-spacing:.06em}.zh-card i{font-style:normal;opacity:.65;margin-left:8px;font-size:17px}.zh-card p{margin:2px 0}.zh-card .r{color:#ffd98a}.zh-card .e{font-weight:700;font-size:17px}.zh-card .n{font-size:13px;opacity:.85}.zh-card .c{font-size:13px;opacity:.85;border-top:1px solid #ffffff26;margin-top:6px;padding-top:5px}.zh-card .c span{display:inline-block;margin-right:1em}`; document.head.append(s);
}
// 整句的字卡只列 6 個詞：先挑兩個字以上的，再補單字，照句子的順序
function pick(toks, n = 6) { const u = toks.filter((t, i) => toks.findIndex(x => x.zh === t.zh) === i), top = [...u].sort((a, b) => (b.zh.length > 1) - (a.zh.length > 1) || !!tracked(b.entry) - !!tracked(a.entry)).slice(0, n); return u.filter(t => top.includes(t)); }
// 詞裡這個字的意思。多音字照讀音拿（從天而降的「降」是 come down，不是 surrender）；不知道就空白，不亂教
const sense = (c, py, w) => { const t = D.chars[c]; return !t ? '' : D.sense?.[w + '#' + c] ?? D.sense?.[c + '|' + py] ?? (!py || t[0].split('/')[0] === py ? brief(t[2]) : t[2].split(`(${py}) `)[1]?.split(';')[0] || ''); };
const PEOPLE = new Set(['關羽', '張飛', '劉備', '曹操', '鄧茂', '程遠志', '波才', '簡雍', '呂布', '張角', '張寶', '孫權', '孫堅', '董卓', '華雄', '周亞夫', '田單', '孫子', '秦論']);      // 單姓的人名：第一個字是姓，不照字面解釋
export function cardHTML(text, py) {
  let e = py && charEntry(text, py) || word(text); const toks = e ? null : annotate(text).filter(t => t.han && t.entry); if (toks?.length === 1) e = toks[0].entry; if (!e && !toks?.length) return '';
  if (e) {
    const r = e.cat === 'char' ? recipe(e.zh) : null, cs = [...e.zh], sp = spoken(e), other = conf.script === 'simp' ? e.zh : e.simp, me = e.cat === 'player';
    return `<div><b>${esc(show(e.zh))}</b>${other !== show(e.zh) ? `<i>${esc(other)}</i>` : ''}</div><p class="r">${esc(e.pinyin)}　${esc(e.zhuyin)}</p>${sp ? `<p class="n">say it: ${esc(sp.pinyin)}</p>` : ''}<p class="e">${esc(me ? `${e.roman} (${e.en})` : e.en)}</p>` + (e.lit ? `<p class="n">word by word: ${esc(e.lit)}</p>` : '') + (r?.mean ? `<p>${esc(show(r.mean))}</p>` : '') + (r ? `<p class="n">怎麼拼：${esc(show(how(r)))}　${esc(r.parts.map(show).join('＋'))}</p>` : '') + (me && e.whyEn ? `<p class="n">${esc(e.whyEn)}</p>` : '') + (e.note ? `<p class="n">${r ? '記法：' : ''}${esc(show(e.note))}</p>` : '')
      + (cs.length > 1 && cs.length < 5 && !me ? `<div class="c">${cs.map((c, i) => `<span>${esc(show(c))} ${esc(e.cat === 'name' && PEOPLE.has(e.zh) && !i ? 'family name' : e.cat === 'name' && cs.length > 2 && !PEOPLE.has(e.zh) ? '' : sense(c, e.pinyin.split(' ')[i], e.zh))}</span>`).join('')}</div>` : '');
  }
  const en = D.cards.find(c => c.text === text)?.textEn || D.tips.find(x => x.zh === text)?.en || D.phrases.find(x => x.zh === text)?.en; return (en ? `<p class="e">${esc(en)}</p>` : '') + pick(toks).map(t => `<p><span class="r">${esc(show(t.zh))}</span> ${esc(t.py.join(' '))}　${esc(t.zy.join(' '))}　${esc(brief(t.entry.en))}</p>`).join('');
}
/** 自己開字卡（3D 場景裡的字牌用）：openGloss('破綻',{x,y})，放開時 closeGloss()。 */
export function openGloss(x, at = {}) {
  const text = typeof x === 'object' ? x?.zh : String(x ?? '').trim(); if (!inPage || !D || conf.nozh || !text) return false; const html = cardHTML(text, at.el?.dataset?.zh === text ? at.el.dataset.py : ''); if (!html) return false;
  css(); closeGloss(); box ||= document.createElement('div'); box.className = 'zh-card'; box.innerHTML = html; document.body.append(box);
  const r = at.el?.getBoundingClientRect() || { left: at.x || 0, right: at.x || 0, top: at.y || 0, bottom: at.y || 0 }, w = box.offsetWidth, h = box.offsetHeight, W = innerWidth, H = innerHeight; let top = r.top - h - 14; if (top < 8) top = r.bottom + 14; if (top + h > H - 8) top = Math.max(8, H - h - 8);
  let left = (r.left + r.right) / 2 - w / 2; if (top < r.bottom && top + h > r.top) left = r.left > W / 2 ? r.left - w - 14 : r.right + 14; box.style.transform = `translate(${Math.round(clamp(left, 8, Math.max(8, W - w - 8)))}px,${Math.round(top)}px)`;       // 不蓋住手指
  const slow = !bound && secs() - slowEnd >= conf.slowCooldown; open = { text, word: word(text), t: secs(), slow };                                      // 有接 input.js 時，慢動作由它管
  if (slow) slowT = setTimeout(() => { if (open?.slow) { open.slow = false; slowEnd = secs(); emit('gloss', { type: 'slowEnd', slow: false, word: open.word, text }); } }, conf.slowMax * 1000);
  emit('gloss', { type: 'open', slow, max: conf.slowMax, word: open.word, text, el: at.el || null }); if (conf.speakOnGloss) speak(text); return true;
}
export function closeGloss() { if (!open) return; clearTimeout(slowT); const o = open; open = null; box?.remove(); if (o.slow) slowEnd = secs(); emit('gloss', { type: 'close', slow: false, word: o.word, text: o.text, held: secs() - o.t }); }
export const glossOpen = () => !!open;
/** 沒有用 input.js 的頁面，長按期間通知遊戲：onGloss(e => time.scale = e.slow ? .25 : 1)。一次最多慢 3 秒，冷卻 5 秒。 */
export const onGloss = fn => on('gloss', fn);
/**
 * 接上 input.js：長按有 data-zh 的字、按「字」鈕（或 H）再點任何字和鈕面，都會跳出字卡；慢動作和「不出招」由 input.js 管。
 * 長按的卡放開就關；「字」模式的卡留到下一次點畫面，最多 4 秒。點到 3D 物件時 input 的 lookup 事件 text 是 null，遊戲自己呼叫 openGloss(字,{x,y})。回傳解除函式。
 */
export function bindInput(input) {
  bound = input; let downAt = -1, later = 0, hold = null; const touch = () => { downAt = secs(); if (later) { clearTimeout(later); later = 0; closeGloss(); } };
  const preview = e => { const x = e.x + (input._ox || 0), y = e.y + (input._oy || 0); for (const b of input.btn?.values() || []) { const r = b.o.preview && !b.o.hidden && b.el.querySelector('.pv')?.getBoundingClientRect(); if (r && x > r.left - 6 && x < r.right + 6 && y > r.top - 6 && y < r.bottom + 6) return b.o.preview; } return ''; };      // 攻擊鈕上方那條預覽
  const offs = [input.on('lookup', e => {
    clearTimeout(later); later = 0; const key = e.el?._zhKey, text = (typeof key === 'function' ? key() : e.text) || preview(e);
    if (!text) { const had = open; queueMicrotask(() => { if (open !== had) return; closeGloss(); if (input.looking) input.endLookup(); }); return; }      // 點到空白：關掉舊字卡、離開「字」模式；遊戲自己剛開了新字卡就不動
    const ok = openGloss(text, { x: e.x, y: e.y, el: e.el }); if (input.looking) return;
    const up = q => { if (q && e.pid !== undefined && q.pointerId !== e.pid) return; hold = null; removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); closeGloss(); input.endLookup(); }; hold?.(); if (!ok) return input.endLookup(); hold = () => { hold = null; removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); }; addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  }), input.on('looking', v => { if (v || !open) return; if (secs() - downAt < .06) closeGloss(); else if (!later) later = setTimeout(() => { later = 0; closeGloss(); }, 4000); })];
  addEventListener('pointerdown', touch, true); addEventListener('keydown', touch, true);
  return () => { bound = null; hold?.(); clearTimeout(later); offs.forEach(f => typeof f === 'function' && f()); removeEventListener('pointerdown', touch, true); removeEventListener('keydown', touch, true); };
}
/**
 * 讓一個元素（字幕、選單、卡片，不要掛在動作鈕上）可以長按 350ms 出字卡，放開就關。不擋操作：不 preventDefault、不攔事件、字卡碰不到；手指移動超過 10px 就取消。
 * gloss(el) 用元素裡的 data-zh 或文字；gloss(el,'破綻')、gloss(el,()=>目前的字)。回傳解除函式。滑鼠停 0.5 秒也會出現（{hover:false} 關掉）。
 */
export function gloss(el, key, o = {}) {
  if (!inPage) return () => { }; el._zhOff?.(); css(); let t = 0, id = null, sx = 0, sy = 0, hov = 0; el._zhKey = key; if (el.dataset.zh === undefined || typeof key === 'string') el.dataset.zh = typeof key === 'string' ? key : key?.zh || '';
  const seek = tgt => { if (key) return { text: typeof key === 'function' ? key() : typeof key === 'object' ? key.zh : key, el }; const n = tgt?.closest?.('[data-zh]'); return n?.dataset.zh && el.contains(n) ? { text: n.dataset.zh, el: n } : { text: el.dataset.zh || el.textContent, el }; };
  const go = tgt => { t = 0; const f = seek(tgt); openGloss(f.text, { el: f.el }); };
  const end = e => { if (e && e.pointerId !== id) return; clearTimeout(t); t = 0; id = null; removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); closeGloss(); };
  const move = e => { if (e.pointerId === id && t && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) end(e); };
  const down = e => { if (bound || id !== null || e.button > 0) return; clearTimeout(hov); id = e.pointerId; sx = e.clientX; sy = e.clientY; t = setTimeout(go, o.hold || conf.hold, e.target); addEventListener('pointermove', move, { passive: true }); addEventListener('pointerup', end, { passive: true }); addEventListener('pointercancel', end, { passive: true }); };
  const over = e => { if (bound || e.pointerType !== 'mouse' || e.buttons || id !== null || o.hover === false) return; clearTimeout(hov); closeGloss(); hov = setTimeout(() => id === null && go(e.target), 500); }, out = e => { if (bound || e.pointerType !== 'mouse') return; clearTimeout(hov); if (id === null) closeGloss(); }, menu = e => e.preventDefault();
  const P = { passive: true }; el.addEventListener('pointerdown', down, P); el.addEventListener('pointerover', over, P); el.addEventListener('pointerleave', out, P); el.addEventListener('contextmenu', menu); Object.assign(el.style, { webkitTouchCallout: 'none', webkitUserSelect: 'none', userSelect: 'none' });
  return el._zhOff = () => { clearTimeout(hov); if (id !== null) end(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointerover', over); el.removeEventListener('pointerleave', out); el.removeEventListener('contextmenu', menu); el._zhOff = null; };
}
