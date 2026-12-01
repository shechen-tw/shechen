# 目錄結構

```
src/worker.ts         Worker 入口；只處理 /auth、/callback，其餘交 ASSETS
src/pages/            頁面與動態路由
src/content/          內容集合（news、events、albums、singles…）
src/content.config.ts 內容集合 schema 與 loader
src/lib/              albums（相簿查詢）、aside（頁尾文案）、cms（排序）、date（日期格式）、img（srcset）、map（地圖連結）、routes（固定路由）、settings（預設值合併）
src/layouts/          Base 版面
src/components/       區塊元件（Rows、Hours、LegalPage、HomeBody…）
scripts/media.mjs     圖片管線：縮圖、hash 變體、sidecar 索引
scripts/check-cms.mjs 檢查 schema 與 config.yml 是否一致
public/admin/         Decap CMS 入口與設定
public/uploads/       CMS 上傳的原始圖
public/assets/        CSS、JS、舊站素材
  palette.css         唯一的顏色與字體來源（site/admin/preview 都 import；不改它別寫 hex）
docs/                 文件
wrangler.toml         Worker 名稱、靜態資源 binding、非機密變數
```

## 關鍵檔案

| 檔案                    | 說明                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `wrangler.toml`         | `[assets]` 指向 `dist`，`run_worker_first` 僅放行 OAuth 兩條路由；`not_found_handling = "404-page"` 讓找不到的路徑回 `dist/404.html` |
| `src/worker.ts`         | OAuth proxy，含 state cookie 防 CSRF                                                                                                 |
| `src/content.config.ts` | 集合 schema，需與 CMS 欄位一致                                                                                                       |
| `src/lib/img.ts`        | 讀 `uploads/.media.json`，缺檔即報錯，輸出 `srcset` 與尺寸                                                                           |
| `scripts/media.mjs`     | `prebuild` 執行；產 webp 變體與索引，變體不進版控                                                                                    |
| `pnpm-workspace.yaml`   | pnpm 設定（提升規則、建置腳本允許清單）                                                                                              |

## 建置產物

`dist/` 由 `pnpm build` 產生，全部作為靜態資源上傳，不進版控。`public/uploads/*-[hash]-*.webp` 與 `.media.json` 同樣不進版控。

`src/pages/404.astro` 會建置成 `dist/404.html`，由 Cloudflare 資產層在路由落空時以 404 狀態回應；頁面本身標了 `noindex`。
