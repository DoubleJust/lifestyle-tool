# 生活工具箱（Lifestyle Tool）

只給擁有者一人使用的手機 PWA：信用卡通路推薦、機票、台北／桃園活動、附近店家。
完整規格在 `personal-tools-plan-v2.md`（V2.1，本機檔案，**不進 git**）。實作只依該文件，不參考 V1。

## 架構
- 前端：`docs/`，純 HTML/CSS/ES modules，無建置步驟。GitHub Pages 從 `main` 的 `/docs` 發佈 → https://doublejust.github.io/lifestyle-tool/
- 後端：`apps-script/`（Google Apps Script Web App，執行身分「我」、存取權「所有人」）。目前沒有 clasp，由擁有者把檔案貼進線上編輯器部署。
- 推播：LINE Messaging API（`apps-script/Line.gs`），排程在 `Triggers.gs`（週五 10 點 `weeklyEventsJob`、每天 6 點 `dailyHealthJob`、週日 3 點 `cleanupJob`）。
- 活動來源：文化部（主要，`Events.gs`）＋臺北旅遊網、桃園觀光行事曆、Accupass、JOIN+1（`SourcesLib.gs` 解析、`Sources.gs` 抓取，每天 6 點由 `dailyHealthJob` 抓一次存進 `extra_cache`）。查詢／推播／收藏都用 `evAllRows_()` 合併，同標題同一天視為重複、以文化部為主。
- 外交部旅遊警示：政府資料開放平臺「國外旅遊警示分級表」的 RSS（`https://www.boca.gov.tw/sp-trwa-rss-1.xml`，外交部領事事務局，政府資料開放授權，免費、不用金鑰）。`AlertsLib.gs` 解析與比對（純函式）、`Alerts.gs` 抓取與存檔，每天 6 點由 `dailyHealthJob` 抓一次。
- 主畫面名稱「Lifestyle Tool」；圖示由 `tools/icon-source.png`（擁有者提供）經 `node tools/make-icons.mjs` 產生。
- repo `DoubleJust/lifestyle-tool` 是**公開**的。

## 必須遵守
1. 日期一律以 `Asia/Taipei` 為準，用 `yyyy-MM-dd` 字串與半開區間 `[start, endExclusive)`。
2. 金鑰、token、LINE user ID、持有卡片清單、真實 API 回應樣本、個人紀錄**一律不 commit**。機密只放 Apps Script 的指令碼屬性。萬一誤 commit：先輪替憑證，再清歷史。
   Bucket List 的內容（地點、路線、對應的機場代碼）也算個人資料：只放試算表 `bucket_list` 與本機 `private/`（已 gitignore），CLAUDE.md、程式註解和測試都不寫，測試用虛構地點與無關的機場代碼。
   例外：**公開資料**的精簡測試樣本可以放 `tests/fixtures/`（例如文化部活動 19 筆、只留需要的欄位）；完整的原始回應仍不 commit，樣本裡的聯絡信箱等個資要遮掉。
3. 外部資料只用 `textContent` 顯示（用 `docs/js/ui.js` 的 `h()`），**禁止 `innerHTML`**。
4. 後端新功能一律註冊在 `Code.gs` 的 `ACTIONS` 白名單，設定每日 `limit`，並做輸入驗證（失敗丟 `inputError_()`）。所有回應都是 JSON：`{ok:true,data}` 或 `{ok:false,code}`，不回傳 stack 或原始錯誤訊息。
5. 前端呼叫後端一律透過 `docs/js/api.js` 的 `call()`（`Content-Type: text/plain`，不可改成 `application/json`）。
6. 前端資源一律用相對路徑（`./...`），因為網站在 `/lifestyle-tool/` 子路徑下。
7. 所有 LINE push 都要經過 `pushLine_`：KILL_SWITCH、每日 5／每月 50 則上限、用 push_log＋`X-Line-Retry-Key` 去重。
8. 不得把 Google Places 回傳的內容寫進試算表。
9. 爬網頁來源（2026-11-27 擁有者推翻規格 §0「不爬網頁」，只限臺北旅遊網、Accupass、JOIN+1）：每天最多抓一次、每站活動頁有上限；只存標題、時間、地點、價格與連結；一個來源失敗不可影響其他來源，失敗時保留上次的資料並記到 `HEALTH`（App 顯示「到 ○○ 找」的連結、連續 2 天失敗推 1 則 LINE）。網站改版時修 `SourcesLib.gs` 的解析並更新 `tests/fixtures/sources/`。

## 改版流程
1. 新增前端檔案時，把路徑加進 `docs/sw.js` 的 `SHELL` 清單。
2. 每次要推上 GitHub 的前端變更，先執行 `node tools/bump-version.mjs`（同時更新 `config.js` 的 `APP_VERSION` 與 `sw.js` 的 `CACHE_VERSION`），否則手機上的主畫面 App 不會收到更新。
3. 後端變更：改 `apps-script/` 的檔案並更新 `Code.gs` 的 `BACKEND_VERSION`，請擁有者貼上後用「管理部署作業 → 編輯 → 新版本」部署（**不要**新增部署作業，否則 `/exec` 網址會變）。
4. commit 使用 repo 內設定的 GitHub noreply email（`git config user.email`），不要改成其他信箱。

## 進度（依規劃書 §9）
- 步驟 0 通訊 PoC、步驟 1 PWA 骨架、步驟 2 F1 信用卡：**都已通過 iPhone 驗收**。
- 2026-11-24 完成 UI 改版（前端 1.2.4），擁有者已驗收。
- 2026-11-25 步驟 3（LINE、`runJob_`、F3 活動＋週五推播）：**已通過驗收**（推播 1 則、重跑不重複、觸發器已設定；iPhone 活動頁、左滑移除、收藏都 OK）。
- 步驟 3 之後的擴充（都已上線，擁有者在 iPhone 上使用中）：
  - 2026-11-25 前端 1.4.0／後端 1.4.0：外部 API 健康狀態與異常提示、每天清理過期的收藏／移除紀錄、主畫面名稱與橘色圖示；週五推播改 10 點、每月上限改 50 則。
  - 2026-11-27 前端 1.5.x／後端 1.5.x：新增臺北旅遊網、桃園觀光行事曆、Accupass、JOIN+1 四個來源；臺北旅遊網改連結模式；新來源依內容分類。
  - 2026-12-02 前端 1.6.x／後端 1.6.0：類別複選、排除售完／截止／取消的活動、切換分頁保留自訂日期與捲動位置、iPhone 日期欄位對齊。
- 2026-12-05 步驟 4（F4-A 店家轉盤）：**已通過 iPhone 驗收**（前端 1.7.1；Google Maps App、Apple 地圖、網頁版備援、電腦網頁版都能開啟並搜尋；切頁／重開 App 後保留吃喝、價位與上次結果）。後端沒改。
- 2026-12-05 前端 1.7.2（**已通過 iPhone 驗收**）：信用卡頁記住上次的搜尋（`lt.cards.last`：店名、選的通路、手動類別；「今天是國定假日」只在同一天沿用），切頁或重開 App 回來會還原並重算。金額、支付方式、只看我的卡原本就有記。
- 2026-12-05 前端 1.7.3（**已通過 iPhone 驗收**）：活動頁篩選區的說明只留「晚上＝19:00 以後開始。向左滑可以移除活動，之後不再出現。」（資料來源與更新時間看設定頁「資料來源狀態」）；底部分頁列順序改為 信用卡｜活動｜店家｜機票｜設定。
- 2026-12-05 前端 1.7.4／後端 1.6.1（獨立審核後的修正，後端已部署、**已通過 iPhone 驗收**；跨午夜與售完收藏不刪要之後實際碰到才看得到效果，有自動測試）：收藏不會因活動售完或暫時抓不到就被每日清理刪掉；App 跨過午夜切回來會重算「今天」；收藏／移除的請求依序送出；活動卡按鈕加大、「移除」和「收藏」拉開；信用卡類別選單 16px；第一次安裝不再自動重新整理；LINE 失敗提示改成「推播送不出去」。
- 2026-12-06 前端 1.7.5（**已通過 iPhone 驗收**）：飲料轉盤加大茗、青山、有飲（19 家），搜尋字用全名：大茗本位製茶堂、青山 PeakTea、有飲 Youin。
- 2026-12-06 前端 1.7.6（**已通過 iPhone 驗收**）：新增分享給朋友的獨立轉盤頁 `wheel/`（見「店家功能重點」）；主 App 的 service worker 只把根目錄當外殼。
- 2026-12-11 後端 1.6.2（**已部署**，當天手動補發週五推播成功；重試與快取推播要等文化部再故障才看得到效果）：文化部 API 早上 6 點與 10 點都回 404（中午恢復），週五推播因此失敗。改成抓取失敗隔 20／40 秒重試 2 次；週五推播在文化部抓不到時用 3 天內的快取照推，訊息最後註明資料日期。
- 2026-12-13 後端 1.6.3（**已部署**，iPhone 活動查詢、收藏、移除都正常）：活動查詢加速（參考擁有者另一個工具「今天又怎麼了」v3.4.1 的做法）：一次執行只開一次試算表；`events.search`／`events.prefs` 用 Sheets API 的 `batchGet` 一次讀完 3 張工作表，沒開服務或讀失敗就照舊一張一張讀；每次呼叫在「執行項目」記下花了幾 ms。手動執行 `checkSheetsSpeed()` 可比較兩種讀法的時間並確認結果一樣。2026-12-13 實測：一張一張讀 1694 ms → 一次讀完 648 ms，結果一樣（「一張一張讀」已經只開一次試算表，舊版每張表都重開，實際省更多）。
- 2026-12-14 步驟 5（F2-A 機票搜尋連結＋擁有者新增的 Bucket List）：**已通過 iPhone 與電腦驗收**（前端 1.8.0、後端 1.7.0 已部署；一般搜尋兩種連結各 3 條航線＋國家、Bucket List 3 個月份／3 個地點（含一筆從 A 進、從 B 出的大旅行）、在試算表改月份後 App 跟著變）。見「機票功能重點」。
- 2026-12-15 前端 1.8.1（**已通過 iPhone 驗收**）：Bucket List 新增「📋 總覽」（擁有者選樣板 B），依洲列出全部地點的最適合／可以接受月份與建議天數，點地點可以直接查機票。後端沒改。
- 2026-12-15 前端 1.9.0／後端 1.8.0（後端已部署、**已通過 iPhone 驗收**）：Bucket List 顯示外交部旅遊警示（擁有者選樣板 A：文字標籤）；機票頁「🔥 優惠」按鈕（Facebook 社團／Instagram 二選一）；活動頁期間多「今天」。見「機票功能重點」「活動功能重點」。
- **目前版本：前端 1.9.0、後端 1.8.0。**
- 下一步：步驟 6（F2-B Gmail 價格監看），還沒開始。

## 活動功能重點（F3）
- 邏輯：後端 `EventsLib.gs`（文化部篩選、搜尋、推播文字、推播判斷）與 `SourcesLib.gs`（其他來源解析、分類、合併），都是純函式，`tests/` 用 node:vm 載入測試；前端 `docs/js/lib/events.js`（期間、篩選）、`eventcache.js`（本機快取）、`health.js`（異常提示文字）。
- 縣市：地址沒寫縣市時用行政區名稱判斷，再不行才用經緯度矩形（台北矩形會包到新北，只當最後手段）。
- 篩選：期間（今天／本週／下週／未來 30 天／自訂；「今天」2026-12-15 擁有者新增）＋日子（不限／平日／週末）＋🌙晚上（19:00 以後開始）＋地區＋類別（可複選，`lt.events.cats`）。自訂日期記在 `lt.events.custom`。
- 其他來源的類別：`SRC_CATEGORY_RULES_` 依標題（＋Accupass 標籤）判斷，用和文化部相同的類別，另有市集、運動、美食、節慶、旅遊走讀、聚會交友。
- 不顯示：Accupass 報名按鈕停用或售完（活動頁 RSC 的 `registerBtn`）、JOIN+1 頁首狀態是截止報名／活動結束／額滿／候補、文化部標題註明取消或停演（`EV_CANCELLED_RE_`）。文化部沒有售完資訊（`onSales` 只代表有無售票，OPENTIX 的售票狀態是前端載入的）。
- 左滑移除／收藏存在試算表 `event_prefs`（手機電腦同步），已移除的活動不出現在查詢與週五推播；活動結束後由 `dailyHealthJob` 自動刪除紀錄（`evExpiredPrefUids_`：今天資料裡沒有不代表結束——收藏看快照裡還有沒有今天以後的場次，移除則設定後 30 天內保留）。
- 收藏／移除的請求：同一個 uid 排隊依序送出（`pendingPrefs`），後端狀態回來時再套回還沒送完的變更。
- 跨過午夜：`app.js` 在切回 App 時發現日期變了，會發出 `lt:newday` 並重新載入目前頁面（活動頁清記憶體快取）。
- 本機快取（localStorage `lt.events.*`）：查詢結果最多 5 個期間，資料日期是今天就不再呼叫後端；舊資料先顯示再背景更新；收藏／移除狀態超過 30 分鐘在背景和後端同步。
- 資料來源健康狀態（`Health.gs`，指令碼屬性 `HEALTH`）：每次呼叫外部 API 都記錄成功／失敗，`dailyHealthJob` 每天檢查。異常（`fail`／`stale`）時 App 上方出現紅色提示、活動頁出現「到 ○○ 找」紅框，連續 2 天失敗推 1 則 LINE；**連結模式**（`linkOnly`，目前只有臺北旅遊網）抓不到時只在類別按鈕最後放「到 臺北旅遊網 找」，不警告。新增外部 API 時要接 `healthMark_` 並加進 `HEALTH_SOURCES_`。
- 查證過不採用的：臺北旅遊網 Open API 與活動年曆 JSON 都被 Cloudflare 擋（Apps Script 403）；觀光署「活動－觀光資訊資料庫」的 ZIP 從 Apps Script 打不開（可能擋國外 IP），要用得改走 TDX（需擁有者註冊取得金鑰）。

## 店家功能重點（F4-A，2026-12-05 擁有者定案，和規格不同處以這裡為準）
- 不讓使用者自己選類別，改成**轉盤**：「🍱 吃什麼」（擁有者指定的 30 格）、「🧋 喝什麼」（手搖飲 19 家：以網路溫度計 DailyView 口碑聲量排行 2026/6/11～7/10 為底，擁有者增減；店名太短的用全名搜尋，例如 青山→「青山 PeakTea」）。清單在 `docs/js/lib/places.js` 的 `FOOD`／`DRINK`，改清單要一起改 `tests/places.test.mjs`。
- 有斜線的格子只搜一個字（擁有者指定）：炒/燴飯→炒飯、炒/乾麵→乾麵、鹹酥雞/雞排→雞排；先吃甜點→甜點。
- 項目種類：`search`（一般類別，可加價位）、`name`（店名／連鎖，不加價位，飲料全部是這種）、`joke`（隨便、睡著就不餓了、吃土：不搜尋，只顯示一句話＋再轉一次）。
- 流程：轉盤（每格機率相同，`crypto.getRandomValues`）→ 停下後跳出結果視窗（彩紙特效；`prefers-reduced-motion` 時不播）→ 視窗裡選價位（不限／平價／中價位／高級，只有 `search` 類）→ 開地圖。關鍵字＝`價位 類別`（例如「平價 牛肉麵」），不加「附近」。
- 地圖按鈕：**iPhone** 主要按鈕「Google Maps App」（`comgooglemaps://?q=`，大的橘色）、次要「Apple 地圖」（`maps://?q=`），網頁版（`https://www.google.com/maps/search/?api=1&query=`）只當備援，是一行小字「開不了？改用網頁版」；**電腦**只有網頁版按鈕（開新分頁）。iPhone 判斷用 `ui.js` 的 `isIOS()`。
- 誠實標示：「營業中」和預算只是搜尋字，要在地圖 App 裡自己篩選；位置由地圖 App 取得，本 App 不要求定位權限。
- 記住（localStorage）：`lt.places.mode`（吃／喝）、`lt.places.budget`（價位）、`lt.places.last.food`／`lt.places.last.drink`（各轉盤上次轉到的項目，重開後結果區塊直接顯示）。「吃什麼」的價位列固定顯示在轉盤下方（不用先轉）。
- 轉盤顏色用 style.css 的 `--wh-*`（淺色填色、深色＝深灰底＋彩色字）、彩紙用 `--cf-*`。轉盤要包在 `.wheel-disc`（圓形裁切），否則旋轉後的方形 SVG 會撐出左右捲動。
- **分享版轉盤**（2026-12-06）：https://doublejust.github.io/lifestyle-tool/wheel/ ，給朋友用。`docs/wheel/`（`index.html`、`wheel.js`、自己的 `manifest.webmanifest`）直接沿用 `pages/places.js`，所以改清單朋友版也會跟著變；名稱「今天吃什麼」、圖示由 `node tools/make-wheel-icons.mjs` 產生到 `docs/wheel/icons/`。`body.solo`（`--tabbar-h: 0`）沒有分頁列；不呼叫後端、**不註冊 service worker**（不用 bump 也會更新，但改到共用的 css／js 時主 App 仍要 bump）；頁尾一行「想要自己的清單？跟我說」。wheel/ 的檔案不要加進主 App 的 `SHELL`。主 App 的 SW 只有根目錄（`./`、`./index.html`）回外殼，子資料夾的頁面走網路。
- 不做 F4-B（Places API）：2026-12-04 擁有者判斷資料和 Google Maps 一樣、介面不會更好，不值得綁卡。

## 機票功能重點（F2-A，2026-12-14 擁有者定案，和規格不同處以這裡為準）
- 頁面上方切換「🔎 一般搜尋｜🌍 Bucket List」（`lt.flights.mode`）。邏輯在 `docs/js/lib/flights.js`（純函式，`tests/flights.test.mjs`），畫面在 `pages/flights.js`。
- **一般搜尋**：預設**單程**，可切來回；出發 桃園 TPE（預設）／松山 TSA／高雄 KHH 或自己輸入三碼；目的地按鈕 東京、大阪、首爾、釜山、沖繩、曼谷、新加坡＋日本、韓國、泰國、越南（**不放香港**），也可自己輸入三碼。記住上次輸入（`lt.flights.last`，日期過了就重設）。按鈕只建立一次、之後改 `aria-pressed`（重建會讓三碼輸入框失焦）。
- **連結格式**（2026-12-14 用 Chrome 實測；網站改版時重測並改 `lib/flights.js` 與測試）：
  - Skyscanner（`www.skyscanner.com.tw/transport`）：`/flights/tpe/nrt/270115/`（單程）、`/flights/tpe/tyoa/270115/270122/`（來回；城市用「任何機場」代碼 tyoa、osaa、sela、bkkt）、`/flights/tpe/jp/270115/`（國家：打開「探索日本」並帶日期）、`/d/tpe/2027-05-01/lhr/cdg/2027-05-20/tpe/`（多城市：從 A 進、從 B 出）。`/flights-from/tpe/?oym=2701` 也可用，但國家路徑會帶日期，比較好。
  - Google Flights：`?q=Flights from TPE to NRT on 2027-01-15 oneway`（單程）／`... through 2027-01-22`（來回），加 `&hl=zh-TW&curr=TWD`。**沒有官方文件**；國家只會打開探索地圖（不帶日期）；**多城市不支援**（退回首頁），所以從別處回來時拆成「查去程」「查回程」兩個單程連結。每個搜尋下方都有「改開 Google Flights 首頁」的退路。
- **Bucket List**：擁有者的個人資料，**只存在試算表 `bucket_list`，不進 repo**（第一次的資料是本機 `private/bucket_list.tsv`，`private/` 已 gitignore；測試只用虛構地點）。後端 `bucket.list`（`apps-script/Bucket.gs`，每日 100 次，只去空白、跳過停用的列）；前端每次切到 Bucket List 讀一次、快取在 `lt.flights.bucket`，沒網路先顯示快取，沒有 token 時顯示「到設定頁輸入 token」。記住月份與出發機場（`lt.flights.bl`）。
- **總覽**（2026-12-15）：月份卡右上角「📋 總覽」＝`month` 0（`lt.flights.bl` 存 0，也是沒選過月份時的預設畫面）。依洲分組（`overview()`，洲與組內都依「排序」），每洲一張 `.bl-ov-card`，一列一個地點：地點＋國家・目的、天數，下一行「最適合 ○ 月　可以接受 ○ 月」。點一列開同一個查機票視窗，預填月份用 `nextGoodMonth()`（從這個月起第一個「最適合」，沒有就「可以接受」，都沒有就這個月）。選任何月份就回到只看那個月的列表。
- 流程：選月份（1～12）→ 依「洲」分組列出（洲的順序＝組內最小的「排序」；組內「最適合」在前、「可以接受」加小標籤）→ 點地點跳出視窗（`.pl-modal`）：出發日＝那個月 1 號（當月則明天）、回程日＝出發日＋建議天數－1，出發機場預設 TPE，抵達機場預先填好，有「回程機場」的列多一欄「回程從哪裡飛」→「在 Skyscanner 查」「在 Google Flights 查」。
- **怎麼改清單**（擁有者直接改試算表，App 下次打開 Bucket List 或按「重新整理」就會變）：
  - 新增地點：在最後加一列；「排序」決定順序（建議每洲隔 10，例如亞洲 10～90、歐洲 110～190）。
  - 月份欄寫 `3-5,12`、`12-2`（跨年）、`9`，或「全年」；同一個月同時寫在兩欄時算「最適合」。
  - 「建議天數」可以寫 `6` 或 `60-65`（取第一個數字預填回程日）。
  - 「抵達機場」「回程機場」填 3 個英文字母；回程機場只有「從別處回台灣」才填（多國連玩的大旅行）。
  - 暫時不想看到：「啟用」填 FALSE（或 否／0）；刪掉整列也可以。
  - 月份欄和天數欄已由 `setupSheets()` 設成純文字；如果某格變成日期，把那欄格式改回「純文字」再重打。
- **建議月份怎麼決定的**（2026-12-12～14）：每個地點先由 Claude 依目的寫出最適合／可以接受／避開的月份與天數並存檔，**之後**才用同一題問 ChatGPT、Grok、Gemini（網頁版，擁有者的帳號）；四家並排比較，一致的直接採用，不一致的上網查證（官方觀光網站、國家公園、氣象機關的統計等）再決定，天數取四家的中間值（含台灣來回飛行）。多國連玩的大旅行算一筆，由擁有者在幾種排法中選一種。各地點的完整比較、來源與大旅行的排法只記在本機規劃書 §7 F2（**清單內容不寫進這個公開檔案**）。新增地點時照同樣流程。
- **外交部旅遊警示**（2026-12-15，樣板 A）：
  - 後端 `refreshAlerts_()` 抓 RSS → `alertParseRss_()` 解析標題「第○級：… - 國名或地區 - 英文」（「未發布旅遊警示分級」的不收）→ 整份覆寫試算表 `travel_alerts`；少於 50 筆視為格式改了、當失敗。抓取成敗記在 HEALTH 的 `boca`（沒有 link，所以活動頁不會出現「到 ○○ 找」）。部署後可手動執行 `refreshAlertsNow()` 確認。
  - 比對：`bucket.list` 依每列的「國家」欄（`alertTokens_`：用、，,/＋& 分開、去括號、「祕」改「秘」）附上 `alerts`：全國警示＝名稱相同且沒有地區；特定地區＝同名但有地區、名稱以國名開頭，或在 `ALERT_REGION_ALIAS_`（標題沒寫國名的地區→國名，**通用表**，外交部新增這類地區時補）；`ALERT_NONE_`（南極）顯示「外交部沒有這一項」；比對不到顯示「找不到外交部資料，請檢查試算表的國家欄」。
  - 畫面：總覽列與月份卡片的文字標籤＝全國等級（多國取最高，特定地區不算），`ALERT_SHORT`；視窗的 `.al-box` 逐國列完整等級、日期、外交部原頁，特定地區另列。顏色是 style.css 的 `--al1-*`～`--al4-*`（淺色淡底深字、深色細框彩色字）。
  - 變動推播：指令碼屬性 `ALERT_LEVELS` 記上次各國全國等級；有變動時合併推 1 則 LINE（`alerts:日期`，第一次與新加入的國家只記錄）。
- **🔥 優惠**（2026-12-15）：模式列第三顆，跳出 `.pl-modal` 選 Facebook 社團或 Instagram（`DEAL_SITES`，網址去掉分享追蹤參數）。模式列 `flex-wrap: nowrap`、按鈕內距縮小，三顆才擠得進 iPhone 一行。
- 樣式：`.fl-*`／`.bl-*`／`.al*`（style.css 最後幾段），沿用 `.chip`、`.map-btn`、`.pl-modal`。

## 後端資料
- 試算表「Lifestyle Tool 資料」：`settings`、`my_cards`、`log`（留 90 天）、`events_cache`（文化部，每天覆寫）、`extra_cache`（其他來源，各來源成功時覆寫自己的列）、`push_log`（留 400 天）、`event_prefs`（收藏／移除）、`bucket_list`（Bucket List，擁有者手動維護）、`travel_alerts`（外交部旅遊警示，每天 6 點整份覆寫）。要設成純文字的欄寫在 `Sheets.gs` 的 `SHEET_TEXT_COLS_`。新增工作表要加進 `Sheets.gs` 的 `SHEETS_`，請擁有者執行 `setupSheets()`。
- 指令碼屬性：`APP_TOKEN`、`SHEET_ID`、`LINE_CHANNEL_ACCESS_TOKEN`、`LINE_USER_ID`、`KILL_SWITCH`；程式自己寫的 `EV_CACHE_DATE`、`HEALTH`、`ALERT_LEVELS`（Bucket List 各國上次的警示等級）、`rl_<action>`（每日呼叫次數）。
- 讀試算表：`getSpreadsheet_()` 一次執行只開一次。唯讀查詢可以先呼叫 `prefetchSheets_({ 工作表: 'A2:E' })` 一次讀完好幾張（需要 Apps Script 的「Google Sheets API」進階服務，識別碼 `Sheets`，已寫在 `appsscript.json`），讀取函式再用 `prefetched_(名稱, 欄數)` 取；沒有就照舊讀。注意 API 讀回的日期格式儲存格是序號，和 `getValues` 不同；用 `getSheet_()` 取同一張工作表（要寫入）時預先讀好的那份會作廢。測試在 `tests/sheets-prefetch.test.mjs`。
- 觸發器由 `setupTriggers()` 建立（只動 `MANAGED_` 裡的）；改觸發器後請擁有者再執行一次。

## 視覺設計（2026-11-24 擁有者定案，新頁面一律沿用）
- 淺色「柔和圓潤」：奶油色底、白色大圓角區塊、圓形（pill）輸入框與按鈕、圓角底部分頁列，主色橘。
- 深色「純黑細框」：純黑底、深灰區塊；彩色只用在細框、數字和重點標籤。深淺色跟著系統設定（`prefers-color-scheme`），**兩種模式都要檢查**。
- 顏色、圓角一律用 `docs/css/style.css` 的 CSS 變數（`--bg`、`--surface`、`--field`、`--accent`、`--r1-*`～`--r3-*` 等），不要在 JS 或新 CSS 寫死色碼。
- 現成元件：`.card`（區塊）、`button.chip` + `aria-pressed`（選取按鈕，期間等為單選、類別為複選）、`a.chip-link`（「到 ○○ 找」的橘色連結按鈕）、`.search-row`、`.opts`、`.result.rank-N`（依排名輪流橘／紫／綠）、`.part`、`.tag`（`key` 粗體強調、`bad` 紅字）、`a.map-btn.main`／`.sub`（大的地圖按鈕，橘色／細框）、`.pl-group`（左側小標＋chip 列）、`.pl-modal`（彈出結果視窗）。
- 擁有者偏好：**資訊要完整**（方案、上限、期限、計算方式都要看得到，不要為了好看而省略）；數字不要放太大（結果的 % 是 26px，太大會「很老人」）。
- 改外觀前先做樣板截圖給擁有者選。樣板可暫放 `docs/_mockups/`（**檔名不可叫 index.html**，會被 SW 當成 App 外殼），截完圖就刪除，不 commit。

## 測試與驗收
- `npm test`（`node --test tests/`）。`tests/data.test.mjs` 用真實資料寫了擁有者的常用情境，改回饋規則時要一起更新。
- 前端改完：測試 → 本機瀏覽器手機尺寸（淺色＋深色）檢查、看 console → bump 版本 → commit、push → **確認 GitHub Pages 已發佈新版本**（`curl https://doublejust.github.io/lifestyle-tool/js/config.js` 看 `APP_VERSION`）→ 請擁有者在 iPhone 主畫面 App 按「重新載入」驗收。
- GitHub Pages 發佈偶爾會在「Upload artifact」失敗（GitHub 端的問題，網站會停在舊版）：用 `https://api.github.com/repos/DoubleJust/lifestyle-tool/actions/runs?per_page=3` 查，失敗就推一個空 commit 重新發佈。這台電腦沒有 `gh`。
- 信用卡資料的欄位說明與資料決策紀錄在 `docs/data/README.md`。

## 本機預覽
- `node tools/serve.mjs 8080` → http://localhost:8080/（`.claude/launch.json` 的 `poc` 設定）
- 本機的 service worker 會一直給舊版：測新版前先在 console 執行「unregister 所有 SW、刪除所有 caches，再 `location.reload()`」。只改 hash 不會重新載入頁面。
- 內建瀏覽器的預覽窗格在背景時不會送 scroll 事件、`requestAnimationFrame` 也不會執行，測捲動相關功能要注意。
- 圖示：`node tools/make-icons.mjs` 重新產生 `docs/icons/`
- `docs/poc.html` 是步驟 0 的連線測試頁，保留作除錯用。
