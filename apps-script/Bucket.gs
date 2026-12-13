/**
 * F2 機票：Bucket List（擁有者的旅遊清單，存在試算表 bucket_list，不進公開 repo）。
 * 後端只負責讀出來、去空白、跳過停用的列；月份解析、篩選、排序都在前端 docs/js/lib/flights.js。
 */

// 欄位順序要和 Sheets.gs 的 SHEETS_.bucket_list 一致
const BUCKET_FIELDS_ = ['order', 'continent', 'place', 'country', 'purpose', 'best', 'ok', 'note', 'days', 'arrive', 'ret', 'via', 'enabled'];
const BUCKET_MAX_ROWS_ = 200;
const BUCKET_MAX_LEN_ = 300;

/** action bucket.list：{ rows: [...], fetchedAt } */
function bucketList_() {
  const width = BUCKET_FIELDS_.length;
  let rows = null;
  if (prefetchSheets_({ bucket_list: 'A2:M' })) rows = prefetched_('bucket_list', width);
  if (!rows) {
    const sh = getSheet_('bucket_list');
    const last = sh.getLastRow();
    rows = last < 2 ? [] : sh.getRange(2, 1, last - 1, width).getValues();
  }
  return {
    rows: bucketRows_(rows),
    fetchedAt: Utilities.formatDate(new Date(), TZ_, "yyyy-MM-dd'T'HH:mm:ssXXX")
  };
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
