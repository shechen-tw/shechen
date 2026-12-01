import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * 內容集合定義。
 *
 * 每個集合都對應 `public/admin/config.yml` 的同一組欄位；改一邊就要改另一邊，
 * `pnpm check` 會比對兩者（scripts/check-cms.mjs）。
 *
 * 圖片欄位一律是 `{ src, alt }`（可加 `pos` 當 object-position），alt 必填。
 */

/** 一張照片：路徑、替代文字、選用的對焦位置。 */
const photo = z.object({
  src: z.string(),
  alt: z.string().min(1, '照片要有替代文字'),
  pos: z.string().optional(),
});

/** 一列「名稱／小字／值」，對應前台的 rows 版型。 */
const row = z.object({
  name: z.string(),
  note: z.string().optional(),
  value: z.string(),
});

/** 穩定的網址片段：小寫英數與連字號，改了才換檔名。 */
const slug = z.string().regex(/^[a-z0-9-]+$/, '只用小寫英數與連字號');

/** 頁內區塊的標題與導語。 */
const heading = z.object({
  heading: z.string(),
  lead: z.string().optional(),
});

/**
 * `YYYY-MM-DD` 日期。
 *
 * Decap 的 datetime 欄位會寫出未加引號的日期，YAML 會把它解析成 Date，
 * 所以字串與 Date 都要吃，統一轉回 `YYYY-MM-DD`。
 */
const isoDate = z
  .union([z.string(), z.date()])
  .transform((value) =>
    typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10),
  );

// 追加的一般頁面：一個檔案一頁，網址取自 `slug` 欄位，檔名也跟著它。
const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({
    slug,
    title: z.string(),
    description: z.string().optional(),
    /** 第一屏的導語；沒有就用 description。 */
    lead: z.string().optional(),
    /** 第一屏的照片。 */
    image: photo.optional(),
  }),
});

// 固定版型的單頁：home、about、contact、schedule、terms、privacy，
// 以及只有頁頭與頁尾的彙整頁（消息、相簿、護持、書庫、404）。
// 一頁一檔，頁面識別碼即檔名；一個檔案的資料餵一個固定的 .astro 版型，版位不隨內容改變。
const singles = defineCollection({
  loader: glob({ pattern: '*.yml', base: './src/content/singles' }),
  schema: z.discriminatedUnion('kind', [
    // 每一頁共用的頁頭與頁尾文字（單獨的頁面欄位見各 kind）。
    // heading／intro 是頁面大標與說明；head／line／action／href／image 是頁尾邀約段，
    // 留空就沿著網站設定的 CTA，或整段不放。
    z.object({
      kind: z.literal('listing'),
      title: z.string(),
      description: z.string(),
      heading: z.string(),
      intro: z.string(),
      head: z.string().optional(),
      line: z.string().optional(),
      action: z.string().optional(),
      href: z.string().optional(),
      image: photo.optional(),
      /** 護持頁的分段文字。 */
      tiersHeading: z.string().optional(),
      tiersLead: z.string().optional(),
      tiersNote: z.string().optional(),
      useHeading: z.string().optional(),
      useLead: z.string().optional(),
      ledgerHeading: z.string().optional(),
      ledgerLead: z.string().optional(),
      ledgerPhoto: photo.optional(),
      /** 相簿頁的分段文字。 */
      videoHeading: z.string().optional(),
      videoLead: z.string().optional(),
      videoPhoto: photo.optional(),
      albumsHeading: z.string().optional(),
      albumsLead: z.string().optional(),
    }),
    // 首頁：區塊順序固定在版型，文字、照片與連結全部來自這裡。
    z.object({
      kind: z.literal('home'),
      title: z.string(),
      description: z.string(),
      hero: z.object({
        lead: z.string(),
        cta: z.object({ label: z.string(), href: z.string() }),
        photo,
      }),
      visit: heading.extend({ photo }),
      programme: heading.extend({
        link: z.object({ label: z.string(), href: z.string() }),
        photos: z.array(photo).min(2, '共修區要兩張照片'),
      }),
      place: heading.extend({
        link: z.object({ label: z.string(), href: z.string() }),
        photos: z.array(photo).min(3, '空間區要三張照片'),
      }),
      signup: heading.extend({ note: z.string(), photo }),
      close: z.object({
        head: z.string(),
        line: z.string(),
        action: z.string(),
        href: z.string(),
        photo,
      }),
    }),
    z.object({
      kind: z.literal('about'),
      title: z.string(),
      description: z.string(),
      heading: z.string(),
      intro: z.string(),
      head: z.string().optional(),
      line: z.string().optional(),
      action: z.string().optional(),
      href: z.string().optional(),
      image: photo.optional(),
      hero: z.object({ lead: z.string(), cta: z.object({ label: z.string(), href: z.string() }) }),
      history: heading.extend({ paragraphs: z.array(z.string()), photo: photo }),
      people: heading.extend({ rows: z.array(row) }),
      rooms: heading.extend({ photos: z.array(photo) }),
    }),
    z.object({
      kind: z.literal('contact'),
      title: z.string(),
      description: z.string(),
      heading: z.string(),
      intro: z.string(),
      head: z.string().optional(),
      line: z.string().optional(),
      action: z.string().optional(),
      href: z.string().optional(),
      image: photo.optional(),
      visit: heading.extend({ photo: photo, notes: z.array(row) }),
    }),
    // 行程頁：文案在內容裡，日期與場次由 events 集合決定。
    // 分段的界線是「抵台後第幾天」（fromDay／toDay，含頭尾），
    // 換檔期只要改 events 與這裡的日期，不用動版型。
    z.object({
      kind: z.literal('schedule'),
      title: z.string(),
      description: z.string(),
      hero: z.object({
        lead: z.string(),
        cta: z.object({ label: z.string(), href: z.string() }),
        photo,
      }),
      sections: z
        .array(
          heading.extend({
            /** 抵台後第幾天起（0 是抵台當天）。 */
            fromDay: z.number().int().min(0),
            /** 抵台後第幾天止，含當天；不填代表到最後一場。 */
            toDay: z.number().int().min(0).optional(),
            photo: photo.optional(),
          }),
        )
        .min(1, '至少要有一段'),
      notes: heading.extend({ rows: z.array(row) }),
      close: z.object({ head: z.string(), line: z.string(), photo }),
    }),
    z.object({
      kind: z.literal('legal'),
      title: z.string(),
      description: z.string(),
      slug: z.enum(['terms', 'privacy']),
      hero: z.object({ heading: z.string(), lead: z.string() }),
      section: heading.extend({ rows: z.array(row), closing: z.string() }),
    }),
  ]),
});

// 公告：一則一檔，有日期，列表依日期排。
const news = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/news' }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    date: isoDate,
    group: z.string(),
    summary: z.string(),
    cover: photo.optional(),
  }),
});

// 行程：有日期與時刻的單場活動。
const events = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/events' }),
  schema: z.object({
    date: isoDate,
    time: z.string().optional(),
    title: z.string(),
    note: z.string().optional(),
    place: z.string().optional(),
    capacity: z.number().optional(),
    registerUrl: z.string().optional(),
  }),
});

// 每週固定的共修：一項一檔，`days` 是多選的星期。
const programme = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/programme' }),
  schema: z.object({
    slug,
    order: z.number().default(0),
    title: z.string(),
    days: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])),
    label: z.string().optional(),
    time: z.string().optional(),
    price: z.string().optional(),
  }),
});

// 護持方案。
const tiers = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/tiers' }),
  schema: z.object({
    slug,
    order: z.number().default(0),
    title: z.string(),
    price: z.string(),
    facts: z.string(),
    body: z.string(),
    image: photo,
    action: z.string(),
    href: z.string(),
  }),
});

// 護持頁的收支與比例。
const finance = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/finance' }),
  schema: z.object({
    year: z.string(),
    split: z.array(z.object({ label: z.string(), percent: z.string() })),
    ledger: z.array(z.string()),
  }),
});

// 書庫書目。
const books = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/books' }),
  schema: z.object({
    slug,
    order: z.number().default(0),
    title: z.string(),
    author: z.string(),
    translator: z.string(),
    section: z.string(),
    edition: z.string(),
    /** 內容介紹，點開書名才看到。 */
    blurb: z.string(),
  }),
});

// 相簿：一冊一檔，media 是照片與影片的混合清單。
// 每筆依 kind 分流：照片一定有 photo，影片一定有可嵌入的 YouTube 網址。
const albumMedia = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('photo'),
    photo,
  }),
  z.object({
    kind: z.literal('video'),
    videoUrl: z
      .url()
      .refine(
        (url) => /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(url),
        '影片只收 YouTube 網址',
      ),
    videoTitle: z.string().optional(),
    source: z.string().optional(),
  }),
]);

const albums = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/albums' }),
  schema: z.object({
    slug,
    order: z.number().default(0),
    date: isoDate,
    name: z.string(),
    place: z.string(),
    /** 整冊只有影片時才需要；不填就用第一張照片。 */
    cover: photo.optional(),
    media: z.array(albumMedia).min(1, '相簿至少要有一件照片或影片'),
  }),
});

// 全站設定。拆成四份，改選單不必翻整份設定：
// general（站名、地址、地圖、來訪須知）、hours（開放時間）、nav（選單）、social（社群）。
const settings = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/settings' }),
  schema: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('general'),
      site_title: z.string().default('雪謙台灣'),
      site_description: z.string().optional(),
      contact_email: z.string().optional(),
      org_name: z.string().optional(),
      address_lines: z.array(z.string()).default([]),
      /** 精準的地點連結（Google 地圖分享網址），必填；畫面上的地址大字在 address_lines。 */
      map_url: z.string().min(1, '要填上 Google 地圖的分享網址'),
      visit_notes: z.array(row).default([]),
      cta: z.object({ label: z.string(), href: z.string() }).optional(),
    }),
    z.object({
      kind: z.literal('hours'),
      hours: z
        .array(z.object({ days: z.string(), text: z.string(), attr: z.string().optional() }))
        .default([]),
    }),
    z.object({
      kind: z.literal('nav'),
      nav: z.array(z.object({ key: z.string(), label: z.string() })).default([]),
    }),
    z.object({
      kind: z.literal('social'),
      social: z.array(z.object({ label: z.string(), url: z.string() })).default([]),
    }),
  ]),
});

export const collections = {
  pages,
  singles,
  news,
  events,
  programme,
  tiers,
  finance,
  books,
  albums,
  settings,
};
