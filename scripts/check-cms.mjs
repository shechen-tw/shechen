#!/usr/bin/env node
/**
 * CMS 設定與內容的一致性檢查（掛在 `pnpm check`）。
 *
 * Decap 的 config.yml 與 Astro 的 schema 是兩份獨立的定義，漏改一邊只會在
 * 編輯者存檔或建置時才炸。這裡擋掉：
 *
 * 1. 集合兩邊不對稱（config 有、schema 沒有，或反之）。
 * 2. 同一個集合的欄位兩邊對不起來（改名、漏加、只改一邊）；`files:` 集合另外
 *    逐檔比對，只拿該檔 `kind` 對應的那一個 schema 分支來對，多掛別的 kind 的
 *    欄位（填了也不會被讀）同樣會被抓出來。
 * 3. config 指向的資料夾／檔案不存在，或內容檔缺 `kind`／`kind` 沒有對應分支。
 * 4. 圖片欄位（有 `src` 的物件）缺 `alt`。
 * 5. 內容檔的欄位不合規（缺圖說、影片少了網址或不是 YouTube、連結格式錯、
 *    收支比例加不到 100、首頁照片張數不足、選單指向不存在的頁面）。
 * 6. slug 重複、格式不對，或追加頁的 slug 撞固定路由；消息檔名純數字撞分頁。
 * 7. preview_path 拼出來的路徑在 `src/pages` 找不到對應的頁（預覽連結會變 404）。
 * 8. 單頁集合的條目沒有在 `preview.js` 註冊預覽模板（會悄悄掉回 Decap 內建樣）。
 * 9. 預覽標籤的 fallback 與 config 重複，或顏色寫在 `palette.css` 以外的地方。
 *
 * 另確認媒體設定仍走 `public/uploads` + `/uploads`（變體由 pnpm media 產生）。
 * 無法判定但值得知道的事（檔名與標題的 slug 不一致）印成警告，不擋建置。
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

const CONFIG = 'public/admin/config.yml';
const SCHEMA = 'src/content.config.ts';

const problems = [];
const warnings = [];
const problem = (message) => problems.push(message);
const warn = (message) => warnings.push(message);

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

// ── 欄位兩邊對不起來 ─────────────────────────────────────────────
// config 與 schema 的欄位必須一一對應；只改一邊（改名、漏加、刪掉）就報錯。

/** 由 `const X = defineCollection(` 開始，取到括號平衡為止的區塊。 */
function balancedBlock(text, startIndex) {
  const open = text.indexOf('{', startIndex);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') if (--depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

/** config 裡某集合的整段（含所有 files 子項目）。 */
function configBlock(name) {
  const start = lines.findIndex((line) => line === `  - name: ${name}`);
  if (start < 0) return '';
  let end = start + 1;
  while (end < lines.length && !/^ {2}- name: /.test(lines[end])) end++;
  return lines.slice(start, end).join('\n');
}

/** schema 裡某集合的定義區塊。 */
function schemaBlock(name) {
  const marker = `const ${name} = defineCollection(`;
  const start = schema.indexOf(marker);
  return start < 0 ? '' : balancedBlock(schema, start);
}

/**
 * discriminatedUnion 的每個分支：`kind` 值 → 該分支的必填欄位與選填欄位。
 * 選填欄位（`.optional()` 或 `.default()`）只擋「config 多掛了 schema 沒有的」，
 * 不要求每個檔都列出來——`listing` 這一支就由五個頁面共用，各自只會用其中幾個。
 */
function unionBranches(block) {
  const branches = new Map();
  let index = block.indexOf('z.object({');
  while (index >= 0) {
    const branch = balancedBlock(block, index);
    const kind = branch.match(/kind: z\.literal\('([a-z]+)'\)/)?.[1];
    if (kind) {
      const optional = new Set(
        [...branch.matchAll(/^\s*(\w+):.*\.(?:optional|default)\(/gm)].map((m) => m[1]),
      );
      branches.set(kind, {
        optional,
        required: schemaFields(branch).filter((f) => !optional.has(f)),
      });
    }
    index = block.indexOf('z.object({', index + branch.length);
  }
  return branches;
}

/**
 * config 裡某集合宣告的欄位名。一頁一檔的集合先去掉檔頭三行（`- name:`、
 * `label:`、`file:`）與註解，剩下的才是欄位——檔名常與欄位同名（settings 的
 * hours／nav／social），不去掉就會被誤當成欄位。
 */
const configFields = (block, collection) => {
  const filesCollection = /^ {4}files:$/m.test(block);
  return (
    block
      .split('\n')
      // 一頁一檔的集合：檔頭（`- name:`／`label:`／`file:`）與註解先拿掉，
      // 那裡的 name 是檔名不是欄位。資料夾集合的 `- name:` 才是欄位。
      .filter((line) => !filesCollection || !/^ {6}- name: /.test(line))
      .filter((line) => !/^ {6}#/.test(line))
      .filter((line) => !(filesCollection && /^ {8}(?:label|file): /.test(line)))
      .join('\n')
      .match(/\bname: ([A-Za-z_][A-Za-z0-9_]*)\b/g)
      ?.map((match) => match.slice('name: '.length))
      .filter((field) => field !== collection) ?? []
  );
};
const schemaFields = (block) =>
  [
    // 連字寫法（`slug,`）不會有冒號，另外撈。
    ...[...block.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*:/g)].map((m) => m[1]),
    ...[...block.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*),?\s*$/gm)].map((m) => m[1]),
  ].filter((key) => !['loader', 'schema', 'pattern', 'base'].includes(key));

/** 取一段 schema 宣告（到下一個 `const` 為止）裡的鍵。 */
const declaredKeys = (name) => {
  const start = schema.indexOf(`const ${name} = `);
  if (start < 0) return [];
  const next = schema.indexOf('\nconst ', start + 1);
  return schemaFields(schema.slice(start, next < 0 ? undefined : next));
};

// 只有兩類欄位不列入比對，其餘一律要求兩邊同時存在：
// 一是共用小物件（欄位在別處宣告、在這裡展開），二是 schema 根本不宣告的鍵。
const helperKeys = new Set([
  // 共用小物件：照片、列、標題與導語，各集合都會用到。
  ...['photo', 'row', 'heading'].flatMap(declaredKeys),
  // schema 不宣告的鍵：markdown 的正文由 Astro 提供，不進 frontmatter。
  'body',
  // list 元件裡單一項目的欄位名（走在 `field:`／`fields:` 底下，不是頁面欄位）。
  'paragraph',
  'line',
]);

// media 的欄位（kind、photo、影片網址…）只掛在有 `media` 的集合底下，
// 不像共用小物件那樣全站通行。
const mediaKeys = new Set(declaredKeys('albumMedia'));

for (const name of collections.filter((entry) => schemaCollections.includes(entry))) {
  const block = configBlock(name);
  const inConfig = new Set(configFields(block, name) ?? []);
  const inSchema = new Set(schemaFields(schemaBlock(name)));
  const exempt = (field) =>
    helperKeys.has(field) || (mediaKeys.has(field) && inConfig.has('media'));
  for (const field of inConfig) {
    if (!inSchema.has(field) && !exempt(field))
      problem(`「${name}」的欄位「${field}」在 config.yml 有、schema 沒有`);
  }
  for (const field of inSchema) {
    if (!inConfig.has(field) && !exempt(field))
      problem(`「${name}」的欄位「${field}」在 schema 有、config.yml 沒有`);
  }
  // Decap 要求同一層的欄位名不重複（重複會整份設定讀不進來）。
  // 只比對最淺一層：巢狀物件（photo、media）裡同名不算重複。
  const shallowDup = (block) => {
    const lists = [...block.matchAll(/^(\s*)- (?:\{ )?(?:name: )?([A-Za-z_]\w*)/gm)];
    if (!lists.length) return [];
    const min = Math.min(...lists.map((m) => m[1].length));
    const names = lists.filter((m) => m[1].length === min).map((m) => m[2]);
    return [...new Set(names.filter((key, i) => names.indexOf(key) !== i))];
  };
  // files 集合逐檔檢查；標頭 `- name:` 那一行不列入縮排比較。
  const entryBlocks = block.includes('    files:')
    ? block
        .split(/^ {6}- name: /m)
        .slice(1)
        .map((part) => part.slice(part.indexOf('\n') + 1))
    : [block];
  for (const field of new Set(entryBlocks.flatMap(shallowDup)))
    problem(`「${name}」的欄位「${field}」在 config.yml 重複`);
  // 清單以外的鍵（`fields:`、`label:`…）同一層也不能重複，同樣會讀不進設定。
  const bareDup = (block) => {
    const keys = [...block.matchAll(/^( +)([a-z_]+):[ \t]*$/gm)];
    if (!keys.length) return [];
    const min = Math.min(...keys.map((m) => m[1].length));
    const names = keys.filter((m) => m[1].length === min).map((m) => m[2]);
    return [...new Set(names.filter((key, i) => names.indexOf(key) !== i))];
  };
  for (const field of new Set(entryBlocks.flatMap(bareDup)))
    problem(`「${name}」的鍵「${field}」在 config.yml 重複`);

  // schema 是 discriminated union 的集合（固定頁面、網站設定），欄位依 kind 而異。
  // 集合層級的比對是攤平所有檔，看不出「某一個檔多掛了別的 kind 的欄位」，
  // 所以在這裡逐檔比對：讀該檔的 kind，只拿對應那一個分支來比，雙向都查。
  if (!block.includes('    files:')) continue;
  const branches = unionBranches(schemaBlock(name));
  if (!branches.size) continue;
  const fieldsOfEntry = (part) => {
    // 第一行是檔名，不算欄位。
    const rest = part.slice(part.indexOf('\n') + 1);
    return [...rest.matchAll(/\bname: ([A-Za-z_][A-Za-z0-9_]*)\b/g)].map((m) => m[1]);
  };
  for (const part of entryBlocks) {
    const file = part.match(/file: (\S+)/)?.[1];
    if (!file || !fs.existsSync(file)) continue;
    const kind = parseYaml(fs.readFileSync(file, 'utf8'))?.kind;
    if (!kind) {
      problem(`${file} 缺 kind`);
      continue;
    }
    const branch = branches.get(kind);
    if (!branch) {
      problem(`${file} 的 kind「${kind}」在 schema 沒有對應的分支`);
      continue;
    }
    const allowed = new Set([...branch.required, ...branch.optional]);
    const declared = new Set(fieldsOfEntry(part));
    for (const field of declared) {
      if (!allowed.has(field) && !helperKeys.has(field))
        problem(`${file} 有欄位「${field}」，但 kind「${kind}」的 schema 沒有`);
    }
    for (const field of branch.required) {
      if (!declared.has(field) && !helperKeys.has(field) && field !== 'kind')
        problem(`${file} 少欄位「${field}」，kind「${kind}」的 schema 要它`);
    }
  }
}

// ── 內容檔檢查 ───────────────────────────────────────────────────

/** 遞迴列出資料夾內指定副檔名的檔案。 */
function listFiles(dir, extensions) {
  if (!fs.existsSync(dir)) return [];
  const found = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const target = path.join(current, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (extensions.includes(path.extname(entry.name))) found.push(target);
    }
  };
  walk(dir);
  return found;
}

/** 讀一個內容檔的資料（.md 取 frontmatter）；同一檔案只解析一次。 */
const dataCache = new Map();
function readData(file) {
  if (dataCache.has(file)) return dataCache.get(file);
  const raw = fs.readFileSync(file, 'utf8');
  const source =
    path.extname(file) === '.md' ? (raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '') : raw;
  let data = {};
  try {
    data = parseYaml(source) ?? {};
  } catch (error) {
    problem(`${file} 的 YAML 解析失敗：${error.message}`);
  }
  dataCache.set(file, data);
  return data;
}

const collectionExtension = (name) => {
  const block = configBlock(name);
  const ext = block.match(/^ {4}extension: (\w+)$/m)?.[1];
  return ext ? `.${ext}` : '.yml';
};
const collectionFolder = (name) =>
  configBlock(name)
    .match(/^ {4}folder: (.+)$/m)?.[1]
    .trim();

const entriesOf = (name) => {
  const block = configBlock(name);
  // files 集合（singles、settings）沒有 folder，逐檔列出。
  const files = [...block.matchAll(/^ {8}file: (.+)$/gm)]
    .map((m) => m[1].trim())
    .filter((file) => fs.existsSync(file));
  if (files.length) return files;
  const folder = collectionFolder(name);
  return folder ? listFiles(folder, [collectionExtension(name)]) : [];
};

/** 站內路徑、錨點、https 或 mailto 以外的連結算壞掉。 */
const okLink = (value) => /^(\/|#|https:\/\/|mailto:)/.test(value);
const isYoutube = (value) => /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(value);
const blank = (value) => value === undefined || value === null || String(value).trim() === '';
/** media 每一筆允許的欄位（依 kind 不同，見下方檢查）。 */
const MEDIA_KEYS = new Set(['kind', 'photo', 'videoUrl', 'videoTitle', 'source']);

// 圖片物件：有物件就要有 src 與 alt。
function checkPhoto(where, photo) {
  if (photo === undefined || photo === null) return;
  if (blank(photo.src)) problem(`${where} 缺照片檔案`);
  if (blank(photo.alt)) problem(`${where} 缺替代文字`);
}

/** 遞迴走完整份資料，任何帶 src／alt 的物件都當成一張照片檢查。 */
function walkPhotos(value, where) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkPhotos(item, `${where} 第 ${index + 1} 筆`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  const keys = Object.keys(value);
  if (keys.includes('src') || keys.includes('alt')) {
    checkPhoto(where, value);
    return;
  }
  for (const key of keys) walkPhotos(value[key], `${where}.${key}`);
}

/** 某欄位的 select 選項（config 的 block 形式 options）。 */
function selectOptions(block, field) {
  const blockLines = block.split('\n');
  const start = blockLines.findIndex((line) => new RegExp(`^\\s*- name: ${field}$`).test(line));
  if (start < 0) return null;
  const indent = blockLines[start].match(/^\s*/)[0].length;
  const collected = [];
  let inOptions = false;
  for (let i = start + 1; i < blockLines.length; i++) {
    const line = blockLines[i];
    if (new RegExp(`^ {${indent}}- name: `).test(line)) break;
    if (/^\s*options:\s*$/.test(line)) {
      inOptions = true;
      continue;
    }
    if (!inOptions) continue;
    const valued = line.match(/\bvalue: ([^}\s]+)/);
    const scalar = line.match(/^\s*- ([^:{\s][^:]*)$/);
    if (valued) collected.push(valued[1]);
    else if (scalar) collected.push(scalar[1].trim());
    else if (!/^\s*- \{/.test(line) && !/^\s+/.test(line)) break;
  }
  return collected.length ? collected : null;
}

// 組別與部類是下拉選項；內容值必須在其中，免得「總务组」這種錯字上線。
for (const [collection, field] of [
  ['news', 'group'],
  ['books', 'section'],
]) {
  const options = selectOptions(configBlock(collection), field);
  if (!options) {
    problem(`「${collection}」的 ${field} 要是 select 並附選項`);
    continue;
  }
  for (const file of entriesOf(collection)) {
    const value = readData(file)[field];
    if (!blank(value) && !options.includes(String(value)))
      problem(`${file} 的 ${field}「${value}」不在選項（${options.join('、')}）內`);
  }
}

for (const file of entriesOf('albums')) {
  const data = readData(file);
  if (!(data.media ?? []).length) problem(`${file} 沒有任何照片或影片`);
  (data.media ?? []).forEach((item, index) => {
    const where = `${file} 第 ${index + 1} 筆 media`;
    const keys = Object.keys(item ?? {});
    const extra = keys.filter((key) => !MEDIA_KEYS.has(key));
    if (extra.length) problem(`${where} 有不屬於該類型的欄位：${extra.join('、')}`);
    if (item?.kind === 'video') {
      if (blank(item.videoUrl)) problem(`${where} 是影片但沒有 videoUrl`);
      else if (!isYoutube(item.videoUrl)) problem(`${where} 的 videoUrl 不是 YouTube 網址`);
      if (item.photo) problem(`${where} 是影片，photo 要拿掉`);
    } else if (item?.kind === 'photo') {
      if (blank(item.photo)) problem(`${where} 是照片但沒有 photo`);
      if (item.videoUrl) problem(`${where} 是照片，videoUrl 要拿掉`);
    } else problem(`${where} 的 kind 要是 photo 或 video`);
  });
}

// 所有圖片物件都要有 src 與 alt。
for (const name of collections) {
  for (const file of entriesOf(name)) walkPhotos(readData(file), file);
}

for (const collection of ['events', 'tiers', 'pages', 'singles']) {
  for (const file of entriesOf(collection)) {
    const data = readData(file);
    const links = [data.href, data.registerUrl, data.cta?.href, data.hero?.cta?.href];
    links
      .filter((value) => typeof value === 'string' && value.trim())
      .forEach((value) => {
        if (!okLink(value))
          problem(`${file} 的連結「${value}」要以 /、#、https:// 或 mailto: 開頭`);
      });
  }
}

for (const file of entriesOf('settings')) {
  const data = readData(file);
  (data.social ?? []).forEach((item, index) => {
    if (!/^https:\/\//.test(item?.url ?? ''))
      problem(`${file} 的 social 第 ${index + 1} 筆網址要是 https://`);
  });
  // 選單只能指向真的存在的固定頁面。
  const routes = fs.existsSync('src/lib/routes.ts')
    ? fs.readFileSync('src/lib/routes.ts', 'utf8')
    : '';
  const reserved = new Set([...routes.matchAll(/^\s*'([a-z0-9-]+)',/gm)].map((m) => m[1]));
  (data.nav ?? []).forEach((item) => {
    if (item?.key && !reserved.has(item.key))
      problem(`${file} 的選單指向不存在的頁面「${item.key}」`);
  });
}

// 預覽腳本逐頁註冊模板，漏一頁不會報錯，只會悄悄掉回 Decap 內建樣。
const PREVIEW_SCRIPT = 'public/admin/preview.js';
const previewScript = fs.existsSync(PREVIEW_SCRIPT) ? fs.readFileSync(PREVIEW_SCRIPT, 'utf8') : '';
const registeredPreviews = new Set(
  [...previewScript.matchAll(/^\s*'([\w-]+)',$/gm)].map((match) => match[1]),
);
for (const collection of ['singles', 'settings']) {
  for (const match of configBlock(collection).matchAll(
    /^ {6}- name: ([\w-]+)\n(?: {8}.*\n)*? {8}file: /gm,
  )) {
    const name = match[1];
    if (!registeredPreviews.has(name))
      problem(`${CONFIG} 的 ${collection} 條目「${name}」沒有在 ${PREVIEW_SCRIPT} 註冊預覽模板`);
  }
}

// 預覽標籤以 config 的 `label:` 為準；fallback 只該放 config 沒有的鍵，
// 兩邊都寫就是兩份定義，日後一定漂。
const fallbackBlock = previewScript.match(/const FALLBACK_LABELS = \{([^}]*)\}/)?.[1] ?? '';
const configFieldNames = new Set(
  [...config.matchAll(/[{ ,]name: ([\w-]+)/g)].map((match) => match[1]),
);
for (const [, key] of fallbackBlock.matchAll(/^\s*([\w-]+):/gm))
  if (configFieldNames.has(key))
    problem(
      `${PREVIEW_SCRIPT} 的 FALLBACK_LABELS 有「${key}」，但 ${CONFIG} 已經有這個欄位，標籤會被蓋掉`,
    );

// 顏色只准寫在 palette.css，其餘樣式一律用變數，免得改一處漏三處。
const PALETTE = 'public/assets/palette.css';
for (const sheet of [PALETTE, 'public/admin/admin.css', 'public/admin/preview.css']) {
  if (!fs.existsSync(sheet)) {
    problem(`缺少 ${sheet}`);
    continue;
  }
  if (
    sheet !== PALETTE &&
    !/^@import url\('\/assets\/palette\.css'\);/m.test(fs.readFileSync(sheet, 'utf8'))
  )
    problem(`${sheet} 沒有 @import '/assets/palette.css'`);
}
for (const sheet of ['public/admin/admin.css', 'public/admin/preview.css']) {
  if (!fs.existsSync(sheet)) continue;
  fs.readFileSync(sheet, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (/#[0-9a-fA-F]{3,8}\b/.test(line))
        problem(`${sheet}:${index + 1} 寫死了顏色「${line.trim()}」，請改到 ${PALETTE}`);
    });
}
// 色票必須排在 kit 的 system.css 之後，否則會被 kit 的預設蓋掉。
const base = fs.existsSync('src/layouts/Base.astro')
  ? fs.readFileSync('src/layouts/Base.astro', 'utf8')
  : '';
const paletteAt = base.indexOf('/assets/palette.css');
if (paletteAt < 0) problem('src/layouts/Base.astro 沒有載入 /assets/palette.css');
else if (paletteAt < base.indexOf('/assets/system.css'))
  problem('src/layouts/Base.astro 的 palette.css 排在 system.css 前面，會被 kit 的預設色蓋掉');

for (const file of entriesOf('finance')) {
  const data = readData(file);
  let total = 0;
  (data.split ?? []).forEach((row, index) => {
    const value = String(row?.percent ?? '');
    const match = value.match(/^(\d+(?:\.\d+)?)%$/);
    if (!match) problem(`${file} 的 split 第 ${index + 1} 筆百分比「${value}」要長成 46%`);
    else total += Number(match[1]);
  });
  if ((data.split ?? []).length && Math.abs(total - 100) > 0.5)
    problem(`${file} 的 split 百分比加起來是 ${total}%，應為 100%`);
}

// 共修的星期與小字要一致；「週三至週五」這種範圍看頭尾兩天。
const dayLabels = {
  mon: '週一',
  tue: '週二',
  wed: '週三',
  thu: '週四',
  fri: '週五',
  sat: '週六',
  sun: '週日',
};
for (const file of entriesOf('programme')) {
  const data = readData(file);
  const days = data.days ?? [];
  const named = [...String(data.label ?? '').matchAll(/週[一二三四五六日]/g)].map((m) => m[0]);
  const check = named.length > 2 ? [named[0], named[named.length - 1]] : named;
  for (const day of check) {
    const key = Object.keys(dayLabels).find((entry) => dayLabels[entry] === day);
    if (key && !days.includes(key))
      warn(`${file} 的 label「${data.label}」寫了 ${day}，但 days 沒有 ${key}`);
  }
}

// 首頁版型需要固定張數的照片。
{
  const home = 'src/content/singles/home.yml';
  if (fs.existsSync(home)) {
    const data = readData(home);
    const programme = data.programme?.photos?.length ?? 0;
    const place = data.place?.photos?.length ?? 0;
    if (programme < 2) problem(`${home} 的 programme.photos 至少要 2 張（目前 ${programme}）`);
    if (place < 3) problem(`${home} 的 place.photos 至少要 3 張（目前 ${place}）`);
  }
}

// ── 檔名 ─────────────────────────────────────────────────────────

const routesSource = fs.existsSync('src/lib/routes.ts')
  ? fs.readFileSync('src/lib/routes.ts', 'utf8')
  : '';
const reservedRoutes = new Set(
  [...routesSource.matchAll(/^\s*'([a-z0-9-]+)',/gm)].map((m) => m[1]),
);

// ── 預覽連結 ───────────────────────────────────────────────────
// preview_path 與頁面路由是兩份獨立的定義，改路由沒改設定就只會做出一個 404
// 連結。站根與 404 這種不照「/檔名/」走的頁面靠覆寫，這裡擋住改錯的覆寫。

/**
 * 由 src/pages 推出可預覽的目標：靜態頁，以及含動態段、無法逐一列舉的資料夾。
 * `index.astro` 的目標是站根（空字串），`404.astro` 的產物是 `404.html`。
 */
/** 走站根萬用頁的檔案（pages），它們的路由不由 src/pages 的檔名決定。 */
const catchAllFiles = new Set(entriesOf('pages'));
const rootFallback = listFiles('src/pages', ['.astro']).some((page) =>
  /^src\/pages\/\[[^\]]+\]\.astro$/.test(page),
);
const previewTargets = new Set(['']);
const previewPrefixes = new Set(['']);
for (const page of listFiles('src/pages', ['.astro'])) {
  const rel = path.relative('src/pages', page).split(path.sep).join('/');
  const branch = rel
    .replace(/\.astro$/, '')
    .replace(/\/index$/, '')
    .replace(/^index$/, '');
  const folder = branch
    .split('/')
    .filter((part) => !part.includes('['))
    .join('/');
  const prefix = folder === '' ? '' : `${folder}/`;
  previewPrefixes.add(prefix);
  if (branch.includes('[')) continue;
  previewTargets.add(branch === '' ? '' : branch === '404' ? '404.html' : `${branch}/`);
}

/** 集合層與各檔案的 preview_path 同時取出（未設定＝undefined，空字串是有效值）。 */
function previewEntries(name) {
  const block = configBlock(name);
  const collectionPath = block.match(/^ {4}preview_path: (.*)$/m)?.[1];
  const entries = [];
  let current = null;
  for (const line of block.split('\n')) {
    const entryName = line.match(/^ {6}- name: (\w+)$/)?.[1];
    if (entryName) {
      current = { name: entryName };
      entries.push(current);
      continue;
    }
    if (!current) continue;
    current.file ??= line.match(/^ {8}file: (.+)$/)?.[1]?.trim();
    const own = line.match(/^ {8}preview_path: (.*)$/)?.[1];
    if (own !== undefined) current.path = own;
  }
  return { collectionPath, entries };
}

const unquote = (value) =>
  value
    .trim()
    .replace(/^'(.*)'$/, '$1')
    .replace(/^"(.*)"$/, '$1');

/**
 * 逐檔驗證：檔案層的 preview_path 優先，其次才是集合層，與 Decap 的取值順序
 * 相同。`{{filename}}` 先換成實際檔名，剩下還沒換掉的變數（日期等）只驗證它
 * 前面那一段固定前綴。
 */
for (const name of collections) {
  const { collectionPath, entries } = previewEntries(name);
  const files = entries.filter((entry) => entry.file);
  const cases = files.length
    ? files.map((entry) => ({ file: entry.file, template: entry.path ?? collectionPath }))
    : collectionPath === undefined
      ? []
      : collectionPath.includes('{{fields.')
        ? entriesOf(name).map((file) => ({ file, template: collectionPath }))
        : [{ file: undefined, template: collectionPath }];
  for (const { file, template } of cases) {
    if (template === undefined) continue;
    const where = file ?? name;
    const raw = unquote(template);
    const stem = file ? path.basename(file, path.extname(file)) : undefined;
    const target = file
      ? raw
          .replaceAll('{{filename}}', String(stem))
          .replace(/\{\{fields\.(\w+)\}\}/g, (_, key) => String(readData(file)[key] ?? ''))
      : raw;
    const dynamicAt = target.indexOf('{{');
    if (dynamicAt >= 0) {
      const prefix = target.slice(0, dynamicAt);
      if (!previewPrefixes.has(prefix) && !previewTargets.has(prefix))
        problem(`${where} 的 preview_path「${raw}」開頭（${prefix}）不是 src/pages 底下的路由`);
      continue;
    }
    if (previewTargets.has(target) || previewPrefixes.has(target)) continue;
    // 值本身不合網址字元時，另外的 slug／檔名規則會講得更清楚，這裡不再重複。
    if (/[^a-z0-9\-/.]/.test(target)) continue;
    // 站根有 [slug].astro 這種萬用頁時，掛在它底下的追加頁（pages）任何未保留的
    // 第一段都是合法路由；其餘集合只認得到靜態頁，home/、notfound/ 這類錯字才會現形。
    const first = target.split('/')[0];
    if (
      rootFallback &&
      catchAllFiles.has(file) &&
      /^[a-z0-9-]+$/.test(first) &&
      !reservedRoutes.has(first)
    )
      continue;
    problem(
      `${where} 的 preview_path「${raw}」在 src/pages 沒有對應的頁；` +
        `可填的是：${[...previewTargets].map((item) => `「${item}」`).join('、')}`,
    );
  }
}

for (const file of entriesOf('pages')) {
  const url = String(readData(file).slug ?? '');
  if (reservedRoutes.has(url)) problem(`${file} 的 slug「${url}」撞到固定頁面路由，會被略過`);
}

for (const file of entriesOf('news')) {
  const stem = path.basename(file, path.extname(file));
  if (/^\d+$/.test(stem)) problem(`${file} 的檔名純數字，會和 /news/${stem}/ 分頁撞路徑`);
  const date = readData(file).date;
  if (!stem.startsWith(`${date}-`)) warn(`${file} 的檔名沒有以日期 ${date}- 開頭`);
}

// slug：沒走 slug 欄位的集合，改標題就換檔名，仍提醒檔名與現值不同；
// 走 slug 欄位的集合，改標題不再換檔名，只檢查格式與重複。
const slugTemplate = (name) => configBlock(name).match(/^ {4}slug: '(.+)'$/m)?.[1];
const slugify = (value) =>
  String(value)
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '');

const slugCollections = collections.filter((name) => slugTemplate(name) === '{{fields.slug}}');

for (const name of slugCollections) {
  const seen = new Map();
  for (const file of entriesOf(name)) {
    const value = readData(file).slug;
    if (blank(value)) {
      problem(`${file} 缺 slug`);
      continue;
    }
    if (!/^[a-z0-9-]+$/.test(String(value)))
      problem(`${file} 的 slug「${value}」只能用 a-z、0-9、-`);
    const key = String(value);
    if (seen.has(key)) problem(`slug「${key}」重複：${seen.get(key)} 與 ${file}`);
    else seen.set(key, file);
    const stem = path.basename(file, path.extname(file));
    if (stem !== key) warn(`${file} 的檔名與 slug「${key}」不同，改 slug 時請一起改檔名`);
  }
}

for (const name of collections.filter((entry) => !slugCollections.includes(entry))) {
  const template = slugTemplate(name);
  const field = template?.match(/^\{\{fields\.(\w+)\}\}$/)?.[1];
  if (!field) continue;
  const drifted = [];
  for (const file of entriesOf(name)) {
    const stem = path.basename(file, path.extname(file));
    const expected = slugify(readData(file)[field] ?? '');
    if (expected && stem !== expected) drifted.push(`${stem}（${expected}）`);
  }
  if (drifted.length)
    warn(
      `${name} 有 ${drifted.length} 個檔名與 ${field} 產生的 slug 不同，改字時請一起改檔名：${drifted.join('、')}`,
    );
}

if (warnings.length) {
  console.warn('CMS 檢查的提醒：\n');
  for (const warning of warnings) console.warn(` ! ${warning}`);
  console.warn('');
}

if (problems.length) {
  console.error('CMS 設定檢查未通過：\n');
  for (const message of problems) console.error(` - ${message}`);
  process.exit(1);
}

console.log(`CMS 設定檢查通過（${collections.length} 個集合）`);
