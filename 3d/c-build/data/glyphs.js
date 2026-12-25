// C 關造物表：字怎麼拼看 core/zh-data.json，這裡只管「要付什麼、敲幾下、多硬、佔幾格」。數字照 design/c-build.md 3.4、4.3
import * as zh from '../../core/zh.js';
export const MATS = ['木', '石', '水', '火'];
export const CAP = { 木: 99, 石: 30, 水: 12, 火: 6 };
export const KEYS = ['冊', '小', '大', '口', '土', '亢', '由', '反'];           // 字訣（學到就一直能用）
// 字盤位置固定：左邊 4×2 是訣、右邊 2×2 是料
export const TRAY = [['冊', '小', '大', '口', '木', '石'], ['土', '亢', '由', '反', '水', '火']];
export const TRAY_P = [['冊', '小', '大', '口'], ['土', '亢', '由', '反'], ['木', '石', '水', '火']];
export const G = {
  柵: { id: 'zha', cost: { 木: 2 }, taps: 1, hp: 100, w: 2, d: 1, h: 2.1, join: true, run: true, wood: true, big: 1.9 },
  尖: { id: 'jian', cost: { 木: 3 }, taps: 2, hp: 80, w: 2, d: 1, h: 0, join: true, run: true, wood: true, big: 1.2 },
  坑: { id: 'keng', cost: { 木: 2 }, taps: 3, hp: 1, w: 2, d: 2, h: 0, ground: true, big: .4 },
  油: { id: 'you', cost: { 水: 2 }, taps: 0, hp: 1, w: 3, d: 3, h: 0, ground: true, big: .3 },
  炎: { id: 'yan', cost: { 火: 1, 木: 1 }, taps: 1, hp: 40, w: 1, d: 1, h: 1.15, max: 6, big: 1.1 },
  磊: { id: 'lei', cost: { 石: 6 }, taps: 2, hp: 200, w: 2, d: 2, h: 1.9, max: 6, big: 1.9 },
  板: { id: 'ban', cost: { 木: 2 }, taps: 1, hp: 50, w: 1, d: 3, h: 0, ground: true, big: .3 },
  呆: { id: 'dai', cost: { 木: 2 }, taps: 1, hp: 120, w: 1, d: 1, h: 2, max: 2, wood: true, big: 2 },
  杏: { id: 'xing', cost: { 木: 2 }, taps: 1, hp: 60, w: 1, d: 1, h: 2.4, max: 2, big: 3 },
  沐: { cost: { 水: 2 }, instant: true },
  呂: { cost: {}, instant: true },
};
export const QUIP = { 呆: ['它比我還會站。', 'It stands better than I do.'], 呂: ['你把誰叫來了？！', 'WHO did you just call?!'], 呂2: ['他走了。', "He's gone."], 沐: ['洗頭要挑時間。', 'Pick a better time to wash your hair.'], 杏: ['先吃再打。', 'Eat first. Fight later.'], blob: ['這也在我的計畫裡。大概吧。', 'That was part of my plan. Probably.'] };
// 畫面上跳出來的喊聲。?nozh=1 時換成英文
const CRY = { '砰！': 'BAM!', '準！': 'NICE!', '坑！': 'PIT!', '黏！': 'STUCK!', '轟！': 'BOOM!', '假的！': 'FAKE!', '繞路！': 'DETOUR!', '嘿！': 'HEY!', '？': '?', '救命！': 'HELP!', '下雨啦！': 'RAIN!', '橋！': 'BRIDGE!', '聽懂了！': 'GOT IT!', '落馬！': 'DOWN!', '我不打了！': 'I QUIT!', '沒有牆！衝啊！': 'NO WALL! GO!', '衝！': 'CHARGE!', '癒': '+' };
// 波才的兩道軍令：英文直接用教學詞庫（core/zh-data.json 的 phrases），這裡不另外寫一份
export const ORDER = { gate: '衝門！', hero: '圍住他！' }; const phrase = t => zh.data().phrases.find(p => p.zh === t)?.en;
export const cry = t => zh.nozh() ? CRY[t] || phrase(t) || t : zh.show(t);
export const CRY_CHARS = () => { const L = [...Object.keys(CRY), ...Object.values(ORDER)]; return [...new Set([...(zh.nozh() ? L.map(cry) : L).join('')])].join(''); };
