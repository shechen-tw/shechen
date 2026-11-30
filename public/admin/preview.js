/*
  後台預覽：把欄位排成站上真正的樣子（紙色、藏紅、襯線大標），
  而不是 Decap 預設的英文欄位清單。

  注意：這裡只是「長得像」，不是真的頁面。草稿存在分支上，正式站還沒有，
  所以真正的網址要等部署。若之後導入每個分支的預覽部署，再把 preview_path 指過去。
*/

const { h, createClass } = window;

CMS.registerPreviewStyle('/admin/preview.css');

const LABELS = {
  title: '標題',
  name: '名稱',
  heading: '標題',
  head: '頁尾標題',
  line: '頁尾說明',
  label: '小字',
  lead: '導語',
  intro: '說明',
  summary: '摘要',
  description: '描述',
  blurb: '介紹',
  body: '內容',
  note: '補充',
  notes: '須知',
  place: '地點',
  date: '日期',
  time: '時刻',
  days: '星期',
  group: '組別',
  price: '金額',
  facts: '一行說明',
  capacity: '名額',
  registerUrl: '報名連結',
  author: '作者',
  translator: '譯者',
  section: '部類',
  edition: '版次',
  year: '年度',
  order: '排序',
  action: '動作文字',
  cta: '動作',
  href: '連結',
  draft: '草稿',
  kind: '類型',
  cover: '封面',
  image: '照片',
  photo: '照片',
  photos: '照片',
  ledgerPhoto: '收支段照片',
  videoPhoto: '影音段照片',
  alt: '替代文字',
  pos: '對焦位置',
  src: '檔案',
  media: '照片與影片',
  videoUrl: '影片網址',
  videoTitle: '影片標題',
  source: '來源',
  split: '支出比例',
  ledger: '收支段落',
  people: '指導與常住',
  rows: '列',
  paragraphs: '段落',
  sections: '分段',
  rooms: '空間',
  history: '沿革',
  hero: '第一屏',
  visit: '來訪',
  programme: '本週共修與法會',
  signup: '報名共修',
  close: '頁尾',
  value: '值',
  percent: '百分比',
  paragraph: '段落',
  fromDay: '第幾天起',
  toDay: '第幾天止',
  videoHeading: '影音段標題',
  videoLead: '影音段說明',
};

/* 大標：這幾個鍵當頁面標題 */
const TITLES = new Set(['title', 'name']);
/* 導語：讀起來比正文大一點 */
const LEADS = new Set(['lead', 'summary', 'intro', 'description', 'blurb', 'facts', 'line']);
/* 正文：一段 markdown，逐段排 */
const BODIES = new Set(['body', 'paragraph', 'closing']);
/* 不重複顯示的鍵 */
const SKIP = new Set(['kind', 'slug', 'pos', 'alt', 'order', 'draft']);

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
  if (/^https?:/.test(src)) return h('img', { src, alt: alt || '' });
  return h('img', { src, alt: alt || '' });
}

/* 一個欄位的值 → 節點；物件與陣列遞迴 */
function value(key, val) {
  if (val == null || val === '') return null;

  const plain = val && typeof val.toJS === 'function' ? val.toJS() : val;

  if (key === 'draft') {
    return val === true ? h('p', { className: 'pv-badge' }, '草稿，尚未發布') : null;
  }
  if (key === 'registerUrl' || key === 'href' || /Url$/.test(key)) {
    return h('a', { className: 'pv-link', href: String(val) }, String(val));
  }

  if (Array.isArray(plain)) {
    return h('ul', { className: 'pv-list' }, plain.map((item, i) => h('li', { key: i }, render(item))));
  }

  if (plain && typeof plain === 'object') {
    if (!Object.keys(plain).length) return null;
    return render(plain);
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
function render(input) {
  if (!input || typeof input !== 'object') return String(input ?? '');
  const data = typeof input.toJS === 'function' ? input.toJS() : input;

  const keys = Object.keys(data);
  const head = ['date', 'time'].filter((k) => keys.includes(k));
  const titles = keys.filter((k) => TITLES.has(k));
  const rest = keys.filter((k) => !head.includes(k) && !TITLES.has(k));

  const kids = [];

  if (data.draft === true) kids.push(h('p', { className: 'pv-badge' }, '草稿，尚未發布'));

  for (const key of [...head, ...titles]) {
    const node = value(key, data[key]);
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
    const node = value(key, data[key]);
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
        bare ? h('h2', { className: 'pv-h2' }, LABELS[key] || key) : null,
        labelled ? h('p', { className: 'pv-label' }, LABELS[key] || key) : null,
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
    return h('article', { className: 'pv' }, render(flat));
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
  'asides',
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
]) {
  CMS.registerPreviewTemplate(name, Preview);
}
