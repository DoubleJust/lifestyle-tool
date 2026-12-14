// 機票頁（docs/js/lib/flights.js）與後端 Bucket List（apps-script/Bucket.gs）。
// Bucket List 是擁有者的個人資料，不放進 repo：這裡只用虛構的地點。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  DESTS, ORIGINS, normIata, destFor, addDays, daysBetween, checkTrip,
  skyscannerUrl, googleUrl, tripLinks, tripSummary,
  parseMonths, formatMonths, parseDays, normalizeBucket, forMonth, defaultDates,
  parseBucketCache, fetchedLabel, overview, nextGoodMonth,
  normalizeAlerts, alertBadge, ALERT_SHORT, DEAL_SITES
} from '../docs/js/lib/flights.js';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('出發地與目的地按鈕：擁有者定案（不放香港）', () => {
  assert.deepEqual(ORIGINS.map((o) => o.code), ['TPE', 'TSA', 'KHH']);
  assert.deepEqual(DESTS.map((d) => d.id), ['TYO', 'OSA', 'SEL', 'PUS', 'OKA', 'BKK', 'SIN', 'JP', 'KR', 'TH', 'VN']);
  assert.ok(!DESTS.some((d) => d.id === 'HKG'));
  assert.equal(new Set(DESTS.map((d) => d.id)).size, DESTS.length);
});

test('三碼檢查與自訂目的地', () => {
  assert.equal(normIata(' nrt '), 'NRT');
  assert.equal(normIata('NR'), '');
  assert.equal(normIata('N1T'), '');
  assert.equal(normIata('台北'), '');
  assert.equal(destFor('OSA').sky, 'osaa');
  assert.deepEqual(destFor('cdg'), { id: 'CDG', label: 'CDG', sky: 'cdg', gf: 'CDG' });
  assert.equal(destFor('xx'), null);
});

test('日期計算與檢查', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(daysBetween('2027-01-15', '2027-01-22'), 7);
  const today = '2026-12-14';
  assert.equal(checkTrip({ depart: '', round: false, today }), '請選出發日。');
  assert.equal(checkTrip({ depart: '2026-12-13', round: false, today }), '出發日已經過了，請重選。');
  assert.equal(checkTrip({ depart: '2026-12-14', round: false, today }), '');
  assert.equal(checkTrip({ depart: '2027-01-15', ret: '', round: true, today }), '請選回程日。');
  assert.equal(checkTrip({ depart: '2027-01-15', ret: '2027-01-14', round: true, today }), '回程日要在出發日當天或之後。');
  assert.equal(checkTrip({ depart: '2027-01-15', ret: '2027-01-15', round: true, today }), '', '當天來回可以');
});

// 每種連結各 3 條航線（和 2026-12-14 實測過的格式一致）
test('Skyscanner：單程、來回、國家', () => {
  const one = (from, id, d) => skyscannerUrl({ from, to: destFor(id), depart: d });
  assert.equal(one('TPE', 'NRT', '2027-01-15'), 'https://www.skyscanner.com.tw/transport/flights/tpe/nrt/270115/');
  assert.equal(one('KHH', 'OKA', '2027-04-10'), 'https://www.skyscanner.com.tw/transport/flights/khh/oka/270410/');
  assert.equal(one('TSA', 'TYO', '2027-03-01'), 'https://www.skyscanner.com.tw/transport/flights/tsa/tyoa/270301/');
  assert.equal(skyscannerUrl({ from: 'TPE', to: destFor('SEL'), depart: '2027-01-15', ret: '2027-01-22' }),
    'https://www.skyscanner.com.tw/transport/flights/tpe/sela/270115/270122/');
  assert.equal(skyscannerUrl({ from: 'TPE', to: destFor('MLE'), depart: '2027-04-10', ret: '2027-04-16' }),
    'https://www.skyscanner.com.tw/transport/flights/tpe/mle/270410/270416/');
  assert.equal(one('TPE', 'JP', '2027-01-15'), 'https://www.skyscanner.com.tw/transport/flights/tpe/jp/270115/');
  assert.equal(one('TPE', 'VN', '2027-02-01'), 'https://www.skyscanner.com.tw/transport/flights/tpe/vn/270201/');
});

test('Skyscanner：從 A 進、從 B 出（多城市）', () => {
  const url = skyscannerUrl({ from: 'TPE', to: destFor('LHR'), back: destFor('CDG'), depart: '2027-05-01', ret: '2027-05-20' });
  assert.equal(url, 'https://www.skyscanner.com.tw/transport/d/tpe/2027-05-01/lhr/cdg/2027-05-20/tpe/');
});

test('Google Flights：單程、來回、國家；多城市拆成兩個單程', () => {
  const dec = (u) => decodeURIComponent(new URL(u).searchParams.get('q'));
  assert.equal(dec(googleUrl({ from: 'TPE', to: 'NRT', depart: '2027-01-15' })), 'Flights from TPE to NRT on 2027-01-15 oneway');
  assert.equal(dec(googleUrl({ from: 'TPE', to: 'OSA', depart: '2027-01-15', ret: '2027-01-22' })), 'Flights from TPE to OSA on 2027-01-15 through 2027-01-22');
  assert.equal(dec(googleUrl({ from: 'KHH', to: 'Japan', depart: '2027-01-15' })), 'Flights from KHH to Japan on 2027-01-15 oneway');
  const u = new URL(googleUrl({ from: 'TPE', to: 'MLE', depart: '2027-04-10', ret: '2027-04-16' }));
  assert.equal(u.origin + u.pathname, 'https://www.google.com/travel/flights');
  assert.equal(u.searchParams.get('hl'), 'zh-TW');
  assert.equal(u.searchParams.get('curr'), 'TWD');

  const links = tripLinks({ from: 'TPE', to: destFor('LHR'), back: destFor('CDG'), depart: '2027-05-01', ret: '2027-05-20' });
  assert.deepEqual(links.google.map((g) => [g.label, dec(g.url)]), [
    ['去程', 'Flights from TPE to LHR on 2027-05-01 oneway'],
    ['回程', 'Flights from CDG to TPE on 2027-05-20 oneway']
  ]);
  assert.equal(tripLinks({ from: 'TPE', to: destFor('OKA'), depart: '2027-04-10' }).google.length, 1);
});

test('行程摘要', () => {
  assert.equal(tripSummary({ from: 'TPE', to: destFor('OSA'), depart: '2027-01-15' }), 'TPE → OSA（大阪） 1/15 單程');
  assert.equal(tripSummary({ from: 'TPE', to: destFor('JP'), depart: '2027-01-15', ret: '2027-01-22' }), 'TPE ⇄ JP（日本） 1/15–1/22 來回');
  assert.equal(tripSummary({ from: 'TPE', to: destFor('CDG'), depart: '2027-01-15' }), 'TPE → CDG 1/15 單程');
  assert.equal(tripSummary({ from: 'TPE', to: destFor('LHR'), back: destFor('CDG'), depart: '2027-05-01', ret: '2027-05-20' }), 'TPE → LHR 5/1；CDG → TPE 5/20');
});

test('月份解析與顯示', () => {
  assert.deepEqual(parseMonths('3-5,12'), [3, 4, 5, 12]);
  assert.deepEqual(parseMonths('12-2'), [1, 2, 12], '跨年');
  assert.deepEqual(parseMonths('3、4、5月'), [3, 4, 5]);
  assert.deepEqual(parseMonths('9 ~ 10, 2～3'), [2, 3, 9, 10]);
  assert.deepEqual(parseMonths('5–6，9'), [5, 6, 9]);
  assert.deepEqual(parseMonths('全年').length, 12);
  assert.deepEqual(parseMonths('13, abc, 0-2'), [], '看不懂的略過');
  assert.deepEqual(parseMonths(9), [9], '試算表給數字也可以');
  assert.deepEqual(parseMonths(''), []);
  assert.equal(formatMonths([3, 4, 5, 12]), '3–5、12');
  assert.equal(formatMonths([1, 2, 12]), '12–2');
  assert.equal(formatMonths([1, 2, 6, 12]), '6、12–2');
  assert.equal(formatMonths([9]), '9');
  assert.equal(formatMonths(parseMonths('全年')), '全年');
  assert.equal(formatMonths([]), '');
  assert.equal(parseDays('60-65'), 60);
  assert.equal(parseDays(' 8 '), 8);
  assert.equal(parseDays(''), 0);
});

// 虛構的清單（不是擁有者的資料）
const ROWS = [
  { order: '1', continent: '測試洲甲', place: '虛構島', country: '甲國', purpose: '潛水', best: '3-5', ok: '12-2,6', note: '8–9 月有颱風', days: '6', arrive: 'aaa', ret: '', via: '經 BBB 轉機' },
  { order: '2', continent: '測試洲甲', place: '雪山鎮', country: '乙國', purpose: '滑雪', best: '1-2', ok: '12,3', note: '', days: '5', arrive: 'CCC', ret: '', via: '' },
  { order: '10', continent: '測試洲乙', place: '極光村', country: '丙國', purpose: '極光', best: '9,2-3', ok: '8,11-1,4', note: '', days: '6', arrive: 'DDD', ret: '', via: '' },
  { order: '20', continent: '大旅行洲', place: '環遊大旅行', country: '多國', purpose: '', best: '9', ok: '8', note: '', days: '60-65', arrive: 'EEE', ret: 'FFF', via: '從 EEE 進、FFF 出' },
  { order: '5', continent: '測試洲乙', place: '沒有三碼的地方', country: '', purpose: '', best: '3', ok: '3,4', note: '', days: '', arrive: '不知道', ret: '', via: '' },
  { order: '', continent: '', place: '', best: '1' }   // 沒有地點：略過
];

test('Bucket List：整理後端資料', () => {
  const items = normalizeBucket(ROWS);
  assert.equal(items.length, 5);
  const isle = items[0];
  assert.equal(isle.arrive, 'AAA', '三碼轉大寫');
  assert.deepEqual(isle.best, [3, 4, 5]);
  assert.deepEqual(isle.ok, [1, 2, 6, 12]);
  assert.equal(items[3].days, '60–65');
  assert.equal(items[3].daysNum, 60);
  assert.equal(items[3].ret, 'FFF');
  assert.equal(items[4].arrive, '', '不是三碼就空白（讓使用者自己填）');
  assert.deepEqual(items[4].ok, [4], '同一個月同時寫在最適合和可以接受：算最適合');
  assert.equal(normalizeBucket(null).length, 0);
});

test('Bucket List：依月份篩選、依洲分組、最適合在前', () => {
  const items = normalizeBucket(ROWS);
  const mar = forMonth(items, 3);
  assert.deepEqual(mar.groups.map((g) => g.continent), ['測試洲甲', '測試洲乙']);
  assert.deepEqual(mar.groups[0].items.map((x) => [x.place, x.fit]), [['虛構島', 'best'], ['雪山鎮', 'ok']]);
  assert.deepEqual(mar.groups[1].items.map((x) => [x.place, x.fit]), [['沒有三碼的地方', 'best'], ['極光村', 'best']], '同為最適合時依排序（5 在 10 前面）');
  assert.equal(mar.best, 3);
  assert.equal(mar.ok, 1);

  const sep = forMonth(items, 9);
  assert.deepEqual(sep.groups.map((g) => [g.continent, g.items.map((x) => x.place)]), [['測試洲乙', ['極光村']], ['大旅行洲', ['環遊大旅行']]]);
  const jul = forMonth(items, 7);
  assert.equal(jul.groups.length, 0);
});

test('Bucket List：在試算表改月份，篩選結果跟著變', () => {
  const changed = ROWS.map((r) => (r.place === '雪山鎮' ? { ...r, best: '7', ok: '' } : r));
  assert.ok(!forMonth(normalizeBucket(ROWS), 7).groups.length);
  assert.deepEqual(forMonth(normalizeBucket(changed), 7).groups[0].items.map((x) => x.place), ['雪山鎮']);
  assert.ok(!forMonth(normalizeBucket(changed), 1).groups.some((g) => g.items.some((x) => x.place === '雪山鎮')));
});

test('Bucket List 總覽：全部地點依洲分組、組內依排序', () => {
  const items = normalizeBucket(ROWS);
  const ov = overview(items);
  assert.equal(ov.total, 5);
  assert.deepEqual(ov.groups.map((g) => [g.continent, g.items.map((x) => x.place)]), [
    ['測試洲甲', ['虛構島', '雪山鎮']],
    ['測試洲乙', ['沒有三碼的地方', '極光村']],
    ['大旅行洲', ['環遊大旅行']]
  ]);
  assert.equal(items[0].place, '虛構島', '不會改到原本的陣列順序');
  assert.deepEqual(overview([]).groups, []);
});

test('從總覽點地點：預填從這個月起第一個適合的月份', () => {
  const [isle, snow, aurora, trip, noCode] = normalizeBucket(ROWS);
  assert.equal(nextGoodMonth(isle, '2026-12-15'), 3, '最適合 3–5：12 月看 → 隔年 3 月');
  assert.equal(nextGoodMonth(isle, '2026-04-10'), 4, '這個月就最適合 → 這個月');
  assert.equal(nextGoodMonth(snow, '2026-12-15'), 1);
  assert.equal(nextGoodMonth(aurora, '2026-04-01'), 9);
  assert.equal(nextGoodMonth(trip, '2026-10-01'), 9, '只有 9 月最適合：跨到明年 9 月');
  assert.equal(nextGoodMonth({ best: [], ok: [6] }, '2026-12-15'), 6, '沒有最適合就找可以接受');
  assert.equal(nextGoodMonth({ best: [], ok: [] }, '2026-12-15'), 12, '都沒有就用這個月');
  assert.equal(noCode.place, '沒有三碼的地方');
});

test('預先填的日期', () => {
  assert.deepEqual(defaultDates(9, 11, '2026-12-14'), { depart: '2027-09-01', ret: '2027-09-11' });
  assert.deepEqual(defaultDates(12, 5, '2026-12-14'), { depart: '2026-12-15', ret: '2026-12-19' }, '這個月：明天出發');
  assert.deepEqual(defaultDates(1, 0, '2026-12-14'), { depart: '2027-01-01', ret: '2027-01-07' }, '沒有天數：7 天');
  assert.deepEqual(defaultDates(9, 60, '2026-12-14'), { depart: '2027-09-01', ret: '2027-10-30' });
});

test('本機快取與時間標示', () => {
  assert.equal(parseBucketCache('not json'), null);
  assert.equal(parseBucketCache('{"rows":1}'), null);
  assert.deepEqual(parseBucketCache('{"rows":[],"fetchedAt":"2026-12-14T09:12:00+08:00"}'), { rows: [], fetchedAt: '2026-12-14T09:12:00+08:00', alertsAt: 0 });
  assert.equal(parseBucketCache('{"rows":[],"alertsAt":1765400000000}').alertsAt, 1765400000000);
  assert.equal(fetchedLabel('2026-12-14T09:12:00+08:00', '2026-12-14'), '今天 09:12');
  assert.equal(fetchedLabel('2026-12-13T21:05:00+08:00', '2026-12-14'), '12/13 21:05');
  assert.equal(fetchedLabel('', '2026-12-14'), '');
});

// ── 後端 ──
function loadGas(extra = {}) {
  const SRC = fs.readdirSync(new URL('../apps-script/', import.meta.url))
    .filter((f) => f.endsWith('.gs')).sort().map((f) => read('../apps-script/' + f)).join('\n');
  const ctx = vm.createContext({ console: { log() {}, error() {} }, ...extra });
  vm.runInContext(SRC, ctx);
  return ctx;
}

test('後端：bucket.list 已註冊、有每日上限，欄位和工作表標題一致', () => {
  const g = loadGas();
  const def = vm.runInContext("ACTIONS['bucket.list']", g);
  assert.ok(def && typeof def.handler === 'function');
  assert.ok(def.limit > 0 && def.limit <= 300);
  const header = vm.runInContext('SHEETS_.bucket_list', g);
  const fields = vm.runInContext('BUCKET_FIELDS_', g);
  assert.equal(header.length, fields.length);
  assert.deepEqual(Array.from(vm.runInContext('SHEET_TEXT_COLS_.bucket_list', g)), [6, 7, 9], '月份和天數欄設成純文字');
  assert.equal(header[5].startsWith('最適合月份'), true);
  assert.equal(header[8], '建議天數');
});

test('後端：bucketRows_ 去空白、跳過沒有地點與停用的列', () => {
  const g = loadGas();
  const date = vm.runInContext('new Date(2027, 2, 5)', g);
  const rows = [
    [1, ' 測試洲甲 ', '虛構島', '甲國', '潛水', '3-5', '12-2,6', '', 6, 'aaa', '', '經 BBB', ''],
    ['', '測試洲甲', '', '', '', '1', '', '', '', '', '', '', ''],
    [2, '測試洲甲', '停用島', '', '', '1', '', '', '', '', '', '', false],
    [3, '測試洲乙', '關掉的', '', '', '1', '', '', '', '', '', '', '否'],
    [4, '測試洲乙', '日期月份', '', '', date, '9', '', '60-65', 'EEE', 'FFF', '', true],
    [5, '測試洲乙', '短列']
  ];
  const out = JSON.parse(JSON.stringify(g.bucketRows_(rows)));
  assert.deepEqual(out.map((r) => r.place), ['虛構島', '日期月份', '短列']);
  assert.deepEqual(out[0], { order: '1', continent: '測試洲甲', place: '虛構島', country: '甲國', purpose: '潛水', best: '3-5', ok: '12-2,6', note: '', days: '6', arrive: 'aaa', ret: '', via: '經 BBB' });
  assert.equal(out[1].best, '', '被轉成日期的月份當成空白');
  assert.equal(out[1].days, '60-65');
  assert.equal(out[2].best, '');
  assert.ok(!('enabled' in out[0]));
});

test('後端：bucketList_ 先試 Sheets API 一次讀，沒有就直接讀工作表', () => {
  const data = [['排序'], [1, '洲', '地點甲', '', '', '3', '', '', '5', 'AAA', '', '', '']];
  let getValues = 0;
  const g = loadGas({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === 'SHEET_ID' ? 'id' : null) }) },
    Utilities: { formatDate: () => '2026-12-14T09:12:00+08:00' },
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (n) => (n === 'bucket_list' ? {
          getLastRow: () => data.length,
          getRange: (r, c, nr, nc) => ({ getValues: () => { getValues++; return data.slice(r - 1, r - 1 + nr).map((row) => { const x = row.slice(0, nc); while (x.length < nc) x.push(''); return x; }); } })
        } : null)
      })
    }
  });
  const res = JSON.parse(JSON.stringify(g.bucketList_()));
  assert.deepEqual(res.rows.map((r) => r.place), ['地點甲']);
  assert.equal(res.fetchedAt, '2026-12-14T09:12:00+08:00');
  assert.equal(getValues, 1, '沒開 Sheets API：照舊讀');
});

test('旅遊警示：整理後端資料、標籤取全國等級最高的', () => {
  const raw = [
    { name: '甲國', none: false, country: { level: 3, name: '甲國', date: '2026-12-11', link: 'https://www.boca.gov.tw/a' }, regions: [{ level: 4, name: '甲國', region: '北方', link: 'https://evil.example/' }] },
    { name: '乙國', none: false, country: { level: 9, name: '乙國' }, regions: [] },
    { name: '丙國', none: false, country: { level: 2, name: '丙國', date: 'bad' }, regions: 'x' },
    { name: '南極', none: true, country: null, regions: [] },
    { name: '' }
  ];
  const a = normalizeAlerts(raw);
  assert.equal(a.length, 4, '沒有名稱的丟掉');
  assert.equal(a[0].regions[0].link, '', '不是外交部的網址不留');
  assert.equal(a[1].country, null, '等級不是 1～4 就當沒有');
  assert.equal(a[2].country.date, '');
  assert.deepEqual(a[2].regions, []);
  assert.equal(a[3].none, true);
  assert.deepEqual(alertBadge(a), { level: 3, label: '第三級 避免前往' }, '特定地區的第四級不算進標籤');
  assert.equal(alertBadge([a[3]]), null, '只有「外交部沒有這一項」：不顯示標籤');
  assert.equal(alertBadge([]), null);
  assert.deepEqual(normalizeAlerts(undefined), [], '舊快取沒有 alerts');
  assert.deepEqual(Object.keys(ALERT_SHORT), ['1', '2', '3', '4']);
  const item = normalizeBucket([{ ...ROWS[0], alerts: raw }])[0];
  assert.equal(alertBadge(item.alerts).level, 3, 'normalizeBucket 會帶上 alerts');
});

test('機票優惠：兩個擁有者指定的網站，網址不帶分享追蹤參數', () => {
  assert.deepEqual(DEAL_SITES.map((d) => d.id), ['fb', 'ig']);
  for (const d of DEAL_SITES) {
    const u = new URL(d.url);
    assert.equal(u.protocol, 'https:');
    assert.equal(u.search, '', d.id);
  }
  assert.equal(new URL(DEAL_SITES[0].url).hostname, 'www.facebook.com');
  assert.equal(new URL(DEAL_SITES[1].url).hostname, 'www.instagram.com');
});
