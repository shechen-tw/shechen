/**
 * 日期的顯示格式。
 *
 * 內容的日期一律是 `YYYY-MM-DD`（schema 的 `isoDate`），這裡只負責排成畫面上
 * 要的樣子；改格式改這一份，各頁不必各寫一套。
 */

const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];
const DAY_KEY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** 列表用的短日期，例如 `11/18`。 */
export const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${Number(m)}/${d}`;
};

/** 內文用的長日期，例如 `2026/11/18`。 */
export const longDate = (iso: string) => iso.replaceAll('-', '/');

/** 這一天是星期幾，例如 `三`。用 UTC 解析，避免時區把日期推前推後。 */
export const dayName = (iso: string) => WEEKDAY[new Date(`${iso}T00:00:00Z`).getUTCDay()];

/** 一組星期代碼（`wed`、`thu`）排成「週三、週四」。 */
export const dayLabel = (days: string[]) =>
  days.map((day) => `週${WEEKDAY[DAY_KEY.indexOf(day)]}`).join('、');
