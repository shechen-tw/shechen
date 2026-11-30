#!/usr/bin/env node
/**
 * CMS 設定與內容的一致性檢查（掛在 `pnpm check`）。
 *
 * Decap 的 config.yml 與 Astro 的 schema 是兩份獨立的定義，漏改一邊只會在
 * 編輯者存檔或建置時才炸。這裡先擋掉最常見的三種：
 *
 * 1. 集合兩邊不對稱（config 有、schema 沒有，或反之）。
 * 2. config 指向的資料夾／檔案不存在。
 * 3. 圖片欄位（有 `src` 的物件）缺 `alt`。
 *
 * 另確認媒體設定仍走 `public/uploads` + `/uploads`（變體由 pnpm media 產生）。
 */
import fs from 'node:fs';

const CONFIG = 'public/admin/config.yml';
const SCHEMA = 'src/content.config.ts';

const problems = [];

if (!fs.existsSync(CONFIG)) problems.push(`缺少 ${CONFIG}`);
if (!fs.existsSync(SCHEMA)) problems.push(`缺少 ${SCHEMA}`);

const config = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'utf8') : '';
const schema = fs.existsSync(SCHEMA) ? fs.readFileSync(SCHEMA, 'utf8') : '';

/** 頂層集合：`  - name: xxx` 緊接 label，縮排兩個空白。 */
const collections = [...config.matchAll(/^ {2}- name: ([a-z_]+)$/gm)].map((m) => m[1]);
const schemaCollections = [...schema.matchAll(/^const ([a-z_]+) = defineCollection\(/gm)].map(
  (m) => m[1],
);

for (const name of collections) {
  if (!schemaCollections.includes(name))
    problems.push(`config.yml 的集合「${name}」在 schema 沒有定義`);
}
for (const name of schemaCollections) {
  if (!collections.includes(name)) problems.push(`schema 的集合「${name}」在 config.yml 沒有定義`);
}

// 資料夾與檔案存在
for (const m of config.matchAll(/^ {4}(?:folder|file): (.+)$/gm)) {
  const target = m[1].trim();
  if (!fs.existsSync(target)) problems.push(`config.yml 指向不存在的路徑：${target}`);
}

// 圖片物件要有 alt：每個 `name: src` 的前後幾行內要出現 `name: alt`
const lines = config.split('\n');
lines.forEach((line, i) => {
  if (!/name: src\b/.test(line)) return;
  const window = lines.slice(Math.max(0, i - 6), i + 7).join('\n');
  if (!/name: alt\b/.test(window)) problems.push(`第 ${i + 1} 行的 src 欄位附近缺 alt`);
});

// 媒體設定
if (!/^media_folder: public\/uploads$/m.test(config))
  problems.push('media_folder 應為 public/uploads');
if (!/^public_folder: \/uploads$/m.test(config)) problems.push('public_folder 應為 /uploads');

if (problems.length) {
  console.error('CMS 設定檢查未通過：\n');
  for (const p of problems) console.error(` - ${p}`);
  process.exit(1);
}

console.log(`CMS 設定檢查通過（${collections.length} 個集合）`);
