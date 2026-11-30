import { getCollection } from 'astro:content';
import { byOrder, published } from './cms';
import { imageProps } from './img';

/**
 * 相簿的共用整理。
 *
 * 一冊一個活動，`src/content/albums/*.yml`。索引頁只放封面與少量預告照，
 * 整冊在 `/gallery/<slug>/`。slug 就是檔名。
 */

/** 索引卡上除了封面之外，再露幾張當預告。 */
const PREVIEW = 4;

export type AlbumMedia = Awaited<
  ReturnType<typeof getCollection<'albums'>>
>[number]['data']['media'];

/**
 * 影片存的是原網址（公開、可另開），播放用嵌入頁。只有認得出 YouTube 的
 * 幾種網址才換成 embed，認不出就退回連外。
 */
export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
    if (/(^|\.)youtube(-nocookie)?\.com$/.test(u.hostname)) {
      if (u.pathname === '/watch') return u.searchParams.get('v');
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {
    return null;
  }
  return null;
}

const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${Number(m)}/${d}`;
};

const longDate = (iso: string) => iso.replaceAll('-', '/');

/** 依 `order` 排出全部已發佈的相簿，含索引卡要用的封面與預告。 */
export async function loadAlbums() {
  return byOrder(published(await getCollection('albums'))).map((entry) => {
    const photos = entry.data.media.filter((m) => m.kind === 'photo' && m.photo);
    const coverPhoto = entry.data.cover ?? photos[0]?.photo;
    return {
      slug: entry.id.replace(/\.yml$/, ''),
      name: entry.data.name,
      place: entry.data.place,
      date: entry.data.date,
      label: `${shortDate(entry.data.date)}　${entry.data.place}`,
      longLabel: `${longDate(entry.data.date)}　${entry.data.place}`,
      cover: coverPhoto
        ? imageProps(coverPhoto.src, coverPhoto.alt || entry.data.name, {
            sizes: '(max-width: 1023px) 50vw, 25vw',
          })
        : null,
      // 預告照從第二張開始，免得跟封面重複
      preview: photos.slice(1, 1 + PREVIEW).map((m) =>
        imageProps(m.photo!.src, m.photo!.alt, {
          sizes: '(max-width: 1023px) 25vw, 12vw',
        }),
      ),
      media: entry.data.media,
      count: entry.data.media.length,
      videoCount: entry.data.media.filter((m) => m.kind === 'video').length,
    };
  });
}
