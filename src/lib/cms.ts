import type { CollectionEntry } from 'astro:content';

/**
 * 內容集合的共用小工具。
 *
 * 草稿只在開發時出現：`pnpm dev` 看得到，`pnpm build` 的產物不含草稿。
 * 判斷用 `import.meta.env.DEV`，而不是環境變數，避免部署時忘了設。
 */
const isDev = import.meta.env.DEV;

type Drafted = { data: { draft?: boolean } };

/** 這一筆現在算不算已發布：開發時一律算，建置時只認 `draft !== true`。 */
export function isPublished(entry: Drafted): boolean {
  return isDev || entry.data.draft !== true;
}

/** 過濾草稿：開發時全留，建置時只留 `draft: false`。 */
export function published<T extends Drafted>(entries: T[]): T[] {
  return entries.filter(isPublished);
}

/**
 * 固定版面的頁面（singles、asides）沒有清單可篩，草稿時頁面照樣存在，
 * 只能在建置時用警告把「設了草稿卻還是出貨」講出來。開發時不吵。
 */
export function warnIfDraft(entry: Drafted & { id: string }, where: string): void {
  if (isPublished(entry)) return;
  console.warn(`[draft] ${entry.id} 還是草稿，${where} 仍會照這一份內容建置。`);
}

/** 依 ISO 日期由新到舊排序（不動原陣列）。 */
export function byDateDesc<T extends { data: { date: string } }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => b.data.date.localeCompare(a.data.date));
}

/** 依 `order` 由小到大排序；沒有 `order` 的排到最後，同值保持原順序。 */
export function byOrder<T extends { data: { order?: number } }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => (a.data.order ?? 1e9) - (b.data.order ?? 1e9));
}

/** 取單一 entry 的 slug（`id` 去掉副檔名）。 */
export function slugOf(entry: CollectionEntry<'pages'>): string {
  return entry.id.replace(/\.md$/, '');
}

/** 只留今天（含）以後的項目，供行程使用；`graceDays` 讓剛結束的活動再留幾天。 */
export function upcoming<T extends { data: { date: string } }>(
  entries: T[],
  graceDays = 0,
  now = new Date(),
): T[] {
  const floor = new Date(now);
  floor.setDate(floor.getDate() - graceDays);
  const floorIso = floor.toISOString().slice(0, 10);
  return entries.filter((entry) => entry.data.date >= floorIso);
}
