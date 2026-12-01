import { getEntry } from 'astro:content';
import type { CollectionEntry } from 'astro:content';
import { getSettings } from './settings';

/**
 * 取一頁的顯示文字與頁尾收束段。
 *
 * 內容在 `src/content/singles/<頁面識別碼>.yml`，與頁面本身的內容放在同一檔。
 * 檔名同時是頁面識別碼，`title`／`description` 餵給 `<title>` 與 meta description，
 * `heading`／`intro` 是頁面開頭，`head`／`line`／`image` 是頁尾那一段。
 *
 * `action`／`href` 留空時沿著 `settings.cta`，改全站 CTA 不必逐頁改。
 *
 * 只有把文案寫在頁頭與頁尾的 kind 能走這裡：`listing`、`about`、`contact`。
 * `home`、`schedule`、`legal` 的文案在別的欄位底下，型別會直接擋下來。
 */
export type Aside = {
  title: string;
  description: string;
  heading: string;
  intro: string;
  head: string;
  line: string;
  action: string;
  href: string;
  image?: { src: string; alt: string; pos?: string };
  /** 護持頁的分段文字；其他頁為 undefined。 */
  tiersHeading?: string;
  tiersLead?: string;
  tiersNote?: string;
  useHeading?: string;
  useLead?: string;
  ledgerHeading?: string;
  ledgerLead?: string;
  ledgerPhoto?: { src: string; alt: string; pos?: string };
  /** 相簿頁的分段文字；其他頁為 undefined。 */
  videoHeading?: string;
  videoLead?: string;
  videoPhoto?: { src: string; alt: string; pos?: string };
  albumsHeading?: string;
  albumsLead?: string;
};

/** 欄位形狀符合 `Aside` 的 kind；其餘 kind 的資料在別的欄位底下。 */
type AsideKind = 'listing' | 'about' | 'contact';
type AsideData = Extract<CollectionEntry<'singles'>['data'], { kind: AsideKind }>;

/** 檔案不小心漏掉時的後備，至少讓頁面建得出來。 */
const FALLBACK: AsideData = {
  kind: 'listing',
  title: '雪謙台灣',
  description: '雪謙傳承在高雄的修學中心。',
  heading: '雪謙台灣',
  intro: '',
  head: '和我們聯絡',
  line: '共修報名、導覽預約與其他問題，寫信給我們。',
  image: { src: '/uploads/assembly-hall.jpg', alt: '僧眾坐在佛堂裡誦經' },
};

/**
 * 讀一頁的資料。缺檔或 kind 不符都回 undefined，由呼叫端決定要後備還是拋錯。
 * `getEntry` 只收執行期字串，這裡是唯一需要把整個 union 收窄的地方。
 */
async function loadAside(id: string): Promise<AsideData | undefined> {
  const entry = await getEntry('singles', id);
  if (!entry) return undefined;
  const { data } = entry;
  if (data.kind === 'home' || data.kind === 'schedule' || data.kind === 'legal') return undefined;
  return data;
}

/** 把資料補成 `Aside`：空的 CTA 沿著全站設定，缺的頁尾文字給空字串。 */
async function shape(base: AsideData): Promise<Aside> {
  const settings = await getSettings();
  const cta = settings.cta ?? { label: '聯絡我們', href: '/contact/' };
  // 分段文字只有彙整頁（listing）才有，其他 kind 一律 undefined。
  const extras: Partial<Extract<AsideData, { kind: 'listing' }>> =
    base.kind === 'listing' ? base : {};

  return {
    title: base.title,
    description: base.description,
    heading: base.heading,
    intro: base.intro,
    head: base.head ?? '',
    line: base.line ?? '',
    action: base.action ?? cta.label,
    href: base.href ?? cta.href,
    image: base.image,
    tiersHeading: extras.tiersHeading,
    tiersLead: extras.tiersLead,
    tiersNote: extras.tiersNote,
    useHeading: extras.useHeading,
    useLead: extras.useLead,
    ledgerHeading: extras.ledgerHeading,
    ledgerLead: extras.ledgerLead,
    ledgerPhoto: extras.ledgerPhoto,
    videoHeading: extras.videoHeading,
    videoLead: extras.videoLead,
    videoPhoto: extras.videoPhoto,
    albumsHeading: extras.albumsHeading,
    albumsLead: extras.albumsLead,
  };
}

/** 只要頁頭與頁尾文字；缺檔時用後備，頁面不會因此掛掉。 */
export async function getAside(id: string): Promise<Aside> {
  return shape((await loadAside(id)) ?? FALLBACK);
}

/**
 * 連同頁面自己的欄位一起取，缺檔就拋錯，因為呼叫端要用那些欄位排版。
 *
 * 參數限於 kind 與檔名相同的頁面，型別才知道回傳的是哪一支：
 * `const { close, data } = await getAsideWithData('about')`。
 */
export async function getAsideWithData<K extends AsideKind>(
  id: K,
): Promise<{ close: Aside; data: Extract<AsideData, { kind: K }> }> {
  const data = await loadAside(id);
  if (!data) throw new Error(`缺少 src/content/singles/${id}.yml，或它的 kind 不是「${id}」`);
  return { close: await shape(data), data: data as Extract<AsideData, { kind: K }> };
}
