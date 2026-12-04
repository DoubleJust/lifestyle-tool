// 附近店家（F4-A）：轉盤隨機選食物類別或飲料店 → 選價位（只有食物）→ 用地圖 App 搜尋。
// 不用 API、不要定位權限：位置、「營業中」和價格篩選都交給地圖 App。
import { h, card, isIOS } from '../ui.js';
import * as store from '../store.js';
import {
  WHEELS, BUDGETS, DEFAULT_BUDGET, DRINK_SOURCE, isBudget,
  buildQuery, mapUrls, pickIndex, spinTarget
} from '../lib/places.js';

const SVG = 'http://www.w3.org/2000/svg';
const MODES = [
  { id: 'food', label: '🍱 吃什麼' },
  { id: 'drink', label: '🧋 喝什麼' }
];

function s(tag, attrs = {}, text) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

function rand() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
}

function spinMs() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 600 : 4200;
}

/** 轉盤 SVG（只有扇形與文字，整個 svg 旋轉）：viewBox -100..100，第 i 格從正上方順時針排 */
function buildWheel(items) {
  const n = items.length;
  const step = 360 / n;
  const R = 98;
  const fontSize = n > 20 ? 7.4 : 9.5;
  const svg = s('svg', { viewBox: '-100 -100 200 200', class: 'wheel-svg', 'aria-hidden': 'true' });
  items.forEach((it, i) => {
    const a0 = (i * step - 90) * Math.PI / 180;
    const a1 = ((i + 1) * step - 90) * Math.PI / 180;
    const d = `M0 0 L${(R * Math.cos(a0)).toFixed(2)} ${(R * Math.sin(a0)).toFixed(2)} ` +
      `A${R} ${R} 0 0 1 ${(R * Math.cos(a1)).toFixed(2)} ${(R * Math.sin(a1)).toFixed(2)} Z`;
    const g = s('g', { class: `sl c${i % 4}${it.kind === 'joke' ? ' joke' : ''}` });
    g.append(s('path', { d }));
    const mid = i * step + step / 2 - 90;
    g.append(s('text', {
      transform: `rotate(${mid.toFixed(2)}) translate(${R - 7} 0)`,
      'text-anchor': 'end', 'dominant-baseline': 'central', 'font-size': fontSize
    }, it.label));
    svg.append(g);
  });
  return svg;
}

export function mount(view) {
  const ios = isIOS();
  let mode = store.get('places.mode', 'food');
  if (!WHEELS[mode]) mode = 'food';
  let budget = store.get('places.budget', DEFAULT_BUDGET);
  if (!isBudget(budget)) budget = DEFAULT_BUDGET;
  // 各轉盤上次轉到的項目（記在本機，重開後轉盤停在那一格、結果區塊直接顯示）
  const rotation = { food: 0, drink: 0 };
  const picked = { food: null, drink: null };
  for (const m of Object.keys(WHEELS)) {
    const items = WHEELS[m];
    const idx = items.findIndex((it) => it.label === store.get(`places.last.${m}`, ''));
    if (idx >= 0) {
      picked[m] = items[idx];
      rotation[m] = spinTarget(0, idx, items.length, 0, 0);
    }
  }
  let spinning = false;
  let timer = 0;

  // ── 吃什麼｜喝什麼 ──
  const modeBtns = MODES.map((m) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(m.id === mode),
    onclick: () => { if (!spinning && m.id !== mode) { mode = m.id; store.set('places.mode', mode); renderAll(); } }
  }, m.label));
  const modeRow = h('div', { class: 'chips pl-mode' }, modeBtns);

  // ── 轉盤 ──
  const wheelBox = h('div', { class: 'wheel', role: 'button', tabindex: '0', 'aria-label': '轉動轉盤' });
  const spinBtn = h('button', { type: 'button', class: 'primary pl-spin', onclick: spin }, '轉！');
  wheelBox.addEventListener('click', spin);
  wheelBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); spin(); } });
  const wheelNote = h('p', { class: 'form-note pl-wheel-note' });
  const budgetRow = h('div', { class: 'pl-group pl-budget-row' });   // 只有「吃什麼」顯示
  const wheelCard = card(null, wheelBox, budgetRow, spinBtn, wheelNote);
  let rotEl = null;

  // ── 結果 ──
  const resultCard = h('section', { class: 'card pl-result', 'aria-live': 'polite', hidden: true });

  // ── 請注意 ──
  const notes = card('請注意', h('ul', { class: 'pl-notes' },
    h('li', {}, '這裡只是把關鍵字交給地圖搜尋，', h('b', {}, '「營業中」和預算不會自動篩選'), '，結果也不保證符合。'),
    h('li', {}, 'Google Maps：搜尋後點上方的「營業中」「價格」按鈕篩選。'),
    h('li', {}, 'Apple 地圖：搜尋後點「營業中」篩選；價位要看店家資訊（篩選按鈕依地圖版本可能不同）。'),
    h('li', {}, '價位只加在食物類別前面（例如「平價 牛肉麵」）；店名（手搖飲、麥當勞、永和豆漿、便利商店）只搜店名。'),
    h('li', {}, `飲料轉盤的店家：${DRINK_SOURCE}。`),
    h('li', {}, '位置由地圖 App 自己取得，這個 App 不會要求定位權限。')
  ));

  function renderWheel() {
    const items = WHEELS[mode];
    const svg = buildWheel(items);
    rotEl = svg;
    svg.style.transition = 'none';
    svg.style.transform = `rotate(${rotation[mode]}deg)`;
    wheelBox.replaceChildren(h('div', { class: 'wheel-disc' }, svg),
      h('span', { class: 'wheel-pointer', 'aria-hidden': 'true' }),
      h('span', { class: 'wheel-hub', 'aria-hidden': 'true' }, '轉'));
    wheelNote.textContent = mode === 'food'
      ? `${items.length} 格，每格機率相同。點轉盤或「轉！」`
      : `${items.length} 家手搖飲，每家機率相同。點轉盤或「轉！」`;
  }

  function spin() {
    if (spinning) return;
    const items = WHEELS[mode];
    const idx = pickIndex(items.length, rand());
    const target = spinTarget(rotation[mode], idx, items.length, 5, rand() - 0.5);
    rotation[mode] = target;
    spinning = true;
    spinBtn.disabled = true;
    resultCard.hidden = true;
    const ms = spinMs();
    rotEl.style.transition = `transform ${ms}ms cubic-bezier(.15,.75,.12,1)`;
    // 強制套用起點後再改角度，transition 才會跑
    void rotEl.getBoundingClientRect();
    rotEl.style.transform = `rotate(${target}deg)`;
    const m = mode;
    clearTimeout(timer);
    timer = setTimeout(() => {
      spinning = false;
      spinBtn.disabled = false;
      picked[m] = items[idx];
      store.set(`places.last.${m}`, items[idx].label);
      if (m === mode) { renderResult(); openModal(m); }
    }, ms + 80);
  }

  function mapButtons(query) {
    const u = mapUrls(query);
    if (!ios) {
      return [h('a', { class: 'map-btn main', href: u.web, target: '_blank', rel: 'noopener' }, '在 Google Maps 網頁版搜尋 ↗')];
    }
    return [
      h('a', { class: 'map-btn main', href: u.google }, 'Google Maps App'),
      h('a', { class: 'map-btn sub', href: u.apple }, 'Apple 地圖'),
      h('p', { class: 'pl-web' }, '開不了？', h('a', { href: u.web, target: '_blank', rel: 'noopener' }, '改用網頁版'))
    ];
  }

  /** 價位按鈕（轉盤下方、結果卡、彈出視窗三處共用，選了就三處一起更新） */
  function budgetChips() {
    return [
      h('span', { class: 'pl-group-label' }, '價位'),
      h('div', { class: 'chips' }, BUDGETS.map((b) => h('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(b.id === budget),
        onclick: () => setBudget(b.id)
      }, b.label)))
    ];
  }

  function setBudget(id) {
    budget = id;
    store.set('places.budget', budget);
    renderBudgetRow();
    renderResult();
    renderModalBody();
  }

  function renderBudgetRow() {
    budgetRow.hidden = mode !== 'food';
    budgetRow.replaceChildren(...(mode === 'food' ? budgetChips() : []));
  }

  /** 結果內容（價位／關鍵字／地圖按鈕；搞笑格是一句話）。結果卡和彈出視窗共用。 */
  function resultBody(item) {
    if (item.kind === 'joke') return [h('p', { class: 'pl-joke' }, item.msg)];
    const parts = [];
    if (item.kind === 'search') {
      parts.push(h('div', { class: 'pl-group' }, ...budgetChips()));
    } else {
      parts.push(h('p', { class: 'form-note' }, '這是店名，直接搜尋店名，不加價位。'));
    }
    const query = buildQuery(item, budget);
    parts.push(h('p', { class: 'pl-query' }, '搜尋關鍵字', h('b', {}, query)));
    parts.push(...mapButtons(query));
    return parts;
  }

  function again() {
    closeModal();
    spin();
  }

  function renderResult() {
    const item = picked[mode];
    if (!item) { resultCard.hidden = true; return; }
    const head = h('p', { class: 'pl-picked' }, h('span', { class: 'pl-picked-label' }, '轉到'), h('b', {}, item.label));
    resultCard.replaceChildren(head, ...resultBody(item),
      h('button', { type: 'button', class: item.kind === 'joke' ? 'primary pl-again' : 'pl-again', onclick: again }, '再轉一次'));
    resultCard.hidden = false;
  }

  // ── 轉到之後跳出的結果視窗（彩紙特效） ──
  const modal = h('div', { class: 'pl-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pl-modal-name', hidden: true });
  const modalBody = h('div', { class: 'pl-modal-body' });
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  const onKey = (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); };
  document.addEventListener('keydown', onKey);
  document.body.append(modal);

  function confetti() {
    const layer = h('div', { class: 'pl-confetti', 'aria-hidden': 'true' });
    for (let i = 0; i < 32; i++) {
      const ang = (i / 32) * Math.PI * 2 + rand() * 0.3;
      const dist = 110 + rand() * 120;
      const bit = h('i', { class: `cf${i % 4}` });
      bit.style.setProperty('--dx', `${(Math.cos(ang) * dist).toFixed(0)}px`);
      bit.style.setProperty('--dy', `${(Math.sin(ang) * dist + 60).toFixed(0)}px`);
      bit.style.setProperty('--r', `${Math.round(rand() * 720 - 360)}deg`);
      bit.style.setProperty('--d', `${Math.round(rand() * 120)}ms`);
      layer.append(bit);
    }
    return layer;
  }

  function renderModalBody() {
    const item = picked[mode];
    if (modal.hidden || !item) return;
    modalBody.replaceChildren(...resultBody(item));
  }

  function openModal(m) {
    const item = picked[m];
    const joke = item.kind === 'joke';
    const kicker = joke ? '轉到了…' : (m === 'food' ? '今天就吃' : '今天就喝');
    const box = h('div', { class: 'pl-modal-box' },
      h('button', { type: 'button', class: 'pl-close', 'aria-label': '關閉', onclick: closeModal }, '✕'),
      h('p', { class: 'pl-modal-kicker' }, kicker),
      h('p', { class: 'pl-modal-name', id: 'pl-modal-name' }, item.label),
      modalBody,
      h('button', { type: 'button', class: joke ? 'primary pl-again' : 'pl-again', onclick: again }, '再轉一次'));
    modal.replaceChildren(...(joke ? [] : [confetti()]), box);
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    renderModalBody();
    box.querySelector('.pl-close').focus({ preventScroll: true });
  }

  function closeModal() {
    if (modal.hidden) return;
    modal.hidden = true;
    modal.replaceChildren();
    document.body.style.overflow = '';
  }

  function renderAll() {
    closeModal();
    modeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(MODES[i].id === mode)));
    renderWheel();
    renderBudgetRow();
    renderResult();
  }

  view.append(modeRow, wheelCard, resultCard, notes);
  renderAll();

  mount.cleanup = () => {
    clearTimeout(timer);
    closeModal();
    modal.remove();
    document.removeEventListener('keydown', onKey);
  };
}

export function unmount() {
  mount.cleanup?.();
}
