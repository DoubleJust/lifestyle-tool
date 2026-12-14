/**
 * 外交部旅遊警示：每天 6 點由 dailyHealthJob 抓一次 RSS（解析在 AlertsLib.gs），整份存進試算表 travel_alerts；
 * bucket.list 回應時依各列的「國家」欄附上警示。抓失敗時保留上一次的資料，並記在 HEALTH（key：boca）。
 * Bucket List 國家的全國等級有變動時，合併推 1 則 LINE（指令碼屬性 ALERT_LEVELS 記上次的等級）。
 */

const ALERT_RSS_URL_ = 'https://www.boca.gov.tw/sp-trwa-rss-1.xml';
const ALERT_COLS_ = ['level', 'name', 'region', 'en', 'date', 'link'];

/** 抓 RSS → 寫試算表 → 比對變動。回傳摘要字串（給 log），不拋出。 */
function refreshAlerts_() {
  let alerts;
  try {
    alerts = alertParseRss_(srcFetch_(ALERT_RSS_URL_));
    if (alerts.length < 50) throw new Error('只解析到 ' + alerts.length + ' 筆，格式可能改了');
    const sh = getSheet_('travel_alerts');
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, ALERT_COLS_.length).clearContent();
    sh.getRange(2, 1, alerts.length, ALERT_COLS_.length)
      .setValues(alerts.map(function (a) { return ALERT_COLS_.map(function (k) { return a[k]; }); }));
    healthMark_('boca', true);
  } catch (e) {
    const msg = sanitize_(String(e && e.message || e)).slice(0, 150);
    healthMark_('boca', false, msg);
    return 'alerts FAIL ' + msg;
  }
  let pushed = '';
  try {
    pushed = alertNotifyChanges_(alerts);
  } catch (e) {
    pushed = ' notify FAIL ' + sanitize_(String(e && e.message || e)).slice(0, 100);
  }
  return 'alerts ok n=' + alerts.length + pushed;
}

/** Bucket List 國家的全國等級和上次比，有變動就推 1 則 LINE（第一次只記錄） */
function alertNotifyChanges_(alerts) {
  const countries = bucketRows_(readBucketRaw_()).map(function (r) { return r.country; });
  const next = alertLevelMap_(alerts, countries);
  const props = PropertiesService.getScriptProperties();
  let prev = null;
  try { prev = JSON.parse(props.getProperty('ALERT_LEVELS') || 'null'); } catch (e) { prev = null; }
  const changes = alertDiff_(prev, next);
  props.setProperty('ALERT_LEVELS', JSON.stringify(next));
  if (!changes.length) return '';
  pushLine_(alertPushText_(changes), 'alerts:' + ymd_(new Date()));
  return ' changed=' + changes.length;
}

/** 試算表 travel_alerts → 警示陣列（可用 prefetchSheets_ 先讀好的） */
function readAlerts_() {
  const width = ALERT_COLS_.length;
  let rows = prefetched_('travel_alerts', width);
  if (!rows) {
    const sh = getSpreadsheet_().getSheetByName('travel_alerts');
    if (!sh || sh.getLastRow() < 2) return [];
    rows = sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues();
  }
  return rows.filter(function (r) { return r[1]; }).map(function (r) {
    return {
      level: Number(r[0]) || 0, name: String(r[1]), region: String(r[2] || ''), en: String(r[3] || ''),
      date: alertCellDate_(r[4]), link: String(r[5] || '')
    };
  }).filter(function (a) { return a.level >= 1 && a.level <= 4; });
}

/** 日期欄：文字直接用；被試算表轉成日期（getValues 給 Date、Sheets API 給序號）時換回 yyyy-MM-dd */
function alertCellDate_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return ymd_(v);
  if (typeof v === 'number') return ymd_(new Date(Math.round((v - 25569) * 86400000) - 8 * 3600 * 1000));
  return String(v || '').slice(0, 10);
}

/** 給 bucket.list：最後一次成功抓到的時間（毫秒，沒有就 0） */
function alertsFetchedAt_() {
  const h = healthRead_().boca;
  return h && h.lastOk ? h.lastOk : 0;
}

/** 手動執行：馬上抓一次外交部旅遊警示（部署後確認 Apps Script 抓得到），結果印在執行記錄 */
function refreshAlertsNow() {
  const summary = refreshAlerts_();
  writeLog_('refreshAlertsNow', summary, 0);
  console.log(summary);
}
