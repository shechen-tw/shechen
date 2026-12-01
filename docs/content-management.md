# 內容管理

所有可以在後台編輯的內容都放在 `src/content/`，並由 `src/content.config.ts` 的 Zod schema 驗證。後台是 Decap CMS（`/admin/`），登入走 GitHub OAuth（`src/worker.ts` + `wrangler.toml` 的 `run_worker_first`）。

## 自動檢查

`pnpm check` 會跑 `scripts/check-cms.mjs`，把「後台改得進去、建置才炸」的情況先擋下來：

- 集合或欄位在 `config.yml` 與 `content.config.ts` 只有一邊有（改名、漏加都算）。
- 固定頁面、網站設定這類一頁一檔的集合，欄位逐檔比對：某一個檔多掛了別的頁的欄位（填了也不會被讀）同樣會擋。同一個檔裡重複的欄位名或重複的鍵（`fields:`）也會擋。
- 圖片物件缺 `src` 或 `alt`；影片項缺網址或不是 YouTube。
- 連結不是 `/`、`#`、`https://`、`mailto:` 開頭；社群網址不是 `https://`。
- 收支比例加不到 100%；共修的小字與勾選的星期對不上；首頁照片張數不足。
- 選單指向不存在的頁面；追加頁的 slug 撞固定路由；消息檔名純數字（會撞分頁）。
- 組別、部類的內容值不在下拉選項內。

檔名與標題產生的 slug 不同時只印提醒，不擋建置（現有檔名多為英文，與中文標題本來就不同）。有 `slug` 欄位的集合會檢查格式（只用小寫英數與連字號）與是否重複；重複的 slug 會在部署前就擋下來，不會到站上才發現一頁被蓋掉。

## Slug

追加頁面、相簿、方案、共修與書目都有一個 `slug` 欄位：建立後它就固定網址與檔名，**之後改標題不會換網址**。改 slug 才會改檔名，所以舊連結會斷，非必要不要動。slug 只用小寫英數與連字號。

## 誰負責什麼

| 內容               | 集合 / 檔案                               | 後台可編輯 | 誰維護 |
| ------------------ | ----------------------------------------- | ---------- | ------ |
| 首頁               | `singles/home.yml`                        | ✅         | 行政   |
| 最新消息           | `news`                                    | ✅         | 行政   |
| 行事曆活動         | `events`                                  | ✅         | 行政   |
| 常態課程           | `programme`                               | ✅         | 行政   |
| 護持方案           | `tiers`                                   | ✅         | 行政   |
| 年度收支           | `finance`                                 | ✅         | 財務   |
| 書目               | `books`                                   | ✅         | 圖書   |
| 相簿               | `albums`                                  | ✅         | 行政   |
| 額外頁面           | `pages`                                   | ✅         | 行政   |
| 關於／聯絡／條款等 | `singles`（`files`）                      | ✅         | 行政   |
| 站台設定、選單     | `settings`（general／hours／nav／social） | ✅         | 行政   |
| 版面、樣式         | `src/layouts`、`assets/`                  | ❌         | 工程   |
| 路由、schema       | `src/pages`、`content.config`             | ❌         | 工程   |

## 資料夾由 Decap 建立的檔案

每一筆 news / events / 相簿項目都是一個檔案，檔名即 slug。

消息列表每頁 10 則，其餘往 `/news/2/`、`/news/3/`……分頁，頁碼自動產生。檔名不要只用數字（例如 `2.md`），否則會和分頁的 `/news/2/` 撞路徑。

## 沒有草稿：存檔即公開

內容沒有 `draft` 欄位，後台也沒有待審佇列：**一存檔就是 commit 到 `main`、觸發部署**。存下去的東西當下就上正式站。

既然如此，改之前先想清楚兩件事：

- **先寫好再存。** 半成品存進去就是半成品上線。要備稿就一次寫完再按儲存。
- **要排時間上架，只有消息與行程有辦法。** 這兩類有 `date` 欄位，行程還只顯示今天以後的場次；但消息列表照日期由新到舊排，未來日期的公告仍會出現在最上面。書目、共修、方案、相簿、追加頁面沒有日期，存檔就出現。

想整頁先藏起來，只能靠：改這一頁的路由（`src/pages`）、或者先把檔案移出 `src/content`。

驗證時請用本機：`pnpm dev` 看到的就是建置後會出的內容，沒有「開發看得到、上線看不到」的落差。

後台儲存會直接進 `main`，是因為 CMS 登入的帳號是 ruleset 唯一的 bypass actor，見 `contributing.md`。

## 後台外觀與預覽

`/admin/` 的外觀（`public/admin/admin.css`）與編輯器右側的預覽（`public/admin/preview.js`、`preview.css`）都沿用站上的紙色、藏紅與字體。

右側預覽是「長得像」，不是真的頁面：版面照欄位順序排，沒有站台頁首頁尾。要看真頁面，用工具列的「觀看已發布的內容」。

那個連結是**存檔之後**去核對用的，不是發布前先看：存檔即公開，點過去看的是線上最新版，部署完成後重新整理才是你要的結果。想在存檔前看到改動，只能開分支預覽，而那條路卡在中文分支名（見 `deployment.md`）。

連結由 `config.yml` 的 `site_url` 加 `preview_path` 組成，兩者都**不要寫死主機**：

- `preview_path` 寫相對路徑，換網域不用改。固定頁面的預設是 `{{filename}}/`，因為路由就是檔名。
- 只有站根與 404 不照這個規則，各自覆寫：首頁是空字串 `''`（Decap 去掉結尾斜線後給出站台本身），找不到頁是 `404.html`（那是 Astro 的產物，不是 `/notfound/`）。
- `site_url` 平常是正式站；本機開 `/admin/` 時，`public/admin/index.html` 會設 `window.CMS_ENV = 'development'`，Decap 就把 `config.yml` 的 `development:` 段併進來，改成 `http://localhost:4321`。

也就是說，本機點的預覽會回到本機，正式站點的預覽會回正式站。

新增或搬動頁面時，`preview_path` 要跟著改，`pnpm check` 會拿它去對 `src/pages` 的路由，對不上就擋下來。

沒有獨立頁面的集合（行程、固定共修、護持方案、收支、書目）不設 `preview_path`，因為它們只在彙整頁出現。

## 圖片

圖片是唯一需要走「檔案進 repo」的素材。

1. 在後台的 Image 欄位上傳，Decap 會把檔案寫入 `public/uploads/`（`media_folder`）。
2. **只上傳原始檔**：jpg、png 或 webp，長邊 ≤ 4000px，單檔 ≤ 8 MB。
3. 不要上傳 `-500` / `-960` / `-phone` 這類變體，`media.mjs` 會自動產生，變體不進版本控制。
4. `alt` 必填，長度至少 1 字元。

上傳後在 push 前，`prebuild` 會執行 `node scripts/media.mjs`：

- 把長邊壓到 1600px（就地覆寫原檔）
- 依內容 hash 產生 `{stem}-{hash}-{500|960|full|phone}.webp`
- 寫入 `public/uploads/.media.json` 索引，供 `src/lib/img.ts` 產生 `srcset` 與尺寸

媒體庫會把 `public/uploads/` 的內容全部列出，含變體、`.media.json` 與 `.gitkeep`：Decap 沒有排除檔案的設定，硬把變體藏起來反而讓清單斷斷續續，寧可照實顯示。挑原檔是慣例，但真的挑到變體也不會壞——`img.ts` 會把 `x-<hash>-full.webp` 對回 `x.jpg`，尺寸與 `srcset` 仍照原檔產生。

`public/assets/photo/` 的舊站素材已全部換掉，站上照片現在都來自雪謙官方粉專，原檔放 `public/uploads/`。

### 直接用站外網址

照片欄位的 `src` 填 `https://` 開頭就跳過整個 media 流程，原樣輸出成 `<img src>`，不產生變體、不檢查檔案存在。適合臨時擺幾張圖，或先看效果再決定要不要收進 repo。

代價：

- 粉專的 `scontent…fbcdn.net` 網址帶時效簽章，**幾週後就失效**，圖會變空白。要長期用還是下載下來。
- 沒有 `srcset` 與手機窄幅版本，大圖一律整張下載。
- 站內缺檔建置會失敗；站外網址打錯字或失效，建置照過，上線才發現。

尺寸固定宣告成 1600×1067（`img.ts` 的預設）；直式照片版面會用 `object-fit` 裁掉，需要時用 `pos` 調對焦。

### 從粉專取圖

粉專的相片分頁與相簿不用登入就抓得到，拿到的是 2048px 版本，夠站上 1600px 的上限（要更大就跟寺方要原檔）。

```bash
# gallery-dl v1.31.0 有獨立執行檔，最新版沒有
curl -sL -o /tmp/gallery-dl.bin \
  https://github.com/mikf/gallery-dl/releases/download/v1.31.0/gallery-dl.bin
chmod +x /tmp/gallery-dl.bin

# public/assets/photos/ 是暫存區，已在 .gitignore
/tmp/gallery-dl.bin --sleep 1 -d public/assets/photos \
  "https://www.facebook.com/shechen.taiwan/photos"
```

挑選與換圖：

1. `node scripts/contact-sheet.mjs public/assets/photos /tmp/sheets` 產生編號縮圖拼版（`/tmp/sheets/index.txt` 是編號對檔名），用 `view_image` 看圖挑選。
2. 用 `GET /photos` 抓到的是貼文時間的新到舊，編號越小越新；優先拿近兩年的。
3. 選中的檔改成有意義的小寫英文名放進 `public/uploads/`，跑 `pnpm media`。
4. 換掉 `src/` 裡的 `/uploads/...` 引用並改寫 `alt`（寫照片內容，不是「照片」兩字）。hero 用橫幅、主體避開正中，必要時加 `pos` 調對焦。
5. 驗證：`pnpm check && pnpm build && pnpm format:check`。`img.ts` 找不到檔會讓建置失敗，build 過了就沒有死圖。

注意事項：

- `scontent...fbcdn.net` 的網址帶簽章，幾週就失效，內容不要直接寫這種網址。
- 粉專裡不少圖是活動海報與公告，只挑實景照片；志工或他人拍的先看貼文有沒有註明攝影者。
- `--sleep` 不要低於 1 秒，量太大會被暫時封鎖；中斷直接重跑，已下載的會跳過。

## 頁面文字

每一頁的頁頭與頁尾文字（分頁標題、描述、大標、說明、頁尾邀約段）就放在該頁自己的內容檔 `src/content/singles/<頁面識別碼>.yml`，一頁一檔，不再另開一份。護持頁與相簿頁多一層分段欄位（計畫段、收支段、影音段、相簿段）。

幾段標題留空就會自己算，不必每次手動改數字：

- 計畫段標題留空 → 「N 項計畫」，N 是現有 `tiers` 筆數
- 相簿段標題留空 → 「N 冊」，N 是現有 `albums` 筆數

要換說法就填字覆寫。段上的照片（`ledgerPhoto`、`videoPhoto`）留空則整張不顯示。

## 刻意不交給後台的東西

- **版面結構**：每個頁面的區塊順序、class 名稱寫在 Astro 樣板裡，改了會壞樣式。首頁也一樣：可以改文字、照片與連結，但區塊順序與版位不動（`src/components/HomeBody.astro`）。
- **路由與集合定義**：新增集合要同時改 `content.config.ts`、`src/pages` 與 `config.yml`，並跑 `pnpm check`。
- **CSS / JS**：`public/assets/` 由工程維護。
- **`public/admin/config.yml` 以外的部署設定**：`astro.config.mjs`、`wrangler.toml`。

## 發佈流程

`config.yml` 沒有設 `publish_mode`，所以後台的「儲存」就是一次 commit 到 `main`，接著觸發 CI 與部署。CMS 帳號是 ruleset 唯一的 bypass actor，可以直接寫 `main`；工程改動仍須走 PR，見 `contributing.md`。

後台工具列的按鈕就是「儲存」（沒有「發布」，也沒有「草稿」與「待審」）。

## 本機試用後台

```bash
pnpm cms     # decap-server，寫入本機檔案
pnpm dev
# 瀏覽器開 http://localhost:4321/admin/index.html
```

dev 模式不會把 `/admin/` 轉到 `index.html`，所以要開完整檔名；正式站台由靜態資源自動處理。`pnpm cms` 沒有驗證，只綁 127.0.0.1。

## 日期欄位

datetime 欄位會寫出未加引號的 `2026-11-25`，YAML 會解析成 Date。schema 用 `isoDate` 統一轉回字串，新增日期欄位時照用即可。

## 地圖連結

「網站設定 → 地點連結」貼 Google 地圖的地點頁網址（搜尋到中心 → 分享 → 複製連結）。留空或填非 `https://` 的 Google 網址都會讓建置失敗，寫錯字不會默默上線。
