/*
  後台預覽：把欄位排成站上真正的樣子（紙色、藏紅、襯線大標），
  而不是 Decap 預設的英文欄位清單。

  注意：這裡只是「長得像」，不是真的頁面。要看真的頁面請存檔後重新整理網站
  （存檔即公開，見 docs/content-management.md）。
*/

const { h, createClass } = window;

CMS.registerPreviewStyle('/admin/preview.css');

/* 欄位名 → 中文標籤：以 config.yml 的 `label:` 為準，改設定就等於改預覽。
   這裡只放 config 裡沒有、卻會出現在資料裡的鍵（markdown 與共用小物）。 */
/* config 的 label 讀回來之前的幾毫秒，缺的鍵先顯示鍵名 */
const FALLBACK_LABELS = {};

let LABELS = { ...FALLBACK_LABELS };

/* 後台自己就載得到 config.yml；讀不到就只印警告，退回鍵名。
   同一個鍵（例如 label）在不同頁可能是「小字」或「平台」，所以標籤分三層存：
   這一份檔案 → 這個集合 → 全部，取最接近的一層。 */
let BY_PAGE = {};
let BY_COLLECTION = {};

fetch('/admin/config.yml')
  .then((res) => (res.ok ? res.text() : ''))
  .then((yaml) => {
    const global = {};
    const perCollection = {};
    const perPage = {};
    let collection = '';
    let page = '';
    const put = (key, label) => {
      global[key] = label;
      if (collection) (perCollection[collection] ??= {})[key] = label;
      if (page) (perPage[page] ??= {})[key] = label;
    };
    const lines = yaml.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const top = lines[i].match(/^ {2}- name: ([\w-]+)$/);
      if (top) {
        collection = top[1];
        page = '';
      }
      const file = lines[i].match(/^ {6}- name: ([\w-]+)$/);
      if (file) page = file[1];
      const inline = lines[i].match(/\{\s*name:\s*([\w-]+),\s*label:\s*([^,}]+)/);
      if (inline) {
        put(inline[1].trim(), inline[2].trim());
        continue;
      }
      const block = lines[i].match(/^\s*-?\s*name:\s*([\w-]+)\s*$/);
      const label = block && lines[i + 1]?.match(/^\s*label:\s*(.+?)\s*$/);
      if (label) put(block[1], label[1]);
    }
    LABELS = { ...FALLBACK_LABELS, ...global };
    BY_COLLECTION = perCollection;
    BY_PAGE = perPage;
  })
  .catch(() => console.warn('讀不到 config.yml，預覽沿用鍵名當標籤'));

/* 大標：這幾個鍵當頁面標題 */
const TITLES = new Set(['title', 'name']);
/* 導語：讀起來比正文大一點 */
const LEADS = new Set(['lead', 'summary', 'intro', 'description', 'blurb', 'facts', 'line']);
/* 正文：一段 markdown，逐段排 */
const BODIES = new Set(['body', 'paragraph', 'closing']);
/* 不重複顯示的鍵（機器用，寫了也看不懂） */
const SKIP = new Set(['kind', 'slug', 'pos', 'alt', 'order', 'attr', 'key']);

const fmtDate = (iso) => String(iso).replaceAll('-', '/');

/* 極簡 markdown：標題、清單、段落、粗體；其餘當純文字，先轉義 */
function inline(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>');
}

function blocks(text) {
  return String(text)
    .split(/\n{2,}/)
    .filter((b) => b.trim())
    .map((block) => {
      const line = block.trim();
      const head = line.match(/^(#{2,4})\s+(.*)$/);
      if (head) {
        const tag = `h${head[1].length}`;
        return h(tag, { dangerouslySetInnerHTML: { __html: inline(head[2]) } });
      }
      if (/^[-*]\s+/m.test(line)) {
        return h(
          'ul',
          {},
          line
            .split(/\n/)
            .filter((l) => /^[-*]\s+/.test(l))
            .map((l) => h('li', { dangerouslySetInnerHTML: { __html: inline(l.replace(/^[-*]\s+/, '')) } })),
        );
      }
      return h('p', { dangerouslySetInnerHTML: { __html: inline(line) } });
    });
}

function image(src, alt) {
  if (!src) return null;
  return h('img', { src, alt: alt || '' });
}

/* 一個欄位的值 → 節點；物件與陣列遞迴 */
function value(key, val, labels) {
  if (val == null || val === '') return null;

  const plain = val && typeof val.toJS === 'function' ? val.toJS() : val;

  if (key === 'registerUrl' || key === 'href' || key === 'url' || /Url$/.test(key)) {
    return h('a', { className: 'pv-link', href: String(val) }, String(val));
  }

  if (Array.isArray(plain)) {
    return h('ul', { className: 'pv-list' }, plain.map((item, i) => h('li', { key: i }, render(item, labels))));
  }

  if (plain && typeof plain === 'object') {
    if (!Object.keys(plain).length) return null;
    return render(plain, labels);
  }

  const text = String(plain);
  if (key === 'date') return h('p', { className: 'pv-date' }, fmtDate(text));
  if (key === 'time') return h('p', { className: 'pv-time' }, text);
  if (TITLES.has(key)) return h('h1', { className: 'pv-h1' }, text);
  if (key === 'heading') return h('h2', { className: 'pv-h2' }, text);
  if (LEADS.has(key)) return h('p', { className: 'pv-lead' }, text);
  if (BODIES.has(key)) return h('div', { className: 'pv-body' }, blocks(text));
  return h('p', { className: 'pv-text' }, text);
}

/* 帶 src 的物件是圖片本身，不另外標欄位名 */
function isImage(val) {
  if (!val) return false;
  const plain = typeof val.toJS === 'function' ? val.toJS() : val;
  return typeof plain === 'object' && !!plain.src;
}

/* 一個值或一整個物件 → 節點（物件：先日期時刻、再大標，其餘照欄位順序） */
function render(input, labels = {}) {
  if (!input || typeof input !== 'object') return String(input ?? '');
  const data = typeof input.toJS === 'function' ? input.toJS() : input;

  const keys = Object.keys(data);
  const head = ['date', 'time'].filter((k) => keys.includes(k));
  const titles = keys.filter((k) => TITLES.has(k));
  const rest = keys.filter((k) => !head.includes(k) && !TITLES.has(k));

  const kids = [];

  for (const key of [...head, ...titles]) {
    const node = value(key, data[key], labels);
    if (node) kids.push(h('div', { key }, node));
  }

  /* 圖片物件：只取一次，不逐欄位拆開 */
  const src = data.src ? String(data.src) : '';
  const alt = data.alt ? String(data.alt) : '';
  if (src) {
    kids.push(image(src, alt));
    return h('div', { className: 'pv-group' }, kids);
  }

  for (const key of rest) {
    if (SKIP.has(key)) continue;
    const node = value(key, data[key], labels);
    if (!node) continue;

    if (isImage(data[key])) {
      kids.push(h('div', { key }, node));
      continue;
    }

    /* 一個物件（段落、區塊）而自己沒有標題：用它自己的欄位名當段標 */
    const plain = typeof data[key]?.toJS === 'function' ? data[key].toJS() : data[key];
    const own = (plain && typeof plain === 'object' && (plain.heading || plain.title || '')) || '';
    const bare = plain && typeof plain === 'object' && !String(own).trim();

    const labelled = !bare && !BODIES.has(key) && !LEADS.has(key) && !/^(date|time)$/.test(key);

    kids.push(
      h(
        'div',
        { key, className: `pv-field${labelled ? ' pv-field--labelled' : ''}` },
        bare ? h('h2', { className: 'pv-h2' }, labels[key] || key) : null,
        labelled ? h('p', { className: 'pv-label' }, labels[key] || key) : null,
        node,
      ),
    );
  }
  return h('div', { className: 'pv-group' }, kids);
}

const Preview = createClass({
  render() {
    const data = this.props.entry.get('data');
    const body = this.props.entry.getIn(['data', 'body']);
    const flat = data.toJS ? data.toJS() : data;
    if (body != null) flat.body = body;
    const name = this.props.collection?.get?.('name') ?? '';
    const slug = this.props.entry?.get?.('slug') ?? '';
    const labels = {
      ...LABELS,
      ...(BY_COLLECTION[name] ?? {}),
      ...(BY_PAGE[slug] ?? {}),
    };
    return h('article', { className: 'pv' }, render(flat, labels));
  },
});

for (const name of [
  'news',
  'events',
  'programme',
  'tiers',
  'finance',
  'books',
  'albums',
  'pages',
  'singles',
  'settings',
  /* 檔案集合（單頁）用檔名當鍵，Decap 會以檔名找預覽 */
  'about',
  'contact',
  'support',
  'gallery',
  'library',
  'notfound',
  'home',
  'schedule',
  'terms',
  'privacy',
  'general',
  'hours',
  'nav',
  'social',
]) {
  CMS.registerPreviewTemplate(name, Preview);
}
