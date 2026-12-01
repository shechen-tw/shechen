/**
 * 地圖連結。
 *
 * 一律用 Google 地圖「分享 → 複製連結」得到的精準網址，直達中心的地點頁，
 * 不再退回街道搜尋（搜尋地址只會落到整條路的中段）。畫面上的地址大字在 `address_lines`。
 */

/** 分享短網址網域（`maps.app.goo.gl` 不能被去掉 `maps.` 再比對）。 */
const SHORT_HOSTS = ['goo.gl', 'maps.app.goo.gl', 'share.google'];

/** 判斷是不是可用的 Google 地圖連結。 */
function isMapUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    if (SHORT_HOSTS.includes(url.hostname)) return true;
    if (!['google.com', 'google.com.tw'].includes(url.hostname.replace(/^(www|maps)\./, '')))
      return false;
    return url.pathname.startsWith('/maps/');
  } catch {
    return false;
  }
}

/**
 * 取全站的地圖連結。
 *
 * @param url 後台「一般設定 → 地點連結」填的精準網址
 * @throws 沒填或不是 Google 地圖網址時丟錯，建置就會停下來，不會產出不準的連結
 */
export function mapLinkFor(settings: { map_url: string }): string {
  const place = settings.map_url.trim();
  if (!place) throw new Error('缺少地圖連結：請在網站設定填上 Google 地圖的分享網址');
  if (!isMapUrl(place)) throw new Error(`地圖連結不是 Google 地圖網址：${place}`);
  return place;
}
