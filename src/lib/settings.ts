import { getEntry } from 'astro:content';

/**
 * 全站設定。
 *
 * 讀 `src/content/settings/general.yml`，缺檔或缺欄位時一律補上目前站上的文案，
 * 讓建置不會因為設定檔不完整而失敗。值只放「每個頁面都會用到的東西」。
 *
 * 清單型欄位（`address_lines`、`hours`、`visit_notes`、`nav`、`social`）一律看長度：
 * 空清單＝沒填＝用預設。要「關掉」某一段，把該欄位整行刪掉、由樣板判斷。
 */

export interface Row {
  name: string;
  note?: string;
  value: string;
}

export interface Settings {
  site_title: string;
  site_description: string;
  contact_email: string;
  org_name: string;
  address_lines: string[];
  /** Google 地圖的精準地點連結，必填。 */
  map_url: string;
  hours: { days: string; text: string; attr?: string }[];
  visit_notes: Row[];
  cta: { label: string; href: string };
  nav: { key: string; label: string }[];
  social: { label: string; url: string }[];
}

const DEFAULTS: Settings = {
  site_title: '雪謙台灣',
  site_description:
    '雪謙傳承在高雄的中心，位於三民區建國三路。法會、共修與佛學課程，由雪謙冉江仁波切指導的堪布講授。',
  contact_email: 'shechen.ks@msa.hinet.net',
  org_name: '台灣雪謙貝瑪卻林佛學會',
  address_lines: ['建國三路6號9樓', '三民區，高雄'],
  map_url: 'https://maps.app.goo.gl/hNKbZ9b2N48LnPx16',
  hours: [
    { days: '週三至週五', text: '10:00 至 17:00', attr: 'wed-fri' },
    { days: '週六、週日', text: '09:00 至 17:00', attr: 'sat,sun' },
    { days: '週一、週二', text: '休館', attr: 'mon,tue' },
  ],
  visit_notes: [
    { name: '交通', value: '捷運高雄車站步行 5 分鐘；電梯上九樓。' },
    { name: '電話', value: '07 285 0040' },
    { name: '參訪', value: '免費入場。團體導覽請先來信約定時間。' },
  ],
  cta: { label: '報名共修', href: '/contact/' },
  nav: [
    { key: 'about', label: '關於' },
    { key: 'schedule', label: '行程' },
    { key: 'news', label: '消息' },
    { key: 'gallery', label: '相簿' },
    { key: 'support', label: '護持' },
    { key: 'library', label: '書庫' },
    { key: 'contact', label: '聯絡' },
  ],
  social: [
    { label: 'Facebook', url: 'https://www.facebook.com/shechen.taiwan' },
    { label: 'LINE', url: 'https://line.me/R/ti/p/@673ryhlz' },
  ],
};

let cached: Promise<Settings> | null = null;

/** 取一份設定檔的資料；缺檔回空物件。 */
async function readSettings(id: string): Promise<Record<string, unknown>> {
  const entry = await getEntry('settings', id);
  return (entry?.data ?? {}) as Record<string, unknown>;
}

/** 取全站設定；任何缺漏都以預設值補齊。設定分散在 general／hours／nav／social 四檔。 */
export function getSettings(): Promise<Settings> {
  cached ??= (async () => {
    const [general, hours, nav, social] = await Promise.all([
      readSettings('general'),
      readSettings('hours'),
      readSettings('nav'),
      readSettings('social'),
    ]);
    const data = general as Partial<Settings>;
    return {
      ...DEFAULTS,
      ...data,
      map_url: data.map_url ?? DEFAULTS.map_url,
      address_lines: data.address_lines?.length ? data.address_lines : DEFAULTS.address_lines,
      hours: (hours.hours as Settings['hours'])?.length
        ? (hours.hours as Settings['hours'])
        : DEFAULTS.hours,
      visit_notes: data.visit_notes?.length ? data.visit_notes : DEFAULTS.visit_notes,
      cta: data.cta ?? DEFAULTS.cta,
      nav: (nav.nav as Settings['nav'])?.length ? (nav.nav as Settings['nav']) : DEFAULTS.nav,
      social: (social.social as Settings['social'])?.length
        ? (social.social as Settings['social'])
        : DEFAULTS.social,
    };
  })();
  return cached;
}
