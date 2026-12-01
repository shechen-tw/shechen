/**
 * This site's own behaviour on top of /assets/system.js, kept out of the kit copy so the kit stays
 * byte-identical: the venue's today is read in its time zone and the page's own labels are Chinese.
 *
 * - a [data-tz] block marks every [data-days] row that covers the venue's today with .is-today (a
 *   weekly programme list, a <dl class="hours">), and every [data-date] row dated today;
 * - <html data-today>, data-today-date, data-open and data-closed carry the same for the page's CSS;
 * - a [data-open-now] line reads "現在開放，至 17:00" / "現在休館，週三 10:00 開" from the hours, and
 *   keeps its own text when they cannot be read (no data-tz, a row without times).
 * The days are the client's words: 週三至週五 reads like "Wed to Fri".
 */
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const CN_DAY = { 日: 'sun', 天: 'sun', 一: 'mon', 二: 'tue', 三: 'wed', 四: 'thu', 五: 'fri', 六: 'sat' };
const DAY_NAMES = { sun: '週日', mon: '週一', tue: '週二', wed: '週三', thu: '週四', fri: '週五', sat: '週六' };
const RANGE = /^\s*(?:-|–|—|~|～|至|到|to|till|until|through)\s*$/;

const cnDays = (s) => s.replace(/(?:週|周|星期|禮拜)\s*([日天一二三四五六])/g, (_, c) => ` ${CN_DAY[c]} `);

function daySet(text) {
  const t = cnDays(String(text || '').toLowerCase()).replace(/\bweekdays\b/g, 'mon to fri').replace(/\bweekends?\b/g, 'sat and sun');
  if (/\b(daily|every day|all week|mon(day)?\s*(?:-|–|to)\s*sun(day)?)\b/.test(t)) return new Set(DAYS);
  const hits = [...t.matchAll(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?/g)];
  if (!hits.length) return null;
  const set = new Set();
  for (let i = 0; i < hits.length; i++) {
    const a = DAYS.indexOf(hits[i][1]);
    const next = hits[i + 1];
    const between = next ? t.slice(hits[i].index + hits[i][0].length, next.index) : '';
    if (next && RANGE.test(between)) {
      const b = DAYS.indexOf(next[1]);
      for (let d = a; ; d = (d + 1) % 7) { set.add(DAYS[d]); if (d === b) break; }
      i++;
    } else set.add(DAYS[a]);
  }
  return set;
}

const daysOf = (el) => daySet(el.dataset.days?.replace(/,/g, ' and ') ?? el.textContent);

function today() {
  const html = document.documentElement;
  document.querySelectorAll('[data-tz]').forEach((root) => {
    root.querySelectorAll('.is-today').forEach((el) => el.classList.remove('is-today'));
    const tz = root.dataset.tz;
    if (!tz) return;
    let day, iso;
    try {
      day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: tz }).format(new Date()).slice(0, 3).toLowerCase();
      iso = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(new Date());
    } catch { console.warn(`site.js: today: unknown time zone ${tz}`); return; }
    html.dataset.today ??= day;
    html.dataset.todayDate ??= iso;
    for (const el of root.querySelectorAll('[data-days], dt')) {
      if (!daysOf(el)?.has(day)) continue;
      el.classList.add('is-today');
      if (el.tagName === 'DT') {
        for (let dd = el.nextElementSibling; dd && dd.tagName === 'DD'; dd = dd.nextElementSibling) dd.classList.add('is-today');
      }
    }
    for (const el of root.querySelectorAll('[data-date]')) {
      if (el.dataset.date === iso) el.classList.add('is-today');
    }
  });
  openNow();
}

/* the line beside a visit block: read the day's times in the venue's zone, never the visitor's clock */
function openNow() {
  const outs = document.querySelectorAll('[data-open-now]');
  const dl = document.querySelector('dl.hours[data-tz]');
  if (!outs.length || !dl) return;
  let parts;
  try {
    parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: dl.dataset.tz })
      .formatToParts(new Date()).map((p) => [p.type, p.value]));
  } catch { return; }
  const today = DAYS.indexOf(parts.weekday.slice(0, 3).toLowerCase());
  const nowMin = +parts.hour * 60 + +parts.minute;
  if (!DAYS.includes(DAYS[today])) return;
  const span = (day) => {
    for (const dt of dl.querySelectorAll('dt')) {
      if (!daysOf(dt)?.has(DAYS[day])) continue;
      const dd = dt.nextElementSibling;
      const m = dd && dd.tagName === 'DD' && dd.textContent.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(?:to|-|–|—|~|～|至|到|until)\s*(\d{1,2})(?:[:.](\d{2}))?/);
      return m ? { open: +m[1] * 60 + (+m[2] || 0), close: +m[3] * 60 + (+m[4] || 0), from: m[1] + (m[2] ? ':' + m[2] : ''), to: m[3] + (m[4] ? ':' + m[4] : ':00') } : { closed: true };
    }
    return null;
  };
  const html = document.documentElement;
  delete html.dataset.open;
  delete html.dataset.closed;
  const t = span(today);
  const open = !!t && !t.closed && nowMin >= t.open && nowMin < t.close;
  let text = null;
  if (open) text = `現在開放，至 ${t.to}`;
  else {
    for (let k = 0; k < 8 && !text; k++) {
      const d = (today + k) % 7, next = span(d);
      if (!next || next.closed || (k === 0 && nowMin >= next.open)) continue;
      text = `現在休館，${k === 0 ? '今天' : k === 1 ? '明天' : DAY_NAMES[DAYS[d]]} ${next.from} 開`;
    }
  }
  if (!text) return;
  html.dataset[open ? 'open' : 'closed'] = '1';
  outs.forEach((o) => { o.textContent = text; });
}

/* system.js inits on DOMContentLoaded, so this listener runs after it and replaces its English words */
const run = () => { try { today(); } catch (e) { console.warn('site.js: today', e); } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
else run();
