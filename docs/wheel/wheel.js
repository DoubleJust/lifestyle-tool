// 分享版轉盤的進入點：直接沿用主 App 的店家頁（清單、轉盤、結果視窗、地圖按鈕都一樣）。
import { mount } from '../js/pages/places.js';
import { h } from '../js/ui.js';

const view = document.getElementById('view');
mount(view);
view.append(h('p', { class: 'solo-foot' }, '想要自己的清單？跟我說 🙌'));
