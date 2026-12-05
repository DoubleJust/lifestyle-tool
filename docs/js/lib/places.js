// 店家頁的純邏輯：轉盤項目、關鍵字、地圖網址、轉盤角度。沒有 DOM，tests/ 直接 import。
//
// kind：
//   search — 一般類別，可加價位（例如「平價 牛肉麵」）
//   name   — 店名／連鎖（麥當勞、手搖飲店），不加價位
//   joke   — 搞笑格，不搜尋，顯示 msg 並請使用者再轉一次

// 食物轉盤（2026-12-05 擁有者指定的 30 格，順序照原清單）
export const FOOD = [
  { label: '便當', q: '便當', kind: 'search' },
  { label: '炒/燴飯', q: '炒飯', kind: 'search' },
  { label: '炒/乾麵', q: '乾麵', kind: 'search' },
  { label: '永和豆漿', q: '永和豆漿', kind: 'name' },
  { label: '咖哩飯', q: '咖哩飯', kind: 'search' },
  { label: '隨便', kind: 'joke', msg: '「隨便」最難吃了，再轉一次！' },
  { label: '睡著就不餓了', kind: 'joke', msg: '晚安 😴 真的餓了再轉一次。' },
  { label: '鹹酥雞/雞排', q: '雞排', kind: 'search' },
  { label: '滷味', q: '滷味', kind: 'search' },
  { label: '先吃甜點', q: '甜點', kind: 'search' },
  { label: '披薩', q: '披薩', kind: 'search' },
  { label: '便利商店', q: '便利商店', kind: 'name' },
  { label: '熱炒', q: '熱炒', kind: 'search' },
  { label: '火鍋', q: '火鍋', kind: 'search' },
  { label: '水餃', q: '水餃', kind: 'search' },
  { label: '燒烤', q: '燒烤', kind: 'search' },
  { label: '日本料理', q: '日本料理', kind: 'search' },
  { label: '鐵板燒', q: '鐵板燒', kind: 'search' },
  { label: '麥當勞', q: '麥當勞', kind: 'name' },
  { label: '吃土', kind: 'joke', msg: '月底了嗎？💸 再轉一次，價位記得選「平價」。' },
  { label: '牛肉麵', q: '牛肉麵', kind: 'search' },
  { label: '牛排', q: '牛排', kind: 'search' },
  { label: '義大利麵', q: '義大利麵', kind: 'search' },
  { label: '麵線', q: '麵線', kind: 'search' },
  { label: '肉羹', q: '肉羹', kind: 'search' },
  { label: '魯肉飯', q: '魯肉飯', kind: 'search' },
  { label: '臭豆腐', q: '臭豆腐', kind: 'search' },
  { label: '蚵仔煎', q: '蚵仔煎', kind: 'search' },
  { label: '水煎包', q: '水煎包', kind: 'search' },
  { label: '異國料理', q: '異國料理', kind: 'search' }
];

// 飲料轉盤：以網路溫度計 DailyView「手搖飲料」口碑聲量排行（2026/6/11～7/10，引自食尚玩家
// 〈手搖飲TOP10排行榜〉）為底，2026-12-05 擁有者調整：拿掉春水堂、茶之魔手、八曜和茶，
// 加一沐日、五桐號、鶴茶樓、一芳、COMEBUY、水巷茶弄、日出茶太；2026-12-06 加大茗、青山、有飲。
// 店名太短、地圖上容易搜到別的東西的，用全名搜尋（label 顯示在轉盤上，q 是搜尋字）。
export const DRINK_SOURCE = '以網路溫度計 DailyView 手搖飲口碑聲量排行（2026/6/11～7/10）為底，再依個人喜好增減';
export const DRINK = [
  '50嵐', '茶湯會', 'CoCo都可', '麻古茶坊', '得正', '迷客夏', '龜記', '先喝道', '清心福全',
  '一沐日', '五桐號', '鶴茶樓', '一芳', 'COMEBUY', '水巷茶弄', '日出茶太',
  ['大茗', '大茗本位製茶堂'], ['青山', '青山 PeakTea'], ['有飲', '有飲 Youin']
].map((x) => {
  const [label, q] = Array.isArray(x) ? x : [x, x];
  return { label, q, kind: 'name' };
});

export const WHEELS = { food: FOOD, drink: DRINK };

export const BUDGETS = [
  { id: 'any', label: '不限', word: '' },
  { id: 'cheap', label: '平價', word: '平價' },
  { id: 'mid', label: '中價位', word: '中價位' },
  { id: 'high', label: '高級', word: '高級' }
];
export const DEFAULT_BUDGET = 'any';
export const isBudget = (id) => BUDGETS.some((b) => b.id === id);

/** 搜尋關鍵字；搞笑格回傳空字串。只有 search 類會加價位。 */
export function buildQuery(item, budgetId = DEFAULT_BUDGET) {
  if (!item || item.kind === 'joke' || !item.q) return '';
  const word = item.kind === 'search' ? (BUDGETS.find((b) => b.id === budgetId)?.word || '') : '';
  return word ? `${word} ${item.q}` : item.q;
}

/** 三種地圖網址（Google Maps App、Apple 地圖、Google Maps 網頁版） */
export function mapUrls(query) {
  const q = encodeURIComponent(query);
  return {
    google: `comgooglemaps://?q=${q}`,
    apple: `maps://?q=${q}`,
    web: `https://www.google.com/maps/search/?api=1&query=${q}`
  };
}

/** 均勻抽一格；rand 是 [0,1) 的亂數 */
export function pickIndex(n, rand) {
  const i = Math.floor(rand * n);
  return Math.min(Math.max(i, 0), n - 1);
}

const mod360 = (d) => ((d % 360) + 360) % 360;

/**
 * 轉盤要轉到的角度（順時針、度數，只會越來越大）。
 * 第 i 格佔 [i*s, (i+1)*s)（從正上方順時針量），指針在正上方。
 * jitter 是格內偏移（-0.5～0.5 格寬），讓每次停的位置不一樣，但不會壓到邊界。
 */
export function spinTarget(current, index, n, turns = 5, jitter = 0) {
  const s = 360 / n;
  const center = index * s + s / 2 + Math.max(-0.4, Math.min(0.4, jitter)) * s;
  const delta = mod360(-center - current);
  return current + turns * 360 + delta;
}

/** 轉盤停在 rotation 度時，指針（正上方）指到第幾格 */
export function indexAtRotation(rotation, n) {
  const s = 360 / n;
  return Math.floor(mod360(-rotation) / s) % n;
}
