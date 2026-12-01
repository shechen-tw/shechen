import fs from 'node:fs';
import path from 'node:path';

/**
 * 圖片路徑解析。
 *
 * 內容只存原檔路徑（`/uploads/...`）。這裡負責把它換成建置時產生的變體：
 * `srcset`、尺寸、手機裁切的 narrow 版本。變體與索引由 `pnpm media`（prebuild）
 * 產生，索引寫在 `public/uploads/.media.json`，key 是相對 public 的路徑。
 */

const SIDECAR = 'public/uploads/.media.json';

interface MediaEntry {
  width: number;
  height: number;
  full: string;
  widths: { w: number; name: string }[];
  phone?: string;
}

const keyOf = (src: string) => src.replace(/^\//, '');

let sidecar: Record<string, MediaEntry> = {};
try {
  sidecar = JSON.parse(fs.readFileSync(SIDECAR, 'utf8')) as Record<string, MediaEntry>;
} catch {
  /* 還沒跑過 pnpm media：退回原檔 */
}

/**
 * 變體檔名 → 原檔。後台媒體庫也列得出變體，編輯者挑到
 * `x-<hash>-500.webp` 時要能對回 `x.jpg` 的索引，否則尺寸會是猜的。
 */
const owners = new Map<string, string>();
for (const [key, entry] of Object.entries(sidecar)) {
  const dir = path.dirname(key);
  const names = [entry.full, entry.phone, ...entry.widths.map((w) => w.name)];
  for (const name of names) if (name) owners.set(path.join(dir, name), key);
}

export interface ImageOptions {
  sizes?: string;
  phoneSizes?: string;
  /** 只輸出這些寬度；預設全用 */
  widths?: number[];
  pos?: string;
  loading?: 'lazy' | 'eager';
  priority?: boolean;
  /** 站外網址才用得到：宣告原始尺寸，留空用 1600×1067 */
  width?: number;
  height?: number;
}

export interface ImageAttrs {
  src: string;
  srcset?: string;
  sizes?: string;
  width: number;
  height: number;
  alt: string;
  style?: string;
  loading: 'lazy' | 'eager';
  decoding: 'async';
  fetchpriority?: 'high';
  /** 手機窄幅的 `<source>`：`<picture>` 裡放在 img 前 */
  phone?: { srcset: string; sizes: string };
}

const urlOf = (key: string, name: string) => `/${path.join(path.dirname(key), name)}`;

/** 站外網址（例如粉專的 scontent…fbcdn.net）不進 media 流程，原樣輸出。 */
const isRemote = (src: string) => /^https?:\/\//.test(src);

/**
 * 產生一組 `<img>` 屬性。
 *
 * 站內路徑（`/uploads/…`）會換成建置時產生的變體；站外網址則直接輸出，
 * 只帶上尺寸與 lazy 載入，沒有 `srcset`。
 *
 * @throws 站內原檔不存在時丟錯，建置就會停下來，不會產出 404 的圖。
 */
export function imageProps(src: string, alt: string, opts: ImageOptions = {}): ImageAttrs {
  if (isRemote(src)) {
    return {
      src,
      width: opts.width ?? 1600,
      height: opts.height ?? 1067,
      alt,
      loading: opts.priority ? 'eager' : (opts.loading ?? 'lazy'),
      decoding: 'async',
      ...(opts.pos ? { style: `object-position: ${opts.pos}` } : {}),
      ...(opts.priority ? { fetchpriority: 'high' as const } : {}),
    };
  }

  const picked = keyOf(src);
  if (!fs.existsSync(path.join('public', picked))) {
    throw new Error(`找不到圖片：${src}`);
  }

  // 後台挑到變體時，改用原檔的索引與名稱，srcset 與尺寸才一致
  const key = sidecar[picked] ? picked : (owners.get(picked) ?? picked);
  const entry = sidecar[key];

  if (!entry) {
    // 還沒索引（多半是剛上傳、還沒跑 pnpm media）：至少給原檔與合理的尺寸
    return {
      src,
      width: 1200,
      height: 800,
      alt,
      loading: opts.priority ? 'eager' : (opts.loading ?? 'lazy'),
      decoding: 'async',
      ...(opts.pos ? { style: `object-position: ${opts.pos}` } : {}),
      ...(opts.priority ? { fetchpriority: 'high' as const } : {}),
    };
  }

  let candidates = entry.widths.map((x) => ({ url: urlOf(key, x.name), w: x.w }));
  if (opts.widths) candidates = candidates.filter((c) => opts.widths!.includes(c.w));

  const attrs: ImageAttrs = {
    src: urlOf(key, entry.full),
    width: entry.width,
    height: entry.height,
    alt,
    loading: opts.priority ? 'eager' : (opts.loading ?? 'lazy'),
    decoding: 'async',
  };

  if (candidates.length) {
    attrs.srcset = [
      ...candidates.map((c) => `${c.url} ${c.w}w`),
      `${urlOf(key, entry.full)} ${entry.width}w`,
    ].join(', ');
    attrs.sizes = opts.sizes ?? '100vw';
  }
  if (opts.priority) attrs.fetchpriority = 'high';
  if (opts.pos) attrs.style = `object-position: ${opts.pos}`;
  if (entry.phone)
    attrs.phone = { srcset: urlOf(key, entry.phone), sizes: opts.phoneSizes ?? '100vw' };

  return attrs;
}
