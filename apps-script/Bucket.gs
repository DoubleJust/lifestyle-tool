/**
 * F2 機票：Bucket List（擁有者的旅遊清單，存在試算表 bucket_list，不進公開 repo）。
 * 後端只負責讀出來、去空白、跳過停用的列；月份解析、篩選、排序都在前端 docs/js/lib/flights.js。
 */

// 欄位順序要和 Sheets.gs 的 SHEETS_.bucket_list 一致
const BUCKET_FIELDS_ = ['order', 'continent', 'place', 'country', 'purpose', 'best', 'ok', 'note', 'days', 'arrive', 'ret', 'via', 'enabled'];
const BUCKET_MAX_ROWS_ = 200;
const BUCKET_MAX_LEN_ = 300;

/**
 * action bucket.list：{ rows: [...], fetchedAt, alertsAt }
 * 每列多一個 alerts：依「國家」欄比對外交部旅遊警示（Alerts.gs／AlertsLib.gs）的結果。
 */
function bucketList_() {
  prefetchSheets_({ bucket_list: 'A2:M', travel_alerts: 'A2:F' });   // 一次讀兩張；失敗就照舊一張一張讀
  const rows = bucketRows_(readBucketRaw_());
  let alerts = [];
  try { alerts = readAlerts_(); } catch (e) { alerts = []; }   // 警示讀不到不影響清單
  rows.forEach(function (r) { r.alerts = alertsForCountry_(alerts, r.country); });
  return {
    rows: rows,
    fetchedAt: Utilities.formatDate(new Date(), TZ_, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    alertsAt: alertsFetchedAt_()
  };
}

/** 試算表 bucket_list 的原始列（可用 prefetchSheets_ 先讀好的） */
function readBucketRaw_() {
  const width = BUCKET_FIELDS_.length;
  const pre = prefetched_('bucket_list', width);
  if (pre) return pre;
  const sh = getSheet_('bucket_list');
  const last = sh.getLastRow();
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, width).getValues();
}

/** 純函式：試算表的列 → 物件。沒有地點的列、啟用欄是 FALSE／否／0 的列都跳過。 */
function bucketRows_(rows) {
  const out = [];
  for (let i = 0; i < rows.length && out.length < BUCKET_MAX_ROWS_; i++) {
    const r = rows[i] || [];
    const o = {};
    BUCKET_FIELDS_.forEach(function (k, j) { o[k] = bucketCell_(r[j]); });
    if (!o.place) continue;
    if (/^(false|否|0|no|n)$/i.test(o.enabled)) continue;
    delete o.enabled;
    out.push(o);
  }
  return out;
}

function bucketCell_(v) {
  if (v === null || v === undefined) return '';
  if (v === false) return 'FALSE';
  if (v === true) return 'TRUE';
  if (Object.prototype.toString.call(v) === '[object Date]') return '';   // 月份被試算表自動轉成日期：當成空白（setupSheets 會把月份欄設成純文字）
  return String(v).replace(/\s+/g, ' ').trim().slice(0, BUCKET_MAX_LEN_);
}
