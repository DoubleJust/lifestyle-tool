// 外交部旅遊警示（apps-script/AlertsLib.gs、Alerts.gs、Bucket.gs）。
// 用虛構的國名與 RSS 樣本；不放擁有者 Bucket List 的內容。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const SRC = fs.readdirSync(new URL('../apps-script/', import.meta.url))
  .filter((f) => f.endsWith('.gs')).sort().map((f) => read('../apps-script/' + f)).join('\n');

function load(extra = {}) {
  const ctx = vm.createContext({ console: { log() {}, error() {} }, ...extra });
  vm.runInContext(SRC, ctx);
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));

const item = (title, date = 'Thu, 10 Dec 2026 16:00:00 GMT', link = 'https://www.boca.gov.tw/sp-trwa-content-1-a-1.html') =>
  `<item><title><![CDATA[${title}]]></title><link>${link}</link><description><![CDATA[<p>說明</p>]]></description><pubDate>${date}</pubDate></item>`;
const RSS = `<?xml version="1.0"?><rss><channel><title>x</title>${[
  item('第三級：橙色避免前往 - 甲國 - Country A'),
  item('第四級：紅色儘速離境 - 甲國 - 北方半島 - Country A - North'),
  item('第三級：橙色避免前往 - 乙國東部(某州、某州) - Country B - East'),
  item('第二級：黃色注意 - 乙國 - Country B', 'Tue, 23 Jun 2026 09:15:00 GMT'),
  item('第一級：灰色提醒 - 秘國 - Country C'),
  item('未發布旅遊警示分級，仍請留意一般旅外安全事項 - 甲國州、某州等6州 - '),
  item('第四級：紅色儘速離境 - 克欽邦（Kachin State） - '),
  item('第二級：黃色注意 - 緬甸 - Myanmar'),
  item('第一級：灰色提醒 - 丙國 - Country D', 'Thu, 10 Dec 2026 16:00:00 GMT', 'https://evil.example/x')
].join('')}</channel></rss>`;

test('解析 RSS：等級、國名、地區、英文、台北日期；未發布的不收；連結只收外交部網址', () => {
  const g = load();
  const a = plain(g.alertParseRss_(RSS));
  assert.equal(a.length, 8);
  assert.deepEqual(a[0], { level: 3, name: '甲國', region: '', en: 'Country A', date: '2026-12-11', link: 'https://www.boca.gov.tw/sp-trwa-content-1-a-1.html' });
  assert.deepEqual([a[1].level, a[1].name, a[1].region, a[1].en], [4, '甲國', '北方半島', 'Country A - North']);
  assert.equal(a[3].date, '2026-06-23', 'GMT 09:15 → 台北同一天');
  assert.ok(!a.some((x) => x.name.includes('等6州')), '未發布分級的不收');
  assert.equal(a[7].link, '', '不是外交部的網址就不留');
  assert.equal(g.alertParseRss_('').length, 0);
});

test('國家欄 → 要比對的國名', () => {
  const g = load();
  assert.deepEqual(plain(g.alertTokens_('甲國（某群島）')), ['甲國']);
  assert.deepEqual(plain(g.alertTokens_('甲國、乙國，祕國／丙國')), ['甲國', '乙國', '秘國', '丙國'], '祕 → 秘（外交部寫法）');
  assert.deepEqual(plain(g.alertTokens_('甲國、甲國')), ['甲國']);
  assert.deepEqual(plain(g.alertTokens_('')), []);
});

test('比對：全國等級、特定地區（同名、國名開頭、對照表）、沒有警示的地方、找不到', () => {
  const g = load();
  const alerts = g.alertParseRss_(RSS);
  const a = plain(g.alertForToken_(alerts, '甲國'));
  assert.equal(a.country.level, 3);
  assert.deepEqual(a.regions.map((r) => r.region || r.name), ['北方半島'], '「甲國州…等6州」未發布，不會被當成甲國的地區');
  const b = plain(g.alertForToken_(alerts, '乙國'));
  assert.equal(b.country.level, 2);
  assert.deepEqual(b.regions.map((r) => r.name), ['乙國東部(某州、某州)'], '國名開頭的地區');
  const m = plain(g.alertForToken_(alerts, '緬甸'));
  assert.equal(m.country.level, 2);
  assert.deepEqual(m.regions.map((r) => r.level), [4], '標題沒寫國名的地區用對照表');
  assert.deepEqual(plain(g.alertForToken_(alerts, '南極')), { name: '南極', none: true, country: null, regions: [] });
  const x = plain(g.alertForToken_(alerts, '不存在國'));
  assert.equal(x.country, null);
  assert.equal(x.none, false);
  assert.deepEqual(plain(g.alertsForCountry_(alerts, '甲國、祕國')).map((r) => r.country.level), [3, 1]);
});

test('等級變動：第一次不推、有變才推，文字合併成 1 則', () => {
  const g = load();
  const alerts = g.alertParseRss_(RSS);
  const map = plain(g.alertLevelMap_(alerts, ['甲國', '乙國、秘國', '南極', '不存在國']));
  assert.deepEqual(map, { 甲國: 3, 乙國: 2, 秘國: 1 });
  assert.deepEqual(plain(g.alertDiff_(null, map)), [], '第一次只記錄');
  assert.deepEqual(plain(g.alertDiff_({ 甲國: 2, 乙國: 2 }, map)), [{ name: '甲國', from: 2, to: 3 }], '新加入的秘國不算變動');
  const text = g.alertPushText_([{ name: '甲國', from: 2, to: 3 }, { name: '乙國', from: 3, to: 2 }]);
  assert.match(text, /⬆️ 甲國：第二級：黃色注意 → 第三級：橙色避免前往/);
  assert.match(text, /⬇️ 乙國：第三級：橙色避免前往 → 第二級：黃色注意/);
  assert.match(text, /boca\.gov\.tw/);
});

test('bucket.list：每列附上警示，警示讀不到也不影響清單', () => {
  const book = {
    bucket_list: [['h'], [1, '洲', '地點甲', '甲國', '', '3', '', '', '5', 'AAA', '', '', ''], [2, '洲', '地點乙', '不存在國、南極', '', '9', '', '', '7', 'BBB', '', '', '']],
    travel_alerts: [['h'], [3, '甲國', '', 'Country A', '2026-12-11', 'https://www.boca.gov.tw/a'], [4, '甲國', '北方半島', '', '2026-12-11', '']]
  };
  const sheet = (n) => (book[n] ? {
    getLastRow: () => book[n].length,
    getRange: (r, c, nr, nc) => ({ getValues: () => book[n].slice(r - 1, r - 1 + nr).map((row) => { const x = row.slice(0, nc); while (x.length < nc) x.push(''); return x; }) })
  } : null);
  const props = { SHEET_ID: 'id', HEALTH: JSON.stringify({ boca: { status: 'ok', lastOk: 1765400000000 } }) };
  const g = load({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty() {} }) },
    Utilities: { formatDate: () => '2026-12-15T09:00:00+08:00' },
    SpreadsheetApp: { openById: () => ({ getSheetByName: sheet }) }
  });
  const res = plain(g.bucketList_());
  assert.equal(res.alertsAt, 1765400000000);
  assert.equal(res.rows[0].alerts[0].country.level, 3);
  assert.equal(res.rows[0].alerts[0].regions[0].level, 4);
  assert.deepEqual(res.rows[1].alerts.map((a) => [a.name, a.none, a.country]), [['不存在國', false, null], ['南極', true, null]]);

  delete book.travel_alerts;   // 工作表還沒建（還沒執行 setupSheets）
  const res2 = plain(g.bucketList_());
  assert.equal(res2.rows.length, 2);
  assert.equal(res2.rows[0].alerts[0].country, null);
});

test('後端設定：工作表、純文字欄、健康來源都有登記', () => {
  const g = load();
  assert.equal(vm.runInContext('SHEETS_.travel_alerts.length', g), 6);
  assert.deepEqual(plain(vm.runInContext('SHEET_TEXT_COLS_.travel_alerts', g)), [5]);
  const src = plain(vm.runInContext('HEALTH_SOURCES_.boca', g));
  assert.equal(src.staleHours, 48);
  assert.ok(!src.link, '沒有 link：活動頁不會出現「到 外交部 找」');
});
