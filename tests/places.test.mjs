// 店家頁（docs/js/lib/places.js）：轉盤項目、關鍵字、地圖網址、轉盤角度
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FOOD, DRINK, BUDGETS, buildQuery, mapUrls, pickIndex, spinTarget, indexAtRotation, isBudget
} from '../docs/js/lib/places.js';

test('轉盤項目：食物 30 格、飲料 19 家，標籤不重複', () => {
  assert.equal(FOOD.length, 30);
  assert.equal(DRINK.length, 19);
  assert.ok(DRINK.some((x) => x.label === '日出茶太'));
  // 店名太短的用全名搜尋，轉盤上仍顯示短名
  const q = (label) => DRINK.find((x) => x.label === label)?.q;
  assert.equal(q('大茗'), '大茗本位製茶堂');
  assert.equal(q('青山'), '青山 PeakTea');
  assert.equal(q('有飲'), '有飲 Youin');
  for (const gone of ['春水堂', '茶之魔手', '八曜和茶', 'UG樂己', '珍煮丹', '大苑子']) {
    assert.ok(!DRINK.some((x) => x.label === gone), `擁有者拿掉的：${gone}`);
  }
  for (const list of [FOOD, DRINK]) {
    assert.equal(new Set(list.map((x) => x.label)).size, list.length);
    for (const it of list) {
      assert.ok(['search', 'name', 'joke'].includes(it.kind), it.label);
      if (it.kind === 'joke') assert.ok(it.msg, `${it.label} 要有訊息`);
      else assert.ok(it.q && it.q.trim(), `${it.label} 要有關鍵字`);
    }
  }
  assert.deepEqual(FOOD.filter((x) => x.kind === 'joke').map((x) => x.label), ['隨便', '睡著就不餓了', '吃土']);
  assert.ok(DRINK.every((x) => x.kind === 'name'), '飲料都是店名');
});

test('buildQuery：只有一般類別加價位', () => {
  const beef = FOOD.find((x) => x.label === '牛肉麵');
  assert.equal(buildQuery(beef, 'any'), '牛肉麵');
  assert.equal(buildQuery(beef, 'cheap'), '平價 牛肉麵');
  assert.equal(buildQuery(beef, 'mid'), '中價位 牛肉麵');
  assert.equal(buildQuery(beef, 'high'), '高級 牛肉麵');
  assert.equal(buildQuery(beef, 'xxx'), '牛肉麵', '不認得的價位當不限');
  assert.equal(buildQuery(FOOD.find((x) => x.label === '炒/燴飯'), 'cheap'), '平價 炒飯', '擁有者指定只搜炒飯');
  assert.equal(buildQuery(FOOD.find((x) => x.label === '炒/乾麵'), 'any'), '乾麵');
  assert.equal(buildQuery(FOOD.find((x) => x.label === '鹹酥雞/雞排'), 'any'), '雞排');
  assert.equal(buildQuery(FOOD.find((x) => x.label === '先吃甜點'), 'any'), '甜點');
  assert.equal(buildQuery(FOOD.find((x) => x.label === '麥當勞'), 'high'), '麥當勞', '店名不加價位');
  assert.equal(buildQuery(DRINK.find((x) => x.label === '50嵐'), 'cheap'), '50嵐');
  assert.equal(buildQuery(FOOD.find((x) => x.label === '吃土'), 'cheap'), '', '搞笑格不搜尋');
});

test('isBudget', () => {
  assert.deepEqual(BUDGETS.map((b) => b.label), ['不限', '平價', '中價位', '高級']);
  assert.equal(isBudget('cheap'), true);
  assert.equal(isBudget('free'), false);
});

test('mapUrls：三種網址、關鍵字有編碼', () => {
  const u = mapUrls('平價 炒飯 燴飯');
  const enc = '%E5%B9%B3%E5%83%B9%20%E7%82%92%E9%A3%AF%20%E7%87%B4%E9%A3%AF';
  assert.equal(u.google, `comgooglemaps://?q=${enc}`);
  assert.equal(u.apple, `maps://?q=${enc}`);
  assert.equal(u.web, `https://www.google.com/maps/search/?api=1&query=${enc}`);
  assert.equal(mapUrls('A&B/C').web, 'https://www.google.com/maps/search/?api=1&query=A%26B%2FC');
});

test('pickIndex：範圍內、每格都抽得到', () => {
  assert.equal(pickIndex(30, 0), 0);
  assert.equal(pickIndex(30, 0.999999), 29);
  assert.equal(pickIndex(30, 1), 29, '防呆');
  const seen = new Set();
  for (let k = 0; k < 30; k++) seen.add(pickIndex(30, (k + 0.5) / 30));
  assert.equal(seen.size, 30);
});

test('spinTarget：停下時指針指到抽中的格子，而且一定往前轉', () => {
  for (const n of [30, 12]) {
    let cur = 0;
    for (let i = 0; i < n; i++) {
      for (const jitter of [-0.5, -0.2, 0, 0.3, 0.5]) {
        const t = spinTarget(cur, i, n, 5, jitter);
        assert.ok(t >= cur + 5 * 360, '至少轉 5 圈');
        assert.ok(t < cur + 6 * 360);
        assert.equal(indexAtRotation(t, n), i, `n=${n} i=${i} jitter=${jitter}`);
        cur = t;
      }
    }
  }
});
