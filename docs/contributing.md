# 協作與分支保護

`main` 為預設分支且受 ruleset 保護，**任何人都必須開 PR 才能合併**。

## main 的規則

Ruleset 名稱 `protect-main`，內容：

- 禁止刪除分支
- 禁止強制推送（non-fast-forward）
- 必須透過 pull request 合併
- 必要狀態檢查 `build` 必須通過
- 僅允許 squash 合併
- `bypass_actors` 只有一個例外：CMS 登入使用的帳號（`bypass_mode: always`），原因見 `content-management.md`

## 日常工作流程

```bash
git switch main && git pull
git switch -c feat/<主題>
# 編輯、驗證
pnpm format && pnpm check && pnpm build
git commit
git push -u origin feat/<主題>
gh pr create --base main --fill
```

CI 通過後於 PR 頁面 **Squash and merge**，合併後刪除分支。

## CI

`.github/workflows/ci.yml` 在 PR 與 push 到 `main` 時執行：

1. `pnpm install --frozen-lockfile`
2. `pnpm check`
3. `pnpm build`
4. `npx wrangler deploy --dry-run`

`build` 是必要狀態檢查，未通過無法合併。

## 改動內容模型

新增或調整集合要三處同步，缺一處就會不一致：

1. `src/content.config.ts` 的 Zod schema
2. `public/admin/config.yml` 的對應 collection / field
3. 讀取該集合的頁面（`src/pages`、`src/components`）

`pnpm check` 會執行 `scripts/check-cms.mjs`，比對 schema 與 `config.yml` 的集合名稱、欄位（一頁一檔的集合逐檔比對，只拿該檔 `kind` 對應的分支）、資料夾是否存在、`src` 欄位有沒有搭配的 `alt`，也會確認 `media_folder` / `public_folder`。`preview_path` 會拿來對 `src/pages` 的路由，對不上就擋下來，避免做出 404 的預覽連結。檢查不通過就是漏改。新增一頁（`config.yml` 的 `files:` 加一個 `file:`）時，也要在 `public/admin/preview.js` 的註冊清單補上同名的條目，漏了會悄悄掉回 Decap 內建的樸素樣式。預覽的中文標籤直接讀 `config.yml` 的 `label:`，改欄位標籤不必動 `preview.js`；`FALLBACK_LABELS` 只放 config 沒有的鍵，重複寫會被抓出來。

顏色（hex）只准寫在 `public/assets/palette.css`，`admin.css`／`preview.css` 用變數，`Base.astro` 則在 `system.css` **之後**載入它——順序反了會被 kit 的預設色蓋掉，檢查會擋。

欄位比對只有兩類豁免：共用小物件（`photo`、`row`、`heading`，以及 albums 的 `media`）的內部欄位，和 schema 根本不宣告的鍵（`body`、`paragraph`、`line`）。其餘欄位都要兩邊同時存在，所以別把它們加進豁免清單來繞過錯誤。

圖片欄位請維持 `media_folder: public/uploads`；不要另外開資料夾，`scripts/media.mjs` 只認這個路徑。

## 本機驗證（送 PR 前必做）

```bash
pnpm format:check
pnpm check
pnpm build
npx wrangler deploy --dry-run
```

四項都要通過，CI 會執行相同項目。

## 分支命名

| 前綴        | 用途               |
| ----------- | ------------------ |
| `feat/`     | 新功能、頁面       |
| `fix/`      | 修錯               |
| `chore/`    | 工具鏈、設定、依賴 |
| `docs/`     | 文件               |
| `refactor/` | 不改行為的重構     |

## 修改 ruleset

```bash
gh api repos/shechen-tw/shechen/rulesets   # 查 id
gh api -X PUT repos/shechen-tw/shechen/rulesets/<id> --input ruleset.json
```

## 注意

- 除了 CMS 帳號之外沒有任何 bypass，**打錯字也無法直接推 main**，一律走 PR。
- CMS 的 `publish_mode: editorial_workflow` 會把內容存成 PR 分支，與此規則相容。
