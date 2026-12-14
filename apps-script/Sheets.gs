/** 試算表：建立、取得工作表、讀取持有卡片 */

/** 各工作表與標題列。之後的步驟會在這裡加新的工作表，setupSheets() 可重複執行，只補缺少的。 */
const SHEETS_ = {
  settings: ['key', 'value', '說明'],
  my_cards: ['card_id', '備註（例如卡片名稱，程式不讀）'],
  log: ['時間', '工作', '結果', '耗時 ms'],
  events_cache: ['抓取日期', '開始', '場次 JSON（程式自動覆寫，請勿手動編輯）'],
  push_log: ['時間', 'event_id', '狀態', 'retry_key', 'HTTP', '備註'],
  event_prefs: ['uid', '狀態（hidden＝已移除、fav＝收藏）', '日期', '標題', '收藏時的活動 JSON（程式用）'],
  extra_cache: ['來源', '抓取日期', '開始', '場次 JSON（程式自動覆寫，請勿手動編輯）'],
  // F2 Bucket List：擁有者自己在試算表增減。欄位順序要和 Bucket.gs 的 BUCKET_FIELDS_ 一致
  bucket_list: ['排序', '洲', '地點', '國家', '目的', '最適合月份（例：3-5,12）', '可接受月份', '注意事項',
    '建議天數', '抵達機場（三碼）', '回程機場（從別處回台灣才填）', '轉機備註', '啟用（FALSE＝不顯示）'],
  // 外交部旅遊警示（Alerts.gs 每天 6 點整份覆寫，請勿手動編輯）
  travel_alerts: ['等級（1～4）', '國名或地區', '地區', '英文', '發布日', '外交部原頁']
};

/** 這些欄設成純文字，否則試算表會把「3-5」「60-65」自動轉成日期（欄號從 1 起算） */
const SHEET_TEXT_COLS_ = {
  bucket_list: [6, 7, 9],
  travel_alerts: [5]
};

/**
 * 手動執行一次：建立「Lifestyle Tool 資料」試算表並把 ID 存進指令碼屬性 SHEET_ID。
 * 已存在時只補上缺少的工作表，不會覆蓋資料。執行記錄會印出試算表網址。
 */
function setupSheets() {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const id = props.getProperty('SHEET_ID');
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; }
  }
  if (!ss) {
    ss = SpreadsheetApp.create('Lifestyle Tool 資料');
    ss.setSpreadsheetTimeZone(TZ_);
    props.setProperty('SHEET_ID', ss.getId());
  }

  Object.keys(SHEETS_).forEach(function (name) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      const header = SHEETS_[name];
      sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    (SHEET_TEXT_COLS_[name] || []).forEach(function (col) {
      sh.getRange(2, col, sh.getMaxRows() - 1, 1).setNumberFormat('@');
    });
  });
  const blank = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);

  console.log('試算表：' + ss.getUrl());
}

// 一次執行只開一次試算表（openById 每次都要花時間；全域變數每次執行都會重來，不會拿到舊的）
var ss_ = null;   // var：讓其他 .gs 檔也確定看得到
function getSpreadsheet_() {
  if (ss_) return ss_;
  const id = getProp_('SHEET_ID');
  if (!id) throw new Error('SHEET_ID not set; run setupSheets()');
  ss_ = SpreadsheetApp.openById(id);
  return ss_;
}

function getSheet_(name) {
  if (pre_) delete pre_[name];   // 會取工作表的多半要寫入：預先讀好的那份就不再用
  const sh = getSpreadsheet_().getSheetByName(name);
  if (!sh) throw new Error('missing sheet ' + name + '; run setupSheets()');
  return sh;
}

/*
 * 一次讀好幾張工作表（參考「今天又怎麼了」v3.4.1：一張一張讀 3.7～4.8 秒，用 Sheets API 一次讀完 0.3 秒）。
 * 需要在 Apps Script 編輯器開「Google Sheets API」服務（識別碼 Sheets）；沒開或讀失敗就照舊一張一張讀。
 * 只給唯讀的查詢用；之後有人用 getSheet_ 取同一張工作表（通常是要寫入）就作廢。
 * 讀回來的是 UNFORMATTED_VALUE：文字、數字和 getValues 一樣，但日期格式的儲存格會是序號（呼叫的地方要檢查）。
 */
var pre_ = null;
/** specs：{ 工作表名稱: 'A2:E' }。成功回 true。 */
function prefetchSheets_(specs) {
  pre_ = null;
  try {
    if (typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets) return false;
    const id = getProp_('SHEET_ID');
    if (!id) return false;
    const names = Object.keys(specs);
    const res = Sheets.Spreadsheets.Values.batchGet(id, {
      ranges: names.map(function (n) { return "'" + n + "'!" + specs[n]; }),
      valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER'
    });
    const vr = (res && res.valueRanges) || [];
    if (vr.length !== names.length) return false;
    const map = {};
    names.forEach(function (n, i) { map[n] = vr[i].values || []; });
    pre_ = map;
    return true;
  } catch (e) {
    pre_ = null;
    console.log('prefetchSheets_ failed: ' + sanitize_(String(e && e.message || e)).slice(0, 200));
    return false;
  }
}

/** 預先讀好的列（第 2 列起），每列補齊到 width 欄（API 不會給後面空白的儲存格）；沒有就回 null */
function prefetched_(name, width) {
  if (!pre_ || !pre_[name]) return null;
  return pre_[name].map(function (r) {
    const row = (r || []).slice(0, width);
    while (row.length < width) row.push('');
    return row;
  });
}

/** my_cards 第一欄的 card_id（去空白、去重複，最多 100 張） */
function readMyCards_() {
  const sh = getSheet_('my_cards');
  const last = sh.getLastRow();
  if (last < 2) return [];
  const seen = {};
  return sh.getRange(2, 1, last - 1, 1).getValues()
    .map(function (row) { return String(row[0]).trim(); })
    .filter(function (v) {
      if (!v || !/^[A-Za-z0-9_\-]{1,64}$/.test(v) || seen[v]) return false;
      seen[v] = true;
      return true;
    })
    .slice(0, 100);
}

/** 寫一筆執行紀錄到 log 工作表（訊息經過遮罩、截斷到 500 字）。寫入失敗只印在執行記錄，不拋出。 */
function writeLog_(job, result, ms) {
  try {
    getSheet_('log').appendRow([new Date(), String(job).slice(0, 50), sanitize_(String(result)).slice(0, 500), ms || 0]);
  } catch (e) {
    console.log('writeLog_ failed: ' + sanitize_(String(e && e.message || e)).slice(0, 200));
  }
}
