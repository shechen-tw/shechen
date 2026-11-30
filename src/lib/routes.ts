/**
 * 有自己 .astro 的固定路由。
 * `[slug].astro` 產生的追加頁面要避開這些檔名，否則會與固定頁撞路徑。
 * 新增一個 src/pages/*.astro 時，記得把檔名加進來。
 */
export const RESERVED = new Set([
  'index',
  'about',
  'contact',
  'terms',
  'privacy',
  'news',
  'gallery',
  'support',
  'library',
  'schedule',
  '404',
]);
