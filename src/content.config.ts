import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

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

// 追加的一般頁面：一個檔案一頁，網址即檔名。
const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    draft: z.boolean().default(true),
    /** 第一屏的導語；沒有就用 description。 */
    lead: z.string().optional(),
    /** 第一屏的照片。 */
    image: photo.optional(),
  }),
});

// 固定版型的單頁：home、about、contact、schedule、terms、privacy。
// 一個檔案的資料餵一個固定的 .astro 版型，版位不隨內容改變。
const singles = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/singles' }),
  schema: z.discriminatedUnion('kind', [
    // 首頁：區塊順序固定在版型，文字、照片與連結全部來自這裡。
    z.object({
      kind: z.literal('home'),
      title: z.string(),
      description: z.string(),
      draft: z.boolean().default(true),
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
      draft: z.boolean().default(true),
      hero: z.object({ lead: z.string(), cta: z.object({ label: z.string(), href: z.string() }) }),
      history: heading.extend({ paragraphs: z.array(z.string()), photo: photo }),
      people: heading.extend({ rows: z.array(row) }),
      rooms: heading.extend({ photos: z.array(photo) }),
    }),
    z.object({
      kind: z.literal('contact'),
      draft: z.boolean().default(true),
      visit: heading.extend({ photo: photo, notes: z.array(row) }),
    }),
    // 行程頁：文案在內容裡，日期與場次由 events 集合決定。
    // 分段的界線是「抵台後第幾天」（fromDay／toDay，含頭尾），
    // 換檔期只要改 events 與這裡的日期，不用動版型。
    z.object({
      kind: z.literal('schedule'),
      title: z.string(),
      description: z.string(),
      draft: z.boolean().default(true),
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
      draft: z.boolean().default(true),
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
    draft: z.boolean().default(true),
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
    draft: z.boolean().default(true),
  }),
});

// 每週固定的共修：一項一檔，`days` 是多選的星期。
const programme = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/programme' }),
  schema: z.object({
    order: z.number().default(0),
    title: z.string(),
    days: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])),
    label: z.string().optional(),
    time: z.string().optional(),
    price: z.string().optional(),
    draft: z.boolean().default(true),
  }),
});

// 護持方案。
const tiers = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/tiers' }),
  schema: z.object({
    order: z.number().default(0),
    title: z.string(),
    price: z.string(),
    facts: z.string(),
    body: z.string(),
    image: photo,
    action: z.string(),
    href: z.string(),
    draft: z.boolean().default(true),
  }),
});

// 護持頁的收支與比例。
const finance = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/finance' }),
  schema: z.object({
    year: z.string(),
    split: z.array(z.object({ label: z.string(), percent: z.string() })),
    ledger: z.array(z.string()),
    draft: z.boolean().default(true),
  }),
});

// 書庫書目。
const books = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/books' }),
  schema: z.object({
    order: z.number().default(0),
    title: z.string(),
    author: z.string(),
    translator: z.string(),
    section: z.string(),
    edition: z.string(),
    /** 內容介紹，點開書名才看到。 */
    blurb: z.string(),
    draft: z.boolean().default(true),
  }),
});

// 相簿：一冊一檔，media 是照片與影片的混合清單。
const albums = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/albums' }),
  schema: z.object({
    order: z.number().default(0),
    date: isoDate,
    name: z.string(),
    place: z.string(),
    cover: photo.optional(),
    media: z.array(
      z.object({
        kind: z.enum(['photo', 'video']),
        photo: photo.optional(),
        videoUrl: z.string().url().optional(),
        videoTitle: z.string().optional(),
        source: z.string().optional(),
      }),
    ),
    draft: z.boolean().default(true),
  }),
});

// 各頁的顯示文字與頁尾收束段。一頁一檔，檔名即頁面識別碼。
// title 是瀏覽器分頁與社群分享用的標題，description 是 meta description；
// heading／intro 是頁面開頭的大標與說明；head／line 是頁尾那一段。
// action／href 留空就沿著網站設定的 CTA，不作自己的按鈕文案。
const asides = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/asides' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    heading: z.string(),
    intro: z.string(),
    head: z.string(),
    line: z.string(),
    action: z.string().optional(),
    href: z.string().optional(),
    image: photo,
    /** 護持頁的分段文字；其他頁不填。 */
    tiersHeading: z.string().optional(),
    tiersLead: z.string().optional(),
    tiersNote: z.string().optional(),
    useHeading: z.string().optional(),
    useLead: z.string().optional(),
    ledgerHeading: z.string().optional(),
    ledgerLead: z.string().optional(),
    ledgerPhoto: photo.optional(),
    /** 相簿頁的分段文字；其他頁不填。 */
    videoHeading: z.string().optional(),
    videoLead: z.string().optional(),
    videoPhoto: photo.optional(),
    albumsHeading: z.string().optional(),
    albumsLead: z.string().optional(),
    draft: z.boolean().default(true),
  }),
});

// 全站設定。
const settings = defineCollection({
  loader: glob({ pattern: '**/*.yml', base: './src/content/settings' }),
  schema: z.object({
    site_title: z.string().default('雪謙台灣'),
    site_description: z.string().optional(),
    contact_email: z.string().optional(),
    org_name: z.string().optional(),
    address_lines: z.array(z.string()).default([]),
    /** 精準的地點連結（Google 地圖分享網址），必填；畫面上的地址大字在 address_lines。 */
    map_url: z.string().min(1, '要填上 Google 地圖的分享網址'),
    hours: z
      .array(z.object({ days: z.string(), text: z.string(), attr: z.string().optional() }))
      .default([]),
    visit_notes: z.array(row).default([]),
    cta: z.object({ label: z.string(), href: z.string() }).optional(),
    nav: z.array(z.object({ key: z.string(), label: z.string() })).default([]),
    social: z.array(z.object({ label: z.string(), url: z.string() })).default([]),
  }),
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
  asides,
  settings,
};
