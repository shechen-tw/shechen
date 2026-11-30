import { getEntry } from 'astro:content';
import type { CollectionEntry } from 'astro:content';
import { getSettings } from './settings';
import { isPublished } from './cms';

/** 識別碼對應的頁面網址，只給警告訊息用。 */
const where = (key: string): string => (key === 'notfound' ? '/404' : `/${key}/`);

/**
 * 取一頁的顯示文字與頁尾收束段。
 *
 * 內容在 `src/content/asides/<頁面識別碼>.yml`（後台「頁面文字」）。檔名同時是
 * 頁面識別碼，`title`／`description` 餵給 `<title>` 與 meta description，
 * `heading`／`intro` 是頁面開頭，`head`／`line`／`image` 是頁尾那一段。
 *
 * `action`／`href` 留空時沿著 `settings.cta`，改全站 CTA 不必逐頁改。
 *
 * 標成草稿時建置仍會產生這一頁，但文字退回 `FALLBACK`：頁面不會消失，
 * 只是還不套用新寫的字。開發模式照樣看得到草稿內容。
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
  image: { src: string; alt: string; pos?: string };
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

/** 檔案不小心漏掉時的後備，至少讓頁面建得出來。 */
type AsideData = Omit<Aside, 'action' | 'href'> & { action?: string; href?: string };

const FALLBACK: AsideData = {
  title: '雪謙台灣',
  description: '雪謙傳承在高雄的修學中心。',
  heading: '雪謙台灣',
  intro: '',
  head: '和我們聯絡',
  line: '共修報名、導覽預約與其他問題，寫信給我們。',
  image: { src: '/uploads/assembly-hall.jpg', alt: '僧眾坐在佛堂裡誦經' },
};

export async function getAside(key: string): Promise<Aside> {
  const settings = await getSettings();
  const cta = settings.cta ?? { label: '聯絡我們', href: '/contact/' };

  const entry = await getEntry('asides', key);
  const aside = entry as CollectionEntry<'asides'> | undefined;
  if (aside && !isPublished(aside)) {
    console.warn(`[draft] ${aside.id} 還是草稿，${where(key)} 先用後備文字。`);
  }
  const base: AsideData = aside && isPublished(aside) ? aside.data : FALLBACK;

  return {
    title: base.title,
    description: base.description,
    heading: base.heading,
    intro: base.intro,
    head: base.head,
    line: base.line,
    action: base.action ?? cta.label,
    href: base.href ?? cta.href,
    image: base.image,
    tiersHeading: base.tiersHeading,
    tiersLead: base.tiersLead,
    tiersNote: base.tiersNote,
    useHeading: base.useHeading,
    useLead: base.useLead,
    ledgerHeading: base.ledgerHeading,
    ledgerLead: base.ledgerLead,
    ledgerPhoto: base.ledgerPhoto,
    videoHeading: base.videoHeading,
    videoLead: base.videoLead,
    videoPhoto: base.videoPhoto,
    albumsHeading: base.albumsHeading,
    albumsLead: base.albumsLead,
  };
}
