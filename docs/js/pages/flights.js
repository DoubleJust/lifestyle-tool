// 機票（F2-A）：產生 Skyscanner／Google Flights 搜尋連結。
// 「一般搜尋」全在前端；「Bucket List」的清單是擁有者的個人資料，存在後端試算表 bucket_list，
// 透過 bucket.list 讀取、快取在本機（lt.flights.bucket），沒網路時先顯示快取。
import { h, card } from '../ui.js';
import * as store from '../store.js';
import { call, ApiError } from '../api.js';
import { todayTaipei } from '../lib/events.js';
import {
  ORIGINS, DEFAULT_ORIGIN, DESTS, GF_HOME, normIata, destFor, addDays, checkTrip,
  tripLinks, tripSummary, normalizeBucket, forMonth, formatMonths, defaultDates,
  parseBucketCache, fetchedLabel, overview, nextGoodMonth,
  ALERT_FULL, alertBadge, BOCA_LIST_URL, DEAL_SITES
} from '../lib/flights.js';
import { fmtTime } from '../lib/health.js';

const MODES = [
  { id: 'search', label: '🔎 一般搜尋' },
  { id: 'bucket', label: '🌍 Bucket List' }
];

function readJson(key) {
  try { return JSON.parse(store.get(key, '') || 'null'); } catch { return null; }
}

/** 搜尋按鈕：Skyscanner（橘色）、Google Flights（細框；從別處回來時拆成去程／回程），最後一行是 Google 的退路 */
function linkButtons(trip) {
  const links = tripLinks(trip);
  const out = [h('a', { class: 'map-btn main', href: links.sky, target: '_blank', rel: 'noopener' }, '在 Skyscanner 查 ↗')];
  for (const g of links.google) {
    out.push(h('a', { class: 'map-btn sub', href: g.url, target: '_blank', rel: 'noopener' },
      g.label ? `在 Google Flights 查${g.label} ↗` : '在 Google Flights 查 ↗'));
  }
  out.push(h('p', { class: 'pl-web' }, 'Google 沒帶入搜尋條件？', h('a', { href: GF_HOME, target: '_blank', rel: 'noopener' }, '改開 Google Flights 首頁')));
  return out;
}

function codeInput(value, placeholder, oninput) {
  return h('input', {
    type: 'text', class: 'fl-code', value, placeholder, maxlength: '3',
    autocapitalize: 'characters', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', oninput
  });
}

export function mount(view) {
  let mode = store.get('flights.mode', 'search');
  if (!MODES.some((m) => m.id === mode)) mode = 'search';

  const modeBtns = MODES.map((m) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(m.id === mode),
    onclick: () => { if (m.id !== mode) { mode = m.id; store.set('flights.mode', mode); renderMode(); } }
  }, m.label));
  // 機票優惠（擁有者 2026-12-15 指定的兩個社群）：點了跳出視窗選要開哪一個
  const dealBtn = h('button', { type: 'button', class: 'chip fl-deal-btn', onclick: () => openDeals() }, '🔥 優惠');
  const modeRow = h('div', { class: 'chips fl-mode' }, modeBtns, dealBtn);

  const searchBox = h('div');
  const bucketBox = h('div');
  view.append(modeRow, searchBox, bucketBox);

  // ═════ 一般搜尋 ═════
  const today = () => todayTaipei();
  const last = readJson('flights.last') || {};
  const s = {
    round: last.round === true,                           // 擁有者定案：預設單程
    from: normIata(last.from) || DEFAULT_ORIGIN,
    dest: typeof last.dest === 'string' && destFor(last.dest) ? last.dest : 'TYO',
    depart: '', ret: ''
  };
  // 記住的日期已經過了就重設
  if (typeof last.depart === 'string' && last.depart >= today()) {
    s.depart = last.depart;
    if (typeof last.ret === 'string' && last.ret >= last.depart) s.ret = last.ret;
  }
  if (!s.depart) s.depart = addDays(today(), 14);
  if (!s.ret) s.ret = addDays(s.depart, 5);

  const saveSearch = () => store.set('flights.last', JSON.stringify(s));

  const tripChips = h('div', { class: 'chips' });
  const fromChips = h('div', { class: 'chips' });
  const destChips = h('div', { class: 'chips' });
  const fromCustom = codeInput(ORIGINS.some((o) => o.code === s.from) ? '' : s.from, '其他三碼', (e) => {
    const code = normIata(e.target.value);
    if (code) { s.from = code; renderSearch(); }
  });
  const destCustom = codeInput(DESTS.some((d) => d.id === s.dest) ? '' : s.dest, '其他三碼', (e) => {
    const code = normIata(e.target.value);
    if (code) { s.dest = code; renderSearch(); }
  });
  const departIn = h('input', { type: 'date', value: s.depart, onchange: (e) => { s.depart = e.target.value; renderSearch(); } });
  const retIn = h('input', { type: 'date', value: s.ret, onchange: (e) => { s.ret = e.target.value; renderSearch(); } });
  const retWrap = h('div', {}, h('label', {}, '回程日'), retIn);
  const searchOut = h('div', { 'aria-live': 'polite' });

  searchBox.append(card(null,
    h('div', { class: 'fl-group' }, h('span', { class: 'fl-group-label' }, '行程'), tripChips),
    h('div', { class: 'fl-group' }, h('span', { class: 'fl-group-label' }, '出發'), fromChips),
    h('div', { class: 'fl-group' }, h('span', { class: 'fl-group-label' }, '目的地'), destChips),
    h('div', { class: 'grid2 fl-dates' }, h('div', {}, h('label', {}, '出發日'), departIn), retWrap),
    searchOut,
    h('p', { class: 'form-note' }, '選國家時：Skyscanner 會打開「探索○○」並帶入日期；Google Flights 只能打開探索地圖，日期要自己選。')
  ));

  function chip(label, on, onclick) {
    return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick }, label);
  }

  // 按鈕只建立一次，之後只改 aria-pressed（重建會讓正在輸入的三碼框失去焦點、iPhone 鍵盤收起來）
  const tripBtns = [false, true].map((round) => chip(round ? '來回' : '單程', false, () => { s.round = round; renderSearch(); }));
  const fromBtns = ORIGINS.map((o) => chip(o.label, false, () => { s.from = o.code; fromCustom.value = ''; renderSearch(); }));
  const destBtns = DESTS.map((d) => chip(d.label, false, () => { s.dest = d.id; destCustom.value = ''; renderSearch(); }));
  tripChips.append(...tripBtns);
  fromChips.append(...fromBtns, fromCustom);
  destChips.append(...destBtns, destCustom);

  function renderSearch() {
    tripBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(s.round === (i === 1))));
    fromBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(s.from === ORIGINS[i].code)));
    destBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(s.dest === DESTS[i].id)));
    retWrap.hidden = !s.round;
    saveSearch();

    const to = destFor(s.dest);
    const err = checkTrip({ depart: s.depart, ret: s.ret, round: s.round, today: today() });
    if (err || !to) {
      searchOut.replaceChildren(h('p', { class: 'status warn' }, err || '請選目的地。'));
      return;
    }
    const trip = { from: s.from, to, depart: s.depart, ret: s.round ? s.ret : null };
    searchOut.replaceChildren(h('p', { class: 'pl-query' }, '搜尋', h('b', {}, tripSummary(trip))), ...linkButtons(trip));
  }

  // ═════ Bucket List ═════
  const blPrefs = readJson('flights.bl') || {};
  let month = Number.isInteger(blPrefs.month) && blPrefs.month >= 1 && blPrefs.month <= 12 ? blPrefs.month : 0;
  let blFrom = normIata(blPrefs.from) || DEFAULT_ORIGIN;
  const saveBl = () => store.set('flights.bl', JSON.stringify({ month, from: blFrom }));

  const cached = parseBucketCache(store.get('flights.bucket', ''));
  let items = cached ? normalizeBucket(cached.rows) : null;
  let fetchedAt = cached ? cached.fetchedAt : '';
  let alertsAt = cached ? cached.alertsAt : 0;   // 後端最後一次成功抓到外交部警示的時間（毫秒）
  let loading = false;
  let loadError = '';     // 讀不到時要顯示的文字
  let needToken = false;
  let loadedOnce = false;
  let alive = true;

  const monthChips = h('div', { class: 'fl-months' });
  const blStatus = h('p', { class: 'form-note' });
  const blList = h('div');
  // 「總覽」＝month 0：不看月份，列出全部地點的推薦月份與天數（2026-12-15 擁有者選樣板 B）
  const ovBtn = h('button', {
    type: 'button', class: 'fl-ov-btn', 'aria-pressed': 'false',
    onclick: () => { month = 0; saveBl(); renderBucket(); }
  }, '📋 總覽');
  bucketBox.append(h('section', { class: 'card' }, h('h2', { class: 'fl-h2' }, h('span', {}, '想在幾月出發？'), ovBtn), monthChips, blStatus), blList);

  async function loadBucket() {
    if (loading) return;
    loading = true;
    loadError = '';
    needToken = false;
    renderBucket();
    try {
      const data = await call('bucket.list');
      if (!alive) return;
      const rows = Array.isArray(data?.rows) ? data.rows : [];
      fetchedAt = typeof data?.fetchedAt === 'string' ? data.fetchedAt : '';
      alertsAt = Number(data?.alertsAt) || 0;
      store.set('flights.bucket', JSON.stringify({ rows, fetchedAt, alertsAt }));
      items = normalizeBucket(rows);
    } catch (err) {
      if (!alive) return;
      console.warn('bucket.list', err);
      if (err instanceof ApiError && (err.code === 'NO_TOKEN' || err.code === 'AUTH')) needToken = true;
      loadError = err instanceof ApiError ? err.message : '讀取失敗，請稍後再試。';
    } finally {
      loading = false;
      loadedOnce = true;
      if (alive) renderBucket();
    }
  }

  function renderBucket() {
    monthChips.replaceChildren(...Array.from({ length: 12 }, (_, i) => i + 1).map((m) => chip(`${m}月`, m === month, () => {
      month = m; saveBl(); renderBucket();
    })));
    ovBtn.setAttribute('aria-pressed', String(!month));

    // 狀態列
    const parts = [];
    if (items && month) {
      const r = forMonth(items, month);
      parts.push(`${month} 月適合 ${r.best + r.ok} 個地點（最適合 ${r.best}、可以接受 ${r.ok}）。`);
    } else if (items && !month) {
      parts.push(`總覽：${items.length} 個地點的推薦月份與天數。點地點可以查機票；選月份只看那個月適合的。`);
    }
    if (fetchedAt) parts.push(`資料：${fetchedLabel(fetchedAt, today())}`);
    if (items) parts.push(alertsAt ? `旅遊警示：外交部資料 ${fmtTime(alertsAt)} 抓取（每天早上 6 點）。` : '旅遊警示：還沒抓到外交部資料。');
    if (loading) parts.push(items ? '更新中…' : '讀取中…');
    const refresh = !loading && loadedOnce
      ? h('button', { type: 'button', class: 'chip fl-refresh', onclick: loadBucket }, '重新整理')
      : null;
    blStatus.replaceChildren(parts.join(' '), refresh ? ' ' : '', refresh);

    const nodes = [];
    if (needToken) {
      nodes.push(card(null,
        h('p', { class: 'status warn' }, items ? '這是之前存在手機上的資料。' : 'Bucket List 存在後端，要先設定 token 才能讀取。'),
        h('a', { class: 'chip-link', href: '#settings' }, '到設定頁輸入 token ›')));
    } else if (loadError) {
      nodes.push(h('p', { class: `status ${items ? 'warn' : 'bad'} fl-note` },
        items ? `${loadError} 先顯示 ${fetchedLabel(fetchedAt, today()) || '之前'} 的資料。` : loadError));
    }
    if (items && month) {
      const r = forMonth(items, month);
      if (!r.groups.length) nodes.push(h('p', { class: 'muted fl-note' }, `${month} 月沒有適合的地點。可以在試算表 bucket_list 的月份欄調整。`));
      for (const g of r.groups) {
        nodes.push(h('h3', { class: 'bl-cont' }, g.continent, h('span', { class: 'count' }, String(g.items.length))));
        for (const it of g.items) nodes.push(placeCard(it));
      }
    } else if (items && items.length) {
      for (const g of overview(items).groups) {
        nodes.push(h('h3', { class: 'bl-cont' }, g.continent, h('span', { class: 'count' }, String(g.items.length))));
        nodes.push(h('section', { class: 'card bl-ov-card' }, g.items.map(overviewRow)));
      }
    } else if (items && !items.length && !loading) {
      nodes.push(h('p', { class: 'muted fl-note' }, '清單是空的：請在試算表 bucket_list 新增地點。'));
    }
    blList.replaceChildren(...nodes);
  }

  function placeCard(it) {
    const tags = [
      h('span', { class: `tag ${it.fit === 'best' ? 'best' : 'ok'}` }, it.fit === 'best' ? '最適合' : '可以接受'),
      it.purpose ? h('span', { class: 'tag' }, it.purpose) : null,
      it.country ? h('span', { class: 'tag' }, it.country) : null,
      it.arrive ? h('span', { class: 'tag' }, it.ret ? `${it.arrive} 進 → ${it.ret} 出` : it.arrive) : null,
      alertTag(it)
    ];
    return h('button', { type: 'button', class: 'bl-place', onclick: () => openPlace(it) },
      h('span', { class: 'bl-top' }, h('span', { class: 'bl-name' }, it.place), it.days ? h('span', { class: 'bl-days' }, `${it.days} 天`) : null),
      h('span', { class: 'tags' }, tags),
      it.via && it.ret ? h('span', { class: 'bl-note' }, it.via) : null);
  }

  /** 總覽的一列：地點＋國家・目的、天數；下一行是最適合／可以接受的月份 */
  function overviewRow(it) {
    const best = formatMonths(it.best);
    const ok = formatMonths(it.ok);
    const sub = [it.country, it.purpose].filter(Boolean).join('・');
    const months = [];
    if (best) months.push('最適合 ', h('b', {}, `${best} 月`));
    if (ok) months.push(best ? '　' : '', `可以接受 ${ok} 月`);
    if (!best && !ok) months.push('還沒填月份');
    return h('button', { type: 'button', class: 'bl-ov-row', onclick: () => openPlace(it, nextGoodMonth(it, today())) },
      h('span', { class: 'bl-ov-head' },
        h('span', { class: 'bl-ov-name' }, it.place, sub ? h('span', { class: 'bl-ov-country' }, sub) : null),
        it.days ? h('span', { class: 'bl-ov-days' }, `${it.days} 天`) : null),
      h('span', { class: 'bl-ov-months' }, h('span', {}, months), alertTag(it)));
  }

  /** 外交部旅遊警示標籤（全國等級，多國取最高）；沒有資料就不顯示 */
  function alertTag(it) {
    const b = alertBadge(it.alerts);
    return b ? h('span', { class: `al l${b.level}` }, b.label) : null;
  }

  /** 視窗裡的完整警示：每個國家一行，特定地區另列，附外交部原頁連結 */
  function alertBox(it) {
    if (!it.alerts.length) return null;
    const multi = it.alerts.length > 1;
    const line = (a, where) => h('div', { class: 'al-line' },
      h('span', { class: `al l${a.level}` }, ALERT_FULL[a.level]),
      h('span', { class: 'al-where' }, [where, a.date].filter(Boolean).join('・'), ' ',
        h('a', { href: a.link || BOCA_LIST_URL, target: '_blank', rel: 'noopener' }, '原頁 ↗')));
    const rows = [];
    for (const t of it.alerts) {
      if (t.none) { rows.push(h('p', { class: 'al-sub' }, `${t.name}：外交部沒有這一項。`)); continue; }
      if (!t.country) { rows.push(h('p', { class: 'al-sub' }, `${t.name}：找不到外交部資料，請檢查試算表的「國家」欄。`)); }
      else rows.push(line(t.country, t.name));
      for (const r of t.regions) rows.push(line(r, r.region || r.name));
    }
    const hasRegion = it.alerts.some((t) => t.regions.length);
    return h('div', { class: 'al-box' },
      h('h3', {}, `外交部旅遊警示（${alertsAt ? fmtTime(alertsAt) + ' 抓取，' : ''}每天早上 6 點更新）`),
      ...rows,
      hasRegion || multi ? h('p', { class: 'al-sub' }, multi ? '標籤顯示各國全國等級裡最高的；特定地區列在這裡。' : '標籤只顯示全國等級；特定地區列在這裡。') : null);
  }

  // ── 點地點跳出的視窗 ──
  const modal = h('div', { class: 'pl-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fl-modal-name', hidden: true });
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  const onKey = (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); };
  document.addEventListener('keydown', onKey);
  document.body.append(modal);

  function openPlace(it, m = month) {
    const d = defaultDates(m, it.daysNum, today());
    const f = { depart: d.depart, ret: d.ret, from: blFrom, arrive: it.arrive, back: it.ret };
    const out = h('div', { 'aria-live': 'polite' });

    const update = () => {
      const from = normIata(f.from);
      const arrive = normIata(f.arrive);
      const back = it.ret ? normIata(f.back) : '';
      let err = checkTrip({ depart: f.depart, ret: f.ret, round: true, today: today() });
      if (!err && !from) err = '出發機場請填 3 個英文字母（例如 TPE）。';
      if (!err && !arrive) err = '抵達機場請填 3 個英文字母。';
      if (!err && it.ret && !back) err = '回程出發的機場請填 3 個英文字母。';
      if (err) { out.replaceChildren(h('p', { class: 'status warn' }, err)); return; }
      if (from !== blFrom) { blFrom = from; saveBl(); }
      const trip = { from, to: destFor(arrive), depart: f.depart, ret: f.ret, back: back ? destFor(back) : null };
      out.replaceChildren(h('p', { class: 'pl-query' }, '搜尋', h('b', {}, tripSummary(trip))), ...linkButtons(trip));
    };

    const dateIn = (key) => h('input', { type: 'date', value: f[key], onchange: (e) => { f[key] = e.target.value; update(); } });
    const iata = (key) => h('input', {
      type: 'text', value: f[key], maxlength: '3', autocapitalize: 'characters', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false',
      oninput: (e) => { f[key] = e.target.value; update(); }
    });

    const kicker = [it.continent, it.country, it.days ? `建議 ${it.days} 天` : ''].filter(Boolean).join('・');
    const info = [];
    const best = formatMonths(it.best);
    const ok = formatMonths(it.ok);
    if (best || ok) info.push(h('p', { class: 'bl-note' }, [best ? `最適合 ${best} 月` : '', ok ? `可以接受 ${ok} 月` : ''].filter(Boolean).join('；')));
    if (it.note) info.push(h('p', { class: 'bl-note' }, it.note));
    if (it.via) info.push(h('p', { class: 'bl-note' }, `✈️ ${it.via}`));
    const ab = alertBox(it);
    if (ab) info.push(ab);

    const box = h('div', { class: 'pl-modal-box fl-modal-box' },
      h('button', { type: 'button', class: 'pl-close', 'aria-label': '關閉', onclick: closeModal }, '✕'),
      h('p', { class: 'pl-modal-kicker' }, kicker),
      h('p', { class: 'fl-modal-name', id: 'fl-modal-name' }, it.place, it.purpose ? h('span', { class: 'fl-purpose' }, `（${it.purpose}）`) : null),
      ...info,
      h('div', { class: 'grid2 fl-dates' },
        h('div', {}, h('label', {}, '出發日'), dateIn('depart')),
        h('div', {}, h('label', {}, '回程日'), dateIn('ret'))),
      h('div', { class: 'grid2 fl-dates' },
        h('div', {}, h('label', {}, '出發機場'), iata('from')),
        h('div', {}, h('label', {}, '抵達機場'), iata('arrive'))),
      it.ret ? h('div', { class: 'grid2 fl-dates' },
        h('div', {}, h('label', {}, '回程從哪裡飛'), iata('back')),
        h('div', {}, h('label', {}, '回到'), h('p', { class: 'fl-back-to' }, '出發機場'))) : null,
      out,
      h('p', { class: 'form-note' }, '日期是依月份和建議天數預先填的，請改成確切的日期。'));
    modal.replaceChildren(box);
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    update();
    box.querySelector('.pl-close').focus({ preventScroll: true });
  }

  function openDeals() {
    const box = h('div', { class: 'pl-modal-box fl-modal-box' },
      h('button', { type: 'button', class: 'pl-close', 'aria-label': '關閉', onclick: closeModal }, '✕'),
      h('p', { class: 'pl-modal-kicker' }, '機票優惠'),
      h('p', { class: 'fl-modal-name', id: 'fl-modal-name' }, '要開哪一個？'),
      ...DEAL_SITES.map((d, i) => h('a', { class: `map-btn ${i === 0 ? 'main' : 'sub'}`, href: d.url, target: '_blank', rel: 'noopener', onclick: closeModal }, `${d.label} ↗`)),
      h('p', { class: 'form-note' }, '會開到 Facebook／Instagram（有裝 App 會開 App）。'));
    modal.replaceChildren(box);
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    box.querySelector('.pl-close').focus({ preventScroll: true });
  }

  function closeModal() {
    if (modal.hidden) return;
    modal.hidden = true;
    modal.replaceChildren();
    document.body.style.overflow = '';
  }

  function renderMode() {
    closeModal();
    modeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(MODES[i].id === mode)));
    searchBox.hidden = mode !== 'search';
    bucketBox.hidden = mode !== 'bucket';
    if (mode === 'search') renderSearch();
    else {
      renderBucket();
      if (!loadedOnce) loadBucket();   // 每次進來讀一次，擁有者在試算表改的內容就會出現
    }
  }

  renderMode();

  mount.cleanup = () => {
    alive = false;
    closeModal();
    modal.remove();
    document.removeEventListener('keydown', onKey);
  };
}

export function unmount() {
  mount.cleanup?.();
}
