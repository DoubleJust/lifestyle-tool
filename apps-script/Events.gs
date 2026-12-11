/** F3 台北／桃園活動：抓文化部資料、每日快取、手動查詢、週五推播 */

const EV_API_URL_ = 'https://cloud.culture.tw/frontsite/trans/SearchShowAction.do?method=doFindTypeJ&category=all';
const EV_CACHE_DAYS_ = 92;          // 快取今天起 92 天內的場次
const EV_WEEKLY_MAX_STALE_DAYS_ = 3; // 週五推播：文化部抓不到時，最多用 3 天前的快取
const EV_MAX_RANGE_DAYS_ = 31;      // 查詢區間最長 31 天
const EV_MAX_START_AHEAD_ = 60;     // 起日最晚 60 天後
const EV_APP_URL_ = 'https://doublejust.github.io/lifestyle-tool/#events';
const EV_PREFS_MAX_ = 2000;         // event_prefs 最多幾筆（移除＋收藏）

/** action events.search：{ start: 'yyyy-MM-dd', endExclusive: 'yyyy-MM-dd' } */
function eventsSearch_(params) {
  const start = evDateParam_(params.start, 'start');
  const endEx = evDateParam_(params.endExclusive, 'endExclusive');
  const today = ymd_(new Date());
  if (start < today || start > addDays_(today, EV_MAX_START_AHEAD_)) throw inputError_('start');
  if (endEx <= start || endEx > addDays_(start, EV_MAX_RANGE_DAYS_)) throw inputError_('endExclusive');

  evPrefetch_();
  const data = evAllRows_({ allowStale: true });
  const prefs = evReadPrefs_();
  const hidden = evPrefMap_(prefs, 'hidden');
  const r = evSearch_(evExcludeUids_(data.rows, hidden), start, endEx, 300);
  const hiddenHere = evSearch_(data.rows.filter(function (x) { return hidden[x.uid]; }), start, endEx, 1);
  r.hiddenCount = hiddenHere.total + hiddenHere.ongoingTotal;
  r.favUids = prefs.filter(function (p) { return p.state === 'fav'; }).map(function (p) { return p.uid; });
  r.range = { start: start, endExclusive: endEx };
  r.sources = healthStatus_().sources.filter(function (s) { return s.key !== 'line'; });   // 前端用來顯示「到網站找」
  r.fetched = data.fetched;
  r.stale = data.stale;
  return r;
}

function evDateParam_(v, field) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || addDays_(v, 0) !== v) throw inputError_(field);
  return v;
}

/** 排程：每週五 10 點推播下週活動。同一週重複執行只會推一次（pushLine_ 依 eventId 去重）。 */
function weeklyEventsJob() {
  runJob_('weeklyEventsJob', function () {
    const range = nextWeekRange_();
    // 文化部暫時抓不到時，用前幾天的快取照樣推播（快取涵蓋未來 EV_CACHE_DAYS_ 天，下週的活動都在裡面）
    const data = evAllRows_({ locked: true, allowStale: true });
    if (data.stale && addDays_(data.fetched, EV_WEEKLY_MAX_STALE_DAYS_) < ymd_(new Date())) {
      throw new Error('culture API 抓不到，快取是 ' + data.fetched + ' 的，太舊不推播');
    }
    const rows = evExcludeUids_(data.rows, evPrefMap_(evReadPrefs_(), 'hidden'));
    const r = evSearch_(rows, range.startDate, range.endDateExclusive, 1000);
    let text = evWeeklyText_(r, range, { appUrl: EV_APP_URL_ });
    if (data.stale) text += '\n（文化部今天抓不到，以上是 ' + data.fetched.slice(5).replace('-', '/') + ' 的資料）';
    const res = pushLine_(text, 'events-weekly:' + range.startDate);
    return 'week=' + range.startDate + (data.stale ? ' stale=' + data.fetched : '') + ' events=' + r.total + ' ongoing=' + r.ongoingTotal +
      ' push=' + res.status + (res.reason ? '/' + res.reason : '');
  });
}

/** 手動執行：只在執行記錄印出下週的推播內容，不會推播 */
function previewWeeklyEvents() {
  const range = nextWeekRange_();
  const data = evAllRows_({ allowStale: false });
  const r = evSearch_(evExcludeUids_(data.rows, evPrefMap_(evReadPrefs_(), 'hidden')), range.startDate, range.endDateExclusive, 1000);
  const text = evWeeklyText_(r, range, { appUrl: EV_APP_URL_ });
  console.log('長度 ' + text.length + '\n' + text);
}

/**
 * 取得快取的場次列；今天還沒更新就重新抓文化部資料。
 * opts.locked：呼叫端已持有 script lock（排程工作）；opts.allowStale：抓取失敗時可用舊快取（手動查詢）。
 * 回傳 { rows, fetched: 資料日期, stale: 是否為舊資料 }
 */
function evLoadRows_(opts) {
  const o = opts || {};
  const props = PropertiesService.getScriptProperties();
  const today = ymd_(new Date());
  if (props.getProperty('EV_CACHE_DATE') === today) return { rows: evReadCache_(), fetched: today, stale: false };

  const lock = o.locked ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(20000)) {
    const cached = props.getProperty('EV_CACHE_DATE');
    if (cached && o.allowStale) return { rows: evReadCache_(), fetched: cached, stale: true };
    throw busyError_();
  }
  try {
    if (props.getProperty('EV_CACHE_DATE') === today) return { rows: evReadCache_(), fetched: today, stale: false };
    try {
      const t0 = Date.now();
      const raw = evFetchRaw_();
      const rows = evToShowRows_(raw, today, addDays_(today, EV_CACHE_DAYS_));
      const problem = evFeedProblem_(raw, rows);
      if (problem) throw new Error(problem);   // 格式可疑時不覆寫快取
      evWriteCache_(today, rows);
      props.setProperty('EV_CACHE_DATE', today);
      healthMark_('culture', true);
      writeLog_('events.refresh', 'OK rows=' + rows.length, Date.now() - t0);
      return { rows: rows, fetched: today, stale: false };
    } catch (e) {
      if (e && e.name !== 'BusyError') healthMark_('culture', false, String(e && e.message || e));
      const cached = props.getProperty('EV_CACHE_DATE');
      if (cached && o.allowStale) {
        writeLog_('events.refresh', 'ERROR（改用 ' + cached + ' 的快取）' + sanitize_(String(e && e.message || e)).slice(0, 200), 0);
        return { rows: evReadCache_(), fetched: cached, stale: true };
      }
      throw e;
    }
  } finally {
    if (lock) lock.releaseLock();
  }
}

// 文化部偶爾會暫時回 404／5xx（2026-12-11 早上 6 點與 10 點都失敗，中午就恢復）：失敗時隔一段時間再試
const EV_FETCH_WAITS_MS_ = [20000, 40000];

function evFetchRaw_() {
  let res = null, code = 0, lastErr = null;
  for (let i = 0; i <= EV_FETCH_WAITS_MS_.length; i++) {
    if (i > 0) Utilities.sleep(EV_FETCH_WAITS_MS_[i - 1]);
    try {
      res = UrlFetchApp.fetch(EV_API_URL_, { muteHttpExceptions: true, followRedirects: true });
      code = res.getResponseCode();
      lastErr = null;
      if (code === 200) break;
    } catch (e) {
      lastErr = e;   // 連線逾時等
    }
  }
  if (lastErr) throw lastErr;
  if (code !== 200) throw new Error('culture API HTTP ' + code);
  let data;
  try { data = JSON.parse(res.getContentText('UTF-8')); } catch (e) { throw new Error('culture API bad JSON'); }
  if (!Array.isArray(data) || !data.length) throw new Error('culture API empty');
  return data;
}

/** events_cache：A 抓取日期、B 開始時間（給人看）、C 場次 JSON（程式讀）。整張覆寫。 */
function evWriteCache_(today, rows) {
  const sh = getSheet_('events_cache');
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, 3).clearContent();
  if (!rows.length) return;
  const need = rows.length + 1 - sh.getMaxRows();
  if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need);
  const range = sh.getRange(2, 1, rows.length, 3);
  range.setNumberFormat('@');   // 純文字，避免日期或「=」開頭的標題被試算表轉換
  range.setValues(rows.map(function (r) { return [today, r.start, JSON.stringify(r)]; }));
}

function evReadCache_() {
  let values = prefetched_('events_cache', 1);
  if (!values) {
    const sh = getSheet_('events_cache');
    const last = sh.getLastRow();
    if (last < 2) return [];
    values = sh.getRange(2, 3, last - 1, 1).getValues();
  }
  return values
    .map(function (row) { try { return JSON.parse(row[0]); } catch (e) { return null; } })
    .filter(function (r) { return r && r.uid && r.start; });
}

/**
 * 查詢活動前，把會用到的 3 張工作表一次讀完（失敗就照舊一張一張讀）。
 * 文化部快取不是今天的就不讀：等一下要重抓、重寫。
 */
function evPrefetch_() {
  const specs = { event_prefs: 'A2:E', extra_cache: 'D2:D' };
  if (getProp_('EV_CACHE_DATE') === ymd_(new Date())) specs.events_cache = 'C2:C';
  const ok = prefetchSheets_(specs);
  console.log('evPrefetch_ ' + (ok ? 'batch' : 'fallback') + ' ' + Object.keys(specs).join(','));
  return ok;
}

/** 手動執行：比較「一次讀完」和「一張一張讀」的時間，並確認兩種讀法結果一樣（不會改任何資料） */
function checkSheetsSpeed() {
  const today = ymd_(new Date());
  const read = function () {
    return JSON.stringify([evReadCache_().length, srcReadCache_(today), evReadPrefs_()]);
  };
  pre_ = null; ss_ = null;
  let t = Date.now();
  const direct = read();
  const directMs = Date.now() - t;

  pre_ = null; ss_ = null;
  t = Date.now();
  const ok = evPrefetch_();
  const batch = read();
  const batchMs = Date.now() - t;

  console.log('一張一張讀：' + directMs + ' ms');
  console.log('一次讀完：' + batchMs + ' ms' + (ok ? '' : '（Sheets API 沒開或讀取失敗，其實還是一張一張讀）'));
  console.log(direct === batch ? '兩種讀法結果一樣 ✅' : '⚠️ 兩種讀法結果不一樣，請把這段記錄給 Claude 看');
}

// ── 活動偏好（event_prefs）：A uid、B 狀態 hidden|fav、C 日期、D 標題、E 收藏時的快照 JSON ──

function evReadPrefs_() {
  let values = prefetched_('event_prefs', 5);
  // 日期欄被設成日期格式時，一次讀取拿到的是序號，和 getValues 不同 → 改回一般讀法
  if (values && values.some(function (v) { return typeof v[2] === 'number'; })) values = null;
  if (!values) {
    const sh = getSheet_('event_prefs');
    const last = sh.getLastRow();
    if (last < 2) return [];
    values = sh.getRange(2, 1, last - 1, 5).getValues();
  }
  return values.map(function (v, i) {
    let snap = null;
    if (v[4]) { try { snap = JSON.parse(v[4]); } catch (e) { snap = null; } }
    return {
      row: i + 2, uid: String(v[0]).trim(), state: String(v[1]).trim(),
      at: v[2] instanceof Date ? ymd_(v[2]) : String(v[2]).slice(0, 10), title: String(v[3]), snap: snap
    };
  }).filter(function (p) { return EV_UID_RE_.test(p.uid) && (p.state === 'hidden' || p.state === 'fav'); });
}

function evPrefMap_(prefs, state) {
  const m = {};
  prefs.forEach(function (p) { if (p.state === state) m[p.uid] = true; });
  return m;
}

/** action events.setPref：{ uid, state: 'hidden'|'fav'|'none', title?, ev?（收藏時必填） } */
function eventsSetPref_(params) {
  const uid = String(params.uid || '');
  if (!EV_UID_RE_.test(uid)) throw inputError_('uid');
  const state = params.state;
  if (state !== 'hidden' && state !== 'fav' && state !== 'none') throw inputError_('state');
  let snap = null;
  if (state === 'fav') {
    snap = evSnapshot_(params.ev);
    if (!snap || snap.uid !== uid) throw inputError_('ev');
  }
  const title = snap ? snap.title : evClean_(params.title, EV_MAX_TITLE_);

  // 使用者鎖：和排程工作的 script lock 分開，週五推播執行中也能操作
  const lock = LockService.getUserLock();
  if (!lock.tryLock(10000)) throw busyError_();
  try {
    const sh = getSheet_('event_prefs');
    const prefs = evReadPrefs_();
    const cur = prefs.filter(function (p) { return p.uid === uid; });
    if (state === 'none') {
      cur.map(function (p) { return p.row; }).sort(function (a, b) { return b - a; })
        .forEach(function (row) { sh.deleteRow(row); });
      return { uid: uid, state: 'none' };
    }
    const values = [[uid, state, ymd_(new Date()), title, snap ? JSON.stringify(snap) : '']];
    let row;
    if (cur.length) {
      row = cur[0].row;
    } else {
      if (prefs.length >= EV_PREFS_MAX_) throw inputError_('full');
      row = sh.getLastRow() + 1;
      if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
    }
    sh.getRange(row, 1, 1, 5).setNumberFormat('@').setValues(values);   // 純文字，避免「=」開頭的標題被當成公式
    return { uid: uid, state: state };
  } finally {
    lock.releaseLock();
  }
}

/** 刪掉已結束活動的收藏／移除紀錄（dailyHealthJob 用，rows 必須是今天的快取）。回傳刪除筆數。 */
function evPruneExpiredPrefs_(rows, today) {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(10000)) return 0;   // 使用者正在操作，明天再清
  try {
    const prefs = evReadPrefs_();
    const expired = evExpiredPrefUids_(prefs, rows, today);
    if (!expired.length) return 0;
    const sh = getSheet_('event_prefs');
    prefs.filter(function (p) { return expired.indexOf(p.uid) >= 0; })
      .map(function (p) { return p.row; })
      .sort(function (a, b) { return b - a; })
      .forEach(function (row) { sh.deleteRow(row); });
    return expired.length;
  } finally {
    lock.releaseLock();
  }
}

/** action events.prefs：收藏清單（含最新場次）與已移除清單 */
function eventsPrefs_() {
  evPrefetch_();
  const prefs = evReadPrefs_();
  const today = ymd_(new Date());
  const favs = prefs.filter(function (p) { return p.state === 'fav'; });
  let rows = [];
  let fetched = null;
  if (favs.length) {
    try {
      const d = evAllRows_({ allowStale: true });
      rows = d.rows;
      fetched = d.fetched;
    } catch (e) {
      rows = [];   // 抓不到最新資料時改用收藏時的快照
    }
  }
  return {
    favs: evFavList_(favs, rows, today),
    hidden: prefs.filter(function (p) { return p.state === 'hidden'; })
      .map(function (p) { return { uid: p.uid, title: p.title, at: p.at }; }).reverse(),
    fetched: fetched
  };
}
