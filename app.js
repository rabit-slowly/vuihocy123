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
  nav.replaceChildren(
    isTeacher() && el('a', { href: '#/upload', class: 'btn primary' }, '＋ Đăng bài'),
    isAdmin() && el('a', { href: '#/admin', class: 'btn', id: 'adminBtn' }, '⚙ Quản trị'),
    me && el('a', { href: '#/me', title: me.full_name || me.email }, avatar(me)),
  );
  if (isAdmin()) sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'pending')
    .then(({ count }) => { if (count) $('#adminBtn')?.append(el('span', { class: 'pill pending' }, count)); });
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
async function renderHome(q = '') {
  document.title = CFG.SITE_NAME;
  $('#searchInput').value = q;
  const [lectures, prog] = await Promise.all([
    sb.from('lectures').select('id,title,subject,teacher_id,thumbnail_path,views,created_at').order('created_at', { ascending: false }).then(check),
    sb.from('progress').select('lecture_id,completed').eq('user_id', me.id).then(check),
  ]);
  const ppl = await people();
  const doneSet = new Set(prog.filter(p => p.completed).map(p => p.lecture_id));
  const subjects = [...new Set(lectures.map(l => l.subject))].sort((a, b) => a.localeCompare(b, 'vi'));
  if (currentSubject && !subjects.includes(currentSubject)) currentSubject = '';

  const ql = q.toLowerCase().normalize('NFC');
  const list = lectures.filter(l => (!currentSubject || l.subject === currentSubject) &&
    (!ql || [l.title, l.subject, ppl[l.teacher_id]?.full_name].join(' ').toLowerCase().normalize('NFC').includes(ql)));

  const done = lectures.filter(l => doneSet.has(l.id)).length;
  const pct = lectures.length ? Math.round(done / lectures.length * 100) : 0;
  const bar = el('div', { class: 'bar' }, el('div', { style: `width:${pct}%` }));

  const chips = el('div', { class: 'chips' },
    ['', ...subjects].map(s => el('button', { class: 'chip' + (s === currentSubject ? ' active' : ''),
      onclick: () => { currentSubject = s; renderHome(q); } }, s || 'Tất cả')));

  const thumbs = await signedUrls(list.map(l => l.thumbnail_path));
  const grid = list.length
    ? el('div', { class: 'grid' }, list.map(l => card(l, ppl, thumbs, doneSet)))
    : el('div', { class: 'empty' }, q ? 'Không tìm thấy bài giảng phù hợp.' : 'Chưa có bài giảng nào.',
        isTeacher() && !q ? el('p', {}, el('a', { href: '#/upload', class: 'btn primary' }, 'Đăng bài giảng đầu tiên')) : null);

  app.replaceChildren(...[
    el('h1', {}, q ? `Kết quả tìm “${q}”` : `Chào ${me.full_name?.split(' ').pop() || 'bạn'} 👋`),
    q ? null : el('div', { class: 'stats' },
      el('div', { class: 'stat' }, el('b', {}, lectures.length), el('small', {}, 'bài giảng')),
      el('div', { class: 'stat' }, el('b', {}, subjects.length), el('small', {}, 'môn học')),
      el('div', { class: 'stat' }, el('b', {}, `${done}/${lectures.length}`), el('small', {}, `bài đã học (${pct}%)`), bar)),
    chips, grid].filter(Boolean));
}

function card(l, ppl, thumbs, doneSet) {
  const th = el('div', { class: 'thumb' }, el('span', { class: 'play' }, '▶'), doneSet.has(l.id) && el('span', { class: 'done' }, '✓ Đã học'));
  if (thumbs[l.thumbnail_path]) th.style.backgroundImage = `url("${thumbs[l.thumbnail_path]}")`;
  return el('a', { class: 'card', href: '#/watch/' + l.id }, th,
    el('div', { class: 'card-body' },
      el('span', { class: 'tag' }, l.subject),
      el('h3', {}, l.title),
      el('p', { class: 'meta' }, [ppl[l.teacher_id]?.full_name, `${l.views} lượt xem`, fmtDate(l.created_at)].filter(Boolean).join(' · '))));
}

// ---------------- Trang xem bài giảng ----------------
async function renderWatch(id) {
  const { data: l } = await sb.from('lectures').select('*').eq('id', id).maybeSingle();
  if (!l) { app.replaceChildren(el('div', { class: 'empty' }, 'Không tìm thấy bài giảng.')); return; }
  document.title = l.title + ' · ' + CFG.SITE_NAME;

  const [ppl, videoUrl, posterUrl, files, prog] = await Promise.all([
    people(), signedUrl(l.video_path), signedUrl(l.thumbnail_path),
    sb.from('attachments').select('*').eq('lecture_id', id).order('created_at').then(check),
    sb.from('progress').select('*').eq('lecture_id', id).eq('user_id', me.id).maybeSingle().then(r => r.data),
  ]);
  const canEdit = isAdmin() || (isTeacher() && l.teacher_id === me.id);

  // --- Video + tiến độ ---
  const video = el('video', { class: 'player', controls: true, preload: 'metadata', playsinline: true, src: videoUrl, poster: posterUrl });
  let completed = !!prog?.completed, lastSave = 0, counted = false;
  video.addEventListener('loadedmetadata', () => {
    if (prog?.last_position > 5 && prog.last_position < video.duration - 5) video.currentTime = prog.last_position;
  }, { once: true });
  video.addEventListener('play', () => { if (!counted) { counted = true; sb.rpc('add_view', { p_lecture: id }); } });
  const saveProgress = async (force = false) => {
    if (!force && Date.now() - lastSave < 10000) return;
    lastSave = Date.now();
    if (video.duration && video.currentTime / video.duration > 0.9) completed = true;
    await sb.from('progress').upsert({ user_id: me.id, lecture_id: id, completed, last_position: video.currentTime || 0, updated_at: new Date().toISOString() });
    doneBtn.textContent = completed ? '✓ Đã học xong' : 'Đánh dấu đã học';
  };
  video.addEventListener('timeupdate', () => saveProgress());
  video.addEventListener('pause', () => saveProgress(true));
  video.addEventListener('ended', () => { completed = true; saveProgress(true); });

  const doneBtn = el('button', { class: 'btn', onclick: async () => { completed = !completed; await saveProgress(true); } },
    completed ? '✓ Đã học xong' : 'Đánh dấu đã học');

  const teacher = ppl[l.teacher_id];
  const main = el('div', {},
    video,
    el('h1', {}, l.title),
    el('div', { class: 'row' },
      el('p', { class: 'meta' }, el('span', { class: 'tag' }, l.subject), '  ',
        [teacher?.full_name, `${l.views} lượt xem`, fmtDate(l.created_at)].filter(Boolean).join(' · ')),
      el('div', { class: 'actions' }, doneBtn,
        canEdit && el('a', { class: 'btn', href: '#/edit/' + id }, '✎ Sửa'),
        canEdit && el('button', { class: 'btn danger', onclick: () => deleteLecture(l, files) }, 'Xoá'))),
    l.description && el('div', { class: 'panel desc' }, l.description),
    files.length > 0 && el('div', { class: 'panel' }, el('h2', { style: 'margin-top:0' }, '📎 Tài liệu'),
      el('div', { class: 'files' }, files.map(f => el('a', { href: '#', onclick: async e => {
        e.preventDefault();
        const { data } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 600, { download: f.name });
        if (data?.signedUrl) location.href = data.signedUrl; else toast('Không tải được tệp', true);
      } }, '📄', el('span', {}, f.name), el('small', { class: 'muted' }, fmtSize(f.size)))))),
    el('div', { id: 'quiz' }),
    el('div', { id: 'comments' }),
  );
  const side = el('aside', { class: 'side' }, el('h2', {}, 'Bài giảng khác'));
  app.replaceChildren(el('div', { class: 'watch' }, main, side));
  window.addEventListener('hashchange', () => saveProgress(true), { once: true });

  renderQuiz(id, $('#quiz'), canEdit);
  renderComments(id, $('#comments'), ppl);

  const [others, prog2] = await Promise.all([
    sb.from('lectures').select('id,title,subject,teacher_id,thumbnail_path,views,created_at').neq('id', id).order('created_at', { ascending: false }).limit(30).then(check),
    sb.from('progress').select('lecture_id,completed').eq('user_id', me.id).then(check),
  ]);
  others.sort((a, b) => (b.subject === l.subject) - (a.subject === l.subject));
  const shown = others.slice(0, 10);
  const thumbs = await signedUrls(shown.map(o => o.thumbnail_path));
  const doneSet = new Set(prog2.filter(p => p.completed).map(p => p.lecture_id));
  side.append(...shown.map(o => card(o, ppl, thumbs, doneSet)));
}

async function deleteLecture(l, files) {
  if (!confirm(`Xoá bài giảng "${l.title}"? Video và tài liệu sẽ bị xoá vĩnh viễn.`)) return;
  try {
    const paths = [l.video_path, l.thumbnail_path, ...files.map(f => f.path)].filter(Boolean);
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
async function renderComments(lectureId, box, ppl) {
  const list = check(await sb.from('comments').select('*').eq('lecture_id', lectureId).order('created_at'));
  const ta = el('textarea', { class: 'input', placeholder: 'Đặt câu hỏi hoặc bình luận...', rows: 3, maxlength: 2000 });
  const send = el('button', { class: 'btn primary', style: 'margin-top:8px', onclick: async () => {
    const content = ta.value.trim();
    if (!content) return;
    send.disabled = true;
    const { error } = await sb.from('comments').insert({ lecture_id: lectureId, user_id: me.id, content });
    send.disabled = false;
    if (error) return toast(error.message, true);
    renderComments(lectureId, box, ppl);
  } }, 'Gửi');
  box.replaceChildren(el('div', { class: 'panel' },
    el('h2', { style: 'margin-top:0' }, `💬 Hỏi đáp (${list.length})`),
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
          renderComments(lectureId, box, ppl);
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

async function renderEditor(id) {
  if (!isTeacher()) { location.hash = '#/'; return; }
  let l = null, oldFiles = [], quiz = [];
  if (id) {
    l = (await sb.from('lectures').select('*').eq('id', id).maybeSingle()).data;
    if (!l || !(isAdmin() || l.teacher_id === me.id)) { app.replaceChildren(el('div', { class: 'empty' }, 'Bạn không có quyền sửa bài này.')); return; }
    oldFiles = check(await sb.from('attachments').select('*').eq('lecture_id', id).order('created_at'));
    quiz = (await sb.rpc('get_quiz_for_edit', { p_lecture: id })).data || [];
  }
  document.title = (id ? 'Sửa bài giảng' : 'Đăng bài giảng') + ' · ' + CFG.SITE_NAME;
  const { data: subjRows } = await sb.from('lectures').select('subject');
  const subjects = [...new Set((subjRows || []).map(r => r.subject))];

  const f = {
    title: el('input', { type: 'text', required: true, maxlength: 200, value: l?.title || '', placeholder: 'VD: Giải phẫu tim - Bài 1' }),
    subject: el('input', { type: 'text', list: 'subjList', value: l?.subject || '', placeholder: 'VD: Giải phẫu, Sinh lý, Dược lý...' }),
    desc: el('textarea', { placeholder: 'Nội dung chính của bài giảng...' }, l?.description || ''),
    video: el('input', { type: 'file', accept: 'video/mp4,video/webm,video/ogg,video/quicktime', hidden: true }),
    thumb: el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }),
    files: el('input', { type: 'file', multiple: true }),
  };
  f.desc.value = l?.description || '';

  // Khu chọn video
  const drop = el('div', { class: 'drop' }, l ? 'Đã có video. Bấm hoặc kéo thả để thay video mới.' : 'Bấm hoặc kéo thả video vào đây', el('br'),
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

  const form = el('form', { class: 'form' },
    el('label', {}, 'Tiêu đề *'), f.title,
    el('label', {}, 'Môn học'), f.subject, el('datalist', { id: 'subjList' }, subjects.map(s => el('option', { value: s }))),
    el('label', {}, 'Mô tả'), f.desc,
    el('label', {}, id ? 'Video' : 'Video *'), drop, f.video,
    el('label', {}, 'Ảnh bìa (không bắt buộc)'), f.thumb,
    el('label', {}, 'Tài liệu đính kèm (PDF, slide, Word...)'), oldList, f.files,
    el('div', { class: 'hint' }, `Mỗi tệp tối đa ${CFG.MAX_FILE_MB} MB.`),
    el('label', {}, 'Câu hỏi trắc nghiệm'), qBox,
    el('button', { type: 'button', class: 'btn', onclick: () => addQ() }, '+ Thêm câu hỏi'),
    bar, msg, el('p', {}, submit));

  form.onsubmit = async e => {
    e.preventDefault();
    if (!id && !videoFile) return setMsg('Vui lòng chọn video.', 'err');
    const qz = readQuiz();
    const bad = qz.findIndex(q => q.options.length < 2 || q.correct < 0);
    if (bad >= 0) return setMsg(`Câu hỏi ${bad + 1} cần ít nhất 2 phương án và 1 đáp án đúng.`, 'err');
    const extra = [...f.files.files];
    if (extra.some(x => x.size > CFG.MAX_FILE_MB * 1024 * 1024)) return setMsg(`Có tệp đính kèm lớn hơn ${CFG.MAX_FILE_MB} MB.`, 'err');

    submit.disabled = true;
    const uploaded = [];
    try {
      let video_path = l?.video_path, thumbnail_path = l?.thumbnail_path;
      if (videoFile) {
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
      const row = { title: f.title.value.trim(), subject: f.subject.value.trim() || 'Khác', description: f.desc.value, video_path, thumbnail_path };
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
      check(await sb.rpc('save_quiz', { p_lecture: lectureId, p_questions: qz }));
      // Xoá tệp cũ đã được thay
      const stale = [];
      if (l && videoFile && l.video_path) stale.push(l.video_path);
      if (l && f.thumb.files[0] && l.thumbnail_path) stale.push(l.thumbnail_path);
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

  app.replaceChildren(el('h1', {}, id ? 'Sửa bài giảng' : 'Đăng bài giảng mới'), form);
}

// ---------------- Quản trị ----------------
async function renderAdmin(tab = 'pending') {
  if (!isAdmin()) { location.hash = '#/'; return; }
  document.title = 'Quản trị · ' + CFG.SITE_NAME;
  const users = check(await sb.from('profiles').select('*').order('created_at', { ascending: false }));
  const [{ data: prog }, { count: lectureCount }] = await Promise.all([
    sb.from('progress').select('user_id').eq('completed', true),
    sb.from('lectures').select('id', { count: 'exact', head: true }),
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
      el('a', { href: '#/admin/all', class: 'btn' + (tab === 'all' ? ' primary' : '') }, `Thành viên (${groups.all.length})`)),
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
    sb.from('lectures').select('id,title,subject').order('created_at', { ascending: false }).then(check),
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
    el('h2', {}, `📈 Tiến độ học: ${done}/${lectures.length} bài`),
    el('div', { class: 'bar', style: 'height:10px' }, el('div', { style: `width:${lectures.length ? done / lectures.length * 100 : 0}%` })),
    el('div', { class: 'table-wrap', style: 'margin-top:16px' }, el('table', {},
      el('tr', {}, el('th', {}, 'Bài giảng'), el('th', {}, 'Môn'), el('th', {}, 'Trạng thái'), el('th', {}, 'Trắc nghiệm (cao nhất)')),
      lectures.map(l => el('tr', {},
        el('td', {}, el('a', { href: '#/watch/' + l.id }, l.title)),
        el('td', {}, l.subject),
        el('td', {}, pmap[l.id]?.completed ? '✅ Đã học' : pmap[l.id] ? '▶ Đang học' : '—'),
        el('td', {}, best[l.id] ? `${best[l.id].score}/${best[l.id].total}` : '—'))))));
}

// ---------------- Định tuyến ----------------
async function route() {
  if (!me || !['student', 'teacher', 'admin'].includes(me.role)) return;
  const [, page, arg] = location.hash.split('/');
  window.scrollTo(0, 0);
  try {
    if (page === 'watch' && arg) await renderWatch(arg);
    else if (page === 'upload') await renderEditor(null);
    else if (page === 'edit' && arg) await renderEditor(arg);
    else if (page === 'admin') await renderAdmin(arg || 'pending');
    else if (page === 'me') await renderMe();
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
    const { data } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (data) { me = data; return; }
    await new Promise(r => setTimeout(r, 600));
  }
  me = { id: session.user.id, email: session.user.email, role: 'pending' };
}

async function start() {
  $('#year').textContent = new Date().getFullYear();
  $('#siteName').textContent = CFG.SITE_NAME;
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
