/**
 * 內容集合的共用小工具。
 *
 * 沒有草稿狀態：存檔就是公開，所以集合不必過濾，拿到的就是全部。
 */

/** 依 ISO 日期由新到舊排序（不動原陣列）。 */
export function byDateDesc<T extends { data: { date: string } }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => b.data.date.localeCompare(a.data.date));
}

/** 依 `order` 由小到大排序；沒有 `order` 的排到最後，同值保持原順序。 */
export function byOrder<T extends { data: { order?: number } }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => (a.data.order ?? 1e9) - (b.data.order ?? 1e9));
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
