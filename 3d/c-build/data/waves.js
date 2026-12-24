// 夜戰：三個入口、種子換位置、波次、軍令。座標同 level1.js
export const GATES = {
  n: { zh: '北邊', place: '石橋', en: 'north', pe: 'Stone Bridge', x: 0, z: -28.3, dx: 0, dz: 1, box: [-3, -28, 3, -8], half: 1.4 },
  e: { zh: '東邊', place: '竹林', en: 'east', pe: 'Bamboo Grove', x: 28.3, z: 0, dx: -1, dz: 0, box: [8, -2, 28, 2], half: 1.1 },
  w: { zh: '西邊', place: '淺灘', en: 'west', pe: 'Shallows', x: -28.3, z: 2, dx: 1, dz: 0, box: [-28, -5, -8, 9], half: 3 },
};
// 種子 1～6：A（步兵、弓手）、B（騎兵）、C（波才）從哪個入口來
export const SEEDS = [['n', 'w', 'e'], ['w', 'e', 'n'], ['e', 'n', 'w'], ['n', 'e', 'w'], ['w', 'n', 'e'], ['e', 'w', 'n']];
export const DUSK = 20;                     // 黃昏幾秒（三句軍令在 0、6、12 秒）
// t＝黃昏開始後幾秒出兵；sq＝[入口, 兵種, 人數]
export const WAVES = [
  { t: 20, sq: [['A', 'foot', 15]] },
  { t: 45, sq: [['A', 'foot', 8], ['A', 'bow', 4], ['B', 'horse', 4]], tip: ['【弓手】來了！躲到【柵】欄後面，靠近再打！', 'Archers! Hide behind the fence and get close!'] },
  { t: 78, sq: [['A', 'foot', 8], ['A', 'bow', 4], ['B', 'horse', 3]], tip: ['人很多！把他們引到【坑】和【油】那邊！', 'So many! Lead them to the pits and oil!'] },
  { t: 175, boss: true, sq: [['C', 'boss', 1], ['C', 'foot', 4], ['C', 'horse', 2]] },
];
export const NEWS = { t: 155, lead: 20, zh: g => `不對！{dir:${g.zh}}{dir:${g.place}}有大旗，是{foe:波才}！`, en: g => `Wait! A big flag at the ${g.pe}, ${g.en}. It's Bo Cai!` };   // 第三波清完或 155 秒，20 秒後波才進場
export const DOT = 8, ARROW = 3, MAXFOE = 20;
export const UNIT = { foot: { zh: '步兵', flag: '步', en: 'foot soldiers' }, bow: { zh: '弓手', flag: '弓', en: 'archers' }, horse: { zh: '騎兵', flag: '騎', en: 'cavalry' }, boss: { zh: '波才', flag: '波', en: 'Bo Cai' } };
// 軍令：{dir:…} 藍框＝方位地名、{foe:…} 紅框＝兵種、{act:…} 金框＝該蓋的東西
export const ORDERS = [
  { t: 0, k: 'A', zh: g => `探子回報：{foe:步兵}從{dir:${g.zh}}{dir:${g.place}}過來。`, en: g => `Scouts: foot soldiers from the ${g.pe}, ${g.en}.` },
  { t: 6, k: 'B', zh: g => `{dir:${g.zh}}{dir:${g.place}}有{foe:騎兵}，快放{act:拒馬}！`, en: g => `Cavalry at the ${g.pe}, ${g.en}. Put down spikes!` },
  { t: 12, k: null, zh: (a, b, c) => `{dir:${c.zh}}暫時沒動靜，留點木料備用。`, en: (a, b, c) => `Nothing in the ${c.en} for now. Save some wood.` },
];
// 入口兩旁的火盆，紅點亮了才點著
export const TORCH = { n: [[-3.7, -26.4], [3.7, -26.4]], e: [[26.4, -2.7], [26.4, 2.7]], w: [[-26.4, -2.6], [-26.4, 6.4]] };
