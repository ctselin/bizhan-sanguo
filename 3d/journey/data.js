// 旅程的內容。章節照 design/story.md 的 8 章；主角的身世還沒定，這裡一個字都不寫。
// x、z＝地圖上的位置（路往 +x 走）；go＝哪一關；key＝存檔 best 用哪一格；rank＝評等的字（story.md 8.2）
export const CHAPTERS = [
  { n: 1, go: 'a-slash', key: 'a', x: 0, z: 1.6, zh: '涿郡麥田', en: 'Zhuo Commandery wheat fields', title: '他說他洗兔子', titleEn: '“He says he washes rabbits”', meet: ['guanyu', 'zhangfei', 'chengyuanzhi'], words: ['一刀兩斷', '勢如破竹', '橫掃千軍', '以牙還牙'], rank: ['勇', '猛', '霸', '神'], play: '砍殺', playEn: 'Slash' },
  { n: 2, go: 'b-survive', key: 'b', x: 8, z: 0.2, zh: '涿郡糧寨', en: 'The granary, at night', title: '今晚別睡', titleEn: 'No sleep tonight', meet: ['zhangfei', 'guanyu', 'dengmao'], words: ['東邊', '西邊', '背後', '盾兵'], rank: ['丙', '乙', '甲', '神'], play: '射擊', playEn: 'Shoot' },
  { n: 3, go: 'c-build', key: 'c', x: 16, z: 2, zh: '潁川營地', en: 'The camp at Yingchuan', title: '一道破柵欄', titleEn: 'One broken fence', meet: ['jianyong', 'bocai'], words: ['柵', '坑', '炎', '騎兵'], rank: ['丙', '乙', '甲', '神'], play: '建造', playEn: 'Build' },
  { n: 4, x: 24, z: 0.6, zh: '長社城', en: 'The walls of Changshe', hook: '城裡快沒有兵了。大家都在等風。', hookEn: 'The city is almost out of soldiers. Everyone is waiting for the wind.' },
  { n: 5, x: 32, z: 2.2, zh: '廣宗', en: 'Guangzong', hook: '你一刀砍下去，倒下的是一張紙。', hookEn: 'You cut him down. He was made of paper.' },
  { n: 6, x: 40, z: 0.3, zh: '安喜縣', en: 'Anxi County', hook: '有個大官被打了。是誰打的？', hookEn: 'Somebody beat up a government official. Who did it?' },
  { n: 7, x: 48, z: 1.8, zh: '虎牢關', en: 'Hulao Pass', hook: '三個人都打不贏他。下一個是你。', hookEn: 'Three heroes could not beat him. You are next.' },
  { n: 8, x: 56, z: 0.6, zh: '洛陽', en: 'Luoyang, on fire', hook: '全城的人往外跑，只有你往裡面走。', hookEn: 'The whole city is running away. You walk in.' },
];
// ───── 備用地圖和封面 ─────
// 平常用小模型地圖（map.js 的 JourneyMap，位置是上面每章的 x、z）。模型載入失敗才用這兩張平面圖；?map=pic 可以直接看。
// at：8 個地標的中心，單位是原圖像素（w、h 是原圖大小），抄自 設計圖/旅程/說明.md。foot：主角站在地標下面多少；flag：旗子；pin：牌子
export const MAP = {
  land: { file: 'map-land.webp', w: 1536, h: 1024, at: [[176, 709], [244, 337], [537, 638], [628, 307], [890, 706], [969, 366], [1311, 679], [1337, 296]], foot: [0, 112], flag: [112, 66], pin: 140 },
  tall: { file: 'map-tall.webp', w: 1024, h: 1536, at: [[262, 1230], [755, 1143], [292, 927], [760, 854], [280, 638], [753, 547], [263, 328], [771, 264]], foot: [0, 112], flag: [112, 66], pin: 140 },
};
// 封面：走到的章用上色的，還沒走到的用黑白線稿（test/pics.py 從阿鐵的原圖做的）
export const cover = (n, lit) => `img/${lit ? 'cover' : 'line'}${n}.webp`;
export const OPEN = 3;                                                     // 現在玩得到第幾章
export const FACES = { guanyu: ['關羽', 'Guan Yu'], zhangfei: ['張飛', 'Zhang Fei'], chengyuanzhi: ['程遠志', 'Cheng Yuanzhi', 1], dengmao: ['鄧茂', 'Deng Mao', 1], jianyong: ['簡雍', 'Jian Yong'], bocai: ['波才', 'Bo Cai', 1] };      // 第三格 1＝敵將

// 八格。side：畫面左邊或右邊
export const SLOTS = [
  { id: 'helmet', zh: '頭', en: 'Head', side: 'l' }, { id: 'chest', zh: '身', en: 'Body', side: 'l' }, { id: 'shoulder', zh: '肩', en: 'Shoulder', side: 'l' }, { id: 'bracer', zh: '臂', en: 'Arms', side: 'l' },
  { id: 'cape', zh: '披風', en: 'Cape', side: 'r' }, { id: 'main', zh: '主武器', en: 'Weapon', side: 'r' }, { id: 'offhand', zh: '左手', en: 'Left hand', side: 'r' }, { id: 'item', zh: '道具', en: 'Item', side: 'r' },
];
// 有美漫模型的裝備。at＝第幾章真的拿得到、how＝怎麼拿（照三關現在的程式，不是 gear.json 寫的章）；act＝換上後做的動作
// fx＝在關卡裡「真的有作用」的效果，數字抄自關卡程式：a-slash/tune.js WEAPON、GEAR；b-survive/hero.js gearUp、foes.js；散射弩是跟連弩比每秒傷害（射擊組量的：3 公尺內 67 比 62，4～8 公尺 28 比 61；這裡留原始的比，換回連弩才不會差一點），gear.json 寫的 7 支不對，遊戲裡一次 3 支；c-build/player.js（this.iron 1.4 倍）。
//   gear.json 的 atk／def／spd 三關都沒有用到，所以不顯示。沒有 fx 的就是造型。關卡改了數字，這裡要跟著改
// 另外兩個美漫模型是同一件的另一個樣子（十發連弩、燒焦的木盾），沒有自己的編號，不能單獨收藏
export const GEAR = [
  { id: 'helm_iron', at: 3, how: '拿到「甲」', howEn: 'Get rank 甲', act: 'nod' },
  { id: 'helm_general', act: 'nod' }, { id: 'helm_ghost', act: 'ghost' },
  { id: 'chest_daqin', at: 1, act: 'thump' }, { id: 'chest_general', act: 'thump' },
  { id: 'shoulder_cheng', at: 1, how: '拿到「霸」', howEn: 'Get rank 霸', act: 'ram', fx: { parry: 15 } }, { id: 'shoulder_general', act: 'ram' },
  { id: 'bracer_leather', at: 3, how: '拿到「乙」', howEn: 'Get rank 乙', act: 'nod' }, { id: 'bracer_lishi', at: 2, how: '打贏', howEn: 'Win', act: 'kick', fx: { kick: 100, fly: 50, note: ['油罐兵踢不傷', 'Oil-jar bombers take no damage'] } }, { id: 'bracer_wolf', act: 'claw' },
  { id: 'cape_daqin', at: 1, act: 'spin' }, { id: 'cape_ink', at: 3, how: '拿到「神」', howEn: 'Get rank 神', act: 'spin' }, { id: 'cape_red', act: 'spin' }, { id: 'cape_general', act: 'spin' },
  { id: 'main_daqin', at: 1, act: 'slash' }, { id: 'main_han', at: 1, how: '打贏', howEn: 'Win', act: 'slash', fx: { atk: -15, spd: 20, fourth: 20 } }, { id: 'main_axe', at: 3, how: '找到寶箱', howEn: 'Find the treasure chest', act: 'heavy', fx: { chop: 40 } }, { id: 'main_hammer', act: 'heavy', fx: { atk: 30, spd: -22, push: 40, smash: 1 } }, { id: 'main_twin', act: 'twin', fx: { atk: -38, spd: 40, hits: 45 } },
  { id: 'off_repeater', at: 2, how: '打贏', howEn: 'Win', act: 'shoot' }, { id: 'off_firebow', at: 2, how: '打贏', howEn: 'Win', act: 'bow', fx: { bow: 1 } }, { id: 'off_woodshield', at: 3, how: '打贏', howEn: 'Win', act: 'block', fx: { guard: -30 } }, { id: 'off_scatter', act: 'shoot', fx: { bolts: 3, near: (67 / 62 - 1) * 100, far: (28 / 61 - 1) * 100 } }, { id: 'off_daqin', act: 'block', fx: { guard: -30 } },
  { id: 'item_oiljar', at: 2, how: '打贏', howEn: 'Win', act: 'throw', fx: { jar: 1 } },
];
// 沒有 at／how 的是第二批：怎麼拿寫在 need.js（看存檔算）。雙刀、鐵瓜錘、大圓盾的數字是砍殺組給的（12-24，跟大秦短劍比）：速度只算「斬」，所以標「斬的速度」：「劈」環首刀、雙刀沒有變快，瓜錘只慢 12%。雙刀每一刀多補一下，力道是那一刀的 45%；雙手都拿刀，盾會背起來，等於沒有盾。四把打完一局的時間差不多，所以不寫哪一把比較強。木盾在砍殺關也算盾（core/char.js 看名字裡的 shield），擋一下的消耗一樣少三成（test/shield.mjs 進關量過）
// 黑虎全套：四件都穿上，主角會大吼一聲（tent.js 的 roar）
export const TIGER = ['helm_general', 'shoulder_general', 'chest_general', 'cape_general'], tigers = E => TIGER.filter(id => Object.values(E).includes(id)).length;
// 效果：[中文, 英文, 單位, 在第幾章有用, 長按查哪個詞]。百分比是「跟現在身上這件比，真的差多少」；less＝越少越好
export const FX = { atk: ['攻擊', 'Power', '%', 1], spd: ['斬的速度', 'Slash speed', '%', 1, '速度'], fourth: ['第四刀', '4th cut', '%', 1], hits: ['多砍一下', 'Extra hit', '=%', 1], push: ['擊退', 'Knockback', '%', 1], smash: ['破盾', 'Breaks shields', '', 1], guard: ['擋一下的消耗', 'Block cost', '%', 1, '消耗'], parry: ['完美格擋', 'Perfect-block time', '%', 1], kick: ['踢的傷害', 'Kick damage', '%', 2, '傷害'], fly: ['踢多遠', 'Kick distance', '%', 2, '距離'], bow: ['弓', 'Bow at start', '', 2], bolts: ['一次', 'bolts a shot', '支', 2], near: ['近的傷害', 'Damage within 3 m', '%', 2, '傷害'], far: ['遠的傷害', 'Damage at 4–8 m', '%', 2, '傷害'], jar: ['火油罐', 'Oil jars', '+', 2], chop: ['砍樹', 'Chop speed', '%', 3] }, LESS = ['guard'];
export const NO_SHIELD = ['用雙刀時盾沒用', 'No shield with twin blades'];
/** 「真的假的？」1～3 章的六個正式題號。猜對幾張只算這六個（need.js），存檔裡多出來的怪題號不算。test/review.mjs 會核對跟 facts.json 一樣 */
export const FACT_IDS = ['f1a', 'f1b', 'f2a', 'f2b', 'f3a', 'f3b'];
export const NAKED = { main: 'main_daqin' };                                // 這一格不能空著

// 字庫沒有的詞（台灣讀音，教育部辭典）
export const WORDS = [
  ['旅程', 'lǚ chéng', 'ㄌㄩˇ ㄔㄥˊ', 'journey'], ['出發', 'chū fā', 'ㄔㄨ ㄈㄚ', 'set off; go'], ['涿郡', 'zhuó jùn', 'ㄓㄨㄛˊ ㄐㄩㄣˋ', 'Zhuo Commandery, near today’s Beijing'], ['麥田', 'mài tián', 'ㄇㄞˋ ㄊㄧㄢˊ', 'wheat field'], ['糧寨', 'liáng zhài', 'ㄌㄧㄤˊ ㄓㄞˋ', 'fort that stores grain'], ['潁川', 'yǐng chuān', 'ㄧㄥˇ ㄔㄨㄢ', 'Yingchuan, in today’s Henan'],
  ['長社城', 'cháng shè chéng', 'ㄔㄤˊ ㄕㄜˋ ㄔㄥˊ', 'the walled city of Changshe'], ['廣宗', 'guǎng zōng', 'ㄍㄨㄤˇ ㄗㄨㄥ', 'Guangzong, a Yellow Turban base'], ['安喜縣', 'ān xǐ xiàn', 'ㄢ ㄒㄧˇ ㄒㄧㄢˋ', 'Anxi County, a small place'], ['虎牢關', 'hǔ láo guān', 'ㄏㄨˇ ㄌㄠˊ ㄍㄨㄢ', 'Hulao Pass, “Tiger Cage Pass”'], ['洛陽', 'luò yáng', 'ㄌㄨㄛˋ ㄧㄤˊ', 'Luoyang, the capital'],
  ['主武器', 'zhǔ wǔ qì', 'ㄓㄨˇ ㄨˇ ㄑㄧˋ', 'main weapon'], ['左手', 'zuǒ shǒu', 'ㄗㄨㄛˇ ㄕㄡˇ', 'left hand'], ['道具', 'dào jù', 'ㄉㄠˋ ㄐㄩˋ', 'item; prop'], ['速度', 'sù dù', 'ㄙㄨˋ ㄉㄨˋ', 'speed'], ['消耗', 'xiāo hào', 'ㄒㄧㄠ ㄏㄠˋ', 'to use up; cost'], ['破盾', 'pò dùn', 'ㄆㄛˋ ㄉㄨㄣˋ', 'to break a shield'], ['砍樹', 'kǎn shù', 'ㄎㄢˇ ㄕㄨˋ', 'to chop trees'], ['過關', 'guò guān', 'ㄍㄨㄛˋ ㄍㄨㄢ', 'to clear a level'], ['旅', 'lǚ', 'ㄌㄩˇ', 'travel'], ['宗', 'zōng', 'ㄗㄨㄥ', 'ancestor; clan'], ['牢', 'láo', 'ㄌㄠˊ', 'cage; prison'],
].map(([zh, pinyin, zhuyin, en]) => ({ id: 'j_' + zh, zh, pinyin, zhuyin, en }));
