// 機票頁（F2-A）的純邏輯：搜尋連結、日期檢查、Bucket List 月份解析與篩選。沒有 DOM，tests/ 直接 import。
//
// 連結格式（2026-12-14 用 Chrome 實測過）：
//   Skyscanner 單程  /transport/flights/tpe/nrt/270115/
//   Skyscanner 來回  /transport/flights/tpe/tyoa/270115/270122/   （tyoa＝東京任何機場）
//   Skyscanner 國家  /transport/flights/tpe/jp/270115/            （打開「探索日本」，有帶日期）
//   Skyscanner 多城市 /transport/d/tpe/2027-05-01/lhr/cdg/2027-05-20/tpe/（從 A 進、從 B 出）
//   Google Flights   ?q=Flights from TPE to NRT on 2027-01-15 oneway｜... through 2027-01-22
//     沒有官方文件；國家只會打開探索地圖（日期不會帶入）；多城市不支援 → 改成去程、回程兩個單程連結。

export const SKY_BASE = 'https://www.skyscanner.com.tw/transport';
export const GF_BASE = 'https://www.google.com/travel/flights';
export const GF_HOME = `${GF_BASE}?hl=zh-TW&curr=TWD`;   // Google 的搜尋格式失效時的退路

/** 一般搜尋的出發機場（2026-12-14 擁有者定案；也可以自己輸入三碼） */
export const ORIGINS = [
  { code: 'TPE', label: '桃園 TPE' },
  { code: 'TSA', label: '松山 TSA' },
  { code: 'KHH', label: '高雄 KHH' }
];
export const DEFAULT_ORIGIN = 'TPE';

/**
 * 一般搜尋的目的地按鈕（擁有者定案，不放香港）。
 * sky＝Skyscanner 路徑用的代碼（城市用「任何機場」代碼）；gf＝Google Flights 的 q 用的字。
 */
export const DESTS = [
  { id: 'TYO', label: '東京', sky: 'tyoa', gf: 'TYO' },
  { id: 'OSA', label: '大阪', sky: 'osaa', gf: 'OSA' },
  { id: 'SEL', label: '首爾', sky: 'sela', gf: 'SEL' },
  { id: 'PUS', label: '釜山', sky: 'pus', gf: 'PUS' },
  { id: 'OKA', label: '沖繩', sky: 'oka', gf: 'OKA' },
  { id: 'BKK', label: '曼谷', sky: 'bkkt', gf: 'BKK' },
  { id: 'SIN', label: '新加坡', sky: 'sin', gf: 'SIN' },
  { id: 'JP', label: '🇯🇵 日本', sky: 'jp', gf: 'Japan', country: true },
  { id: 'KR', label: '🇰🇷 韓國', sky: 'kr', gf: 'South Korea', country: true },
  { id: 'TH', label: '🇹🇭 泰國', sky: 'th', gf: 'Thailand', country: true },
  { id: 'VN', label: '🇻🇳 越南', sky: 'vn', gf: 'Vietnam', country: true }
];

/** 機場／城市三碼：去空白、轉大寫；不是 3 個英文字母就回 '' */
export function normIata(s) {
  const v = String(s ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(v) ? v : '';
}

/** 目的地：按鈕的 id，或自己輸入的三碼。找不到回 null */
export function destFor(id) {
  const d = DESTS.find((x) => x.id === id);
  if (d) return d;
  const code = normIata(id);
  return code ? { id: code, label: code, sky: code.toLowerCase(), gf: code } : null;
}

// ── 日期（yyyy-MM-dd 字串，用 UTC 計算避免時區問題） ──
export const isYmd = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 兩個日期差幾天（b − a） */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

const yymmdd = (ymd) => ymd.slice(2).replace(/-/g, '');

/** 檢查日期；沒問題回 ''，有問題回要顯示的中文 */
export function checkTrip({ depart, ret, round, today }) {
  if (!isYmd(depart)) return '請選出發日。';
  if (isYmd(today) && depart < today) return '出發日已經過了，請重選。';
  if (!round) return '';
  if (!isYmd(ret)) return '請選回程日。';
  if (ret < depart) return '回程日要在出發日當天或之後。';
  return '';
}

/**
 * Skyscanner 連結。
 * trip：{ from: 'TPE', to: {sky}, depart, ret?: 'yyyy-MM-dd'|null, back?: {sky} }
 * back＝回程的出發地（從別處回來，open-jaw），回程的目的地一律是 from。
 */
export function skyscannerUrl(trip) {
  const from = trip.from.toLowerCase();
  if (trip.back && trip.ret) {
    return `${SKY_BASE}/d/${from}/${trip.depart}/${trip.to.sky}/${trip.back.sky}/${trip.ret}/${from}/`;
  }
  const dates = [trip.depart, trip.ret].filter(Boolean).map(yymmdd).join('/');
  return `${SKY_BASE}/flights/${from}/${trip.to.sky}/${dates}/`;
}

/** Google Flights 單一連結（單程或來回）。from／to 是 q 裡用的字 */
export function googleUrl({ from, to, depart, ret }) {
  const q = ret
    ? `Flights from ${from} to ${to} on ${depart} through ${ret}`
    : `Flights from ${from} to ${to} on ${depart} oneway`;
  return `${GF_BASE}?q=${encodeURIComponent(q)}&hl=zh-TW&curr=TWD`;
}

/**
 * 依行程產生所有按鈕的連結：
 *   { sky, google: [{ label, url }] }
 * 一般行程 Google 只有一個連結；從別處回來（back）時拆成去程、回程兩個單程。
 */
export function tripLinks(trip) {
  const sky = skyscannerUrl(trip);
  if (trip.back && trip.ret) {
    return {
      sky,
      google: [
        { label: '去程', url: googleUrl({ from: trip.from, to: trip.to.gf, depart: trip.depart }) },
        { label: '回程', url: googleUrl({ from: trip.back.gf, to: trip.from, depart: trip.ret }) }
      ]
    };
  }
  return { sky, google: [{ label: '', url: googleUrl({ from: trip.from, to: trip.to.gf, depart: trip.depart, ret: trip.ret || null }) }] };
}

/** 一行摘要，例如「TPE → OSA（大阪）1/15 單程」 */
export function tripSummary(trip) {
  const md = (ymd) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
  const label = String(trip.to.label || '').replace(/^\p{Regional_Indicator}{2}\s*/u, '');   // 去掉國旗
  const name = label && label !== trip.to.id ? `${trip.to.id}（${label}）` : trip.to.id;
  if (trip.back && trip.ret) return `${trip.from} → ${trip.to.id} ${md(trip.depart)}；${trip.back.id} → ${trip.from} ${md(trip.ret)}`;
  if (trip.ret) return `${trip.from} ⇄ ${name} ${md(trip.depart)}–${md(trip.ret)} 來回`;
  return `${trip.from} → ${name} ${md(trip.depart)} 單程`;
}

// ── Bucket List ──

/**
 * 月份文字 → 1～12 的陣列（排序、去重複）。
 * 接受「3-5,12」「12-2」（跨年）「3、4、5」「3~5」「3–5 月」「全年」。看不懂的部分略過。
 */
export function parseMonths(s) {
  const text = String(s ?? '').replace(/月/g, '').trim();
  if (!text) return [];
  if (/全年/.test(text)) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const set = new Set();
  for (const part of text.split(/[,，、/\s]+/)) {
    if (!part) continue;
    const m = /^(\d{1,2})(?:\s*[-–—~～〜至到]\s*(\d{1,2}))?$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    if (a < 1 || a > 12 || b < 1 || b > 12) continue;
    for (let x = a, n = 0; n < 12; x = x % 12 + 1, n++) {
      set.add(x);
      if (x === b) break;
    }
  }
  return [...set].sort((x, y) => x - y);
}

/** [3,4,5,12] → '3–5、12'；[1,2,12] → '12–2'；12 個月 → '全年' */
export function formatMonths(months) {
  const set = new Set(months);
  if (!set.size) return '';
  if (set.size === 12) return '全年';
  const runs = [];
  for (let m = 1; m <= 12; m++) {
    const prev = m === 1 ? 12 : m - 1;
    if (!set.has(m) || set.has(prev)) continue;   // 只從一段的開頭算起
    let end = m;
    while (set.has(end % 12 + 1) && end % 12 + 1 !== m) end = end % 12 + 1;
    runs.push(end === m ? `${m}` : `${m}–${end}`);
  }
  return runs.join('、');
}

/** 建議天數文字的第一個數字（「60-65」→ 60）；沒有就 0 */
export function parseDays(s) {
  const m = /\d+/.exec(String(s ?? ''));
  return m ? Number(m[0]) : 0;
}

/** 後端 bucket.list 的 rows → 前端用的項目（月份已解析，三碼已檢查） */
export function normalizeBucket(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((r, i) => {
    const order = Number.parseFloat(r.order);
    const best = parseMonths(r.best);
    const ok = parseMonths(r.ok).filter((m) => !best.includes(m));
    return {
      key: `${i}:${r.place}`,
      order: Number.isFinite(order) ? order : 1e6 + i,
      continent: String(r.continent || '其他').trim() || '其他',
      place: String(r.place || '').trim(),
      country: String(r.country || '').trim(),
      purpose: String(r.purpose || '').trim(),
      best, ok,
      note: String(r.note || '').trim(),
      days: String(r.days || '').trim().replace(/-/g, '–'),
      daysNum: parseDays(r.days),
      arrive: normIata(r.arrive),
      ret: normIata(r.ret),
      via: String(r.via || '').trim(),
      alerts: normalizeAlerts(r.alerts)
    };
  }).filter((x) => x.place);
}

/**
 * 某個月適合的地點，依洲分組。
 * 洲的順序＝組內最小的「排序」；組內先「最適合」再「可以接受」，各自依「排序」。
 * 回傳 { groups: [{ continent, items: [{...item, fit: 'best'|'ok'}] }], best, ok }
 */
export function forMonth(items, month) {
  const picked = [];
  for (const it of items) {
    if (it.best.includes(month)) picked.push({ ...it, fit: 'best' });
    else if (it.ok.includes(month)) picked.push({ ...it, fit: 'ok' });
  }
  const byCont = new Map();
  for (const it of picked) {
    if (!byCont.has(it.continent)) byCont.set(it.continent, []);
    byCont.get(it.continent).push(it);
  }
  const rank = (it) => (it.fit === 'best' ? 0 : 1);
  const groups = [...byCont.entries()].map(([continent, list]) => ({
    continent,
    min: Math.min(...list.map((x) => x.order)),
    items: list.sort((a, b) => rank(a) - rank(b) || a.order - b.order)
  })).sort((a, b) => a.min - b.min).map(({ continent, items: list }) => ({ continent, items: list }));
  return {
    groups,
    best: picked.filter((x) => x.fit === 'best').length,
    ok: picked.filter((x) => x.fit === 'ok').length
  };
}

/** 依洲分組（洲的順序＝組內最小的「排序」，組內依排序）。forMonth 和總覽共用 */
function groupByContinent(list) {
  const byCont = new Map();
  for (const it of list) {
    if (!byCont.has(it.continent)) byCont.set(it.continent, []);
    byCont.get(it.continent).push(it);
  }
  return [...byCont.entries()]
    .map(([continent, xs]) => ({ continent, min: Math.min(...xs.map((x) => x.order)), items: xs.sort((a, b) => a.order - b.order) }))
    .sort((a, b) => a.min - b.min)
    .map(({ continent, items }) => ({ continent, items }));
}

/** 總覽：全部地點依洲分組（不看月份）。回傳 { groups, total } */
export function overview(items) {
  return { groups: groupByContinent([...items]), total: items.length };
}

/**
 * 從總覽點地點時要預填哪個月：從這個月起往後找第一個「最適合」的月份，
 * 沒有最適合就找「可以接受」，都沒有就用這個月。
 */
export function nextGoodMonth(item, today) {
  const cur = Number(today.slice(5, 7));
  for (const list of [item.best, item.ok]) {
    for (let k = 0; k < 12; k++) {
      const m = (cur - 1 + k) % 12 + 1;
      if (list.includes(m)) return m;
    }
  }
  return cur;
}

/**
 * 選了月份和地點後預先填的日期：出發日＝那個月的 1 號（已經到這個月就用明天；過了就明年），
 * 回程日＝出發日＋建議天數－1（沒有天數就 +6）。
 */
export function defaultDates(month, daysNum, today) {
  const y = Number(today.slice(0, 4));
  const cur = Number(today.slice(5, 7));
  let depart;
  if (month === cur) depart = addDays(today, 1);
  else depart = `${month < cur ? y + 1 : y}-${String(month).padStart(2, '0')}-01`;
  const len = daysNum >= 2 ? daysNum : 7;
  return { depart, ret: addDays(depart, len - 1) };
}

/** 本機快取（localStorage lt.flights.bucket）：壞掉就回 null */
export function parseBucketCache(text) {
  try {
    const o = JSON.parse(text);
    if (!o || !Array.isArray(o.rows)) return null;
    return { rows: o.rows, fetchedAt: typeof o.fetchedAt === 'string' ? o.fetchedAt : '', alertsAt: Number(o.alertsAt) || 0 };
  } catch {
    return null;
  }
}

/** 「今天 09:12」「12/13 09:12」：快取資料的時間（台北時間 ISO 字串） */
export function fetchedLabel(iso, today) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso || '');
  if (!m) return '';
  if (m[1] === today) return `今天 ${m[2]}`;
  return `${Number(m[1].slice(5, 7))}/${Number(m[1].slice(8, 10))} ${m[2]}`;
}

// ── 外交部旅遊警示（後端 bucket.list 每列附的 alerts；資料每天 6 點由後端抓 RSS） ──

/** 標籤（樣板 A，2026-12-15 擁有者選）與視窗裡的完整寫法 */
export const ALERT_SHORT = { 1: '第一級 提醒', 2: '第二級 注意', 3: '第三級 避免前往', 4: '第四級 儘速離境' };
export const ALERT_FULL = { 1: '第一級：灰色提醒', 2: '第二級：黃色注意', 3: '第三級：橙色避免前往', 4: '第四級：紅色儘速離境' };
export const BOCA_LIST_URL = 'https://www.boca.gov.tw/sp-trwa-list-1.html';

function cleanAlert(a) {
  if (!a || typeof a !== 'object') return null;
  const level = Number(a.level);
  if (!Number.isInteger(level) || level < 1 || level > 4) return null;
  const link = String(a.link || '');
  return {
    level,
    name: String(a.name || '').slice(0, 120),
    region: String(a.region || '').slice(0, 120),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(a.date || '')) ? String(a.date) : '',
    link: link.startsWith('https://www.boca.gov.tw/') ? link : ''
  };
}

/** 後端的 alerts → 前端用（等級與網址都檢查過）。舊快取沒有 alerts 時回 [] */
export function normalizeAlerts(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 8).map((t) => ({
    name: String(t?.name || '').slice(0, 40),
    none: t?.none === true,
    country: cleanAlert(t?.country),
    regions: Array.isArray(t?.regions) ? t.regions.map(cleanAlert).filter(Boolean).slice(0, 6) : []
  })).filter((t) => t.name);
}

/**
 * 標籤：所有國家「全國等級」裡最高的（特定地區不算，擁有者定案）。
 * 沒有任何全國資料（例如只有「外交部沒有這一項」）回 null。
 */
export function alertBadge(alerts) {
  const levels = (alerts || []).map((t) => t.country?.level).filter(Boolean);
  if (!levels.length) return null;
  const level = Math.max(...levels);
  return { level, label: ALERT_SHORT[level] };
}

// ── 機票優惠（擁有者 2026-12-15 指定；網址去掉分享追蹤參數） ──
export const DEAL_SITES = [
  { id: 'fb', label: 'Facebook 社團', url: 'https://www.facebook.com/share/g/1GJ2fp1ZrZ/' },
  { id: 'ig', label: 'Instagram：cheapflightradar', url: 'https://www.instagram.com/cheapflightradar/' }
];
