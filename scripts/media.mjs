#!/usr/bin/env node
/**
 * 圖片管線：掃 `public/uploads` 的原檔，產生網頁用的變體；同時索引舊的
 * `public/assets/photo`（只索引，不重做檔案）。
 *
 *   pnpm media          # 產生／更新 uploads 的變體，重建索引
 *   pnpm media --prune  # 另外列出沒有內容引用的原檔
 *
 * 規則：
 * - 原檔保留原檔名；變體一律 `{stem}-{hash}-{寬度}.webp`，hash 取內容前 8 碼做快取破壞。
 * - 長邊超過 1600px 的原檔會被就地縮小（只縮不放）。
 * - 索引寫在 `public/uploads/.media.json`，key 是相對 public 的路徑。
 * - 變體與索引不進版控。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DIR = 'public/uploads';
const LEGACY_DIR = 'public/assets/photo';
const SIDECAR = path.join(DIR, '.media.json');
const WIDTHS = [500, 960];
const PHONE_WIDTH = 640;
const MAX_EDGE = 1600;

const VARIANT_RE = /-(?:\d+|phone|full)\.webp$/;
const IMAGE_RE = /\.(jpe?g|png|webp|avif)$/i;

const prune = process.argv.includes('--prune');

/** 被內容引用的原檔名。 */
function referencedNames() {
  const names = new Set();
  const walk = (dir) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, item.name);
      if (item.isDirectory()) walk(p);
      else if (/\.(md|ya?ml|astro|ts)$/.test(item.name)) {
        for (const m of fs.readFileSync(p, 'utf8').matchAll(/\/uploads\/([^\s"'`)]+)/g)) {
          names.add(decodeURIComponent(m[1]));
        }
      }
    }
  };
  walk('src');
  return names;
}

const hashOf = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);
const stemOf = (file) => file.replace(/\.[a-z0-9]+$/i, '');

/** 產生 uploads 的變體，回傳索引項目。 */
async function processUpload(file) {
  const full = path.join(DIR, file);
  let buf = fs.readFileSync(full);
  const stat = fs.statSync(full);
  if (stat.size > 8 * 1024 * 1024) {
    console.warn(`! ${file} 超過 8 MB（${(stat.size / 1048576).toFixed(1)} MB）`);
  }

  // 長邊超過上限就地縮小，之後都以縮小後的內容為準
  const probe = await sharp(buf, { failOn: 'none' }).metadata();
  if (Math.max(probe.width ?? 0, probe.height ?? 0) > MAX_EDGE) {
    buf = await sharp(buf)
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .toBuffer();
    fs.writeFileSync(full, buf);
  }

  const { width: w = 0, height: h = 0 } = await sharp(buf).metadata();
  const base = `${stemOf(file)}-${hashOf(buf)}`;
  const out = (name, width) =>
    sharp(buf)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toFile(path.join(DIR, name));

  const fullName = `${base}-full.webp`;
  await out(fullName, Math.min(w, MAX_EDGE));

  const widths = [];
  for (const target of WIDTHS) {
    if (target >= w) continue;
    const name = `${base}-${target}.webp`;
    await out(name, target);
    widths.push({ w: target, name });
  }

  let phone;
  if (w > PHONE_WIDTH) {
    phone = `${base}-phone.webp`;
    await out(phone, PHONE_WIDTH);
  }

  console.log(`✓ uploads/${file} → ${widths.length + 1 + (phone ? 1 : 0)} 個變體`);
  return { width: w, height: h, full: fullName, widths, phone };
}

/** 只索引舊素材：沿用已存在的 -500／-960／-phone，不重做。 */
async function indexLegacy(file, siblings) {
  const base = stemOf(file).replace(/-(?:\d+|phone)$/, '');
  const numbered = siblings
    .filter(
      (f) =>
        /^-\d+\.(webp|jpe?g|png)$/i.test(f.slice(base.length)) && stemOf(f).startsWith(`${base}-`),
    )
    .map((f) => ({ w: Number(stemOf(f).match(/-(\d+)$/)[1]), name: f }))
    .sort((a, b) => a.w - b.w);

  const own = siblings.find((f) => stemOf(f) === base) ?? null;
  const fullFile = own ?? numbered.at(-1)?.name ?? null;
  if (!fullFile) return null;

  const { width: w = 0, height: h = 0 } = await sharp(path.join(LEGACY_DIR, fullFile)).metadata();
  const phoneFile = `${base}-phone.webp`;
  return {
    width: w,
    height: h,
    full: fullFile,
    widths: numbered.filter((n) => n.name !== fullFile),
    phone: siblings.includes(phoneFile) ? phoneFile : undefined,
  };
}

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  const meta = {};

  const uploads = fs
    .readdirSync(DIR)
    .filter((f) => !f.startsWith('.') && IMAGE_RE.test(f) && !VARIANT_RE.test(f));
  for (const file of uploads) meta[`uploads/${file}`] = await processUpload(file);

  if (fs.existsSync(LEGACY_DIR)) {
    const legacyFiles = fs.readdirSync(LEGACY_DIR).filter((f) => IMAGE_RE.test(f));
    const seen = new Set();
    for (const file of legacyFiles) {
      const base = stemOf(file).replace(/-(?:\d+|phone)$/, '');
      if (seen.has(base)) continue;
      seen.add(base);
      const entry = await indexLegacy(file, legacyFiles);
      if (!entry) continue;
      // 同一組的每個檔名都指向同一筆，內容引用哪一個都解析得到
      for (const sibling of legacyFiles) {
        if (stemOf(sibling).replace(/-(?:\d+|phone)$/, '') === base)
          meta[`assets/photo/${sibling}`] = entry;
      }
    }
    console.log(`· 索引 assets/photo ${seen.size} 組`);
  }

  fs.writeFileSync(SIDECAR, JSON.stringify(meta, null, 2) + '\n');

  // 任何不屬於這一輪 uploads 的變體都過期了（改名、換內容、原檔刪除）
  const kept = new Set(
    Object.entries(meta)
      .filter(([k]) => k.startsWith('uploads/'))
      .flatMap(([, m]) => [m.full, m.phone, ...m.widths.map((x) => x.name)])
      .filter(Boolean),
  );
  let removed = 0;
  for (const file of fs.readdirSync(DIR)) {
    if (!VARIANT_RE.test(file) || kept.has(file)) continue;
    fs.rmSync(path.join(DIR, file));
    removed++;
  }
  if (removed) console.log(`- 清掉 ${removed} 個過期變體`);

  if (prune) {
    const refs = referencedNames();
    const orphans = uploads.filter((f) => !refs.has(f));
    if (orphans.length) {
      console.log('\n沒有內容引用的原檔（變體已清）：');
      for (const f of orphans) console.log(`  ${f}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
