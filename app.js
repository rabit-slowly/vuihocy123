// =============================================================
// VUI HỌC Y 123 - giao diện trang web (chạy hoàn toàn trên trình duyệt)
// Dữ liệu, đăng nhập Google và lưu video: Supabase
// =============================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';

const CFG = window.APP_CONFIG;
const sb = createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { flowType: 'pkce' } });
const BUCKET = 'media';
const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);

const ROLE_NAMES = { pending: 'Chờ duyệt', student: 'Học viên', teacher: 'Giảng viên', admin: 'Quản trị', blocked: 'Đã chặn' };
let me = null;          // hồ sơ người đang đăng nhập
let peopleCache = null; // id -> {full_name, avatar_url, role}

// ---------------- Tiện ích ----------------
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}
const fmtDate = iso => new Date(iso).toLocaleDateString('vi-VN');
const fmtTime = iso => new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const fmtSize = b => !b ? '' : b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.ceil(b / 1e3) + ' KB';
const isTeacher = () => me && ['teacher', 'admin'].includes(me.role);
const isAdmin = () => me && me.role === 'admin';
const safeName = n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-80);
const newPath = file => `${me.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName(file.name)}`;

function toast(text, isErr = false) {
  const t = $('#toast');
  t.textContent = text; t.className = 'toast' + (isErr ? ' err' : ''); t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), 3500);
}
function check({ data, error }) { if (error) throw error; return data; }
const avatar = p => el('img', { class: 'avatar', src: p?.avatar_url || 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>', alt: '', referrerpolicy: 'no-referrer' });

async function signedUrl(path, secs = 4 * 3600) {
  if (!path) return null;
  const { data } = await sb.storage.from(BUCKET).createSignedUrl(path, secs);
  return data?.signedUrl || null;
}
async function signedUrls(paths) {
  const list = [...new Set(paths.filter(Boolean))];
  if (!list.length) return {};
  const { data } = await sb.storage.from(BUCKET).createSignedUrls(list, 3600);
  return Object.fromEntries((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
}
async function people() {
  if (!peopleCache) {
    const rows = check(await sb.from('people').select('*'));
    peopleCache = Object.fromEntries(rows.map(p => [p.id, p]));
  }
  return peopleCache;
}

// ---------------- Khung trang ----------------
function renderNav() {
  $('#topbar').hidden = !me || !['student', 'teacher', 'admin'].includes(me.role);
  const nav = $('#nav');
  const page = location.hash.split('/')[1] || '';
  const link = (href, text, keys) => el('a', { href, class: 'navlink' + (keys.includes(page) ? ' active' : '') }, text);
  nav.replaceChildren(
    el('div', { class: 'pillnav' },
      link('#/', 'Bài giảng', ['', 'watch', 'search', 'upload', 'edit']),
      link('#/courses', 'Khoá học', ['courses', 'course']),
      link('#/exam', 'Thi thử', ['exam']),
      link('#/atlas', 'Atlas', ['atlas', 'atlas-edit']),
      link('#/cases', 'Ca lâm sàng', ['cases', 'case', 'case-edit']),
      link('#/rank', 'Xếp hạng', ['rank']),
      isAdmin() && el('a', { href: '#/admin', class: 'navlink' + (page === 'admin' ? ' active' : ''), id: 'adminBtn' }, 'Quản trị')),
    el('div', { class: 'nav-right' },
      me && el('div', { class: 'bell', id: 'bell' }),
      isTeacher() && el('a', { href: '#/upload', class: 'btn primary' }, '＋ Đăng bài'),
      me && el('a', { href: '#/me', title: me.full_name || me.email }, avatar(me))),
  );
  if (isAdmin()) sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'pending')
    .then(({ count }) => { if (count) $('#adminBtn')?.append(el('span', { class: 'pill pending' }, count)); });
  if (me) renderBell();
}

function renderLogin() {
  app.replaceChildren(el('div', { class: 'hero' }, el('div', { class: 'box' },
    el('div', { class: 'icon' }, '🩺'),
    el('h1', {}, CFG.SITE_NAME),
    el('p', {}, 'Học y khoa qua video bài giảng. Đăng nhập bằng tài khoản Google để bắt đầu.'),
    el('button', { class: 'btn google', onclick: async () => {
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
      });
      if (error) toast(error.message, true);
    } }, el('img', { src: 'https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg', width: 20, alt: '' }), 'Đăng nhập với Google'),
    el('div', { class: 'features' },
      ['🎬 Video bài giảng', '📎 Tài liệu tải về', '📝 Trắc nghiệm', '💬 Hỏi đáp', '📈 Theo dõi tiến độ'].map(f => el('span', {}, f))),
  )));
}

function renderWaiting() {
  const blocked = me.role === 'blocked';
  app.replaceChildren(el('div', { class: 'hero' }, el('div', { class: 'box' },
    el('div', { class: 'icon' }, blocked ? '⛔' : '⏳'),
    el('h1', {}, blocked ? 'Tài khoản bị chặn' : 'Đang chờ duyệt'),
    el('p', {}, blocked
      ? 'Tài khoản của bạn không được phép truy cập. Vui lòng liên hệ quản trị viên.'
      : `Xin chào ${me.full_name || ''}! Tài khoản ${me.email} đã được ghi nhận. Quản trị viên sẽ duyệt cho bạn vào học. Hãy quay lại sau nhé.`),
    el('div', { class: 'actions', style: 'justify-content:center' },
      el('button', { class: 'btn', onclick: () => location.reload() }, '↻ Kiểm tra lại'),
      el('button', { class: 'btn ghost', onclick: signOut }, 'Đăng xuất')),
  )));
}

async function signOut() { await sb.auth.signOut(); location.hash = '#/'; location.reload(); }

// ---------------- Trang chủ ----------------
let currentSubject = '';
const LIST_COLS = '*';
const timeAgo = iso => {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  return m < 60 ? `${Math.max(m, 1)} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : m < 43200 ? `${Math.round(m / 1440)} ngày trước` : fmtDate(iso);
};
const stars = (v, cls = '') => el('span', { class: 'stars ' + cls, title: v ? v.toFixed(1) + ' sao' : 'Chưa có đánh giá' },
  [1, 2, 3, 4, 5].map(i => el('span', { class: i <= Math.round(v || 0) ? 'on' : '' }, '★')));
const outlinePoints = t => String(t || '').split('\n').map(s => s.replace(/^\s*[-•*\d.)]+\s*/, '').trim()).filter(Boolean);

// Tính điểm sao: trung bình theo bài, và bảng điểm người giảng
async function loadRatings() {
  const rows = (await sb.from('ratings').select('lecture_id,stars,user_id')).data || [];
  const by = {};
  rows.forEach(r => { (by[r.lecture_id] ||= { sum: 0, n: 0, mine: null }); by[r.lecture_id].sum += r.stars; by[r.lecture_id].n++; if (r.user_id === me.id) by[r.lecture_id].mine = r.stars; });
  for (const k in by) by[k].avg = by[k].sum / by[k].n;
  return by;
}
function teacherBoard(lectures, rate, ppl) {
  const t = {};
  lectures.filter(l => l.status === 'published' && rate[l.id]).forEach(l => {
    const x = (t[l.teacher_id] ||= { id: l.teacher_id, avgs: [], best: null });
    x.avgs.push(rate[l.id].avg);
    if (!x.best || rate[l.id].avg > rate[x.best.id].avg) x.best = l;
  });
  return Object.values(t).map(x => ({ ...x, name: ppl[x.id]?.full_name || '?', score: x.avgs.reduce((a, b) => a + b, 0) / x.avgs.length }))
    .sort((a, b) => b.score - a.score || b.avgs.length - a.avgs.length);
}

// ---- Bản đồ cơ thể: mỗi môn học là một điểm sáng trên cơ thể ----
const BODY_SLOTS = [
  { k: ['lâm sàng', 'thần kinh', 'khám', 'tâm thần', 'mắt', 'tai'], x: 100, y: 34, side: 'r' },
  { k: ['sinh lý', 'tim', 'tuần hoàn'], x: 86, y: 128, side: 'r' },
  { k: ['giải phẫu', 'cơ', 'xương'], x: 40, y: 152, side: 'l' },
  { k: ['hóa sinh', 'gan', 'chuyển hóa', 'dược', 'tiêu hóa'], x: 118, y: 170, side: 'r' },
  { k: ['vi sinh', 'ký sinh', 'miễn dịch', 'nhiễm'], x: 82, y: 200, side: 'l' },
  { k: ['mô phôi', 'mô học', 'phôi', 'sản'], x: 110, y: 232, side: 'r' },
  { k: ['hô hấp', 'phổi'], x: 78, y: 102, side: 'l' },
  { k: ['nhi', 'di truyền', 'sinh học'], x: 166, y: 205, side: 'r' },
  { k: ['ngoại', 'chấn thương', 'chỉnh hình'], x: 76, y: 318, side: 'l' },
  { k: ['y tế', 'cộng đồng', 'dịch tễ', 'khác'], x: 124, y: 336, side: 'r' },
];
const BODY_SVG = `<svg viewBox="0 0 200 400" fill="none" aria-hidden="true">
  <defs><linearGradient id="bodyg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#59d6ff" stop-opacity=".55"/><stop offset="1" stop-color="#8b5cf6" stop-opacity=".25"/></linearGradient></defs>
  <g fill="url(#bodyg)" stroke="#7fb8ff" stroke-opacity=".6" stroke-width="1.2">
    <circle cx="100" cy="38" r="26"/><rect x="90" y="62" width="20" height="14" rx="6"/>
    <path d="M58 82 Q100 70 142 82 L150 190 Q100 205 50 190 Z"/>
    <path d="M56 86 Q40 92 36 120 L24 200 Q22 212 30 214 Q38 215 40 204 L56 130 Z"/>
    <path d="M144 86 Q160 92 164 120 L176 200 Q178 212 170 214 Q162 215 160 204 L144 130 Z"/>
    <path d="M54 192 Q100 206 146 192 L140 250 Q100 262 60 250 Z"/>
    <path d="M62 252 L96 258 L92 380 Q86 392 74 388 Z"/><path d="M138 252 L104 258 L108 380 Q114 392 126 388 Z"/>
  </g>
  <path d="M100 90 V190" stroke="#59d6ff" stroke-opacity=".35" stroke-dasharray="3 4"/>
  <path d="M84 118 q-8 6 -6 16 q4 12 16 8 q10 -4 8 -16 q-4 -12 -18 -8z" fill="#ff6b8b" opacity=".85"/>
</svg>`;
function placeSubjects(subjects) {
  const used = new Set(), out = [], extra = [];
  const lower = s => s.toLowerCase().normalize('NFC');
  subjects.forEach(s => {
    const i = BODY_SLOTS.findIndex((sl, j) => !used.has(j) && sl.k.some(k => lower(s).includes(k)));
    if (i >= 0) { used.add(i); out.push([s, BODY_SLOTS[i]]); } else extra.push(s);
  });
  extra.forEach(s => {
    const i = BODY_SLOTS.findIndex((_, j) => !used.has(j));
    if (i >= 0) { used.add(i); out.push([s, BODY_SLOTS[i]]); } else out.push([s, null]);
  });
  return out;
}
const POSTER_COLORS = ['#ff6b8b,#7a1f4f', '#59d6ff,#1f3f8a', '#ffc861,#8a4b14', '#7cf2b0,#14684a', '#b69cff,#3f2a8a', '#ff9f6b,#8a2f14', '#6be3ff,#155e75'];
const subjColor = s => POSTER_COLORS[[...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % POSTER_COLORS.length];
const POSTER_ART = '<svg viewBox="0 0 100 130" aria-hidden="true"><circle cx="70" cy="34" r="30" stroke="#fff" fill="none"/><circle cx="70" cy="34" r="12" fill="#fff" opacity=".5"/><circle cx="22" cy="70" r="16" stroke="#fff" fill="none"/></svg>';

function poster(l, ppl, thumbs, doneSet, rate) {
  const p = el('a', { class: 'poster', href: '#/watch/' + l.id, style: `background:linear-gradient(160deg,${subjColor(l.subject)})` });
  if (thumbs[l.thumbnail_path]) p.style.background = `center/cover no-repeat url("${thumbs[l.thumbnail_path]}")`;
  else p.insertAdjacentHTML('afterbegin', POSTER_ART);
  const r = rate[l.id];
  p.append(...[
    doneSet.has(l.id) && el('span', { class: 'p-done' }, '✓ Đã học'),
    r && el('span', { class: 'p-rate' }, '★ ' + r.avg.toFixed(1)),
    el('span', { class: 'p-subj' }, l.subject),
    el('h4', {}, l.title),
    el('span', { class: 'p-meta' }, [ppl[l.teacher_id]?.full_name, `${l.views} lượt xem`].filter(Boolean).join(' · '))].filter(Boolean));
  return p;
}

async function renderHome(q = '') {
  document.title = CFG.SITE_NAME;
  $('#searchInput').value = q;
  const [lectures, prog, rate, ppl] = await Promise.all([
    sb.from('lectures').select(LIST_COLS).order('created_at', { ascending: false }).then(check),
    sb.from('progress').select('lecture_id,completed').eq('user_id', me.id).then(check),
    loadRatings(), people(),
  ]);
  const outlineIds = lectures.filter(l => l.status === 'outline').map(l => l.id);
  const comments = outlineIds.length ? (await sb.from('comments').select('lecture_id').in('lecture_id', outlineIds)).data || [] : [];
  const cmtCount = {};
  comments.forEach(c => (cmtCount[c.lecture_id] = (cmtCount[c.lecture_id] || 0) + 1));
  const doneSet = new Set(prog.filter(p => p.completed).map(p => p.lecture_id));

  const count = {};
  lectures.forEach(l => (count[l.subject] = (count[l.subject] || 0) + 1));
  const subjects = Object.keys(count).sort((a, b) => count[b] - count[a] || a.localeCompare(b, 'vi'));
  if (currentSubject && !count[currentSubject]) currentSubject = '';

  const ql = q.toLowerCase().normalize('NFC');
  const list = lectures.filter(l => (!currentSubject || l.subject === currentSubject) &&
    (!ql || [l.title, l.subject, l.outline, ppl[l.teacher_id]?.full_name].join(' ').toLowerCase().normalize('NFC').includes(ql)));
  const live = list.filter(l => l.status === 'live');
  const outlines = list.filter(l => l.status === 'outline');
  const videos = list.filter(l => l.status === 'published');
  const published = lectures.filter(l => l.status === 'published');
  const done = published.filter(l => doneSet.has(l.id)).length;
  const pct = published.length ? Math.round(done / published.length * 100) : 0;
  const board = teacherBoard(lectures, rate, ppl);
  const thumbs = await signedUrls(videos.map(l => l.thumbnail_path));
  const pickSubject = s => { currentSubject = currentSubject === s ? '' : s; renderHome(q); };

  // --- Phần đầu: lời chào, tìm kiếm, bản đồ cơ thể ---
  const sInput = el('input', { type: 'search', value: q, placeholder: 'Tìm bài giảng, môn, người giảng…', 'aria-label': 'Tìm kiếm' });
  const sForm = el('form', { class: 'hero-search', onsubmit: e => { e.preventDefault(); location.hash = '#/search/' + encodeURIComponent(sInput.value.trim()); } },
    sInput, el('button', { type: 'submit' }, 'Tìm'));
  const placed = placeSubjects(subjects);
  const map = el('div', { class: 'bodymap' });
  map.innerHTML = BODY_SVG;
  placed.filter(([, sl]) => sl).forEach(([s, sl]) => map.append(el('button', {
    type: 'button', class: `hs ${sl.side}${s === currentSubject ? ' on' : ''}`, style: `left:${sl.x / 2}%;top:${sl.y / 4}%`,
    title: 'Lọc theo ' + s, onclick: () => pickSubject(s),
  }, el('i'), el('span', { class: 'lb' }, el('b', {}, s), el('small', {}, `${count[s]} bài`)))));
  const extraSubj = placed.filter(([, sl]) => !sl).map(([s]) => s);

  const hero = el('section', { class: 'hero2' },
    el('div', { class: 'hero-text' },
      q ? el('h1', {}, 'Kết quả tìm ', el('span', {}, `“${q}”`))
        : el('h1', {}, 'Học y khoa,', el('br'), 'từ ', el('span', {}, 'tế bào'), ' tới', el('br'), 'cả cơ thể.'),
      el('p', {}, q ? `${list.length} kết quả.` : `Chào ${me.full_name?.split(' ').pop() || 'bạn'}! Chọn một vùng trên cơ thể để xem bài giảng của môn đó, hoặc tìm thẳng thứ bạn cần.`),
      sForm,
      el('div', { class: 'nums' },
        el('div', {}, el('b', {}, published.length), el('small', {}, 'bài giảng')),
        el('div', {}, el('b', {}, subjects.length), el('small', {}, 'môn học')),
        el('div', {}, el('b', {}, pct + '%'), el('small', {}, `bạn đã học (${done}/${published.length})`))),
      (currentSubject || extraSubj.length > 0) && el('div', { class: 'chips', style: 'margin:18px 0 0' },
        currentSubject && el('button', { class: 'chip active', onclick: () => pickSubject(currentSubject) }, `Đang lọc: ${currentSubject} ✕`),
        currentSubject && el('a', { class: 'chip course-chip', href: '#/course/' + encodeURIComponent(currentSubject) }, `📚 Học theo khoá ${currentSubject} ›`),
        extraSubj.map(s => el('button', { class: 'chip' + (s === currentSubject ? ' active' : ''), onclick: () => pickSubject(s) }, `${s} (${count[s]})`)))),
    subjects.length ? map : el('div', { class: 'bodymap empty-map' }, el('p', {}, 'Khi có bài giảng, các môn học sẽ sáng lên trên cơ thể.')));

  // --- Đang live ---
  const liveBars = live.map(l => el('a', { class: 'live-bar', href: '#/watch/' + l.id },
    el('span', { class: 'd' }), el('span', { class: 'lt' }, 'ĐANG LIVE'), el('b', {}, l.title),
    el('span', { class: 'lm' }, [ppl[l.teacher_id]?.full_name, l.subject].filter(Boolean).join(' · ')),
    el('span', { class: 'go' }, 'Vào xem ▶')));

  // --- Bài giảng (poster) ---
  const shelf = el('section', { class: 'blk' },
    el('div', { class: 'blk-h' }, el('h2', {}, currentSubject ? `Bài giảng · ${currentSubject}` : 'Bài giảng'), el('small', {}, `${videos.length} bài có video`),
      isTeacher() && el('a', { href: '#/upload' }, '＋ Đăng bài mới')),
    videos.length ? el('div', { class: 'posters' }, videos.map(l => poster(l, ppl, thumbs, doneSet, rate)))
      : el('div', { class: 'empty' }, q ? 'Không tìm thấy bài giảng phù hợp.' : 'Chưa có bài giảng nào.',
          isTeacher() && !q ? el('p', {}, el('a', { href: '#/upload', class: 'btn primary' }, 'Đăng bài giảng đầu tiên')) : null));

  // --- Bảng ghim đề cương + người giảng nổi bật ---
  const cork = el('div', {},
    el('div', { class: 'blk-h' }, el('h2', {}, 'Bảng ghim đề cương'), el('small', {}, 'góp ý trước khi người giảng quay')),
    el('div', { class: 'cork' }, outlines.length ? outlines.map(l => el('a', { class: 'note', href: '#/watch/' + l.id },
      el('h4', {}, l.title),
      el('ul', {}, outlinePoints(l.outline).slice(0, 4).map(p => el('li', {}, p))),
      el('div', { class: 'nm' }, el('span', {}, ppl[l.teacher_id]?.full_name || ''), el('span', {}, `${cmtCount[l.id] || 0} góp ý`))))
      : el('div', { class: 'note empty-note' }, el('h4', {}, 'Chưa có đề cương nào'), el('p', {}, 'Người giảng có thể đăng đề cương để học viên góp ý trước khi quay.'))));
  const stage = el('div', {},
    el('div', { class: 'blk-h' }, el('h2', {}, 'Người giảng nổi bật')),
    el('div', { class: 'stage' },
      board.length ? board.slice(0, 5).map((t, i) => el('div', { class: 'tc' },
        el('span', { class: 'n' }, i + 1), avatar(ppl[t.id]),
        el('div', { class: 'tw' }, el('b', {}, t.name), el('a', { href: '#/watch/' + t.best.id }, t.best.title)),
        el('div', { class: 's' }, el('b', {}, '★ ' + t.score.toFixed(1)), el('small', {}, `${t.avgs.length} bài`))))
        : el('p', { class: 'muted' }, 'Chưa có bài nào được chấm sao.'),
      el('p', { class: 'hint' }, 'Điểm là trung bình sao các bài người đó đã giảng. Góp ý và hỏi đáp không tính điểm.'),
      el('div', { class: 'pg' }, el('b', {}, `Tiến độ của bạn: ${done}/${published.length} bài`), el('div', { class: 'bar' }, el('div', { style: `width:${pct}%` })))));

  app.replaceChildren(el('div', { class: 'home2' }, hero, liveBars, shelf, el('section', { class: 'two-col' }, cork, stage)));
}

function card(l, ppl, thumbs, doneSet, rate = {}) {
  const th = el('div', { class: 'thumb' }, el('span', { class: 'play' }, '▶'), doneSet.has(l.id) && el('span', { class: 'done' }, '✓ Đã học'));
  if (thumbs[l.thumbnail_path]) th.style.backgroundImage = `url("${thumbs[l.thumbnail_path]}")`;
  const r = rate[l.id];
  return el('a', { class: 'card', href: '#/watch/' + l.id }, th,
    el('div', { class: 'card-body' },
      el('div', { class: 'row' }, el('span', { class: 'tag' }, l.subject), r && el('span', { class: 'rating-mini' }, '★ ' + r.avg.toFixed(1), el('small', {}, ` (${r.n})`))),
      el('h3', {}, l.title),
      el('p', { class: 'meta' }, [ppl[l.teacher_id]?.full_name, `${l.views} lượt xem`, fmtDate(l.created_at)].filter(Boolean).join(' · '))));
}

// ---------------- Trang xem bài giảng ----------------
function youtubeEmbed(url) {
  try {
    const u = new URL(url);
    let id = null;
    if (/youtu\.be$/.test(u.hostname)) id = u.pathname.slice(1);
    else if (/youtube\.com$/.test(u.hostname.replace(/^www\.|^m\./, ''))) {
      id = u.searchParams.get('v') || (u.pathname.match(/^\/(live|embed|shorts)\/([^/?]+)/) || [])[2];
    }
    return id && /^[\w-]{6,}$/.test(id) ? `https://www.youtube.com/embed/${id}?autoplay=1&rel=0` : null;
  } catch { return null; }
}

async function renderWatch(id, startT = null) {
  const { data: l } = await sb.from('lectures').select('*').eq('id', id).maybeSingle();
  if (!l) { app.replaceChildren(el('div', { class: 'empty' }, 'Không tìm thấy bài giảng.')); return; }
  document.title = l.title + ' · ' + CFG.SITE_NAME;
  const status = l.status || 'published';

  const [ppl, videoUrl, posterUrl, files, prog, rate] = await Promise.all([
    people(), status === 'published' ? signedUrl(l.video_path) : null, signedUrl(l.thumbnail_path),
    sb.from('attachments').select('*').eq('lecture_id', id).order('created_at').then(check),
    sb.from('progress').select('*').eq('lecture_id', id).eq('user_id', me.id).maybeSingle().then(r => r.data),
    loadRatings(),
  ]);
  const canEdit = isAdmin() || (isTeacher() && l.teacher_id === me.id);
  let media, doneBtn = null, saveProgress = async () => {}, video = null, playerTools = null;

  if (status === 'published') {
    // --- Video + tiến độ ---
    video = el('video', { class: 'player', controls: true, preload: 'metadata', playsinline: true, src: videoUrl, poster: posterUrl });
    let completed = !!prog?.completed, lastSave = 0, counted = false;
    video.addEventListener('loadedmetadata', () => {
      if (startT != null && startT < video.duration) { video.currentTime = startT; video.play().catch(() => {}); }
      else if (prog?.last_position > 5 && prog.last_position < video.duration - 5) video.currentTime = prog.last_position;
    }, { once: true });
    playerTools = playerBar(video, l);
    video.addEventListener('play', () => { if (!counted) { counted = true; sb.rpc('add_view', { p_lecture: id }); } });
    saveProgress = async (force = false) => {
      if (!force && Date.now() - lastSave < 10000) return;
      lastSave = Date.now();
      if (video.duration && video.currentTime / video.duration > 0.9) completed = true;
      await sb.from('progress').upsert({ user_id: me.id, lecture_id: id, completed, last_position: video.currentTime || 0, updated_at: new Date().toISOString() });
      doneBtn.textContent = completed ? '✓ Đã học xong' : 'Đánh dấu đã học';
    };
    video.addEventListener('timeupdate', () => saveProgress());
    video.addEventListener('pause', () => saveProgress(true));
    video.addEventListener('ended', () => { completed = true; saveProgress(true); });
    doneBtn = el('button', { class: 'btn', onclick: async () => { completed = !completed; await saveProgress(true); } },
      completed ? '✓ Đã học xong' : 'Đánh dấu đã học');
    media = video;
  } else if (status === 'live') {
    const embed = youtubeEmbed(l.live_url);
    media = embed
      ? el('iframe', { class: 'player', src: embed, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: true, frameborder: 0 })
      : el('div', { class: 'player live-box' }, el('span', { class: 'live-badge' }, '● ĐANG LIVE'),
          el('p', {}, 'Buổi học đang diễn ra trực tiếp'),
          l.live_url ? el('a', { class: 'btn primary', href: l.live_url, target: '_blank', rel: 'noopener' }, 'Vào xem trực tiếp ↗') : el('p', { class: 'muted' }, 'Người giảng chưa dán link phát trực tiếp.'));
    sb.rpc('add_view', { p_lecture: id });
  } else {
    const pts = outlinePoints(l.outline);
    media = el('div', { class: 'panel outline-box big' }, el('div', { class: 'ol-head' }, '☆ ĐỀ CƯƠNG · CHỜ GÓP Ý'),
      pts.length ? el('ol', {}, pts.map(p => el('li', {}, p))) : el('p', { class: 'muted' }, 'Chưa có nội dung đề cương.'),
      el('p', { class: 'hint' }, 'Bài này chưa quay. Hãy góp ý bên dưới để người giảng chỉnh trước khi quay.'));
  }

  // --- Chấm sao (chỉ bài đã có video) ---
  const r = rate[id] || { avg: 0, n: 0, mine: null };
  let ratingBox = null;
  if (status === 'published') {
    const pick = el('span', { class: 'stars big pick' });
    const paint = v => pick.querySelectorAll('span').forEach((s, i) => s.classList.toggle('on', i < v));
    [1, 2, 3, 4, 5].forEach(v => pick.append(el('span', {
      title: v + ' sao', onmouseenter: () => paint(v), onclick: async () => {
        const { error } = await sb.from('ratings').upsert({ lecture_id: id, user_id: me.id, stars: v, updated_at: new Date().toISOString() });
        if (error) return toast(error.message, true);
        toast(`Bạn đã chấm ${v} sao`); r.mine = v; renderWatch(id);
      } }, '★')));
    pick.onmouseleave = () => paint(r.mine || 0);
    paint(r.mine || 0);
    ratingBox = el('div', { class: 'panel rating-panel' },
      el('div', {}, el('b', { class: 'big-num' }, r.n ? r.avg.toFixed(1) : '–'), stars(r.avg), el('small', { class: 'muted' }, ` ${r.n} lượt chấm`)),
      el('div', {}, el('small', { class: 'muted' }, r.mine ? 'Bạn đã chấm (bấm để sửa):' : 'Chấm sao bài này:'), pick));
  }

  const teacher = ppl[l.teacher_id];
  const statusTag = status === 'live' ? el('span', { class: 'tag live' }, '● Đang live') : status === 'outline' ? el('span', { class: 'tag warn' }, 'Chưa quay') : null;
  const main = el('div', {},
    media,
    playerTools,
    el('div', { id: 'courseNav' }),
    el('h1', {}, l.title),
    el('div', { class: 'row' },
      el('p', { class: 'meta' }, el('span', { class: 'tag' }, l.subject), ' ', statusTag, '  ',
        [teacher?.full_name, status === 'outline' ? 'Đăng ' + timeAgo(l.created_at) : `${l.views} lượt xem`, status === 'outline' ? null : fmtDate(l.created_at)].filter(Boolean).join(' · ')),
      el('div', { class: 'actions' }, doneBtn,
        canEdit && status === 'outline' && el('a', { class: 'btn primary', href: `#/edit/${id}/published` }, '🎬 Đã quay xong, tải video'),
        canEdit && status === 'live' && el('a', { class: 'btn primary', href: `#/edit/${id}/published` }, '■ Kết thúc live, tải bản ghi'),
        canEdit && el('a', { class: 'btn', href: '#/edit/' + id }, '✎ Sửa'),
        canEdit && el('button', { class: 'btn danger', onclick: () => deleteLecture(l, files) }, 'Xoá'))),
    ratingBox,
    l.description && el('div', { class: 'panel desc' }, l.description),
    status === 'live' && l.outline && el('div', { class: 'panel' }, el('h2', { style: 'margin-top:0' }, 'Nội dung buổi live'),
      el('ul', {}, outlinePoints(l.outline).map(p => el('li', {}, p)))),
    files.length > 0 && el('div', { class: 'panel' }, el('h2', { style: 'margin-top:0' }, '📎 Tài liệu'),
      el('div', { class: 'files' }, files.map(f => el('a', { href: '#', onclick: async e => {
        e.preventDefault();
        const { data } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 600, { download: f.name });
        if (data?.signedUrl) location.href = data.signedUrl; else toast('Không tải được tệp', true);
      } }, '📄', el('span', {}, f.name), el('small', { class: 'muted' }, fmtSize(f.size)))))),
    status === 'published' && el('div', { id: 'notes' }),
    el('div', { id: 'quiz' }),
    el('div', { id: 'comments' }),
  );
  const side = el('aside', { class: 'side' }, el('div', { id: 'courseSide' }), el('h2', {}, 'Bài giảng khác'));
  app.replaceChildren(el('div', { class: 'watch' }, main, side));
  window.addEventListener('hashchange', () => saveProgress(true), { once: true });

  if (status === 'published') { renderQuiz(id, $('#quiz'), canEdit); renderNotes(id, $('#notes'), video); }
  renderCourseNav(l, $('#courseNav'), $('#courseSide'));
  renderComments(id, $('#comments'), ppl, status === 'outline' ? '💡 Góp ý cho đề cương' : '💬 Hỏi đáp',
    status === 'outline' ? 'Bạn muốn người giảng thêm, bớt hay sửa ý nào?' : 'Đặt câu hỏi hoặc bình luận...');

  const [others, prog2] = await Promise.all([
    sb.from('lectures').select(LIST_COLS).neq('id', id).eq('status', 'published').order('created_at', { ascending: false }).limit(30).then(check),
    sb.from('progress').select('lecture_id,completed').eq('user_id', me.id).then(check),
  ]);
  others.sort((a, b) => (b.subject === l.subject) - (a.subject === l.subject));
  const shown = others.slice(0, 10);
  const thumbs = await signedUrls(shown.map(o => o.thumbnail_path));
  const doneSet = new Set(prog2.filter(p => p.completed).map(p => p.lecture_id));
  side.append(...shown.map(o => card(o, ppl, thumbs, doneSet, rate)));
}

async function deleteLecture(l, files) {
  if (!confirm(`Xoá bài giảng "${l.title}"? Video và tài liệu sẽ bị xoá vĩnh viễn.`)) return;
  try {
    const paths = [l.video_path, l.thumbnail_path, l.subtitle_path, ...files.map(f => f.path)].filter(Boolean);
    check(await sb.from('lectures').delete().eq('id', l.id));
    await sb.storage.from(BUCKET).remove(paths);
    toast('Đã xoá bài giảng');
    location.hash = '#/';
  } catch (e) { toast(e.message, true); }
}

// --- Trắc nghiệm ---
async function renderQuiz(lectureId, box, canEdit) {
  const qs = check(await sb.from('questions').select('id,question,options,position').eq('lecture_id', lectureId).order('position'));
  if (!qs.length) { box.replaceChildren(); return; }
  const { data: attempts } = await sb.from('quiz_attempts').select('score,total,created_at,user_id')
    .eq('lecture_id', lectureId).order('created_at', { ascending: false });
  const mine = (attempts || []).filter(a => a.user_id === me.id);

  const form = el('form', {}, qs.map((q, i) => el('div', { class: 'q', 'data-id': q.id },
    el('div', { class: 'title' }, `Câu ${i + 1}. ${q.question}`),
    q.options.map((o, j) => el('label', { class: 'opt' }, el('input', { type: 'radio', name: q.id, value: j, required: true }), el('span', {}, o))))),
    el('button', { class: 'btn primary', type: 'submit' }, 'Nộp bài'),
    el('div', { class: 'score' }));
  form.onsubmit = async e => {
    e.preventDefault();
    const answers = Object.fromEntries(qs.map(q => [q.id, Number(form.querySelector(`input[name="${q.id}"]:checked`)?.value)]));
    const { data, error } = await sb.rpc('submit_quiz', { p_lecture: lectureId, p_answers: answers });
    if (error) return toast(error.message, true);
    form.querySelectorAll('.q').forEach(div => {
      const qid = div.dataset.id, correct = data.correct[qid];
      div.querySelectorAll('.opt').forEach((opt, j) => {
        opt.classList.toggle('right', j === correct);
        opt.classList.toggle('wrong', j === answers[qid] && j !== correct);
      });
    });
    $('.score', form).textContent = `Kết quả: ${data.score}/${data.total} câu đúng ${data.score === data.total ? '🎉' : ''}`;
    $('button[type=submit]', form).textContent = 'Làm lại';
    form.onsubmit = ev => { ev.preventDefault(); renderQuiz(lectureId, box, canEdit); };
  };

  const ppl = await people();
  box.replaceChildren(el('div', { class: 'panel' },
    el('h2', { style: 'margin-top:0' }, `📝 Trắc nghiệm (${qs.length} câu)`),
    mine.length > 0 && el('p', { class: 'muted' }, `Lần trước: ${mine[0].score}/${mine[0].total} · Điểm cao nhất: ${Math.max(...mine.map(a => a.score))}/${mine[0].total}`),
    form,
    canEdit && attempts?.length > 0 && el('details', { style: 'margin-top:16px' },
      el('summary', {}, `Kết quả của học viên (${attempts.length} lượt làm)`),
      el('div', { class: 'table-wrap' }, el('table', { style: 'margin-top:8px' },
        el('tr', {}, el('th', {}, 'Học viên'), el('th', {}, 'Điểm'), el('th', {}, 'Thời gian')),
        attempts.map(a => el('tr', {}, el('td', {}, ppl[a.user_id]?.full_name || '?'), el('td', {}, `${a.score}/${a.total}`), el('td', {}, fmtTime(a.created_at)))))))));
}

// --- Bình luận ---
async function renderComments(lectureId, box, ppl, title = '💬 Hỏi đáp', ph = 'Đặt câu hỏi hoặc bình luận...') {
  const list = check(await sb.from('comments').select('*').eq('lecture_id', lectureId).order('created_at'));
  const ta = el('textarea', { class: 'input', placeholder: ph, rows: 3, maxlength: 2000 });
  const send = el('button', { class: 'btn primary', style: 'margin-top:8px', onclick: async () => {
    const content = ta.value.trim();
    if (!content) return;
    send.disabled = true;
    const { error } = await sb.from('comments').insert({ lecture_id: lectureId, user_id: me.id, content });
    send.disabled = false;
    if (error) return toast(error.message, true);
    renderComments(lectureId, box, ppl, title, ph);
  } }, 'Gửi');
  box.replaceChildren(el('div', { class: 'panel' },
    el('h2', { style: 'margin-top:0' }, `${title} (${list.length})`),
    el('div', {}, list.map(c => {
      const p = ppl[c.user_id] || {};
      const canDel = c.user_id === me.id || isTeacher();
      return el('div', { class: 'comment' }, avatar(p), el('div', { class: 'body' },
        el('div', { class: 'who' }, p.full_name || 'Người dùng',
          ['teacher', 'admin'].includes(p.role) && el('span', { class: 'role-badge' }, ROLE_NAMES[p.role]),
          el('small', {}, fmtTime(c.created_at))),
        el('p', {}, c.content)),
        canDel && el('button', { class: 'btn ghost small', title: 'Xoá', onclick: async () => {
          if (!confirm('Xoá bình luận này?')) return;
          await sb.from('comments').delete().eq('id', c.id);
          renderComments(lectureId, box, ppl, title, ph);
        } }, '✕'));
    })),
    ta, send));
}

// ---------------- Đăng / sửa bài giảng ----------------
function uploadVideo(file, path, onProgress) {
  return new Promise(async (resolve, reject) => {
    const { data: { session } } = await sb.auth.getSession();
    const upload = new window.tus.Upload(file, {
      endpoint: `${CFG.SUPABASE_URL}/storage/v1/upload/resumable`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { authorization: `Bearer ${session.access_token}`, apikey: CFG.SUPABASE_ANON_KEY, 'x-upsert': 'false' },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: { bucketName: BUCKET, objectName: path, contentType: file.type || 'video/mp4', cacheControl: '3600' },
      chunkSize: 6 * 1024 * 1024, // Supabase yêu cầu đúng 6MB
      onError: err => {
        const body = err?.originalResponse?.getBody?.() || '';
        reject(new Error(/exceed|too large|maximum/i.test(body) ? `Video vượt quá giới hạn dung lượng (${CFG.MAX_VIDEO_MB} MB)` : 'Tải video thất bại: ' + (body || err.message)));
      },
      onProgress: (sent, total) => onProgress(sent / total),
      onSuccess: () => resolve(path),
    });
    upload.findPreviousUploads().then(prev => { if (prev.length) upload.resumeFromPreviousUpload(prev[0]); upload.start(); });
  });
}

async function renderEditor(id, forceType) {
  if (!isTeacher()) { location.hash = '#/'; return; }
  let l = null, oldFiles = [], quiz = [];
  if (id) {
    l = (await sb.from('lectures').select('*').eq('id', id).maybeSingle()).data;
    if (!l || !(isAdmin() || l.teacher_id === me.id)) { app.replaceChildren(el('div', { class: 'empty' }, 'Bạn không có quyền sửa bài này.')); return; }
    oldFiles = check(await sb.from('attachments').select('*').eq('lecture_id', id).order('created_at'));
    quiz = (await sb.rpc('get_quiz_for_edit', { p_lecture: id })).data || [];
  }
  document.title = (id ? 'Sửa bài giảng' : 'Đăng bài giảng') + ' · ' + CFG.SITE_NAME;
  const { data: subjRows } = await sb.from('lectures').select('subject,chapter,lesson_no');
  const subjects = [...new Set((subjRows || []).map(r => r.subject))];

  const f = {
    title: el('input', { type: 'text', required: true, maxlength: 200, value: l?.title || '', placeholder: 'VD: Giải phẫu tim - Bài 1' }),
    subject: el('input', { type: 'text', list: 'subjList', value: l?.subject || '', placeholder: 'VD: Giải phẫu, Sinh lý, Dược lý...' }),
    desc: el('textarea', { placeholder: 'Nội dung chính của bài giảng...' }, l?.description || ''),
    video: el('input', { type: 'file', accept: 'video/mp4,video/webm,video/ogg,video/quicktime', hidden: true }),
    thumb: el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }),
    files: el('input', { type: 'file', multiple: true }),
    chapter: el('input', { type: 'text', list: 'chapList', maxlength: 120, value: l?.chapter || '', placeholder: 'VD: Chương 1: Tim' }),
    lesson: el('input', { type: 'number', min: 0, max: 999, value: l?.lesson_no || '', placeholder: 'VD: 1' }),
    sub: el('input', { type: 'file', accept: '.vtt,.srt,text/vtt' }),
    subDel: el('input', { type: 'checkbox' }),
  };
  const chapList = el('datalist', { id: 'chapList' });
  const fillChapters = () => {
    const rows = (subjRows || []).filter(r => r.subject === (f.subject.value.trim() || 'Khác') && r.chapter);
    chapList.replaceChildren(...[...new Set(rows.map(r => r.chapter))].sort(natCmp).map(c => el('option', { value: c })));
    if (!id && !f.lesson.value && f.chapter.value.trim()) {
      const nums = rows.filter(r => r.chapter === f.chapter.value.trim()).map(r => r.lesson_no || 0);
      f.lesson.placeholder = 'Gợi ý: ' + (nums.length ? Math.max(...nums) + 1 : 1);
    }
  };
  f.subject.addEventListener('change', fillChapters);
  f.chapter.addEventListener('change', fillChapters);
  fillChapters();
  f.desc.value = l?.description || '';
  let type = forceType || l?.status || 'published';
  f.type = el('div', { class: 'type-pick' }, [['published', '🎬 Bài giảng có video'], ['outline', '☆ Đề cương chờ góp ý'], ['live', '● Phát trực tiếp']]
    .map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: 'ltype', value: v, checked: v === type, onchange: () => { type = v; applyType(); } }), el('span', {}, t))));
  f.outline = el('textarea', { placeholder: 'Mỗi dòng một ý. VD:\nBắt đầu từ sơ đồ Wiggers\nGiải thích van đóng mở theo chênh áp' });
  f.outline.value = l?.outline || '';
  f.live = el('input', { type: 'text', value: l?.live_url || '', placeholder: 'https://www.youtube.com/live/... hoặc link Google Meet' });

  // Khu chọn video
  const drop = el('div', { class: 'drop' }, l?.video_path ? 'Đã có video. Bấm hoặc kéo thả để thay video mới.' : 'Bấm hoặc kéo thả video vào đây', el('br'),
    el('small', {}, `MP4, WebM, MOV · tối đa ${CFG.MAX_VIDEO_MB} MB`));
  let videoFile = null;
  const pickVideo = file => {
    if (!file) return;
    if (file.size > CFG.MAX_VIDEO_MB * 1024 * 1024) { toast(`Video lớn hơn ${CFG.MAX_VIDEO_MB} MB. Hãy nén video trước khi tải lên.`, true); return; }
    videoFile = file;
    drop.replaceChildren(`${file.name} (${fmtSize(file.size)})`, el('video', { src: URL.createObjectURL(file), controls: true, muted: true }));
    if (!f.title.value) f.title.value = file.name.replace(/\.[^.]+$/, '');
  };
  drop.onclick = () => f.video.click();
  f.video.onchange = () => pickVideo(f.video.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); pickVideo(e.dataTransfer.files[0]); };

  // Tài liệu đính kèm
  let removeFiles = [];
  const oldList = el('ul', { class: 'filelist' }, oldFiles.map(af => {
    const li = el('li', {}, '📄 ' + af.name, el('button', { type: 'button', class: 'btn ghost small', onclick: () => { removeFiles.push(af); li.remove(); } }, 'Xoá'));
    return li;
  }));

  // Soạn trắc nghiệm
  const qBox = el('div', {});
  const addQ = (q = { question: '', options: ['', '', '', ''], correct: 0 }) => {
    const name = 'c' + Math.random().toString(36).slice(2);
    const opts = el('div', {});
    const addOpt = (text = '', checked = false) => opts.append(el('div', { class: 'optrow' },
      el('input', { type: 'radio', name, checked, title: 'Đáp án đúng' }),
      el('input', { type: 'text', value: text, placeholder: 'Phương án' }),
      el('button', { type: 'button', class: 'btn ghost small', onclick: e => e.target.closest('.optrow').remove() }, '✕')));
    q.options.forEach((o, j) => addOpt(o, j === q.correct));
    qBox.append(el('div', { class: 'qedit' },
      el('div', { class: 'row' }, el('b', {}, 'Câu hỏi'), el('button', { type: 'button', class: 'btn danger small', onclick: e => e.target.closest('.qedit').remove() }, 'Xoá câu')),
      el('input', { type: 'text', class: 'qtext', value: q.question, placeholder: 'Nội dung câu hỏi', style: 'margin-top:6px' }),
      opts,
      el('div', { class: 'hint' }, 'Chọn ô tròn bên trái phương án đúng. ',
        el('button', { type: 'button', class: 'btn ghost small', onclick: () => addOpt() }, '+ Thêm phương án'))));
  };
  quiz.forEach(addQ);
  const readQuiz = () => [...qBox.querySelectorAll('.qedit')].map(div => {
    const rows = [...div.querySelectorAll('.optrow')].filter(r => r.querySelector('input[type=text]').value.trim());
    return {
      question: div.querySelector('.qtext').value.trim(),
      options: rows.map(r => r.querySelector('input[type=text]').value.trim()),
      correct: rows.findIndex(r => r.querySelector('input[type=radio]').checked),
    };
  }).filter(q => q.question);

  const bar = el('div', { class: 'progress', hidden: true }, el('div'));
  const msg = el('div', { class: 'msg' });
  const submit = el('button', { class: 'btn primary', type: 'submit' }, id ? 'Lưu thay đổi' : 'Đăng bài giảng');
  const setMsg = (t, cls = '') => { msg.className = 'msg ' + cls; msg.textContent = t; };

  const sec = (types, ...kids) => el('div', { 'data-types': types }, ...kids);
  const form = el('form', { class: 'form' },
    el('label', {}, 'Loại bài'), f.type,
    el('label', {}, 'Tiêu đề *'), f.title,
    el('label', {}, 'Môn học (khoá học)'), f.subject, el('datalist', { id: 'subjList' }, subjects.map(s => el('option', { value: s }))),
    el('div', { class: 'grid2' },
      el('div', {}, el('label', {}, 'Chương'), f.chapter, chapList),
      el('div', {}, el('label', {}, 'Bài số'), f.lesson)),
    el('div', { class: 'hint' }, 'Bài được xếp theo Môn, rồi Chương, rồi Bài số. Có thể để trống và sắp xếp sau ở trang Khoá học.'),
    el('label', {}, 'Mô tả'), f.desc,
    sec('outline live', el('label', {}, 'Đề cương (mỗi dòng một ý)'), f.outline,
      el('div', { class: 'hint' }, 'Học viên sẽ đọc và góp ý trước khi bạn quay.')),
    sec('live', el('label', {}, 'Link phát trực tiếp *'), f.live,
      el('div', { class: 'hint' }, 'Live trên YouTube (chọn chế độ "Không công khai") rồi dán link vào đây, video sẽ hiện ngay trên trang. Link Google Meet hoặc Zoom thì học viên bấm nút để vào.')),
    sec('published', el('label', {}, l?.video_path ? 'Video' : 'Video *'), drop, f.video),
    sec('published', el('label', {}, 'Phụ đề (không bắt buộc, tệp .vtt hoặc .srt)'), f.sub,
      l?.subtitle_path && el('label', { class: 'check' }, f.subDel, 'Xoá phụ đề hiện có'),
      el('div', { class: 'hint' }, 'Phụ đề tiếng Việt sẽ hiện trên video, người xem bật tắt bằng nút CC.')),
    el('label', {}, 'Ảnh bìa (không bắt buộc)'), f.thumb,
    el('label', {}, 'Tài liệu đính kèm (PDF, slide, Word...)'), oldList, f.files,
    el('div', { class: 'hint' }, `Mỗi tệp tối đa ${CFG.MAX_FILE_MB} MB.`),
    sec('published', el('label', {}, 'Câu hỏi trắc nghiệm'), qBox,
      el('button', { type: 'button', class: 'btn', onclick: () => addQ() }, '+ Thêm câu hỏi')),
    bar, msg, el('p', {}, submit));
  function applyType() {
    form.querySelectorAll('[data-types]').forEach(d => (d.hidden = !d.dataset.types.split(' ').includes(type)));
    submit.textContent = id ? 'Lưu thay đổi' : type === 'outline' ? 'Đăng đề cương' : type === 'live' ? 'Bắt đầu phát trực tiếp' : 'Đăng bài giảng';
  }
  applyType();

  form.onsubmit = async e => {
    e.preventDefault();
    if (type === 'published' && !videoFile && !l?.video_path) return setMsg('Vui lòng chọn video.', 'err');
    if (type === 'live' && !/^https?:\/\//.test(f.live.value.trim())) return setMsg('Vui lòng dán link phát trực tiếp (bắt đầu bằng https://).', 'err');
    if (type === 'outline' && !f.outline.value.trim()) return setMsg('Vui lòng viết đề cương.', 'err');
    const qz = readQuiz();
    const bad = qz.findIndex(q => q.options.length < 2 || q.correct < 0);
    if (bad >= 0) return setMsg(`Câu hỏi ${bad + 1} cần ít nhất 2 phương án và 1 đáp án đúng.`, 'err');
    const extra = [...f.files.files];
    if (extra.some(x => x.size > CFG.MAX_FILE_MB * 1024 * 1024)) return setMsg(`Có tệp đính kèm lớn hơn ${CFG.MAX_FILE_MB} MB.`, 'err');

    submit.disabled = true;
    const uploaded = [];
    try {
      let video_path = l?.video_path, thumbnail_path = l?.thumbnail_path;
      if (videoFile && type === 'published') {
        bar.hidden = false;
        const p = await uploadVideo(videoFile, newPath(videoFile), r => {
          bar.firstChild.style.width = Math.round(r * 100) + '%';
          setMsg(`Đang tải video lên... ${Math.round(r * 100)}%`);
        });
        uploaded.push(p); video_path = p;
      }
      if (f.thumb.files[0]) {
        setMsg('Đang tải ảnh bìa...');
        const p = newPath(f.thumb.files[0]);
        check(await sb.storage.from(BUCKET).upload(p, f.thumb.files[0], { contentType: f.thumb.files[0].type }));
        uploaded.push(p); thumbnail_path = p;
      }
      let subtitle_path = f.subDel.checked ? null : (l?.subtitle_path || null);
      if (f.sub.files[0] && type === 'published') {
        setMsg('Đang tải phụ đề...');
        const vtt = toVtt(await f.sub.files[0].text());
        const p = newPath({ name: 'phude.vtt' });
        check(await sb.storage.from(BUCKET).upload(p, new Blob([vtt], { type: 'text/vtt' }), { contentType: 'text/vtt' }));
        uploaded.push(p); subtitle_path = p;
      }
      const row = { title: f.title.value.trim(), subject: f.subject.value.trim() || 'Khác', description: f.desc.value, video_path, thumbnail_path,
        status: type, outline: f.outline.value, live_url: type === 'live' ? f.live.value.trim() : null,
        chapter: f.chapter.value.trim(), lesson_no: Math.max(0, parseInt(f.lesson.value, 10) || 0), subtitle_path };
      let lectureId = id;
      if (id) check(await sb.from('lectures').update(row).eq('id', id));
      else lectureId = check(await sb.from('lectures').insert({ ...row, teacher_id: me.id }).select('id').single()).id;

      for (const [i, file] of extra.entries()) {
        setMsg(`Đang tải tài liệu ${i + 1}/${extra.length}...`);
        const p = newPath(file);
        check(await sb.storage.from(BUCKET).upload(p, file, { contentType: file.type || 'application/octet-stream' }));
        uploaded.push(p);
        check(await sb.from('attachments').insert({ lecture_id: lectureId, name: file.name, path: p, size: file.size }));
      }
      if (removeFiles.length) {
        check(await sb.from('attachments').delete().in('id', removeFiles.map(x => x.id)));
        await sb.storage.from(BUCKET).remove(removeFiles.map(x => x.path));
      }
      if (type === 'published') check(await sb.rpc('save_quiz', { p_lecture: lectureId, p_questions: qz }));
      // Xoá tệp cũ đã được thay
      const stale = [];
      if (l && videoFile && type === 'published' && l.video_path) stale.push(l.video_path);
      if (l && f.thumb.files[0] && l.thumbnail_path) stale.push(l.thumbnail_path);
      if (l?.subtitle_path && subtitle_path !== l.subtitle_path) stale.push(l.subtitle_path);
      if (stale.length) await sb.storage.from(BUCKET).remove(stale);

      setMsg('Đã lưu!', 'ok');
      toast(id ? 'Đã lưu thay đổi' : 'Đăng bài giảng thành công');
      location.hash = '#/watch/' + lectureId;
    } catch (err) {
      if (!id && uploaded.length) await sb.storage.from(BUCKET).remove(uploaded);
      setMsg(err.message || String(err), 'err');
      submit.disabled = false;
    }
  };

  app.replaceChildren(el('h1', {}, forceType === 'published' && l?.status !== 'published' ? 'Tải video lên cho bài này' : id ? 'Sửa bài giảng' : 'Đăng bài mới'), form);
}

// ---------------- Quản trị ----------------
async function renderAdmin(tab = 'pending') {
  if (!isAdmin()) { location.hash = '#/'; return; }
  document.title = 'Quản trị · ' + CFG.SITE_NAME;
  if (tab === 'stats') return renderAdminStats();
  const users = check(await sb.from('profiles').select('*').order('created_at', { ascending: false }));
  const [{ data: prog }, { count: lectureCount }] = await Promise.all([
    sb.from('progress').select('user_id').eq('completed', true),
    sb.from('lectures').select('id', { count: 'exact', head: true }).eq('status', 'published'),
  ]);
  const doneBy = {};
  (prog || []).forEach(p => (doneBy[p.user_id] = (doneBy[p.user_id] || 0) + 1));

  const groups = {
    pending: users.filter(u => u.role === 'pending'),
    all: users.filter(u => u.role !== 'pending'),
  };
  const setRole = async (u, role) => {
    if (u.id === me.id && role !== 'admin' && !confirm('Bạn sắp bỏ quyền quản trị của chính mình. Tiếp tục?')) return renderAdmin(tab);
    const { error } = await sb.from('profiles').update({ role }).eq('id', u.id);
    if (error) toast(error.message, true); else { toast(`Đã đặt ${u.full_name || u.email}: ${ROLE_NAMES[role]}`); peopleCache = null; }
    renderAdmin(tab);
  };
  const rows = groups[tab].map(u => el('tr', {},
    el('td', {}, el('div', { class: 'user-cell' }, avatar(u), el('div', {}, el('div', {}, u.full_name || '(chưa có tên)'), el('small', { class: 'muted' }, u.email)))),
    el('td', {}, fmtDate(u.created_at)),
    tab === 'all' && el('td', {}, `${doneBy[u.id] || 0}/${lectureCount || 0}`),
    el('td', {}, tab === 'pending'
      ? el('div', { class: 'actions' },
          el('button', { class: 'btn primary small', onclick: () => setRole(u, 'student') }, '✓ Duyệt học viên'),
          el('button', { class: 'btn small', onclick: () => setRole(u, 'teacher') }, 'Duyệt làm giảng viên'),
          el('button', { class: 'btn danger small', onclick: () => setRole(u, 'blocked') }, 'Từ chối'))
      : el('select', { class: 'input', style: 'width:auto', onchange: e => setRole(u, e.target.value) },
          Object.entries(ROLE_NAMES).map(([k, v]) => el('option', { value: k, selected: u.role === k }, v))))));

  app.replaceChildren(
    el('h1', {}, '⚙ Quản trị'),
    el('div', { class: 'tabs' },
      el('a', { href: '#/admin/pending', class: 'btn' + (tab === 'pending' ? ' primary' : '') }, `Chờ duyệt (${groups.pending.length})`),
      el('a', { href: '#/admin/all', class: 'btn' + (tab === 'all' ? ' primary' : '') }, `Thành viên (${groups.all.length})`),
      el('a', { href: '#/admin/stats', class: 'btn' }, '📊 Thống kê')),
    rows.length
      ? el('div', { class: 'table-wrap' }, el('table', {},
          el('tr', {}, el('th', {}, 'Người dùng'), el('th', {}, 'Ngày đăng ký'), tab === 'all' && el('th', {}, 'Bài đã học'), el('th', {}, tab === 'pending' ? 'Duyệt' : 'Quyền')),
          rows))
      : el('div', { class: 'empty' }, tab === 'pending' ? 'Không có ai đang chờ duyệt.' : 'Chưa có thành viên.'),
    el('p', { class: 'hint' }, 'Học viên: xem bài, bình luận, làm trắc nghiệm. Giảng viên: thêm quyền đăng và sửa bài của mình. Quản trị: toàn quyền và duyệt thành viên.'));
}

// ---------------- Trang cá nhân ----------------
async function renderMe() {
  document.title = 'Tài khoản · ' + CFG.SITE_NAME;
  const [lectures, prog, attempts] = await Promise.all([
    sb.from('lectures').select('id,title,subject').eq('status', 'published').order('created_at', { ascending: false }).then(check),
    sb.from('progress').select('*').eq('user_id', me.id).then(check),
    sb.from('quiz_attempts').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).then(check),
  ]);
  const pmap = Object.fromEntries(prog.map(p => [p.lecture_id, p]));
  const best = {};
  attempts.forEach(a => { if (!best[a.lecture_id] || a.score > best[a.lecture_id].score) best[a.lecture_id] = a; });
  const done = lectures.filter(l => pmap[l.id]?.completed).length;
  app.replaceChildren(
    el('div', { class: 'row' },
      el('div', { class: 'user-cell' }, avatar(me), el('div', {}, el('h1', { style: 'margin:0' }, me.full_name || me.email),
        el('span', { class: 'muted' }, `${me.email} · ${ROLE_NAMES[me.role]}`))),
      el('button', { class: 'btn', onclick: signOut }, 'Đăng xuất')),
    el('div', { id: 'myBadges' }),
    el('h2', {}, `📈 Tiến độ học: ${done}/${lectures.length} bài`),
    el('div', { class: 'bar', style: 'height:10px' }, el('div', { style: `width:${lectures.length ? done / lectures.length * 100 : 0}%` })),
    el('div', { class: 'table-wrap', style: 'margin-top:16px' }, el('table', {},
      el('tr', {}, el('th', {}, 'Bài giảng'), el('th', {}, 'Môn'), el('th', {}, 'Trạng thái'), el('th', {}, 'Trắc nghiệm (cao nhất)')),
      lectures.map(l => el('tr', {},
        el('td', {}, el('a', { href: '#/watch/' + l.id }, l.title)),
        el('td', {}, l.subject),
        el('td', {}, pmap[l.id]?.completed ? '✅ Đã học' : pmap[l.id] ? '▶ Đang học' : '—'),
        el('td', {}, best[l.id] ? `${best[l.id].score}/${best[l.id].total}` : '—'))))),
    el('div', { id: 'myNotes' }));
  renderMyBadges($('#myBadges'));
  renderMyNotes($('#myNotes'));
}

// =============================================================
// CẬP NHẬT 3: THI THỬ · ATLAS HÌNH ẢNH · CA LÂM SÀNG
// =============================================================
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const canEditRow = r => isAdmin() || (isTeacher() && r.teacher_id === me.id);
const pageHead = (title, sub, ...actions) => el('div', { class: 'row page-head' },
  el('div', {}, el('h1', { style: 'margin:0' }, title), sub && el('p', { class: 'muted', style: 'margin:4px 0 0' }, sub)),
  el('div', { class: 'actions' }, actions));

// ---------------- THI THỬ ----------------
let examTimer = null;
async function renderExam() {
  clearInterval(examTimer);
  document.title = 'Thi thử · ' + CFG.SITE_NAME;
  const [qs, history] = await Promise.all([
    sb.from('questions').select('id,question,options,lecture_id,lectures!inner(title,subject,status)').eq('lectures.status', 'published').then(check),
    sb.from('exam_results').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(10).then(check),
  ]);
  const bySubj = {};
  qs.forEach(q => (bySubj[q.lectures.subject] ||= []).push(q));
  const subjects = Object.keys(bySubj).sort((a, b) => a.localeCompare(b, 'vi'));

  if (!qs.length) {
    app.replaceChildren(pageHead('📝 Thi thử', 'Đề thi được trộn từ câu trắc nghiệm của các bài giảng.'),
      el('div', { class: 'empty' }, 'Chưa có câu trắc nghiệm nào. Giảng viên thêm câu hỏi khi đăng bài giảng có video.'));
    return;
  }
  const checks = subjects.map(s => el('label', { class: 'check' }, el('input', { type: 'checkbox', value: s, checked: true }), `${s} (${bySubj[s].length})`));
  const nInput = el('input', { class: 'input', type: 'number', min: 1, max: qs.length, value: Math.min(20, qs.length), style: 'width:110px' });
  const tInput = el('input', { class: 'input', type: 'number', min: 1, max: 300, value: Math.max(5, Math.round(Math.min(20, qs.length) * 1.5)), style: 'width:110px' });
  nInput.oninput = () => (tInput.value = Math.max(5, Math.round(Number(nInput.value || 1) * 1.5)));

  app.replaceChildren(
    pageHead('📝 Thi thử', `Ngân hàng có ${qs.length} câu hỏi từ các bài giảng. Chọn môn, số câu và thời gian rồi bắt đầu.`),
    el('div', { class: 'panel form', style: 'max-width:none' },
      el('label', {}, 'Môn thi'), el('div', { class: 'checks' }, checks),
      el('div', { class: 'row', style: 'justify-content:flex-start;gap:24px' },
        el('div', {}, el('label', {}, 'Số câu'), nInput),
        el('div', {}, el('label', {}, 'Thời gian (phút)'), tInput)),
      el('p', {}, el('button', { class: 'btn primary', onclick: () => {
        const picked = checks.map(c => c.firstChild).filter(c => c.checked).map(c => c.value);
        if (!picked.length) return toast('Hãy chọn ít nhất 1 môn', true);
        const pool = picked.flatMap(s => bySubj[s]);
        const n = Math.max(1, Math.min(Number(nInput.value) || 1, pool.length));
        runExam(shuffle(pool).slice(0, n), Math.max(1, Number(tInput.value) || 1) * 60, picked.length === subjects.length ? 'Tất cả' : picked.join(', '));
      } }, '▶ Bắt đầu làm bài'))),
    el('h2', {}, 'Lịch sử thi của bạn'),
    history.length ? el('div', { class: 'table-wrap' }, el('table', {},
      el('tr', {}, el('th', {}, 'Thời gian'), el('th', {}, 'Môn'), el('th', {}, 'Điểm'), el('th', {}, 'Làm trong')),
      history.map(h => el('tr', {}, el('td', {}, fmtTime(h.created_at)), el('td', {}, h.subjects),
        el('td', {}, el('b', {}, `${h.score}/${h.total}`), ` (${Math.round(h.score / h.total * 100)}%)`), el('td', {}, mmss(h.seconds))))))
      : el('p', { class: 'muted' }, 'Bạn chưa thi lần nào.'));
}

function runExam(list, limit, subjLabel) {
  const started = Date.now();
  let submitted = false;
  const timerEl = el('b', { class: 'timer' }, mmss(limit));
  const answeredEl = el('span', {}, `0/${list.length} câu đã làm`);
  const navBtns = list.map((q, i) => el('button', { type: 'button', class: 'qnav', onclick: () => document.getElementById('eq' + i).scrollIntoView({ behavior: 'smooth', block: 'center' }) }, i + 1));
  const form = el('form', {}, list.map((q, i) => el('div', { class: 'q panel', id: 'eq' + i, 'data-id': q.id },
    el('div', { class: 'title' }, `Câu ${i + 1}. ${q.question}`),
    el('small', { class: 'muted' }, q.lectures.subject),
    q.options.map((o, j) => el('label', { class: 'opt' }, el('input', { type: 'radio', name: q.id, value: j, onchange: () => {
      navBtns[i].classList.add('done');
      answeredEl.textContent = `${form.querySelectorAll('input:checked').length}/${list.length} câu đã làm`;
    } }), el('span', {}, o))))));
  const submitBtn = el('button', { class: 'btn primary', type: 'button', onclick: () => finish(false) }, 'Nộp bài');

  async function finish(auto) {
    if (submitted) return;
    const left = list.length - form.querySelectorAll('input:checked').length;
    if (!auto && left && !confirm(`Còn ${left} câu chưa làm. Nộp bài luôn?`)) return;
    submitted = true; clearInterval(examTimer); submitBtn.disabled = true;
    const answers = {};
    list.forEach(q => { const c = form.querySelector(`input[name="${q.id}"]:checked`); if (c) answers[q.id] = Number(c.value); });
    const secs = Math.min(limit, Math.round((Date.now() - started) / 1000));
    const { data, error } = await sb.rpc('grade_exam', { p_ids: list.map(q => q.id), p_answers: answers, p_seconds: secs, p_subjects: subjLabel });
    if (error) { submitted = false; submitBtn.disabled = false; return toast(error.message, true); }
    form.querySelectorAll('input').forEach(i => (i.disabled = true));
    list.forEach((q, i) => {
      const div = document.getElementById('eq' + i), correct = data.correct[q.id], pick = answers[q.id];
      div.querySelectorAll('.opt').forEach((opt, j) => { opt.classList.toggle('right', j === correct); opt.classList.toggle('wrong', j === pick && j !== correct); });
      navBtns[i].className = 'qnav ' + (pick === correct ? 'ok' : 'bad');
      if (pick !== correct) div.append(el('p', { class: 'hint' }, pick == null ? 'Bạn bỏ trống câu này. ' : '', 'Ôn lại: ', el('a', { href: '#/watch/' + q.lecture_id, class: 'link' }, q.lectures.title)));
    });
    const pct = Math.round(data.score / data.total * 100);
    bar.replaceChildren(el('div', { class: 'exam-result' },
      el('b', { class: 'big-num' }, `${data.score}/${data.total}`), el('span', {}, ` câu đúng · ${pct}% · làm trong ${mmss(secs)} ${auto ? '(hết giờ, tự nộp)' : ''}`)),
      el('div', { class: 'actions' }, el('a', { class: 'btn primary', href: '#/exam', onclick: () => setTimeout(renderExam) }, 'Thi đề khác')));
    toast(pct >= 80 ? 'Xuất sắc! 🎉' : pct >= 50 ? 'Đạt yêu cầu 👍' : 'Cần ôn thêm nhé 💪');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const bar = el('div', { class: 'exam-bar' }, el('div', {}, '⏱ ', timerEl, ' · ', answeredEl), submitBtn);
  app.replaceChildren(pageHead('📝 Đang thi thử', `${subjLabel} · ${list.length} câu · ${Math.round(limit / 60)} phút`),
    bar, el('div', { class: 'qnavs' }, navBtns), form, el('p', { style: 'text-align:center' }, el('button', { class: 'btn primary', type: 'button', onclick: () => finish(false) }, 'Nộp bài')));
  clearInterval(examTimer);
  examTimer = setInterval(() => {
    if (!document.body.contains(timerEl)) return clearInterval(examTimer);
    const left = limit - Math.round((Date.now() - started) / 1000);
    timerEl.textContent = mmss(Math.max(0, left));
    timerEl.classList.toggle('warn', left <= 60);
    if (left <= 0) finish(true);
  }, 1000);
}

// ---------------- ATLAS HÌNH ẢNH ----------------
const ATLAS_CATS = ['Giải phẫu', 'Mô học', 'X-quang', 'CT / MRI', 'Siêu âm', 'Giải phẫu bệnh', 'Khác'];
let atlasCat = '';
async function renderAtlas(q = '') {
  document.title = 'Atlas · ' + CFG.SITE_NAME;
  const items = check(await sb.from('atlas_images').select('id,title,subject,category,image_path,annotations,created_at').order('created_at', { ascending: false }));
  const ql = q.toLowerCase();
  const list = items.filter(a => (!atlasCat || a.category === atlasCat) && (!ql || [a.title, a.subject, ...a.annotations.map(x => x.label)].join(' ').toLowerCase().includes(ql)));
  const urls = await signedUrls(list.map(a => a.image_path));
  const search = el('input', { class: 'input', type: 'search', placeholder: 'Tìm ảnh hoặc tên chi tiết...', value: q, style: 'max-width:320px' });
  search.onkeydown = e => { if (e.key === 'Enter') renderAtlas(search.value.trim()); };
  app.replaceChildren(
    pageHead('🖼 Atlas hình ảnh', 'Ảnh giải phẫu, mô học, X-quang... có ghi chú chỉ vào từng chi tiết.', search,
      isTeacher() && el('a', { class: 'btn primary', href: '#/atlas-edit' }, '＋ Thêm ảnh')),
    el('div', { class: 'chips', style: 'margin-top:16px' }, ['', ...ATLAS_CATS].map(c => el('button', { class: 'chip' + (c === atlasCat ? ' active' : ''),
      onclick: () => { atlasCat = c; renderAtlas(q); } }, c || 'Tất cả', c && ` (${items.filter(a => a.category === c).length})`))),
    list.length ? el('div', { class: 'grid' }, list.map(a => el('a', { class: 'card', href: '#/atlas/' + a.id },
      el('div', { class: 'thumb atlas-thumb', style: urls[a.image_path] ? `background-image:url("${urls[a.image_path]}")` : '' }),
      el('div', { class: 'card-body' }, el('div', { class: 'row' }, el('span', { class: 'tag' }, a.category), el('small', { class: 'muted' }, `${a.annotations.length} chú thích`)),
        el('h3', {}, a.title), el('p', { class: 'meta' }, a.subject)))))
      : el('div', { class: 'empty' }, 'Chưa có ảnh nào' + (atlasCat ? ` trong mục ${atlasCat}` : '') + '.'));
}

function pinLayer(img, pins, opts = {}) {
  const wrap = el('div', { class: 'atlas-wrap' }, img);
  const layer = el('div', { class: 'pins' });
  pins.forEach((p, i) => {
    const pin = el('button', { type: 'button', class: 'pin', style: `left:${p.x}%;top:${p.y}%`, title: opts.quiz ? 'Bấm để xem' : p.label,
      onclick: e => { e.stopPropagation(); opts.onPin?.(i, pin); } }, i + 1);
    if (opts.labels && !opts.quiz) pin.append(el('span', { class: 'pin-label' + (p.x > 60 ? ' left' : '') }, p.label));
    layer.append(pin);
  });
  wrap.append(layer);
  return wrap;
}

async function renderAtlasView(id) {
  const a = (await sb.from('atlas_images').select('*').eq('id', id).maybeSingle()).data;
  if (!a) return app.replaceChildren(el('div', { class: 'empty' }, 'Không tìm thấy ảnh.'));
  document.title = a.title + ' · Atlas';
  const [url, ppl] = await Promise.all([signedUrl(a.image_path), people()]);
  let mode = 'labels';
  const box = el('div'), listBox = el('div');
  const draw = () => {
    const quiz = mode === 'quiz';
    let revealed = 0;
    const items = a.annotations.map((p, i) => el('li', { 'data-i': i, class: quiz ? 'hidden-label' : '', onclick: () => highlight(i) },
      el('span', { class: 'num' }, i + 1), el('div', {}, el('b', {}, quiz ? '???' : p.label), !quiz && p.note && el('small', { class: 'muted' }, p.note))));
    const highlight = i => {
      box.querySelectorAll('.pin').forEach((x, j) => x.classList.toggle('active', j === i));
      items.forEach((x, j) => x.classList.toggle('active', j === i));
      if (quiz && items[i].classList.contains('hidden-label')) {
        items[i].classList.remove('hidden-label'); revealed++;
        items[i].querySelector('b').textContent = a.annotations[i].label;
        if (a.annotations[i].note) items[i].lastChild.append(el('small', { class: 'muted' }, a.annotations[i].note));
        score.textContent = `Đã xem ${revealed}/${a.annotations.length}`;
      }
    };
    const score = el('small', { class: 'muted' }, quiz ? `Nhìn số trên ảnh, tự nhớ tên rồi bấm để kiểm tra. Đã xem 0/${a.annotations.length}` : '');
    box.replaceChildren(pinLayer(el('img', { src: url, alt: a.title, class: 'atlas-img' }), a.annotations, { labels: showLabels.checked, quiz, onPin: highlight }));
    listBox.replaceChildren(el('div', { class: 'panel' }, el('h2', { style: 'margin-top:0' }, `Chú thích (${a.annotations.length})`), score,
      el('ol', { class: 'legend' }, items)));
  };
  const showLabels = el('input', { type: 'checkbox', checked: true, onchange: () => draw() });
  const modeBtns = [['labels', '👁 Xem chú thích'], ['quiz', '🧠 Tự kiểm tra']].map(([m, t]) =>
    el('button', { class: 'btn' + (m === mode ? ' primary' : ''), onclick: e => { mode = m; modeBtns.forEach(b => b.classList.toggle('primary', b === e.currentTarget)); draw(); } }, t));
  app.replaceChildren(
    el('p', {}, el('a', { href: '#/atlas', class: 'muted' }, '← Atlas')),
    el('div', { class: 'watch' },
      el('div', {},
        el('div', { class: 'row', style: 'margin-bottom:10px' }, el('div', { class: 'actions' }, modeBtns),
          el('label', { class: 'check' }, showLabels, 'Hiện nhãn trên ảnh')),
        box,
        el('h1', {}, a.title),
        el('div', { class: 'row' }, el('p', { class: 'meta' }, el('span', { class: 'tag' }, a.category), ' ', [a.subject, ppl[a.teacher_id]?.full_name, fmtDate(a.created_at)].filter(Boolean).join(' · ')),
          canEditRow(a) && el('div', { class: 'actions' }, el('a', { class: 'btn', href: '#/atlas-edit/' + id }, '✎ Sửa'),
            el('button', { class: 'btn danger', onclick: async () => {
              if (!confirm('Xoá ảnh này?')) return;
              const { error } = await sb.from('atlas_images').delete().eq('id', id);
              if (error) return toast(error.message, true);
              await sb.storage.from(BUCKET).remove([a.image_path]); toast('Đã xoá'); location.hash = '#/atlas';
            } }, 'Xoá'))),
        a.description && el('div', { class: 'panel desc' }, a.description)),
      el('aside', { class: 'side' }, listBox)));
  draw();
}

async function renderAtlasEdit(id) {
  if (!isTeacher()) { location.hash = '#/atlas'; return; }
  let a = null;
  if (id) {
    a = (await sb.from('atlas_images').select('*').eq('id', id).maybeSingle()).data;
    if (!a || !canEditRow(a)) return app.replaceChildren(el('div', { class: 'empty' }, 'Bạn không có quyền sửa ảnh này.'));
  }
  let pins = a ? a.annotations.map(p => ({ ...p })) : [];
  let imgUrl = a ? await signedUrl(a.image_path) : null, imgFile = null;
  const f = {
    title: el('input', { type: 'text', value: a?.title || '', placeholder: 'VD: Tim - mặt trước' }),
    subject: el('input', { type: 'text', value: a?.subject || '', placeholder: 'VD: Giải phẫu' }),
    category: el('select', {}, ATLAS_CATS.map(c => el('option', { value: c, selected: (a?.category || 'Giải phẫu') === c }, c))),
    desc: el('textarea', { placeholder: 'Mô tả, nguồn ảnh...' }),
    file: el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }),
  };
  f.desc.value = a?.description || '';
  const stage = el('div'), rows = el('div');
  const draw = () => {
    if (!imgUrl) { stage.replaceChildren(el('div', { class: 'drop' }, 'Chọn ảnh ở trên để bắt đầu chấm chú thích.')); rows.replaceChildren(); return; }
    const img = el('img', { src: imgUrl, class: 'atlas-img', alt: '' });
    const wrap = pinLayer(img, pins, { labels: true, onPin: i => rows.querySelectorAll('input.lbl')[i]?.focus() });
    wrap.classList.add('editing');
    wrap.onclick = e => {
      const r = img.getBoundingClientRect();
      const x = +((e.clientX - r.left) / r.width * 100).toFixed(2), y = +((e.clientY - r.top) / r.height * 100).toFixed(2);
      if (x < 0 || x > 100 || y < 0 || y > 100) return;
      pins.push({ x, y, label: '', note: '' }); draw();
      setTimeout(() => [...rows.querySelectorAll('input.lbl')].pop()?.focus());
    };
    stage.replaceChildren(el('p', { class: 'hint' }, '👆 Bấm vào chỗ cần chú thích trên ảnh để cắm ghim, rồi gõ tên chi tiết ở danh sách bên dưới.'), wrap);
    rows.replaceChildren(...pins.map((p, i) => el('div', { class: 'optrow' },
      el('span', { class: 'num' }, i + 1),
      el('input', { type: 'text', class: 'lbl', value: p.label, placeholder: 'Tên chi tiết *', oninput: e => { p.label = e.target.value; const sp = stage.querySelectorAll('.pin')[i]?.querySelector('.pin-label'); if (sp) sp.textContent = p.label; } }),
      el('input', { type: 'text', value: p.note || '', placeholder: 'Ghi chú (không bắt buộc)', oninput: e => (p.note = e.target.value) }),
      el('button', { type: 'button', class: 'btn ghost small', onclick: () => { pins.splice(i, 1); draw(); } }, '✕'))));
  };
  f.file.onchange = () => { imgFile = f.file.files[0]; if (imgFile) { imgUrl = URL.createObjectURL(imgFile); if (!f.title.value) f.title.value = imgFile.name.replace(/\.[^.]+$/, ''); draw(); } };
  const msg = el('div', { class: 'msg' });
  const submit = el('button', { class: 'btn primary', type: 'submit' }, id ? 'Lưu thay đổi' : 'Đăng ảnh');
  const form = el('form', { class: 'form', style: 'max-width:900px' },
    el('label', {}, 'Tên ảnh *'), f.title,
    el('div', { class: 'row', style: 'gap:12px;align-items:flex-end' },
      el('div', { style: 'flex:1' }, el('label', {}, 'Môn học'), f.subject), el('div', { style: 'flex:1' }, el('label', {}, 'Loại ảnh'), f.category)),
    el('label', {}, a ? 'Thay ảnh (không bắt buộc)' : 'Ảnh *'), f.file,
    el('div', { class: 'hint' }, `Tối đa ${CFG.MAX_FILE_MB} MB. Chỉ dùng ảnh bạn có quyền chia sẻ.`),
    el('label', {}, 'Chú thích trên ảnh'), stage, rows,
    el('label', {}, 'Mô tả'), f.desc, msg, el('p', {}, submit));
  form.onsubmit = async e => {
    e.preventDefault();
    const setMsg = (t, c = '') => { msg.className = 'msg ' + c; msg.textContent = t; };
    if (!f.title.value.trim()) return setMsg('Vui lòng nhập tên ảnh.', 'err');
    if (!imgUrl) return setMsg('Vui lòng chọn ảnh.', 'err');
    if (imgFile && imgFile.size > CFG.MAX_FILE_MB * 1024 * 1024) return setMsg(`Ảnh lớn hơn ${CFG.MAX_FILE_MB} MB.`, 'err');
    const clean = pins.filter(p => p.label.trim()).map(p => ({ x: p.x, y: p.y, label: p.label.trim(), note: (p.note || '').trim() }));
    submit.disabled = true; setMsg('Đang lưu...');
    try {
      let image_path = a?.image_path;
      if (imgFile) { image_path = newPath(imgFile); check(await sb.storage.from(BUCKET).upload(image_path, imgFile, { contentType: imgFile.type })); }
      const row = { title: f.title.value.trim(), subject: f.subject.value.trim() || 'Khác', category: f.category.value, description: f.desc.value, image_path, annotations: clean };
      let newId = id;
      if (id) check(await sb.from('atlas_images').update(row).eq('id', id));
      else newId = check(await sb.from('atlas_images').insert({ ...row, teacher_id: me.id }).select('id').single()).id;
      if (a && imgFile) await sb.storage.from(BUCKET).remove([a.image_path]);
      toast('Đã lưu ảnh'); location.hash = '#/atlas/' + newId;
    } catch (err) { setMsg(err.message || String(err), 'err'); submit.disabled = false; }
  };
  app.replaceChildren(el('h1', {}, id ? 'Sửa ảnh atlas' : 'Thêm ảnh atlas'), form);
  draw();
}

// ---------------- CA LÂM SÀNG ----------------
async function renderCases() {
  document.title = 'Ca lâm sàng · ' + CFG.SITE_NAME;
  const [cases, attempts, ppl] = await Promise.all([
    sb.from('clinical_cases').select('id,title,subject,presentation,steps,teacher_id,created_at').order('created_at', { ascending: false }).then(check),
    sb.from('case_attempts').select('case_id,score,max_score').eq('user_id', me.id).then(check),
    people(),
  ]);
  const best = {};
  attempts.forEach(t => { if (!best[t.case_id] || t.score > best[t.case_id].score) best[t.case_id] = t; });
  app.replaceChildren(
    pageHead('🩺 Ca lâm sàng', 'Đọc bệnh cảnh, chọn từng bước chẩn đoán và điều trị. Mỗi lựa chọn được chấm điểm và giải thích.',
      isTeacher() && el('a', { class: 'btn primary', href: '#/case-edit' }, '＋ Soạn ca mới')),
    cases.length ? el('div', { class: 'grid', style: 'margin-top:16px' }, cases.map(c => el('a', { class: 'card case-card', href: '#/case/' + c.id },
      el('div', { class: 'card-body' },
        el('div', { class: 'row' }, el('span', { class: 'tag' }, c.subject), best[c.id] ? el('span', { class: 'rating-mini' }, `Cao nhất ${best[c.id].score}/${best[c.id].max_score}`) : el('small', { class: 'muted' }, 'Chưa làm')),
        el('h3', {}, c.title),
        el('p', { class: 'case-intro' }, c.presentation),
        el('p', { class: 'meta' }, [`${c.steps.length} bước`, ppl[c.teacher_id]?.full_name, fmtDate(c.created_at)].filter(Boolean).join(' · '))))))
      : el('div', { class: 'empty', style: 'margin-top:16px' }, 'Chưa có ca lâm sàng nào.'));
}

async function renderCase(id) {
  const c = (await sb.from('clinical_cases').select('*').eq('id', id).maybeSingle()).data;
  if (!c) return app.replaceChildren(el('div', { class: 'empty' }, 'Không tìm thấy ca lâm sàng.'));
  document.title = c.title + ' · Ca lâm sàng';
  const ppl = await people();
  const max = c.steps.reduce((s, st) => s + Math.max(0, ...st.options.map(o => Number(o.points) || 0)), 0);
  let total = 0;
  const flow = el('div');
  const scoreEl = el('b', {}, `0/${max}`);

  const showStep = i => {
    if (i >= c.steps.length) {
      sb.from('case_attempts').insert({ case_id: id, user_id: me.id, score: total, max_score: max }).then(({ error }) => error && toast(error.message, true));
      const pct = max ? Math.round(total / max * 100) : 100;
      flow.append(el('div', { class: 'panel case-end' },
        el('h2', { style: 'margin-top:0' }, '🏁 Kết thúc ca'),
        el('p', {}, el('b', { class: 'big-num' }, `${total}/${max}`), ` điểm · ${pct}% ${pct >= 80 ? '🎉' : ''}`),
        c.conclusion && el('div', { class: 'desc' }, c.conclusion),
        el('p', {}, el('button', { class: 'btn primary', onclick: () => renderCase(id) }, '↻ Làm lại'), ' ', el('a', { class: 'btn', href: '#/cases' }, 'Ca khác'))));
      flow.lastChild.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const st = c.steps[i];
    const top = Math.max(0, ...st.options.map(o => Number(o.points) || 0));
    const opts = st.options.map((o, j) => el('button', { class: 'case-opt', onclick: () => pick(j) }, el('span', {}, o.text)));
    const result = el('div');
    const pick = j => {
      opts.forEach(b => (b.disabled = true));
      const got = Number(st.options[j].points) || 0;
      total += got; scoreEl.textContent = `${total}/${max}`;
      st.options.forEach((o, k) => {
        const p = Number(o.points) || 0;
        opts[k].classList.add(p === top ? 'best' : p > 0 ? 'ok' : 'bad');
        if (k === j) opts[k].classList.add('picked');
        opts[k].append(el('small', { class: 'pts' }, `${p} điểm`), o.feedback ? el('div', { class: 'fb' }, o.feedback) : '');
      });
      result.replaceChildren(el('p', { class: 'msg ' + (got === top ? 'ok' : 'err') }, got === top ? `✓ Chính xác, +${got} điểm` : `Bạn được ${got}/${top} điểm. Xem giải thích từng lựa chọn ở trên.`),
        el('button', { class: 'btn primary', onclick: e => { e.target.remove(); showStep(i + 1); } }, i + 1 < c.steps.length ? 'Bước tiếp theo →' : 'Xem kết quả'));
    };
    flow.append(el('div', { class: 'panel case-step' },
      el('div', { class: 'ol-head' }, `BƯỚC ${i + 1}/${c.steps.length}`),
      st.info && el('div', { class: 'case-info' }, st.info),
      el('h3', {}, st.prompt),
      el('div', { class: 'case-opts' }, opts), result));
    if (i > 0) flow.lastChild.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  app.replaceChildren(
    el('p', {}, el('a', { href: '#/cases', class: 'muted' }, '← Ca lâm sàng')),
    el('div', { class: 'row' }, el('h1', { style: 'margin:0' }, c.title),
      el('div', { class: 'actions' }, el('span', { class: 'score-pill' }, 'Điểm: ', scoreEl),
        canEditRow(c) && el('a', { class: 'btn', href: '#/case-edit/' + id }, '✎ Sửa'),
        canEditRow(c) && el('button', { class: 'btn danger', onclick: async () => {
          if (!confirm('Xoá ca lâm sàng này?')) return;
          const { error } = await sb.from('clinical_cases').delete().eq('id', id);
          if (error) return toast(error.message, true);
          toast('Đã xoá'); location.hash = '#/cases';
        } }, 'Xoá'))),
    el('p', { class: 'meta' }, el('span', { class: 'tag' }, c.subject), ' ', [ppl[c.teacher_id]?.full_name, `${c.steps.length} bước`].filter(Boolean).join(' · ')),
    el('div', { class: 'panel case-present' }, el('div', { class: 'ol-head' }, 'BỆNH CẢNH'), el('div', { class: 'desc' }, c.presentation)),
    flow);
  if (c.steps.length) showStep(0); else flow.append(el('div', { class: 'empty' }, 'Ca này chưa có bước nào.'));
}

async function renderCaseEdit(id) {
  if (!isTeacher()) { location.hash = '#/cases'; return; }
  let c = null;
  if (id) {
    c = (await sb.from('clinical_cases').select('*').eq('id', id).maybeSingle()).data;
    if (!c || !canEditRow(c)) return app.replaceChildren(el('div', { class: 'empty' }, 'Bạn không có quyền sửa ca này.'));
  }
  const f = {
    title: el('input', { type: 'text', value: c?.title || '', placeholder: 'VD: Nam 58 tuổi đau ngực cấp' }),
    subject: el('input', { type: 'text', value: c?.subject || '', placeholder: 'VD: Tim mạch' }),
    present: el('textarea', { placeholder: 'Lý do vào viện, bệnh sử, tiền sử, khám lâm sàng...', style: 'min-height:140px' }),
    concl: el('textarea', { placeholder: 'Chẩn đoán cuối cùng, bài học rút ra...' }),
  };
  f.present.value = c?.presentation || ''; f.concl.value = c?.conclusion || '';
  const stepsBox = el('div');
  const addStep = (st = { prompt: '', info: '', options: [{ text: '', points: 10, feedback: '' }, { text: '', points: 0, feedback: '' }] }) => {
    const opts = el('div');
    const addOpt = (o = { text: '', points: 0, feedback: '' }) => opts.append(el('div', { class: 'case-optedit' },
      el('input', { type: 'text', class: 'o-text', value: o.text, placeholder: 'Lựa chọn' }),
      el('input', { type: 'number', class: 'o-pts', value: o.points, min: 0, max: 10, title: 'Điểm (0 đến 10)' }),
      el('input', { type: 'text', class: 'o-fb', value: o.feedback || '', placeholder: 'Giải thích khi chọn phương án này' }),
      el('button', { type: 'button', class: 'btn ghost small', onclick: e => e.target.closest('.case-optedit').remove() }, '✕')));
    st.options.forEach(addOpt);
    stepsBox.append(el('div', { class: 'qedit step-edit' },
      el('div', { class: 'row' }, el('b', { class: 'step-no' }, 'Bước'), el('button', { type: 'button', class: 'btn danger small', onclick: e => { e.target.closest('.step-edit').remove(); renum(); } }, 'Xoá bước')),
      el('textarea', { class: 'input s-info', placeholder: 'Thông tin mới ở bước này (kết quả xét nghiệm, diễn tiến...). Không bắt buộc.', rows: 2, style: 'margin-top:6px' }, st.info || ''),
      el('input', { type: 'text', class: 'input s-prompt', value: st.prompt, placeholder: 'Câu hỏi của bước, VD: Xét nghiệm nào cần làm ngay?', style: 'margin-top:6px' }),
      el('div', { class: 'hint' }, 'Lựa chọn · Điểm (0 đến 10, cao nhất là đáp án tốt nhất) · Giải thích'),
      opts, el('button', { type: 'button', class: 'btn ghost small', onclick: () => addOpt() }, '+ Thêm lựa chọn')));
    stepsBox.lastChild.querySelector('.s-info').value = st.info || '';
    renum();
  };
  const renum = () => stepsBox.querySelectorAll('.step-no').forEach((b, i) => (b.textContent = `Bước ${i + 1}`));
  (c?.steps?.length ? c.steps : [undefined]).forEach(s => addStep(s));
  const msg = el('div', { class: 'msg' });
  const submit = el('button', { class: 'btn primary', type: 'submit' }, id ? 'Lưu thay đổi' : 'Đăng ca lâm sàng');
  const form = el('form', { class: 'form', style: 'max-width:900px' },
    el('label', {}, 'Tên ca *'), f.title, el('label', {}, 'Chuyên khoa / môn'), f.subject,
    el('label', {}, 'Bệnh cảnh ban đầu *'), f.present,
    el('label', {}, 'Các bước xử trí'), stepsBox,
    el('button', { type: 'button', class: 'btn', onclick: () => addStep() }, '+ Thêm bước'),
    el('label', {}, 'Kết luận (hiện khi học viên làm xong)'), f.concl, msg, el('p', {}, submit));
  form.onsubmit = async e => {
    e.preventDefault();
    const setMsg = (t, cl = '') => { msg.className = 'msg ' + cl; msg.textContent = t; };
    const steps = [...stepsBox.querySelectorAll('.step-edit')].map(d => ({
      prompt: d.querySelector('.s-prompt').value.trim(), info: d.querySelector('.s-info').value.trim(),
      options: [...d.querySelectorAll('.case-optedit')].map(o => ({ text: o.querySelector('.o-text').value.trim(),
        points: Math.max(0, Math.min(10, Number(o.querySelector('.o-pts').value) || 0)), feedback: o.querySelector('.o-fb').value.trim() })).filter(o => o.text),
    })).filter(s => s.prompt);
    if (!f.title.value.trim() || !f.present.value.trim()) return setMsg('Cần có tên ca và bệnh cảnh.', 'err');
    if (!steps.length) return setMsg('Cần ít nhất 1 bước có câu hỏi.', 'err');
    const bad = steps.findIndex(s => s.options.length < 2);
    if (bad >= 0) return setMsg(`Bước ${bad + 1} cần ít nhất 2 lựa chọn.`, 'err');
    submit.disabled = true;
    const row = { title: f.title.value.trim(), subject: f.subject.value.trim() || 'Khác', presentation: f.present.value, steps, conclusion: f.concl.value };
    try {
      let newId = id;
      if (id) check(await sb.from('clinical_cases').update(row).eq('id', id));
      else newId = check(await sb.from('clinical_cases').insert({ ...row, teacher_id: me.id }).select('id').single()).id;
      toast('Đã lưu ca lâm sàng'); location.hash = '#/case/' + newId;
    } catch (err) { setMsg(err.message || String(err), 'err'); submit.disabled = false; }
  };
  app.replaceChildren(el('h1', {}, id ? 'Sửa ca lâm sàng' : 'Soạn ca lâm sàng'), form);
}

// =============================================================
// CẬP NHẬT 4: KHOÁ HỌC · GHI CHÚ THEO MỐC · XẾP HẠNG · THÔNG BÁO · THỐNG KÊ · PHỤ ĐỀ
// =============================================================
const natCmp = (a, b) => String(a).localeCompare(String(b), 'vi', { numeric: true });
const hms = sec => { sec = Math.max(0, Math.floor(sec || 0)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s2 = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s2).padStart(2, '0'); };
const enc = encodeURIComponent;
function toVtt(txt) {
  txt = String(txt).replace(/^\uFEFF/, '').replace(/\r/g, '');
  if (/^WEBVTT/.test(txt)) return txt;
  return 'WEBVTT\n\n' + txt.replace(/(\d{1,2}:\d\d:\d\d),(\d{3})/g, '$1.$2');
}

// ---------------- Thanh tốc độ phát + phụ đề ----------------
function playerBar(video, l) {
  const speeds = [0.75, 1, 1.25, 1.5, 1.75, 2];
  let cur = Number(localStorage.getItem('vh_speed')) || 1;
  const btns = speeds.map(v => el('button', { type: 'button', class: 'sp', onclick: () => setSpeed(v) }, String(v).replace('.', ',') + '×'));
  const setSpeed = v => {
    cur = v; video.defaultPlaybackRate = v; video.playbackRate = v;
    try { localStorage.setItem('vh_speed', v); } catch {}
    btns.forEach((b, i) => b.classList.toggle('on', speeds[i] === v));
  };
  setSpeed(cur);
  video.addEventListener('loadedmetadata', () => setSpeed(cur));
  const bar = el('div', { class: 'player-bar' }, el('span', { class: 'pb-l' }, 'Tốc độ'), el('div', { class: 'speeds' }, btns));
  if (l.subtitle_path) {
    const cc = el('button', { type: 'button', class: 'sp cc', disabled: true, title: 'Bật/tắt phụ đề' }, 'CC Phụ đề');
    bar.append(cc);
    (async () => {
      const url = await signedUrl(l.subtitle_path, 3600);
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const src = URL.createObjectURL(new Blob([toVtt(await res.text())], { type: 'text/vtt' }));
      const tr = el('track', { kind: 'subtitles', srclang: 'vi', label: 'Tiếng Việt', src, default: true });
      video.append(tr);
      let on = localStorage.getItem('vh_cc') !== '0';
      const apply = () => { for (const t of video.textTracks) t.mode = on ? 'showing' : 'hidden'; cc.classList.toggle('on', on); };
      tr.addEventListener('load', apply); setTimeout(apply, 400);
      cc.disabled = false;
      cc.onclick = () => { on = !on; try { localStorage.setItem('vh_cc', on ? '1' : '0'); } catch {} apply(); };
    })().catch(() => { cc.textContent = 'Không tải được phụ đề'; });
  }
  return bar;
}

// ---------------- Ghi chú theo mốc video ----------------
async function renderNotes(lectureId, box, video) {
  const { data, error } = await sb.from('video_notes').select('*').eq('lecture_id', lectureId).eq('user_id', me.id).order('t');
  if (error || !box) return;
  let notes = data || [], tAt = null;
  const input = el('input', { type: 'text', class: 'input', maxlength: 1000, placeholder: 'Gõ ghi chú cho đoạn đang xem rồi bấm Enter…' });
  const at = el('button', { type: 'submit', class: 'btn primary' }, '📌 Ghi tại 00:00');
  const upd = () => (at.textContent = '📌 Ghi tại ' + hms(tAt ?? video.currentTime));
  video.addEventListener('timeupdate', upd);
  input.addEventListener('input', () => { if (tAt == null && input.value) { tAt = video.currentTime || 0; upd(); } if (!input.value) { tAt = null; upd(); } });
  const list = el('div', { class: 'notes-list' });
  const seek = t => { video.currentTime = t; video.play().catch(() => {}); video.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const draw = () => list.replaceChildren(...(notes.length ? notes.map(n => el('div', { class: 'note-row' },
    el('button', { type: 'button', class: 'ts', title: 'Xem lại đoạn này', onclick: () => seek(n.t) }, '▶ ' + hms(n.t)),
    el('span', { class: 'nb' }, n.body),
    el('button', { type: 'button', class: 'btn ghost small', title: 'Xoá ghi chú', onclick: async () => {
      const { error: e } = await sb.from('video_notes').delete().eq('id', n.id);
      if (e) return toast(e.message, true);
      notes = notes.filter(x => x !== n); draw();
    } }, '✕')))
    : [el('p', { class: 'muted' }, 'Chưa có ghi chú. Đang xem tới đoạn quan trọng thì gõ ghi chú và bấm Enter. Lần sau bấm vào mốc giờ để nhảy đúng đoạn đó.')]));
  const form = el('form', { class: 'note-form', onsubmit: async e => {
    e.preventDefault();
    const body = input.value.trim();
    if (!body) return input.focus();
    const t = Math.floor(tAt ?? video.currentTime ?? 0);
    const { data: row, error: e2 } = await sb.from('video_notes').insert({ lecture_id: lectureId, user_id: me.id, t, body }).select().single();
    if (e2) return toast(e2.message, true);
    notes = [...notes, row].sort((a, b) => a.t - b.t);
    input.value = ''; tAt = null; upd(); draw();
  } }, input, at);
  box.replaceChildren(el('div', { class: 'panel notes-panel' },
    el('h2', { style: 'margin-top:0' }, '📌 Ghi chú của tôi ', el('small', { class: 'muted' }, '· chỉ mình bạn thấy')), form, list));
  draw();
}

async function renderMyNotes(box) {
  const { data, error } = await sb.from('video_notes').select('id,t,body,lecture_id,created_at,lectures(title,subject)')
    .eq('user_id', me.id).order('created_at', { ascending: false }).limit(300);
  if (error || !data?.length || !box) return;
  const by = new Map();
  data.forEach(n => { if (!by.has(n.lecture_id)) by.set(n.lecture_id, []); by.get(n.lecture_id).push(n); });
  box.replaceChildren(el('h2', {}, `📌 Ghi chú theo mốc video (${data.length})`),
    el('div', { class: 'my-notes' }, [...by.entries()].map(([lid, ns]) => el('div', { class: 'panel' },
      el('div', { class: 'row' }, el('a', { href: '#/watch/' + lid }, el('b', {}, ns[0].lectures?.title || 'Bài giảng')), el('span', { class: 'tag' }, ns[0].lectures?.subject || '')),
      ns.sort((a, b) => a.t - b.t).map(n => el('div', { class: 'note-row' },
        el('a', { class: 'ts', href: `#/watch/${lid}/${Math.floor(n.t)}` }, '▶ ' + hms(n.t)), el('span', { class: 'nb' }, n.body)))))));
}

// ---------------- Khoá học: Môn > Chương > Bài ----------------
const NOCHAP = 'Chưa xếp chương';
function courseTree(list) {
  const map = new Map();
  for (const l of list) { const c = (l.chapter || '').trim() || NOCHAP; if (!map.has(c)) map.set(c, []); map.get(c).push(l); }
  const lessonCmp = (a, b) => ((a.lesson_no || 1e6) - (b.lesson_no || 1e6)) || (new Date(a.created_at) - new Date(b.created_at));
  return [...map.entries()].sort(([a], [b]) => (a === NOCHAP) - (b === NOCHAP) || natCmp(a, b))
    .map(([name, ls]) => ({ name, lessons: ls.sort(lessonCmp) }));
}
const flatCourse = tree => tree.flatMap(c => c.lessons);
const statusNote = l => l.status === 'live' ? '● Đang live' : l.status === 'outline' ? 'Chưa quay' : '';

async function renderCourses() {
  document.title = 'Khoá học · ' + CFG.SITE_NAME;
  const [lectures, prog, ppl] = await Promise.all([
    sb.from('lectures').select(LIST_COLS).then(check),
    sb.from('progress').select('lecture_id,completed').eq('user_id', me.id).then(check),
    people(),
  ]);
  const done = new Set(prog.filter(p => p.completed).map(p => p.lecture_id));
  const started = new Set(prog.map(p => p.lecture_id));
  const bySubj = {};
  lectures.forEach(l => (bySubj[l.subject] ||= []).push(l));
  const subjects = Object.keys(bySubj).sort((a, b) => bySubj[b].length - bySubj[a].length || natCmp(a, b));
  const cards = subjects.map(s => {
    const tree = courseTree(bySubj[s]);
    const pub = flatCourse(tree).filter(l => l.status === 'published');
    const d = pub.filter(l => done.has(l.id)).length;
    const pct = pub.length ? Math.round(d / pub.length * 100) : 0;
    const next = pub.find(l => !done.has(l.id));
    const teachers = [...new Set(bySubj[s].map(l => l.teacher_id))].slice(0, 4);
    const [c1, c2] = subjColor(s).split(',');
    return el('a', { class: 'course-card', href: '#/course/' + enc(s), style: `--c1:${c1};--c2:${c2}` },
      el('div', { class: 'cc-top' }, el('small', {}, `${tree.filter(c => c.name !== NOCHAP).length} chương · ${bySubj[s].length} bài`), el('h3', {}, s)),
      el('div', { class: 'cc-body' },
        el('div', { class: 'cc-ppl' }, teachers.map(t => avatar(ppl[t])), el('span', { class: 'muted' }, teachers.map(t => ppl[t]?.full_name).filter(Boolean).slice(0, 2).join(', '))),
        el('div', { class: 'bar' }, el('div', { style: `width:${pct}%` })),
        el('div', { class: 'row' }, el('small', { class: 'muted' }, `${d}/${pub.length} bài · ${pct}%`),
          el('b', { class: 'cc-go' }, pct === 100 ? '✓ Hoàn thành' : next && started.has(next.id) || d ? 'Học tiếp ›' : 'Bắt đầu ›'))));
  });
  app.replaceChildren(pageHead('📚 Khoá học', 'Mỗi môn là một khoá học. Bài giảng được xếp theo chương và thứ tự bài.',
    isTeacher() && el('a', { class: 'btn primary', href: '#/upload' }, '＋ Đăng bài')),
  cards.length ? el('div', { class: 'course-grid' }, cards) : el('div', { class: 'empty' }, 'Chưa có khoá học nào.'));
}

async function renderCourse(subject) {
  document.title = subject + ' · ' + CFG.SITE_NAME;
  const [lectures, prog, ppl] = await Promise.all([
    sb.from('lectures').select(LIST_COLS).eq('subject', subject).then(check),
    sb.from('progress').select('lecture_id,completed').eq('user_id', me.id).then(check),
    people(),
  ]);
  if (!lectures.length) { app.replaceChildren(el('div', { class: 'empty' }, 'Khoá học này chưa có bài nào. ', el('a', { href: '#/courses' }, 'Xem các khoá khác'))); return; }
  const done = new Set(prog.filter(p => p.completed).map(p => p.lecture_id));
  const started = new Set(prog.map(p => p.lecture_id));
  const tree = courseTree(lectures);
  const flat = flatCourse(tree);
  const pub = flat.filter(l => l.status === 'published');
  const d = pub.filter(l => done.has(l.id)).length;
  const pct = pub.length ? Math.round(d / pub.length * 100) : 0;
  const next = pub.find(l => !done.has(l.id));
  const [c1, c2] = subjColor(subject).split(',');
  const canArrange = lectures.some(canEditRow);

  const head = el('div', { class: 'course-head', style: `--c1:${c1};--c2:${c2}` },
    el('a', { href: '#/courses', class: 'back' }, '← Tất cả khoá học'),
    el('h1', {}, subject),
    el('p', {}, `${tree.filter(c => c.name !== NOCHAP).length} chương · ${flat.length} bài · ${[...new Set(lectures.map(l => ppl[l.teacher_id]?.full_name).filter(Boolean))].join(', ')}`),
    el('div', { class: 'ch-prog' }, el('div', { class: 'bar' }, el('div', { style: `width:${pct}%` })), el('b', {}, `${pct}%`), el('small', {}, `${d}/${pub.length} bài đã học`)),
    el('div', { class: 'actions' },
      next ? el('a', { class: 'btn primary', href: '#/watch/' + next.id }, (d || started.has(next.id) ? '▶ Học tiếp: ' : '▶ Bắt đầu: ') + next.title)
        : pub.length ? el('span', { class: 'pill' }, '🎉 Bạn đã học xong khoá này') : null,
      canArrange && el('button', { class: 'btn', onclick: () => arrange(true) }, '⇅ Sắp xếp chương và bài')));

  const body = el('div', {});
  const drawView = () => body.replaceChildren(...tree.map((c, ci) => {
    const cp = c.lessons.filter(l => l.status === 'published');
    const cd = cp.filter(l => done.has(l.id)).length;
    let n = 0;
    return el('section', { class: 'chap' },
      el('div', { class: 'chap-h' }, el('span', { class: 'chap-i' }, c.name === NOCHAP ? '…' : ci + 1), el('h3', {}, c.name),
        el('small', { class: 'muted' }, `${cd}/${cp.length} bài`), el('div', { class: 'bar mini' }, el('div', { style: `width:${cp.length ? cd / cp.length * 100 : 0}%` }))),
      el('ol', { class: 'lessons' }, c.lessons.map(l => {
        const isDone = done.has(l.id); n++;
        return el('li', {}, el('a', { class: 'lesson' + (isDone ? ' done' : '') + (next && l.id === next.id ? ' next' : ''), href: '#/watch/' + l.id },
          el('span', { class: 'ls-st' }, isDone ? '✓' : started.has(l.id) ? '▶' : n),
          el('div', { class: 'ls-t' }, el('b', {}, l.title), el('small', {}, [ppl[l.teacher_id]?.full_name, `${l.views} lượt xem`].filter(Boolean).join(' · '))),
          statusNote(l) && el('span', { class: 'tag ' + (l.status === 'live' ? 'live' : 'warn') }, statusNote(l)),
          next && l.id === next.id && el('span', { class: 'ls-next' }, 'Bài tiếp theo')));
      })));
  }));

  function arrange(on) {
    if (!on) return drawView();
    const chapters = [...new Set(lectures.map(l => l.chapter).filter(Boolean))].sort(natCmp);
    const dl = el('datalist', { id: 'chapArr' }, chapters.map(c => el('option', { value: c })));
    const rows = flat.map(l => {
      const ok = canEditRow(l);
      const ch = el('input', { type: 'text', class: 'input', list: 'chapArr', value: l.chapter || '', placeholder: 'Tên chương', disabled: !ok });
      const no = el('input', { type: 'number', class: 'input', min: 0, max: 999, value: l.lesson_no || '', placeholder: 'Bài', disabled: !ok });
      return { l, ch, no, tr: el('tr', {}, el('td', {}, l.title, !ok && el('small', { class: 'muted' }, ' (bài của người khác)')), el('td', {}, ch), el('td', { style: 'width:110px' }, no)) };
    });
    const save = el('button', { class: 'btn primary', onclick: async () => {
      save.disabled = true;
      const changed = rows.filter(r => !r.ch.disabled && (r.ch.value.trim() !== (r.l.chapter || '') || (parseInt(r.no.value, 10) || 0) !== (r.l.lesson_no || 0)));
      try {
        for (const r of changed) check(await sb.from('lectures').update({ chapter: r.ch.value.trim(), lesson_no: Math.max(0, parseInt(r.no.value, 10) || 0) }).eq('id', r.l.id));
        toast(changed.length ? `Đã lưu thứ tự ${changed.length} bài` : 'Không có thay đổi');
        renderCourse(subject);
      } catch (e) { toast(e.message, true); save.disabled = false; }
    } }, 'Lưu thứ tự');
    body.replaceChildren(el('div', { class: 'panel' },
      el('p', { class: 'hint', style: 'margin-top:0' }, 'Gõ tên chương (bài cùng tên chương sẽ vào một nhóm) và số thứ tự bài trong chương. Chương được xếp theo số trong tên, ví dụ "Chương 1", "Chương 2".'),
      dl, el('div', { class: 'table-wrap' }, el('table', {}, el('tr', {}, el('th', {}, 'Bài giảng'), el('th', {}, 'Chương'), el('th', {}, 'Bài số')), rows.map(r => r.tr))),
      el('div', { class: 'actions', style: 'margin-top:12px' }, save, el('button', { class: 'btn ghost', onclick: () => arrange(false) }, 'Huỷ'))));
  }
  drawView();
  app.replaceChildren(head, body);
}

async function renderCourseNav(l, navBox, sideBox) {
  const [{ data }, { data: prog }] = await Promise.all([
    sb.from('lectures').select('id,title,chapter,lesson_no,status,created_at').eq('subject', l.subject),
    sb.from('progress').select('lecture_id,completed').eq('user_id', me.id),
  ]);
  if (!data || data.length < 2 || !navBox?.isConnected) return;
  const done = new Set((prog || []).filter(p => p.completed).map(p => p.lecture_id));
  const tree = courseTree(data), flat = flatCourse(tree);
  const i = flat.findIndex(x => x.id === l.id);
  const prev = flat[i - 1], next = flat[i + 1];
  const chap = tree.find(c => c.lessons.some(x => x.id === l.id));
  navBox.replaceChildren(el('div', { class: 'course-nav' },
    prev ? el('a', { class: 'btn small', href: '#/watch/' + prev.id, title: prev.title }, '‹ Bài trước') : el('span'),
    el('a', { class: 'cn-mid', href: '#/course/' + enc(l.subject) }, '📚 ', el('b', {}, l.subject), el('small', {}, ` · ${chap?.name === NOCHAP ? '' : chap?.name + ' · '}bài ${i + 1}/${flat.length}`)),
    next ? el('a', { class: 'btn small primary', href: '#/watch/' + next.id, title: next.title }, 'Bài tiếp ›') : el('span')));
  sideBox.replaceChildren(el('div', { class: 'panel course-side' },
    el('a', { href: '#/course/' + enc(l.subject) }, el('h3', {}, '📚 Khoá ' + l.subject)),
    tree.map(c => el('details', { class: 'cs-chap', open: c === chap }, el('summary', {}, c.name, el('small', { class: 'muted' }, ` ${c.lessons.filter(x => done.has(x.id)).length}/${c.lessons.length}`)),
      el('ol', {}, c.lessons.map(x => el('li', { class: (x.id === l.id ? 'cur ' : '') + (done.has(x.id) ? 'done' : '') },
        el('a', { href: '#/watch/' + x.id }, done.has(x.id) ? '✓ ' : '', x.title))))))));
}

// ---------------- Xếp hạng & huy hiệu ----------------
const BADGES = [
  { icon: '🔥', name: 'Khởi động', desc: 'Học 3 ngày liên tiếp', goal: 3, val: r => r.max_streak },
  { icon: '⚡', name: 'Bền bỉ', desc: 'Học 7 ngày liên tiếp', goal: 7, val: r => r.max_streak },
  { icon: '🌋', name: 'Không ngày nghỉ', desc: 'Học 30 ngày liên tiếp', goal: 30, val: r => r.max_streak },
  { icon: '📗', name: 'Bài đầu tiên', desc: 'Học xong 1 bài', goal: 1, val: r => r.lessons },
  { icon: '📚', name: 'Mọt sách', desc: 'Học xong 10 bài', goal: 10, val: r => r.lessons },
  { icon: '🎓', name: 'Học giả', desc: 'Học xong 30 bài', goal: 30, val: r => r.lessons },
  { icon: '📝', name: 'Lần đầu đi thi', desc: 'Làm 1 đề thi thử', goal: 1, val: r => r.exams },
  { icon: '🛡️', name: 'Chiến binh thi cử', desc: 'Làm 10 đề thi thử', goal: 10, val: r => r.exams },
  { icon: '🎯', name: 'Thủ khoa', desc: 'Đạt từ 90% ở đề từ 10 câu', goal: 90, val: r => r.best_pct, unit: '%' },
  { icon: '🩺', name: 'Tay nghề lâm sàng', desc: 'Đạt từ 80% ở 5 ca lâm sàng', goal: 5, val: r => r.cases_good },
  { icon: '🏆', name: 'Top 3', desc: 'Đứng trong top 3 bảng xếp hạng', goal: 1, val: (r, rank) => rank <= 3 && r.points > 0 ? 1 : 0, hideNum: true },
];
const earned = (r, rank) => BADGES.filter(b => b.val(r, rank) >= b.goal);
async function loadBoard() {
  const rows = check(await sb.rpc('leaderboard')) || [];
  rows.forEach((r, i) => (r.rank = i && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1));
  return rows;
}
const badgeChip = (b, on, r, rank) => el('div', { class: 'badge' + (on ? ' on' : ''), title: b.desc },
  el('span', { class: 'bi' }, b.icon), el('b', {}, b.name), el('small', {}, b.desc),
  !on && !b.hideNum && el('small', { class: 'bp' }, `${Math.min(b.val(r, rank) || 0, b.goal)}/${b.goal}${b.unit || ''}`));

async function renderRank() {
  document.title = 'Xếp hạng · ' + CFG.SITE_NAME;
  const rows = await loadBoard();
  const mine = rows.find(r => r.id === me.id);
  const top = rows.filter(r => r.points > 0).slice(0, 3);
  const pod = (r, place) => r && el('div', { class: 'pod p' + place },
    el('span', { class: 'medal' }, ['🥇', '🥈', '🥉'][place - 1]), avatar(r), el('b', {}, r.full_name || 'Ẩn danh'),
    el('span', { class: 'pts' }, r.points + ' điểm'), el('small', {}, `🔥 ${r.streak} ngày`), el('div', { class: 'step' }, place));
  app.replaceChildren(
    pageHead('🏆 Xếp hạng', 'Tính từ bài đã học, điểm thi thử, ca lâm sàng và chuỗi ngày học.'),
    mine && el('div', { class: 'panel my-rank' },
      el('div', { class: 'user-cell' }, avatar(me), el('div', {}, el('b', {}, 'Hạng của bạn: ', el('span', { class: 'big-num' }, '#' + mine.rank), ` / ${rows.length}`),
        el('div', { class: 'muted' }, `${mine.points} điểm · 🔥 chuỗi ${mine.streak} ngày (dài nhất ${mine.max_streak}) · ${mine.lessons} bài học xong · ${mine.exams} đề thi thử`))),
      el('div', { class: 'mini-badges' }, earned(mine, mine.rank).map(b => el('span', { title: b.name + ': ' + b.desc }, b.icon)),
        !earned(mine, mine.rank).length && el('small', { class: 'muted' }, 'Chưa có huy hiệu nào. Học một bài để nhận huy hiệu đầu tiên!'))),
    top.length ? el('div', { class: 'podium' }, pod(top[1], 2), pod(top[0], 1), pod(top[2], 3)) : el('div', { class: 'empty' }, 'Chưa ai có điểm. Hãy là người đầu tiên!'),
    el('div', { class: 'table-wrap' }, el('table', { class: 'rank-table' },
      el('tr', {}, el('th', {}, 'Hạng'), el('th', {}, 'Người học'), el('th', {}, 'Điểm'), el('th', {}, 'Chuỗi ngày'), el('th', {}, 'Bài xong'), el('th', {}, 'Thi thử'), el('th', {}, 'Huy hiệu')),
      rows.map(r => el('tr', { class: r.id === me.id ? 'me' : '' },
        el('td', {}, el('b', {}, '#' + r.rank)),
        el('td', {}, el('div', { class: 'user-cell' }, avatar(r), el('span', {}, r.full_name || 'Ẩn danh', r.role !== 'student' && el('small', { class: 'muted' }, ' · ' + ROLE_NAMES[r.role])))),
        el('td', {}, el('b', {}, r.points)),
        el('td', {}, r.streak ? `🔥 ${r.streak}` : '–'),
        el('td', {}, r.lessons),
        el('td', {}, r.exams ? `${r.exams} đề${r.best_pct ? ` · cao nhất ${r.best_pct}%` : ''}` : '–'),
        el('td', { class: 'bdg' }, earned(r, r.rank).map(b => el('span', { title: b.name + ': ' + b.desc }, b.icon))))))),
    el('div', { class: 'panel rules' }, el('h2', { style: 'margin-top:0' }, 'Cách tính điểm'),
      el('ul', {},
        el('li', {}, el('b', {}, '10 điểm'), ' cho mỗi bài giảng học xong (xem trên 90% video hoặc bấm "Đánh dấu đã học").'),
        el('li', {}, el('b', {}, '1 điểm'), ' cho mỗi câu đúng ở thi thử. Mỗi ngày chỉ tính lần thi cao điểm nhất, nên thi đi thi lại không cộng thêm.'),
        el('li', {}, el('b', {}, '5 điểm'), ' cho mỗi ngày có học (xem bài, làm trắc nghiệm, thi thử hoặc ca lâm sàng).'),
        el('li', {}, el('b', {}, '5 điểm'), ' cho mỗi ca lâm sàng đạt từ 80%.'),
        el('li', {}, 'Chuỗi ngày: số ngày học liên tiếp tới hôm nay hoặc hôm qua. Bỏ một ngày là chuỗi bắt đầu lại.')),
      el('h3', {}, 'Huy hiệu'),
      el('div', { class: 'badges' }, BADGES.map(b => badgeChip(b, mine && b.val(mine, mine.rank) >= b.goal, mine || {}, mine?.rank || 99)))));
}

async function renderMyBadges(box) {
  try {
    const rows = await loadBoard();
    const r = rows.find(x => x.id === me.id);
    if (!r || !box?.isConnected) return;
    box.replaceChildren(el('div', { class: 'panel my-rank' },
      el('div', { class: 'row' }, el('b', {}, `🏆 Hạng #${r.rank}/${rows.length} · ${r.points} điểm · 🔥 chuỗi ${r.streak} ngày`), el('a', { href: '#/rank' }, 'Xem bảng xếp hạng ›')),
      el('div', { class: 'badges' }, BADGES.map(b => badgeChip(b, b.val(r, r.rank) >= b.goal, r, r.rank)))));
  } catch { /* chưa chạy cập nhật 4 */ }
}

// ---------------- Chuông thông báo ----------------
let bellTimer = null;
const NOTI = {
  published: ['🎬', 'Bài giảng mới'], live: ['🔴', 'Đang phát trực tiếp'], outline: ['📌', 'Đề cương mới chờ góp ý'],
  atlas: ['🖼️', 'Ảnh atlas mới'], case: ['🩺', 'Ca lâm sàng mới'],
};
async function renderBell() {
  const { data, error } = await sb.rpc('my_notifications');
  const box = $('#bell');
  if (error || !box) return;
  const ppl = await people();
  const items = (data || []).filter(n => n.actor !== me.id);
  const seen = new Date(me.notif_seen_at || 0);
  const unread = items.filter(n => new Date(n.at) > seen);
  const link = n => n.kind === 'atlas' ? '#/atlas/' + n.id : n.kind === 'case' ? '#/case/' + n.id : '#/watch/' + n.id;
  const info = n => NOTI[n.kind === 'lecture' ? n.status : n.kind] || NOTI.published;
  const btn = el('button', { type: 'button', class: 'bell-btn', title: 'Thông báo', 'aria-label': 'Thông báo' }, '🔔',
    unread.length > 0 && el('span', { class: 'bell-n' }, unread.length > 9 ? '9+' : unread.length));
  const panel = el('div', { class: 'bell-panel', hidden: true },
    el('div', { class: 'bp-h' }, el('b', {}, 'Thông báo'), el('small', { class: 'muted' }, unread.length ? `${unread.length} mới` : 'Bạn đã xem hết')),
    items.length ? el('div', { class: 'bp-list' }, items.slice(0, 20).map(n => el('a', { class: 'bp-item' + (new Date(n.at) > seen ? ' new' : ''), href: link(n) },
      el('span', { class: 'bp-ic' }, info(n)[0]),
      el('div', {}, el('small', { class: 'bp-k' }, info(n)[1]), el('b', {}, n.title),
        el('small', { class: 'muted' }, [ppl[n.actor]?.full_name, n.subject, timeAgo(n.at)].filter(Boolean).join(' · '))))))
      : el('p', { class: 'muted', style: 'padding:14px' }, 'Chưa có thông báo nào.'));
  btn.onclick = e => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    if (!panel.hidden && unread.length) {
      sb.rpc('mark_notif_seen').then(() => {});
      me.notif_seen_at = new Date().toISOString();
      btn.querySelector('.bell-n')?.remove();
    }
  };
  box.replaceChildren(btn, panel);
  document.title = document.title.replace(/^\(\d+\+?\) /, '');
  if (!bellTimer) {
    bellTimer = setInterval(() => { if ($('.bell-panel')?.hidden !== false) renderBell(); }, 120000);
    document.addEventListener('click', e => { const p = $('.bell-panel'); if (p && !p.contains(e.target)) p.hidden = true; });
  }
}

// ---------------- Thống kê cho quản trị ----------------
async function renderAdminStats() {
  const tabs = el('div', { class: 'tabs' },
    el('a', { href: '#/admin/pending', class: 'btn' }, 'Chờ duyệt'),
    el('a', { href: '#/admin/all', class: 'btn' }, 'Thành viên'),
    el('a', { href: '#/admin/stats', class: 'btn primary' }, '📊 Thống kê'));
  const { data: st, error } = await sb.rpc('admin_stats');
  if (error || !st) {
    app.replaceChildren(el('h1', {}, '⚙ Quản trị'), tabs, el('div', { class: 'empty' }, 'Chưa xem được thống kê. Hãy chạy tệp capnhat-4.sql trong Supabase rồi tải lại trang.', el('br'), el('small', { class: 'muted' }, error?.message || '')));
    return;
  }
  const T = st.totals;
  const pctTxt = v => v == null ? '–' : v + '%';
  const tile = (label, value, sub) => el('div', { class: 'tile' }, el('small', {}, label), el('b', {}, value), sub && el('span', { class: 'muted' }, sub));
  const max = Math.max(1, ...st.daily.map(d => d.users));
  const peak = st.daily.reduce((a, d) => (d.users > a.users ? d : a), st.daily[0] || { users: 0 });
  const dm = iso => { const [, m, d] = String(iso).split('-'); return `${d}/${m}`; };
  const chart = el('div', { class: 'chart', role: 'img', 'aria-label': 'Số người học mỗi ngày trong 14 ngày qua' },
    st.daily.map((d, i) => el('div', { class: 'cb', title: `${dm(d.day)}: ${d.users} người học` },
      el('span', { class: 'cv' }, (i === st.daily.length - 1 || (d === peak && d.users > 0)) ? d.users : ''),
      el('div', { class: 'cbar', style: `height:${d.users / max * 100}%` }),
      el('small', {}, i % 2 === st.daily.length % 2 ? dm(d.day) : ''))));
  const lecRows = st.lectures.map(l => {
    const tr = el('tr', {},
      el('td', {}, el('a', { href: '#/watch/' + l.id }, l.title), el('div', {}, el('small', { class: 'muted' }, l.subject))),
      el('td', {}, l.views), el('td', {}, `${l.done} / ${l.started}`), el('td', {}, l.rating ? '★ ' + l.rating : '–'), el('td', {}, pctTxt(l.quiz_avg)),
      el('td', {}, el('button', { class: 'btn ghost small', onclick: async e => {
        const b = e.target;
        if (tr.nextSibling?.classList?.contains('sub')) { tr.nextSibling.remove(); b.textContent = 'Ai đã học ›'; return; }
        b.disabled = true;
        const { data: ls, error: e2 } = await sb.rpc('admin_lecture_learners', { p_lecture: l.id });
        b.disabled = false; b.textContent = 'Thu gọn';
        tr.after(el('tr', { class: 'sub' }, el('td', { colspan: 6 }, e2 ? e2.message : ls?.length
          ? el('div', { class: 'learners' }, ls.map(x => el('div', {}, x.completed ? '✅ ' : '▶ ', el('b', {}, x.full_name || x.email),
              el('small', { class: 'muted' }, ` · ${x.completed ? 'đã học xong' : 'đang xem tới ' + hms(x.last_position)} · ${fmtTime(x.updated_at)}${x.quiz_best ? ' · trắc nghiệm ' + x.quiz_best : ''}`))))
          : el('span', { class: 'muted' }, 'Chưa ai học bài này.'))));
      } }, 'Ai đã học ›')));
    return tr;
  });
  const userRows = st.users.map(u => el('tr', {},
    el('td', {}, el('div', { class: 'user-cell' }, avatar(u), el('div', {}, el('div', {}, u.full_name || '(chưa có tên)'), el('small', { class: 'muted' }, u.email)))),
    el('td', {}, `${u.done}/${T.lectures}`), el('td', {}, u.days), el('td', {}, u.last_day ? fmtDate(u.last_day) : '–'),
    el('td', {}, u.exams ? `${u.exams} đề · TB ${pctTxt(u.exam_avg)}` : '–'), el('td', {}, pctTxt(u.quiz_avg))));
  app.replaceChildren(el('h1', {}, '⚙ Quản trị'), tabs,
    el('div', { class: 'tiles' },
      tile('Thành viên', T.members, T.pending ? `${T.pending} chờ duyệt` : null),
      tile('Học hôm nay', T.active_today, `${T.active7} người trong 7 ngày`),
      tile('Lượt xem', T.views, `${T.lectures} bài có video`),
      tile('Lượt học xong', T.completions),
      tile('Điểm thi thử TB', pctTxt(T.exam_avg), `${T.exams} lượt thi`),
      tile('Điểm trắc nghiệm TB', pctTxt(T.quiz_avg))),
    el('div', { class: 'panel' }, el('h2', { style: 'margin-top:0' }, 'Số người học mỗi ngày'), el('p', { class: 'muted', style: 'margin-top:-6px' }, '14 ngày gần nhất. Rê chuột lên cột để xem số.'), chart),
    el('h2', {}, 'Bài giảng (xem nhiều nhất trước)'),
    el('div', { class: 'table-wrap' }, el('table', {}, el('tr', {}, el('th', {}, 'Bài giảng'), el('th', {}, 'Lượt xem'), el('th', {}, 'Học xong / đã mở'), el('th', {}, 'Sao'), el('th', {}, 'Trắc nghiệm TB'), el('th', {}, '')), lecRows)),
    el('h2', {}, 'Học viên'),
    el('div', { class: 'table-wrap' }, el('table', {}, el('tr', {}, el('th', {}, 'Người học'), el('th', {}, 'Bài xong'), el('th', {}, 'Số ngày học'), el('th', {}, 'Học gần nhất'), el('th', {}, 'Thi thử'), el('th', {}, 'Trắc nghiệm TB')), userRows)));
}

// ---------------- Định tuyến ----------------
async function route() {
  if (!me || !['student', 'teacher', 'admin'].includes(me.role)) return;
  const [, page, arg] = location.hash.split('/');
  window.scrollTo(0, 0);
  try {
    if (page === 'watch' && arg) { const t = Number(location.hash.split('/')[3]); await renderWatch(arg, Number.isFinite(t) && location.hash.split('/')[3] ? t : null); }
    else if (page === 'courses') await renderCourses();
    else if (page === 'course' && arg) await renderCourse(decodeURIComponent(arg));
    else if (page === 'rank') await renderRank();
    else if (page === 'upload') await renderEditor(null);
    else if (page === 'edit' && arg) await renderEditor(arg, location.hash.split('/')[3]);
    else if (page === 'admin') await renderAdmin(arg || 'pending');
    else if (page === 'me') await renderMe();
    else if (page === 'exam') await renderExam();
    else if (page === 'atlas') await (arg ? renderAtlasView(arg) : renderAtlas());
    else if (page === 'atlas-edit') await renderAtlasEdit(arg);
    else if (page === 'cases') await renderCases();
    else if (page === 'case' && arg) await renderCase(arg);
    else if (page === 'case-edit') await renderCaseEdit(arg);
    else await renderHome(page === 'search' ? decodeURIComponent(arg || '') : '');
  } catch (e) {
    console.error(e);
    app.replaceChildren(el('div', { class: 'empty' }, 'Có lỗi: ' + (e.message || e)));
  }
  renderNav();
}

async function loadMe(session) {
  if (!session) { me = null; return; }
  for (let i = 0; i < 5; i++) { // hồ sơ được tạo ngay khi đăng nhập lần đầu, đợi một chút nếu chưa có
    const { data, error } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (data) { me = data; return; }
    if (error) console.error('Không đọc được hồ sơ:', error.message);
    await new Promise(r => setTimeout(r, 600));
  }
  me = { id: session.user.id, email: session.user.email, role: 'pending' };
}

async function start() {
  $('#year').textContent = new Date().getFullYear();
  { const n = CFG.SITE_NAME, i = n.indexOf(' Y ');
    $('#siteName').replaceChildren(...(i >= 0 ? [n.slice(0, i + 1), el('em', {}, 'Y'), n.slice(i + 2)] : [n])); }
  if (CFG.SUPABASE_URL.includes('XXXXXXXX')) {
    app.replaceChildren(el('div', { class: 'empty' }, 'Chưa cấu hình Supabase. Hãy sửa tệp config.js theo hướng dẫn.'));
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  await loadMe(session);
  renderNav();
  if (!me) renderLogin();
  else if (!['student', 'teacher', 'admin'].includes(me.role)) renderWaiting();
  else route();

  sb.auth.onAuthStateChange((event, s) => {
    if (event === 'SIGNED_IN' && !me) loadMe(s).then(() => location.reload());
    if (event === 'SIGNED_OUT') { me = null; renderNav(); renderLogin(); }
  });
}

window.addEventListener('hashchange', route);
$('#searchForm').addEventListener('submit', e => {
  e.preventDefault();
  location.hash = '#/search/' + encodeURIComponent($('#searchInput').value.trim());
});
start();
