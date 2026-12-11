// 後端一次讀好幾張工作表（apps-script/Sheets.gs 的 prefetchSheets_）：
// 用假的 SpreadsheetApp／Sheets API 確認「一次讀完」和「一張一張讀」的結果一樣，沒開 Sheets API 時照舊讀。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const SRC = fs.readdirSync(new URL('../apps-script/', import.meta.url))
  .filter((f) => f.endsWith('.gs')).sort().map((f) => read('../apps-script/' + f)).join('\n');

const TODAY = '2026-12-12';
const ev = (uid, start) => JSON.stringify({ uid, title: uid, start, end: start, city: '臺北市' });

// 試算表內容（第 1 列是標題）。故意放：中間整列空白、後面儲存格空白、日期欄是文字。
const BOOK = {
  events_cache: [['抓取日期', '開始', 'JSON'], [TODAY, '', ev('a1', '2026-12-13 19:00')], ['', '', ''], [TODAY, '', ev('a2', '2026-12-20 10:00')]],
  extra_cache: [['來源', '抓取日期', '開始', 'JSON'], ['accupass', TODAY, '', ev('x1', '2026-12-14 14:00')], ['join1', TODAY, '', 'not json']],
  event_prefs: [['uid', '狀態', '日期', '標題', 'JSON'], ['a1', 'fav', '2026-12-01', '活動一', ev('a1', '2026-12-13 19:00')], ['', '', '', '', ''], ['a2', 'hidden', '2026-12-02', '活動二', '']]
};

function makeGas({ sheetsApi = true, prefsDateSerial = false } = {}) {
  const calls = { openById: 0, batchGet: 0, getValues: 0 };
  const book = JSON.parse(JSON.stringify(BOOK));
  if (prefsDateSerial) book.event_prefs[1][2] = 46357;   // 日期欄被設成日期格式時 API 給序號
  const sheet = (name) => {
    const data = book[name];
    return {
      getLastRow: () => data.length,
      getRange: (r, c, nr, nc) => ({
        getValues: () => {
          calls.getValues++;
          return data.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)
            .map((v, i) => (prefsDateSerial && name === 'event_prefs' && c - 1 + i === 2 && typeof v === 'number' ? vm.runInContext('new Date(Date.UTC(2026, 11, 1))', ctx) : v)));   // 要用沙盒裡的 Date，instanceof 才會成立
        }
      })
    };
  };
  // 模擬 Values.batchGet：'name'!C2:C → 從第 2 列起，去掉每列後面的空白、去掉最後面的空白列
  const colIdx = (s) => s.charCodeAt(0) - 65;
  const batchGet = (id, opt) => {
    calls.batchGet++;
    return {
      valueRanges: opt.ranges.map((rg) => {
        const m = /^'(.+)'!([A-Z])2:([A-Z])$/.exec(rg);
        const rows = book[m[1]].slice(1).map((row) => {
          const r = row.slice(colIdx(m[2]), colIdx(m[3]) + 1);
          while (r.length && r[r.length - 1] === '') r.pop();
          return r;
        });
        while (rows.length && !rows[rows.length - 1].length) rows.pop();
        return rows.length ? { range: rg, values: rows } : { range: rg };
      })
    };
  };
  const props = { SHEET_ID: 'sheet-id', EV_CACHE_DATE: TODAY };
  let ctx = null;
  ctx = vm.createContext({
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null }) },
    Utilities: { formatDate: () => TODAY },
    SpreadsheetApp: { openById: () => { calls.openById++; return { getSheetByName: sheet }; } },
    ...(sheetsApi ? { Sheets: { Spreadsheets: { Values: { batchGet } } } } : {})
  });
  vm.runInContext(SRC, ctx);
  return { ctx, calls };
}

const readAll = (g) => JSON.parse(JSON.stringify([g.evReadCache_(), g.srcReadCache_(TODAY), g.evReadPrefs_()]));

test('一次讀完和一張一張讀的結果一樣，而且只呼叫一次 Sheets API', () => {
  const direct = makeGas({ sheetsApi: false });
  const expected = readAll(direct.ctx);
  assert.equal(expected[0].length, 2);
  assert.equal(expected[1].length, 1, '壞掉的 JSON 會被略過');
  assert.deepEqual(expected[2].map((p) => [p.row, p.uid, p.state, p.at]), [[2, 'a1', 'fav', '2026-12-01'], [4, 'a2', 'hidden', '2026-12-02']]);
  assert.equal(direct.calls.openById, 1, '一次執行只開一次試算表');

  const batch = makeGas();
  assert.equal(batch.ctx.evPrefetch_(), true);
  assert.deepEqual(readAll(batch.ctx), expected);
  assert.equal(batch.calls.batchGet, 1);
  assert.equal(batch.calls.getValues, 0, '三張表都不用再一張一張讀');
  assert.equal(batch.calls.openById, 0, '連試算表都不用開');
});

test('沒開 Sheets API 時照舊一張一張讀', () => {
  const g = makeGas({ sheetsApi: false });
  assert.equal(g.ctx.evPrefetch_(), false);
  assert.equal(readAll(g.ctx)[2].length, 2);
  assert.equal(g.calls.getValues, 3);
});

test('日期欄是日期格式（API 給序號）時，收藏清單改回一般讀法', () => {
  const g = makeGas({ prefsDateSerial: true });
  g.ctx.evPrefetch_();
  const prefs = JSON.parse(JSON.stringify(g.ctx.evReadPrefs_()));
  assert.equal(prefs[0].at, TODAY, '用 getValues 讀到 Date，再換成 yyyy-MM-dd（假 formatDate 一律回 TODAY）');
  assert.equal(g.calls.getValues, 1);
});

test('之後有人取同一張工作表（要寫入）時，預先讀好的那份作廢', () => {
  const g = makeGas();
  g.ctx.evPrefetch_();
  g.ctx.getSheet_('event_prefs');
  g.ctx.evReadPrefs_();
  assert.equal(g.calls.getValues, 1, 'event_prefs 改回直接讀');
  g.ctx.evReadCache_();
  assert.equal(g.calls.getValues, 1, '其他工作表仍用預先讀好的');
});
