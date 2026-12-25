// 中文斷行：詞、人名、數字加單位不拆開（「很敬／重」「八百／多年」學中文的人會看成別的詞）；最後一行也不會只剩一個字。
// 用法：<b class="kp">${keep(句子)}</b>，.kp 是 word-break:keep-all，只有放了 <wbr> 的地方才換行。
import * as zh from '../core/zh.js';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 字庫沒有、瀏覽器的斷詞也不一定認得的名字和說法
const NAMES = '孫權 秦論 張飛 關羽 劉備 曹操 呂布 董卓 華雄 孫堅 簡雍 皇甫嵩 周亞夫 張寶 張角 田單 督郵 長社 洛陽 長安 黃巾軍 大秦人 海西人 青龍偃月刀 大嗓門 讀書人 有學問 對手下 老朋友 老故事 官印 符水 白土 甲子 手戟 胡餅 芝麻 京城 三國時代 說話 生氣 打氣 營外 打敗 閃開 動手 當官 高大 端正 火牛 火攻 魔術師 等風 有個 那一年 那一把 那一場 那場 丟出 見到 綁起 吐火 撒芝麻 跟人說話 那裡的人 中國人 漢朝人 打不贏 下一個 大官 往外跑 掛在 記在 擋在 猜對 在稱讚 酒變涼前'.split(' ');
const NUM = /第 ?[0-9]+ ?章|(?<=對) ?[0-9]+ ?張|[0-9０-９〇零一二兩三四五六七八九十百千萬多幾]+(?:年|歲|張|個|次|天|人|支|把|隻|種|里|章|關|位)/g, CLOSE = /[。，、！？：；」』）》…]/, OPEN = /[「『（《]/, TAIL = /[的了嗎呢吧過著地得們裡上]/, HEAD = /[很不沒超最別]/, HAN = /[\u3400-\u9fff]/;
const memo = new Map();
/** 切成一塊一塊，塊的中間不換行 */
export function pieces(text) {
  if (memo.has(text)) return memo.get(text); const n = text.length, cut = new Uint8Array(n + 1), glue = (a, b) => { for (let i = a + 1; i < b; i++) cut[i] = 0; };
  if (globalThis.Intl?.Segmenter) for (const s of new Intl.Segmenter('zh-Hant', { granularity: 'word' }).segment(text)) cut[s.index] = 1; else cut.fill(1);
  let i = 0; for (const t of zh.annotate(text)) { cut[i] ||= !globalThis.Intl?.Segmenter ? 1 : 0; glue(i, i + t.zh.length); i += t.zh.length; }
  for (const w of NAMES) for (let k = text.indexOf(w); k >= 0; k = text.indexOf(w, k + 1)) glue(k, k + w.length); for (const m of text.matchAll(NUM)) glue(m.index, m.index + m[0].length);
  for (let k = 1; k < n; k++) if (text[k] === ' ' || CLOSE.test(text[k]) || OPEN.test(text[k - 1]) || (TAIL.test(text[k]) && HAN.test(text[k - 1])) || HEAD.test(text[k - 1])) cut[k] = 0; else if (CLOSE.test(text[k - 1]) || OPEN.test(text[k])) cut[k] = 1;
  const L = []; let a = 0; for (let k = 1; k <= n; k++) if (k === n || cut[k]) { L.push(text.slice(a, k)); a = k; }
  // 單獨一個字的：後面有標點就跟前面一起（撒芝麻的餅，），沒有就跟後面一起（是劉備的）。一塊最多 7 個字
  const han = x => [...x].filter(c => HAN.test(c)).length, R = []; for (const x of L) { const p = R.at(-1); if (p && !CLOSE.test(p.at(-1)) && !OPEN.test(x[0]) && ((han(p) === 1 && p.length + x.length <= 7) || (han(x) === 1 && CLOSE.test(x.at(-1)) && p.length + x.length <= 8))) R[R.length - 1] += x; else R.push(x); }
  while (R.length > 1 && han(R.at(-1)) < 2) { const z = R.pop(); R[R.length - 1] += z; } memo.set(text, R); return R;
}
/** 可以直接放進 innerHTML 的字（會照設定換簡體） */
export const keep = text => { const s = zh.show(text); if (s.length !== text.length) return esc(s); let i = 0; return pieces(text).map(p => esc(s.slice(i, i += p.length)).replaceAll(' ', '\u00a0')).join('<wbr>'); };
