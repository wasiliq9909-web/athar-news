/* Athar News — admin panel. No token or password is ever stored in this file. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
const ss = { get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} }, del: k => { try { sessionStorage.removeItem(k); } catch (e) {} } };
const SALT = 'athar-news::';
const MAX_VIDEO = 25 * 1024 * 1024;

const G = { owner: '', repo: '', branch: 'main', token: '' };
let PW = '', newHash = '', SITE = {}, NEWS = [], editing = null, imgs = [], vFile = null;

/* ---------- utils ---------- */
const toast = (m, ms = 2600) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms); };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const b64utf8 = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(o); };
const utf8b64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
const blobB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(b); });
const raw = p => /^(https?:|data:|blob:)/.test(p) ? p : `https://raw.githubusercontent.com/${G.owner}/${G.repo}/${G.branch}/${p}`;
const slug = s => String(s || '').toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'file';
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- AES-GCM token encryption (PBKDF2 from password) ---------- */
async function keyFrom(pw, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encTok(tok, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pw, salt), new TextEncoder().encode(tok));
  const b = a => btoa(String.fromCharCode(...new Uint8Array(a)));
  return JSON.stringify({ s: b(salt), i: b(iv), c: b(ct) });
}
async function decTok(json, pw) {
  const o = JSON.parse(json), u = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u(o.i) }, await keyFrom(pw, u(o.s)), u(o.c));
  return new TextDecoder().decode(pt);
}

/* ---------- GitHub API ---------- */
async function api(path, opt = {}) {
  const r = await fetch(`https://api.github.com/repos/${G.owner}/${G.repo}${path}`, {
    ...opt, headers: { Authorization: `Bearer ${G.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.headers || {}) }, cache: 'no-store'
  });
  if (r.status === 404) return null;
  if (!r.ok) { let m = r.statusText; try { m = (await r.json()).message; } catch (e) {} const er = new Error(m); er.status = r.status; throw er; }
  return r.status === 204 ? {} : r.json();
}
const enc = p => p.split('/').map(encodeURIComponent).join('/');
const getMeta = p => api(`/contents/${enc(p)}?ref=${G.branch}&t=${Date.now()}`);
async function getJSON(p, def) { const m = await getMeta(p); if (!m) return { data: def, sha: null }; return { data: JSON.parse(utf8b64(m.content || '') || 'null') ?? def, sha: m.sha }; }
function putFile(path, b64, msg, sha, onProg) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open('PUT', `https://api.github.com/repos/${G.owner}/${G.repo}/contents/${enc(path)}`);
    x.setRequestHeader('Authorization', `Bearer ${G.token}`); x.setRequestHeader('Accept', 'application/vnd.github+json');
    if (onProg) x.upload.onprogress = e => e.lengthComputable && onProg(e.loaded / e.total);
    x.onload = () => { if (x.status < 300) res(JSON.parse(x.responseText)); else { const e = new Error((() => { try { return JSON.parse(x.responseText).message; } catch (_) { return x.statusText; } })()); e.status = x.status; rej(e); } };
    x.onerror = () => rej(new Error('تعذّر الاتصال بـ GitHub'));
    x.send(JSON.stringify({ message: msg, content: b64, branch: G.branch, ...(sha ? { sha } : {}) }));
  });
}
/* read-modify-write with automatic retry on 409/422 conflicts */
async function updateJSON(path, def, fn, msg) {
  for (let i = 0; i < 4; i++) {
    const { data, sha } = await getJSON(path, def);
    const next = await fn(data);
    try { await putFile(path, b64utf8(JSON.stringify(next, null, 1)), msg, sha); return next; }
    catch (e) { if ((e.status === 409 || e.status === 422) && i < 3) { await sleep(600 * (i + 1)); continue; } throw e; }
  }
}
async function delFile(p) {
  if (!p || !p.startsWith('media/')) return;
  try { const m = await getMeta(p); if (m) await api(`/contents/${enc(p)}`, { method: 'DELETE', body: JSON.stringify({ message: `delete ${p}`, sha: m.sha, branch: G.branch }) }); }
  catch (e) { console.warn('delete failed', p, e.message); }
}

/* ---------- login ---------- */
function guessRepo() {
  const h = location.hostname, seg = location.pathname.split('/').filter(Boolean);
  if (h.endsWith('.github.io')) { const o = h.split('.')[0]; return { owner: o, repo: seg[0] && !seg[0].endsWith('.html') ? seg[0] : `${o}.github.io` }; }
  return {};
}
function lockState() { const u = +(ls.get('adm_lock') || 0); return u > Date.now() ? Math.ceil((u - Date.now()) / 60000) : 0; }
async function initPass() {
  let auth = {};
  try { auth = await fetch(`data/auth.json?v=${Date.now()}`, { cache: 'no-store' }).then(r => r.json()); } catch (e) {}
  const first = !auth.hash;
  if (first) {
    $('#passHint').textContent = 'أول تشغيل: اختر كلمة سر قوية للوحة (8 أحرف على الأقل).';
    $('#pw2').hidden = false; $('#pw').autocomplete = 'new-password'; $('#passBtn').textContent = 'إنشاء كلمة السر';
  }
  $('#passForm').onsubmit = async e => {
    e.preventDefault(); const err = $('#passErr'); err.textContent = '';
    const l = lockState(); if (l) { err.textContent = `تم القفل بسبب محاولات خاطئة. حاول بعد ${l} دقيقة.`; return; }
    const pw = $('#pw').value;
    if (first) {
      if (pw.length < 8) { err.textContent = 'كلمة السر قصيرة.'; return; }
      if (pw !== $('#pw2').value) { err.textContent = 'كلمتا السر غير متطابقتين.'; return; }
      newHash = await sha256(SALT + pw);
    } else if ((await sha256(SALT + pw)) !== auth.hash) {
      const n = +(ls.get('adm_fail') || 0) + 1; ls.set('adm_fail', n);
      if (n >= 5) { ls.set('adm_lock', Date.now() + 5 * 60000); ls.set('adm_fail', 0); err.textContent = '5 محاولات خاطئة: اللوحة مقفلة 5 دقائق.'; }
      else err.textContent = `كلمة السر خاطئة (${n}/5).`;
      return;
    }
    ls.set('adm_fail', 0); PW = pw; $('#pw').value = $('#pw2').value = '';
    await initToken();
  };
}
async function initToken() {
  const s = ss.get('adm_tok'), saved = ls.get('adm_tok_enc'), meta = JSON.parse(ls.get('adm_repo') || ss.get('adm_repo') || '{}');
  let cfg = {}; try { cfg = (await fetch(`data/site.json?v=${Date.now()}`).then(r => r.json())).github || {}; } catch (e) {}
  const g = guessRepo();
  G.owner = meta.owner || cfg.owner || g.owner || ''; G.repo = meta.repo || cfg.repo || g.repo || ''; G.branch = cfg.branch || 'main';
  let tok = s;
  if (!tok && saved) { try { tok = await decTok(saved, PW); } catch (e) { ls.del('adm_tok_enc'); } }
  if (tok && G.owner && G.repo) { G.token = tok; try { await connect(false); return; } catch (e) { toast('التوكن المحفوظ لم يعد صالحاً، أدخله من جديد.'); } }
  $('#gPass').hidden = true; $('#gTok').hidden = false;
  $('#owner').value = G.owner; $('#repo').value = G.repo;
  $('#tokForm').onsubmit = async e => {
    e.preventDefault(); $('#tokErr').textContent = '';
    G.owner = $('#owner').value.trim(); G.repo = $('#repo').value.trim(); G.token = $('#tok').value.trim();
    try { await connect($('#remember').checked); $('#tok').value = ''; }
    catch (er) { $('#tokErr').textContent = er.status === 401 ? 'التوكن غير صالح.' : er.status === 403 ? 'التوكن لا يملك صلاحية Contents: Read and write.' : `خطأ: ${er.message}`; }
  };
}
async function connect(remember) {
  const r = await api('');
  if (!r) { const e = new Error('المستودع غير موجود أو التوكن لا يصل إليه.'); throw e; }
  if (r.permissions && !r.permissions.push) { const e = new Error('لا توجد صلاحية كتابة'); e.status = 403; throw e; }
  G.branch = r.default_branch || G.branch;
  ss.set('adm_tok', G.token); ss.set('adm_repo', JSON.stringify({ owner: G.owner, repo: G.repo }));
  if (remember) { ls.set('adm_tok_enc', await encTok(G.token, PW)); ls.set('adm_repo', JSON.stringify({ owner: G.owner, repo: G.repo })); }
  if (newHash) { await updateJSON('data/auth.json', {}, () => ({ hash: newHash }), 'set admin password'); newHash = ''; toast('تم حفظ كلمة السر ✓'); }
  $('#gPass').hidden = true; $('#gTok').hidden = true; $('#app').hidden = false;
  await loadAll();
  if (!SITE.github || SITE.github.owner !== G.owner || SITE.github.repo !== G.repo) {
    SITE = await updateJSON('data/site.json', {}, d => ({ ...d, github: { owner: G.owner, repo: G.repo, branch: G.branch } }), 'save repo info').catch(() => SITE);
  }
  show('dash');
}

/* ---------- data ---------- */
async function loadAll() {
  const [s, n] = await Promise.all([getJSON('data/site.json', {}), getJSON('data/news.json', [])]);
  SITE = s.data || {}; SITE.categories = SITE.categories || []; NEWS = Array.isArray(n.data) ? n.data : [];
  NEWS.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (SITE.color) document.documentElement.style.setProperty('--brand', SITE.color);
}
const saveNews = (fn, msg) => updateJSON('data/news.json', [], fn, msg).then(d => { NEWS = d.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); feeds(); });
const siteBase = () => SITE.domain ? `https://${SITE.domain.replace(/^https?:\/\//, '').replace(/\/$/, '')}/` : `https://${G.owner}.github.io/${G.repo === `${G.owner}.github.io` ? '' : G.repo + '/'}`;
async function writeStoryPage(n) { try { const p = `n/${n.id}.html`, m = await getMeta(p); await putFile(p, b64utf8(window.AtharStoryPage(n, SITE, siteBase())), `story page ${n.id}`, m?.sha); } catch (e) { console.warn('story page', e.message); } }
async function deleteStoryPage(id) { try { const p = `n/${id}.html`, m = await getMeta(p); if (m) await api(`/contents/${p}`, { method: 'DELETE', body: JSON.stringify({ message: `delete ${p}`, sha: m.sha, branch: G.branch }) }); } catch (e) {} }
/* RSS + sitemap + robots, regenerated after every change so search engines and readers see new stories */
let feedT;
function feeds() {
  clearTimeout(feedT);
  feedT = setTimeout(async () => {
    const base = (SITE.domain ? `https://${SITE.domain.replace(/^https?:\/\//, '').replace(/\/$/, '')}/` : `https://${G.owner}.github.io/${G.repo === `${G.owner}.github.io` ? '' : G.repo + '/'}`);
    const x = v => String(v ?? '').replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
    const items = NEWS.slice(0, 50).map(n => `<item><title>${x(n.title)}</title><link>${base}n/${n.id}.html</link><guid isPermaLink="false">${n.id}</guid><pubDate>${new Date(n.createdAt).toUTCString()}</pubDate><category>${x(n.category)}</category><description>${x(n.summary || '')}</description>${n.image ? `<enclosure url="${base}${x(n.image)}" type="image/webp" length="0"/>` : ''}</item>`).join('');
    const rss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${x(SITE.name)}</title><link>${base}</link><description>${x(SITE.tagline || '')}</description><language>ar</language><lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items}</channel></rss>`;
    const sm = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>${NEWS.slice(0, 500).map(n => `<url><loc>${base}n/${n.id}.html</loc><lastmod>${new Date(n.createdAt).toISOString()}</lastmod></url>`).join('')}</urlset>`;
    feedT.base = base;
    const rb = `User-agent: *\nDisallow: /admin.html\nSitemap: ${base}sitemap.xml\n`;
    for (const [path, body] of [['feed.xml', rss], ['sitemap.xml', sm], ['robots.txt', rb]]) {
      try { const m = await getMeta(path); await putFile(path, b64utf8(body), `update ${path}`, m?.sha); } catch (e) { console.warn('feed', path, e.message); }
    }
  }, 1500);
}
const saveSite = (fn, msg) => updateJSON('data/site.json', {}, fn, msg).then(d => { SITE = d; });

/* ---------- views ---------- */
function show(v) {
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $$('.view').forEach(s => s.hidden = s.id !== 'v-' + v);
  ({ dash, news: newsView, edit: () => editor(null), cats: catsView, eng: engView, media: mediaView, settings: settingsView })[v]?.();
  scrollTo(0, 0);
}
$('#nav').onclick = e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); };
$('#logout').onclick = () => { ss.del('adm_tok'); if (confirm('حذف التوكن المحفوظ من هذا الجهاز أيضاً؟')) { ls.del('adm_tok_enc'); ls.del('adm_repo'); } location.reload(); };

const thumb = n => n.image || (n.images || [])[0] || '';
function countUp(el, to) { const t0 = performance.now(); const f = t => { const p = Math.min(1, (t - t0) / 900); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
function dash() {
  const st = [['الإجمالي', NEWS.length], ['نصية', NEWS.filter(n => n.type === 'text').length], ['مصورة', NEWS.filter(n => n.type === 'image').length], ['فيديو', NEWS.filter(n => n.type === 'video').length], ['عاجلة', NEWS.filter(n => n.breaking).length]];
  $('#stats').innerHTML = st.map(([l], i) => `<div class="stat" style="animation-delay:${i * 70}ms"><b>0</b><span>${l}</span></div>`).join('');
  $$('#stats b').forEach((b, i) => countUp(b, st[i][1]));
  $('#dashList').innerHTML = NEWS.slice(0, 5).map(row).join('') || '<p class="muted">لا توجد أخبار بعد.</p>';
}
function row(n) {
  const t = thumb(n);
  return `<div class="item" data-id="${n.id}">${t ? `<img src="${esc(raw(t))}" alt="" loading="lazy">` : '<div class="ph"></div>'}
    <div class="tx"><b>${esc(n.title)}</b><small>${esc(n.category)} · ${n.type === 'video' ? '🎬' : n.type === 'image' ? '🖼️' : '📝'} · ${new Date(n.createdAt).toLocaleString('ar-IQ')}</small></div>
    <div class="acts"><button class="tg${n.breaking ? ' on' : ''}" data-a="breaking">عاجل</button><button class="tg${n.featured ? ' on' : ''}" data-a="featured">رئيسي</button><button class="tg" data-a="edit">✏️ تعديل</button><button class="tg" data-a="del">🗑️</button></div></div>`;
}
async function rowAction(e) {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = b.closest('.item').dataset.id, n = NEWS.find(x => String(x.id) === id); if (!n) return;
  const a = b.dataset.a;
  if (a === 'edit') { show('edit'); editor(n); return; }
  b.disabled = true;
  try {
    if (a === 'del') {
      if (!confirm(`حذف الخبر «${n.title}» وملفاته نهائياً؟`)) { b.disabled = false; return; }
      await saveNews(d => d.filter(x => String(x.id) !== id), `delete news ${id}`);
      await deleteStoryPage(id);
      const still = JSON.stringify(NEWS);
      for (const p of new Set([n.image, n.video, ...(n.images || [])])) if (p && p.startsWith('media/') && !still.includes(p)) await delFile(p);
      toast('تم الحذف ✓');
    } else {
      await saveNews(d => d.map(x => String(x.id) === id ? { ...x, [a]: !x[a] } : x), `toggle ${a} ${id}`);
      toast(a === 'breaking' ? 'تم تحديث «عاجل» ✓' : 'تم تحديث «رئيسي» ✓');
    }
  } catch (er) { toast('خطأ: ' + er.message, 4000); }
  const v = $$('#nav button.on')[0]?.dataset.v; v === 'news' ? newsView() : dash();
}
$('#newsList').onclick = rowAction; $('#dashList').onclick = rowAction;
function newsView() {
  const sel = $('#nc'), cur = sel.value;
  sel.innerHTML = '<option value="">كل الأقسام</option>' + SITE.categories.map(c => `<option>${esc(c)}</option>`).join('');
  sel.value = cur;
  const q = $('#nq').value.trim().toLowerCase();
  const list = NEWS.filter(n => (!sel.value || n.category === sel.value) && (!q || `${n.title} ${n.summary}`.toLowerCase().includes(q)));
  $('#newsList').innerHTML = list.map(row).join('') || '<p class="muted">لا توجد نتائج.</p>';
}
$('#nq').oninput = newsView; $('#nc').onchange = newsView;

/* ---------- editor ---------- */
const F = () => $('#ed').elements;
function localDT(d) { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); }
function fillCats(sel) { $('#edCat').innerHTML = SITE.categories.map(c => `<option>${esc(c)}</option>`).join(''); if (sel) $('#edCat').value = sel; }
function editor(n) {
  editing = n; vFile = null; $('#vFile').value = ''; $('#prog').hidden = true;
  $('#edTitle').textContent = n ? 'تعديل خبر' : 'خبر جديد';
  const f = F(); $('#ed').reset();
  fillCats(n?.category);
  f.type.value = n?.type || 'image';
  f.title.value = n?.title || ''; f.summary.value = n?.summary || ''; f.body.value = n?.body || '';
  f.author.value = n?.author || SITE.name || ''; f.createdAt.value = localDT(n?.createdAt || Date.now());
  f.ratio.value = n?.ratio || ''; f.breaking.checked = !!n?.breaking; f.featured.checked = !!n?.featured; f.video.value = n?.video && !n.video.startsWith('media/') ? n.video : '';
  imgs = (n?.images?.length ? n.images : n?.image ? [n.image] : []).map(p => ({ path: p, url: raw(p) }));
  drawThumbs(); typeUI(); vPreview(); pushUI();
}
function typeUI() { const t = F().type.value; $('#fsVid').hidden = t !== 'video'; $('#fsImg').querySelector('legend').firstChild.textContent = t === 'video' ? 'صورة الغلاف (اختياري) ' : 'الصور '; }
$('#edType').onchange = typeUI;
const pushUI = () => { $('#pushChk').hidden = !(W() && F().breaking.checked); };
$('#ed').addEventListener('change', e => { if (e.target.name === 'breaking') pushUI(); });
function drawThumbs() {
  $('#thumbs').innerHTML = imgs.map((m, i) => `<div class="th"><img src="${esc(m.url)}" alt=""><div class="tb"><button type="button" data-m="r" data-i="${i}" title="تقديم">→</button><button type="button" data-m="c" data-i="${i}" title="اجعلها الغلاف">★</button><button type="button" data-m="x" data-i="${i}" title="حذف">✕</button><button type="button" data-m="l" data-i="${i}" title="تأخير">←</button></div></div>`).join('');
}
$('#thumbs').onclick = e => {
  const b = e.target.closest('button[data-m]'); if (!b) return; const i = +b.dataset.i, m = b.dataset.m;
  if (m === 'x') imgs.splice(i, 1);
  if (m === 'c') imgs.unshift(imgs.splice(i, 1)[0]);
  if (m === 'r' && i > 0) [imgs[i - 1], imgs[i]] = [imgs[i], imgs[i - 1]];
  if (m === 'l' && i < imgs.length - 1) [imgs[i + 1], imgs[i]] = [imgs[i], imgs[i + 1]];
  drawThumbs();
};
async function compress(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.82));
  return blob || file;
}
async function addFiles(files) {
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    try { const b = await compress(f); imgs.push({ blob: b, name: slug(f.name), url: URL.createObjectURL(b) }); }
    catch (e) { toast('تعذّرت قراءة صورة: ' + f.name); }
  }
  drawThumbs();
}
$('#pick').onclick = () => $('#imgIn').click();
$('#imgIn').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
const dz = $('#drop');
['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('over'); }));
dz.addEventListener('drop', e => addFiles([...e.dataTransfer.files]));
function embed(url) {
  let m;
  if ((m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/))) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  if ((m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/))) return `https://player.vimeo.com/video/${m[1]}`;
  if ((m = url.match(/instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/))) return `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed`;
  if (/facebook\.com|fb\.watch/.test(url)) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`;
  if ((m = url.match(/tiktok\.com\/.*video\/(\d+)/))) return `https://www.tiktok.com/player/v1/${m[1]}?music_info=0&description=0&rel=0`;
  return '';
}
function vPreview() {
  const u = F().video.value.trim(), p = $('#vPrev');
  if (vFile) p.innerHTML = `<div class="vid"><video src="${URL.createObjectURL(vFile)}" controls></video></div>`;
  else if (u && embed(u)) p.innerHTML = `<div class="vid"><iframe src="${esc(embed(u))}" allowfullscreen></iframe></div>`;
  else if (editing?.video?.startsWith('media/')) p.innerHTML = `<div class="vid"><video src="${esc(raw(editing.video))}" controls></video></div><p class="muted">ملف مرفوع حالياً — ارفع ملفاً جديداً أو ضع رابطاً لاستبداله.</p>`;
  else p.innerHTML = u ? '<p class="err">رابط غير مدعوم.</p>' : '';
  const v = p.querySelector('.vid');
  if (v) { const tall = /shorts\/|\/reels?\/|tiktok|\/share\/r\//.test(u); const [w, h] = (F().ratio.value || (tall ? '9:16' : '16:9')).split(':').map(Number); v.style.cssText = `aspect-ratio:${w}/${h};width:min(100%,calc(70vh * ${w / h}));margin:auto`; }
}
$('#ed').ratio.onchange = () => vPreview();
$('#vUrl').oninput = () => { vFile = null; $('#vFile').value = ''; vPreview(); };
$('#vFile').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > MAX_VIDEO) { toast(`حجم الفيديو ${fmtSize(f.size)} — الحد 25MB. اضغطه أو استخدم رابط يوتيوب.`, 5000); e.target.value = ''; return; }
  vFile = f; F().video.value = ''; vPreview();
};
$('#newCat').onclick = async () => {
  const c = (prompt('اسم القسم الجديد:') || '').trim(); if (!c) return;
  if (SITE.categories.includes(c)) { fillCats(c); return; }
  try { await saveSite(d => ({ ...d, categories: [...(d.categories || []), c] }), `add category ${c}`); fillCats(c); toast('تمت إضافة القسم ✓'); } catch (e) { toast('خطأ: ' + e.message); }
};
$('#cancelEd').onclick = () => show('news');
function prog(p, label) { const el = $('#prog'); el.hidden = false; el.querySelector('i').style.width = Math.round(p * 100) + '%'; el.querySelector('span').textContent = label; }
async function upload(path, blob, label, base, span) {
  const b64 = await blobB64(blob);
  for (let i = 0; i < 3; i++) {
    try { return await putFile(path, b64, `upload ${path}`, null, p => prog(base + p * span, label)); }
    catch (e) { if (i === 2 || (e.status && e.status < 500 && e.status !== 409)) throw e; await sleep(1000 * (i + 1)); }
  }
}
$('#ed').onsubmit = async e => {
  e.preventDefault();
  const f = F(), type = f.type.value, btn = $('#saveBtn');
  if (type === 'video' && !f.video.value.trim() && !vFile && !editing?.video) { toast('أضف رابط فيديو أو ملفاً.'); return; }
  if (type === 'image' && !imgs.length) { toast('أضف صورة واحدة على الأقل.'); return; }
  if (f.video.value.trim() && !embed(f.video.value.trim())) { toast('رابط الفيديو غير مدعوم.'); return; }
  btn.disabled = true;
  try {
    const id = editing?.id || String(Date.now());
    const jobs = imgs.filter(m => m.blob).length + (vFile ? 1 : 0) + 1; let done = 0;
    const paths = [];
    for (const m of imgs) {
      if (m.blob) { const p = `media/images/${Date.now()}-${m.name}.webp`; await upload(p, m.blob, `رفع الصور… (${done + 1}/${jobs})`, done / jobs, 1 / jobs); m.path = p; m.blob = null; done++; }
      paths.push(m.path);
    }
    let video = f.video.value.trim();
    if (type === 'video' && vFile) { const ext = (vFile.name.split('.').pop() || 'mp4').toLowerCase(); const p = `media/videos/${Date.now()}-${slug(vFile.name)}.${ext}`; await upload(p, vFile, `رفع الفيديو… (${done + 1}/${jobs})`, done / jobs, 1 / jobs); video = p; done++; }
    else if (type === 'video' && !video && editing?.video) video = editing.video;
    if (type !== 'video') video = '';
    prog(done / jobs, 'حفظ الخبر…');
    const item = {
      id, type, title: f.title.value.trim(), summary: f.summary.value.trim(), body: f.body.value.trim(), category: f.category.value,
      author: f.author.value.trim(), image: paths[0] || '', images: paths, video,
      ratio: type === 'video' ? f.ratio.value : '', breaking: f.breaking.checked, featured: f.featured.checked, createdAt: new Date(f.createdAt.value || Date.now()).toISOString()
    };
    await saveNews(d => { const i = d.findIndex(x => String(x.id) === id); if (i >= 0) d[i] = item; else d.unshift(item); return d; }, `${editing ? 'edit' : 'add'} news ${id}`);
    if (editing) {
      const still = JSON.stringify(NEWS);
      for (const p of new Set([editing.image, editing.video, ...(editing.images || [])])) if (p && p.startsWith('media/') && !still.includes(p)) await delFile(p);
    }
    prog(0.97, 'صفحة الخبر للمشاركة…'); await writeStoryPage(item);
    prog(1, 'تم ✓'); toast(editing ? 'تم تحديث الخبر ✓' : 'تم نشر الخبر ✓');
    if (item.breaking && f.push?.checked && W()) pushWhenLive(item.id);
    setTimeout(() => show('news'), 700);
  } catch (er) { toast('فشل الحفظ: ' + er.message, 5000); $('#prog').hidden = true; }
  btn.disabled = false;
};

/* ---------- categories ---------- */
function catsView() {
  const cats = SITE.categories;
  $('#catList').innerHTML = cats.map((c, i) => `<div class="item" data-i="${i}"><div class="tx"><b>${esc(c)}</b><small>${NEWS.filter(n => n.category === c).length} خبر</small></div><div class="acts"><button class="tg" data-a="up" ${i ? '' : 'disabled'}>↑</button><button class="tg" data-a="down" ${i < cats.length - 1 ? '' : 'disabled'}>↓</button><button class="tg" data-a="ren">✏️ إعادة تسمية</button><button class="tg" data-a="del">🗑️ حذف</button></div></div>`).join('') || '<p class="muted">لا توجد أقسام.</p>';
}
$('#catAdd').onsubmit = async e => {
  e.preventDefault(); const c = $('#catName').value.trim(); if (!c || SITE.categories.includes(c)) return;
  try { await saveSite(d => ({ ...d, categories: [...(d.categories || []), c] }), `add category ${c}`); $('#catName').value = ''; catsView(); toast('تمت الإضافة ✓'); } catch (er) { toast('خطأ: ' + er.message); }
};
$('#catList').onclick = async e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const i = +b.closest('.item').dataset.i, c = SITE.categories[i], a = b.dataset.a;
  try {
    if (a === 'up' || a === 'down') {
      const j = a === 'up' ? i - 1 : i + 1;
      await saveSite(d => { const x = [...d.categories]; [x[i], x[j]] = [x[j], x[i]]; return { ...d, categories: x }; }, 'reorder categories');
    } else if (a === 'ren') {
      const nn = (prompt('الاسم الجديد للقسم:', c) || '').trim(); if (!nn || nn === c) return;
      await saveSite(d => ({ ...d, categories: d.categories.map(x => x === c ? nn : x) }), `rename category ${c}`);
      await saveNews(d => d.map(n => n.category === c ? { ...n, category: nn } : n), `move news ${c} -> ${nn}`);
    } else if (a === 'del') {
      const others = SITE.categories.filter(x => x !== c), cnt = NEWS.filter(n => n.category === c).length;
      let target = '';
      if (cnt) {
        if (!others.length) { toast('أضف قسماً آخر أولاً لنقل الأخبار إليه.'); return; }
        const ans = prompt(`في القسم ${cnt} خبر. إلى أي قسم تُنقل؟\n${others.map((o, k) => `${k + 1}. ${o}`).join('\n')}\nاكتب الرقم:`, '1');
        target = others[(+ans || 0) - 1]; if (!target) return;
      } else if (!confirm(`حذف القسم «${c}»؟`)) return;
      if (target) await saveNews(d => d.map(n => n.category === c ? { ...n, category: target } : n), `move news ${c} -> ${target}`);
      await saveSite(d => ({ ...d, categories: d.categories.filter(x => x !== c) }), `delete category ${c}`);
    }
    catsView(); toast('تم ✓');
  } catch (er) { toast('خطأ: ' + er.message); }
};


/* ---------- engagement (Worker) ---------- */
const W = () => (SITE.api || '').replace(/\/+$/, '');
const wcall = (path, opt = {}) => fetch(W() + path, { ...opt, headers: { Authorization: `Bearer ${G.token}`, 'Content-Type': 'application/json', ...(opt.headers || {}) } }).then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); return r.headers.get('content-type')?.includes('json') ? r.json() : r.blob(); });
async function engView() {
  const has = !!W(); $('#engNote').hidden = has; $('#engBody').hidden = !has; if (!has) return;
  try {
    const s = await wcall('/admin/stats');
    const st = [['قراءة كلّية', s.views], ['قراءة اليوم', s.today], ['تعليق ينتظر', s.pending], ['مشترك بالنشرة', s.subscribers], ['جهاز مفعّل للتنبيه', s.devices]];
    $('#engStats').innerHTML = st.map(([l, v], i) => `<div class="stat" style="animation-delay:${i * 60}ms"><b>${Number(v).toLocaleString('ar-IQ')}</b><span>${l}</span></div>`).join('');
    $('#engTop').innerHTML = s.top.map(t => { const n = NEWS.find(x => String(x.id) === String(t.id)); return n ? `<div class="item"><div class="tx"><b>${esc(n.title)}</b><small>${Number(t.views).toLocaleString('ar-IQ')} قراءة · ${esc(n.category)}</small></div></div>` : ''; }).join('') || '<p class="muted">لا توجد قراءات بعد.</p>';
    if (!s.ai) $('#engTop').insertAdjacentHTML('beforebegin', '');
  } catch (e) { $('#engStats').innerHTML = `<p class="err">تعذّر الاتصال بالخدمات: ${esc(e.message)}</p>`; }
  loadComments('pending'); loadComments('approved');
}
async function loadComments(st) {
  const box = st === 'pending' ? $('#cmPending') : $('#cmApproved');
  try {
    const list = await wcall(`/admin/comments?status=${st}`);
    box.innerHTML = list.map(c => { const n = NEWS.find(x => String(x.id) === String(c.id)); return `<div class="item" data-cid="${c.cid}"><div class="tx" style="white-space:normal"><b>${esc(c.name)}</b><small>${n ? esc(n.title) : 'خبر محذوف'} · ${new Date(c.at).toLocaleString('ar-IQ')}</small><p style="margin-top:4px">${esc(c.body)}</p></div><div class="acts">${st === 'pending' ? '<button class="tg on" data-a="approve">✓ انشر</button>' : ''}<button class="tg" data-a="delete">🗑️ احذف</button></div></div>`; }).join('') || `<p class="muted">${st === 'pending' ? 'لا توجد تعليقات تنتظر.' : 'لا توجد تعليقات منشورة.'}</p>`;
  } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
document.addEventListener('click', async e => {
  const b = e.target.closest('#v-eng [data-a]'); if (!b) return;
  const cid = b.closest('[data-cid]').dataset.cid; b.disabled = true;
  try { await wcall(`/admin/comments/${cid}/${b.dataset.a}`, { method: 'POST' }); toast(b.dataset.a === 'approve' ? 'نُشر التعليق ✓' : 'حُذف التعليق ✓'); engView(); } catch (er) { toast('خطأ: ' + er.message); b.disabled = false; }
});
$('#pushNow').onclick = async e => { e.target.disabled = true; try { const r = await wcall('/admin/push', { method: 'POST' }); toast(`أُرسل التنبيه إلى ${r.sent} جهاز${r.removed ? ` (أُزيل ${r.removed} جهاز لم يعد مشتركاً)` : ''}`); } catch (er) { toast('خطأ: ' + er.message); } e.target.disabled = false; };
$('#subsCsv').onclick = async () => { try { const blob = await wcall('/admin/subs.csv'); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'athar-subscribers.csv'; a.click(); } catch (er) { toast('خطأ: ' + er.message); } };
/* push after the site has the new story live (GitHub Pages takes 1–2 minutes) */
async function pushWhenLive(id) {
  if (!W()) return;
  const live = `${siteBase()}data/news.json`;
  toast('سيُرسل التنبيه حين يظهر الخبر في الموقع (دقيقة أو دقيقتان)…', 5000);
  for (let i = 0; i < 24; i++) {
    await sleep(10000);
    try { const d = await fetch(`${live}?v=${Date.now()}`, { cache: 'no-store' }).then(r => r.json()); if (d.some(n => String(n.id) === String(id))) { const r = await wcall('/admin/push', { method: 'POST' }); toast(`🔔 أُرسل التنبيه إلى ${r.sent} جهاز`); return; } } catch (e) {}
  }
  toast('لم يظهر الخبر بعد في الموقع. أرسل التنبيه يدوياً من «التفاعل».', 6000);
}

/* ---------- media ---------- */
async function mediaView() {
  $('#mediaList').innerHTML = '<p class="muted">جاري التحميل…</p>';
  try {
    const [im, vd] = await Promise.all([api(`/contents/media/images?ref=${G.branch}&t=${Date.now()}`), api(`/contents/media/videos?ref=${G.branch}&t=${Date.now()}`)]);
    const files = [...(im || []), ...(vd || [])].filter(f => f.type === 'file' && !f.name.startsWith('.'));
    const used = JSON.stringify(NEWS) + JSON.stringify(SITE);
    const total = files.reduce((s, f) => s + f.size, 0);
    $('#mediaInfo').textContent = `${files.length} ملف — ${fmtSize(total)} (حد المستودع المنصوح به 1GB)`;
    $('#mediaList').innerHTML = files.map(f => {
      const u = used.includes(f.path), isV = /\.(mp4|webm|mov)$/i.test(f.name);
      return `<div class="mf" data-p="${esc(f.path)}" data-sha="${f.sha}">${isV ? `<video src="${esc(raw(f.path))}" preload="metadata" muted></video>` : `<img src="${esc(raw(f.path))}" loading="lazy" alt="">`}<div><span>${fmtSize(f.size)} · <b class="${u ? 'u' : 'nu'}">${u ? 'مستخدم' : 'غير مستخدم'}</b></span><button class="tg" data-a="del">🗑️</button></div></div>`;
    }).join('') || '<p class="muted">لا توجد ملفات.</p>';
  } catch (er) { $('#mediaList').innerHTML = `<p class="err">${esc(er.message)}</p>`; }
}
$('#mediaList').onclick = async e => {
  const b = e.target.closest('button[data-a=del]'); if (!b) return;
  const card = b.closest('.mf'), p = card.dataset.p;
  const inUse = (JSON.stringify(NEWS) + JSON.stringify(SITE)).includes(p);
  if (!confirm(inUse ? `⚠️ هذا الملف مستخدم في خبر. حذفه سيترك الخبر بلا صورة/فيديو. متابعة؟` : `حذف ${p} نهائياً؟`)) return;
  b.disabled = true;
  try { await api(`/contents/${enc(p)}`, { method: 'DELETE', body: JSON.stringify({ message: `delete ${p}`, sha: card.dataset.sha, branch: G.branch }) }); card.remove(); toast('تم الحذف ✓'); }
  catch (er) { toast('خطأ: ' + er.message); b.disabled = false; }
};

/* ---------- settings ---------- */
let logoBlob = null;
function settingsView() {
  const f = $('#st').elements, s = SITE;
  ['name', 'nameEn', 'tagline', 'about', 'email', 'whatsapp', 'domain', 'api'].forEach(k => f[k].value = s[k] || '');
  f.color.value = /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#D7141A';
  f.ticker.value = (s.ticker || []).join('\n');
  ['facebook', 'instagram', 'youtube', 'tiktok', 'x', 'telegram'].forEach(k => f['s_' + k].value = (s.social || {})[k] || '');
  $('#logoPrev').src = s.logo ? raw(s.logo) : 'assets/img/logo.svg'; logoBlob = null; $('#logoIn').value = '';
}
$('#logoIn').onchange = e => { const f = e.target.files[0]; if (!f) return; if (f.size > 1048576) { toast('الحد 1MB للشعار'); e.target.value = ''; return; } logoBlob = f; $('#logoPrev').src = URL.createObjectURL(f); };
$('#st').onsubmit = async e => {
  e.preventDefault(); const f = e.target.elements, btn = e.submitter; if (btn) btn.disabled = true;
  try {
    let logo = SITE.logo || 'assets/img/logo.svg';
    if (logoBlob) {
      const ext = logoBlob.type.includes('svg') ? 'svg' : logoBlob.type.includes('webp') ? 'webp' : 'png';
      const p = `media/images/logo-${Date.now()}.${ext}`;
      await putFile(p, await blobB64(logoBlob), 'upload logo');
      logo = p;
    }
    const social = {}; ['facebook', 'instagram', 'youtube', 'tiktok', 'x', 'telegram'].forEach(k => social[k] = f['s_' + k].value.trim());
    await saveSite(d => ({ ...d, name: f.name.value.trim(), nameEn: f.nameEn.value.trim(), tagline: f.tagline.value.trim(), about: f.about.value.trim(), color: f.color.value, email: f.email.value.trim(), whatsapp: f.whatsapp.value.replace(/\D/g, ''), domain: f.domain.value.trim(), api: f.api.value.trim().replace(/\/+$/, ''), ticker: f.ticker.value.split('\n').map(x => x.trim()).filter(Boolean), social, logo }), 'update settings');
    document.documentElement.style.setProperty('--brand', SITE.color);
    toast('تم حفظ الإعدادات ✓'); settingsView(); feeds();
  } catch (er) { toast('خطأ: ' + er.message); }
  if (btn) btn.disabled = false;
};
$('#backup').onclick = () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), site: SITE, news: NEWS }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `athar-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
};
$('#pwForm').onsubmit = async e => {
  e.preventDefault();
  const o = $('#pwOld').value, n = $('#pwNew').value;
  if (o !== PW) { toast('كلمة السر الحالية خاطئة'); return; }
  if (n.length < 8 || n !== $('#pwNew2').value) { toast('الجديدة قصيرة أو غير متطابقة'); return; }
  try {
    const h = await sha256(SALT + n);
    await updateJSON('data/auth.json', {}, () => ({ hash: h }), 'change admin password');
    PW = n; if (ls.get('adm_tok_enc')) ls.set('adm_tok_enc', await encTok(G.token, PW));
    e.target.reset(); toast('تم تغيير كلمة السر ✓ (تُفعّل في الموقع خلال دقيقتين)');
  } catch (er) { toast('خطأ: ' + er.message); }
};

/* ---------- boot ---------- */
if (!window.crypto?.subtle) { $('#passErr').textContent = 'افتح اللوحة عبر https لتعمل الحماية.'; }
initPass();
})();
