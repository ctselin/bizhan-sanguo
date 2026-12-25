// 三關共用存檔。格式說明在 design/story.md 第 8 節。
export const KEY = 'bz3.save';
const RANK_MAX = 4;
const blank = () => ({
  v: 1,
  player: { en: '', name: '秦默', heard: '他洗兔子', flag: '默', cry: '我不退！', src: 'default' },
  gear: {
    owned: ['chest_daqin', 'cape_daqin', 'main_daqin'],
    equipped: { helmet: null, chest: 'chest_daqin', shoulder: null, bracer: null, greaves: null,
      cape: 'cape_daqin', main: 'main_daqin', offhand: null, offhand2: null, item: null },
  },
  // 這個世界認得他的東西（design/ai-magic.md 第 4 節）。只放檢查過的中文或代號，不放原話
  me: { from: '', move: '', weapon: '', camp: '', food: '', flagInk: '', motto: '', nick: '', bounty: 0,
    plans: {}, wild: [], letter: '', nemesis: '', rumor: 0, calls: { day: 0, text: 0, hear: 0 } },
  words: {}, best: { a: null, b: null, c: null },
  story: { chapter: 1, seen: [], trophies: [], heroes: [] },
  facts: {},      // 「真的假的？」小知識卡（journey/facts.json）：{ f1a: 1 } 1＝猜對、0＝猜錯，沒猜過的不放
  mode: { a: {}, b: { merit: 0 }, c: { keys: [], flags: [] } },
  // 中文系統的設定（core/zh.js 用）：繁簡、標音、接字難度 0～1、台詞裡已經亮過金光的詞
  zh: { script: 'trad', reading: 'pinyin', skill: .3, shown: [] },
});
const isObj = o => o && typeof o === 'object' && !Array.isArray(o);
// 補上缺的欄位、換掉型別壞掉的欄位，其他不動
const fill = (o, d) => {
  for (const k in d) {
    if (o[k] === undefined || (isObj(d[k]) && !isObj(o[k])) || (Array.isArray(d[k]) && !Array.isArray(o[k]))) o[k] = d[k];
    else if (isObj(d[k])) fill(o[k], d[k]);
  }
  return o;
};
// 每個詞、每關成績逐一檢查：缺的或不是有限數字的補預設值，其他進度照留。整格壞掉（例如 "柵": 1）就當成沒學過
const WORD = { seen: 0, use: 0, fast: 0, miss: 0, en: 2 }, num = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
// 每一槽只收自己種類的裝備編號。壞掉的、放錯格子的：兵器換回短劍，其他當成沒穿
const KIND = { helmet: 'helm', chest: 'chest', shoulder: 'shoulder', bracer: 'bracer', greaves: 'greaves', cape: 'cape', main: 'main', offhand: 'off', offhand2: 'off', item: 'item' };
const ID = new RegExp(`^(${[...new Set(Object.values(KIND))].join('|')})_[a-z0-9_]+$`);
export const fits = (slot, id) => typeof id === 'string' && Object.hasOwn(KIND, slot) && ID.exec(id)?.[1] === KIND[slot];
const clean = o => {
  { const g = o.gear, E = g.equipped; g.owned = [...new Set(g.owned.filter(id => typeof id === 'string' && ID.test(id)))]; for (const s of Object.keys(E)) if (!Object.hasOwn(KIND, s)) delete E[s]; else if (E[s] !== null && !fits(s, E[s])) E[s] = s === 'main' ? 'main_daqin' : null; }
  { const p = o.player, d = blank().player; for (const k of Object.keys(p)) if (typeof p[k] !== 'string') { if (k in d) p[k] = d[k]; else delete p[k]; } if (!p.name.trim()) { Object.assign(p, { name: d.name, flag: d.flag, src: d.src }); for (const k of ['pinyin', 'zhuyin', 'why', 'whyEn']) delete p[k]; } }      // 姓名欄壞掉：個別換回預設，裝備和進度照留
  for (const w of Object.keys(o.words)) {
    const x = isObj(o.words[w]) ? o.words[w] : (o.words[w] = {});
    for (const k in WORD) if (!num(x[k])) x[k] = WORD[k];
    if ('lost' in x && !num(x.lost)) delete x.lost;
  }
  for (const k of Object.keys(o.facts)) if (!/^f\d[a-z]$/.test(k) || (o.facts[k] !== 0 && o.facts[k] !== 1)) delete o.facts[k];
  for (const m of Object.keys(o.best)) {
    const b = o.best[m]; if (b === null) continue; if (!isObj(b)) { o.best[m] = null; continue; }
    for (const k of ['rank', 'score', 'clears']) if (!num(b[k])) b[k] = 0;
    if (!num(b.sec)) b.sec = null;
  }
  return o;
};
let mem = null; // 無痕模式存不進去時，至少這一次玩得下去

export function load() {
  if (mem) return mem;
  let raw = null;
  try {
    raw = localStorage.getItem(KEY); const o = JSON.parse(raw);
    if (isObj(o) && o.v === 1) return clean(fill(o, blank()));
  } catch {}
  // 有存檔卻看不懂（壞掉、或以後的新版本）：下一次存檔會蓋掉它，先留一份原樣的，之後還救得回來
  if (raw) try { if (localStorage.getItem(KEY + '.bak') === null) localStorage.setItem(KEY + '.bak', raw); } catch {}
  return blank();
}
// 每次都「先讀最新的 → 改 → 寫回」，兩個分頁才不會互相蓋掉
export function update(fn) {
  const o = load(); fn(o);
  try { localStorage.setItem(KEY, JSON.stringify(o)); mem = null; } catch { mem = o; }
  return o;
}
export const addGear = id => update(o => { if (!o.gear.owned.includes(id)) o.gear.owned.push(id); });
export const equip = (slot, id) => update(o => { if (id === null || (fits(slot, id) && o.gear.owned.includes(id))) o.gear.equipped[slot] = id; });
// ev：'seen' 看到　'use' 用對　'fast' 提示出現前就用對　'miss' 沒看懂
// miss 是連續沒看懂幾次（會歸零），lost 是累計（給「剋星字」用，不歸零）
export const word = (w, ev) => update(o => {
  const x = o.words[w] ||= { seen: 0, use: 0, fast: 0, miss: 0, en: 2 };
  if (ev === 'seen') { x.seen++; if (x.en > 0) x.en--; }
  if (ev === 'use' || ev === 'fast') { x.use++; x.miss = 0; }
  if (ev === 'fast') x.fast++;
  if (ev === 'miss') x.lost = (x.lost || 0) + 1;
  if (ev === 'miss' && ++x.miss >= 3) { x.miss = 0; x.en = 2; } // 連續三次沒看懂，英文小字再回來兩次
});
// 0 沒學過　1 生 ★　2 熟 ★★　3 精 ★★★。不存檔，用算的
export const level = x => !x ? 0 : x.use >= 15 || x.fast >= 3 ? 3 : x.use >= 5 || x.fast >= 1 ? 2 : x.use >= 1 || x.seen >= 3 ? 1 : 0;
export const finish = (m, rank, score, sec) => update(o => {
  const b = o.best[m] || { rank: 0, score: 0, sec: null, clears: 0 };
  o.best[m] = { rank: Math.max(b.rank, Math.min(RANK_MAX, rank)), score: Math.max(b.score, score),
    sec: b.sec === null ? sec : Math.min(b.sec, sec), clears: b.clears + 1 };
});
