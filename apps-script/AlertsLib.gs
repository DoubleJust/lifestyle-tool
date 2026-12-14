/**
 * 外交部旅遊警示（純函式，tests/alerts.test.mjs 用 node:vm 載入測試）。
 * 資料：政府資料開放平臺「國外旅遊警示分級表」（外交部領事事務局，政府資料開放授權）的 RSS
 *   https://www.boca.gov.tw/sp-trwa-rss-1.xml
 * 每筆標題的格式：「第○級：○色○○ - 國名或地區 - 英文」，有的多一段地區（「國名 - 地區 - 英文 - 英文地區」），
 * 有的地區沒寫國名（「與○○邊境」「○○省」）。
 */

const ALERT_LEVEL_TEXT_ = { 1: '第一級：灰色提醒', 2: '第二級：黃色注意', 3: '第三級：橙色避免前往', 4: '第四級：紅色儘速離境' };

/**
 * 外交部標題沒寫國名的特定地區 → 國名（2026-12-15 依 RSS 整理，只放能確定國家的；通用表，和個人清單無關）。
 * 外交部新增這類地區時，視需要補上。
 */
const ALERT_REGION_ALIAS_ = {
  '埃及': ['與利比亞及蘇丹邊境'],
  '菲律賓': ['民答那峨'],
  '印尼': ['巴布亞省'],
  '馬來西亞': ['沙巴'],
  '印度': ['西孟加拉州', '喀拉拉州'],
  '緬甸': ['克欽邦', '仰光省'],
  '柬埔寨': ['柏威夏省']
};

/** 外交部不發布警示的地方（不是國家）：顯示「外交部沒有這一項」而不是「找不到」 */
const ALERT_NONE_ = ['南極'];

function alertCdata_(s, tag) {
  const m = new RegExp('<' + tag + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + tag + '>').exec(s);
  return m ? m[1].trim() : '';
}

/** RFC 822 時間（GMT）→ 台北時間 yyyy-MM-dd；看不懂回 '' */
function alertTaipeiDate_(s) {
  const t = Date.parse(s);
  if (isNaN(t)) return '';
  return new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * RSS 全文 → [{ level, name, region, en, date, link }]
 * level：1～4；「未發布旅遊警示分級」的不收。name＝第一個中文段（國名或地區名），region＝其餘中文段。
 */
function alertParseRss_(xml) {
  const out = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(String(xml || ''))) !== null) {
    const it = m[1];
    const title = alertCdata_(it, 'title');
    const lv = /^第([一二三四])級/.exec(title);
    if (!lv) continue;
    const level = '一二三四'.indexOf(lv[1]) + 1;
    const parts = title.split(' - ').slice(1).map(function (p) { return p.trim(); }).filter(Boolean);
    const zh = parts.filter(function (p) { return /[一-鿿]/.test(p); });
    const en = parts.filter(function (p) { return !/[一-鿿]/.test(p); });
    if (!zh.length) continue;
    const link = alertCdata_(it, 'link');
    out.push({
      level: level,
      name: zh[0].slice(0, 120),
      region: zh.slice(1).join('・').slice(0, 120),
      en: en.join(' - ').slice(0, 120),
      date: alertTaipeiDate_(alertCdata_(it, 'pubDate')),
      link: /^https:\/\/www\.boca\.gov\.tw\//.test(link) ? link : ''
    });
  }
  return out;
}

/**
 * 試算表「國家」欄 → 要比對的國名：用「、，,/＋+＆&」分開，去掉括號內容，「祕」改「秘」（外交部寫法）。
 * 例：「甲國（某群島）」→ ['甲國']；「甲國、乙國」→ 2 個。
 */
function alertTokens_(country) {
  const seen = {};
  return String(country || '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .split(/[、，,/／＋+＆&]/)
    .map(function (s) { return s.trim().replace(/祕/g, '秘'); })
    .filter(function (s) { if (!s || seen[s]) return false; seen[s] = true; return true; });
}

/**
 * 一個國名 → { name, none, country: 全國警示|null, regions: [特定地區警示] }
 * 全國＝name 完全相同且沒有地區；特定地區＝name 相同但有地區、name 以國名開頭（「○○國某某府」），
 * 或符合 ALERT_REGION_ALIAS_。
 */
function alertForToken_(alerts, token) {
  if (ALERT_NONE_.indexOf(token) >= 0) return { name: token, none: true, country: null, regions: [] };
  let country = null;
  const regions = [];
  const alias = ALERT_REGION_ALIAS_[token] || [];
  (alerts || []).forEach(function (a) {
    if (a.name === token && !a.region) { if (!country) country = a; return; }
    const isRegion = (a.name === token && a.region) || (a.name !== token && a.name.indexOf(token) === 0) ||
      alias.some(function (w) { return a.name.indexOf(w) >= 0; });
    if (isRegion) regions.push(a);
  });
  regions.sort(function (x, y) { return y.level - x.level; });
  return { name: token, none: false, country: country, regions: regions.slice(0, 6) };
}

/** 一列的「國家」欄 → [alertForToken_ …]（最多 8 個國名） */
function alertsForCountry_(alerts, country) {
  return alertTokens_(country).slice(0, 8).map(function (t) { return alertForToken_(alerts, t); });
}

/** 清單裡所有國家的全國等級 { 國名: 等級 }（判斷有沒有變動用；查不到的不列） */
function alertLevelMap_(alerts, countries) {
  const map = {};
  (countries || []).forEach(function (c) {
    alertsForCountry_(alerts, c).forEach(function (r) { if (r.country) map[r.name] = r.country.level; });
  });
  return map;
}

/** 等級變動：[{ name, from, to }]。prev 是 null（第一次）時不算變動；新加入的國家也不算。 */
function alertDiff_(prev, next) {
  if (!prev) return [];
  return Object.keys(next).filter(function (k) { return prev[k] !== undefined && prev[k] !== next[k]; })
    .sort().map(function (k) { return { name: k, from: prev[k], to: next[k] }; });
}

/** 變動的 LINE 文字（合併成 1 則） */
function alertPushText_(changes) {
  const lines = changes.map(function (c) {
    return (c.to > c.from ? '⬆️ ' : '⬇️ ') + c.name + '：' + ALERT_LEVEL_TEXT_[c.from] + ' → ' + ALERT_LEVEL_TEXT_[c.to];
  });
  return '✈️ Bucket List 的旅遊警示有變動（外交部）\n' + lines.join('\n') +
    '\n詳情：https://www.boca.gov.tw/sp-trwa-list-1.html';
}
