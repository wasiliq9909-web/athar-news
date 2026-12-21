/* Athar News — public site */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PAGE = 12;

const A = window.ATHAR = { site: {}, news: [], open: null, norm: null };
let cat = 'all', query = '', shown = PAGE;

/* ---------- Arabic normalisation (shared with assistant) ---------- */
A.norm = s => String(s || '').toLowerCase()
  .replace(/[ً-ْـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');

/* ---------- time ago ---------- */
A.ago = iso => {
  const d = (Date.now() - new Date(iso)) / 1000;
  if (isNaN(d)) return '';
  if (d < 60) return 'الآن';
  const m = Math.floor(d / 60); if (m < 60) return m === 1 ? 'قبل دقيقة' : m === 2 ? 'قبل دقيقتين' : m <= 10 ? `قبل ${m} دقائق` : `قبل ${m} دقيقة`;
  const h = Math.floor(m / 60); if (h < 24) return h === 1 ? 'قبل ساعة' : h === 2 ? 'قبل ساعتين' : h <= 10 ? `قبل ${h} ساعات` : `قبل ${h} ساعة`;
  const dd = Math.floor(h / 24); if (dd < 30) return dd === 1 ? 'قبل يوم' : dd === 2 ? 'قبل يومين' : dd <= 10 ? `قبل ${dd} أيام` : `قبل ${dd} يوماً`;
  return new Date(iso).toLocaleDateString('ar-IQ', { year: 'numeric', month: 'long', day: 'numeric' });
};

/* ---------- video parsing ---------- */
A.embed = url => {
  if (!url) return null;
  let m;
  if ((m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/))) return { src: `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0`, tall: /shorts\//.test(url), thumb: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` };
  if ((m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/))) return { src: `https://player.vimeo.com/video/${m[1]}?autoplay=1` };
  if ((m = url.match(/instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/))) return { src: `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed`, tall: true };
  if (/facebook\.com|fb\.watch/.test(url)) return { tall: /\/reel|\/share\/r\//.test(url), src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&autoplay=true` };
  if ((m = url.match(/tiktok\.com\/.*video\/(\d+)/))) return { src: `https://www.tiktok.com/player/v1/${m[1]}?autoplay=1&music_info=0&description=0&rel=0`, tall: true };
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url) || url.startsWith('media/')) return { file: url };
  return { src: url };
};
const thumbOf = n => n.image || (n.images && n.images[0]) || (n.type === 'video' && A.embed(n.video)?.thumb) || '';

/* ---------- data ---------- */
async function load() {
  const v = Date.now();
  const [s, n] = await Promise.all([
    fetch(`data/site.json?v=${v}`).then(r => r.json()).catch(() => ({})),
    fetch(`data/news.json?v=${v}`).then(r => r.json()).catch(() => [])
  ]);
  A.site = s; A.news = (Array.isArray(n) ? n : []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/* ---------- site info ---------- */
function applySite() {
  const s = A.site;
  if (s.color) { document.documentElement.style.setProperty('--brand', s.color); }
  $$('[data-site]').forEach(el => { const k = el.dataset.site; if (s[k]) el.textContent = s[k]; });
  if (s.logo) $$('img[src$="logo.svg"]').forEach(i => i.src = s.logo);
  if (s.name) document.title = `${s.name} | ${s.tagline || ''}`;
  $('#yr').textContent = new Date().getFullYear();
  const wa = $('#wa');
  if (s.whatsapp) wa.href = `https://wa.me/${String(s.whatsapp).replace(/\D/g, '')}`; else wa.hidden = true;
  const mail = $('#mail'); if (s.email) { mail.href = `mailto:${s.email}`; mail.textContent = s.email; }
  const ic = { facebook: 'f', instagram: 'IG', youtube: '▶', tiktok: '♪', x: '𝕏', telegram: '✈' };
  const nm = { facebook: 'فيسبوك', instagram: 'إنستغرام', youtube: 'يوتيوب', tiktok: 'تيك توك', x: 'X', telegram: 'تيليغرام' };
  $('#social').innerHTML = Object.entries(s.social || {}).filter(([, u]) => u).map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${nm[k]}" title="${nm[k]}">${ic[k] || '•'}</a>`).join('');
  const cats = s.categories || [];
  $('#cats').innerHTML = `<button data-cat="all" class="on">الرئيسية</button>` + cats.map(c => `<button data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  $('#filterChips').innerHTML = `<button data-cat="all" class="on">الأحدث</button><button data-cat="__video">🎬 فيديو</button><button data-cat="__breaking">🔴 عاجل</button>`;
  $('#ftrCats').innerHTML = cats.map(c => `<a href="#" data-cat="${esc(c)}">${esc(c)}</a>`).join('');
  const soc = $('#social').innerHTML;
  $('#tbSocial').innerHTML = soc; $('#drSocial').innerHTML = soc;
  if ($('#follow')) $('#follow').innerHTML = Object.entries(s.social || {}).filter(([, u]) => u).map(([k, u]) => `<a class="fl fl-${k}" href="${esc(u)}" target="_blank" rel="noopener"><span>${ic[k]}</span>${nm[k]}</a>`).join('')
    + (s.whatsapp ? `<a class="fl fl-wa" href="https://wa.me/${String(s.whatsapp).replace(/\D/g, '')}" target="_blank" rel="noopener"><span>✆</span>واتساب</a>` : '');

  $('#drLinks').innerHTML = `<button data-cat="all">الرئيسية</button>` + cats.map(c => `<button data-cat="${esc(c)}">${esc(c)} <small>${A.news.filter(n => n.category === c).length}</small></button>`).join('') + `<button data-cat="__video">🎬 فيديو</button><button data-cat="__breaking">🔴 عاجل</button>`;
}

/* ---------- ticker ---------- */
function ticker() {
  const items = A.news.filter(n => n.breaking).map(n => `<a href="?n=${n.id}" data-id="${n.id}">${esc(n.title)}</a>`)
    .concat((A.site.ticker || []).filter(Boolean).map(t => `<a>${esc(t)}</a>`));
  const tr = $('#tkTrack');
  tr.innerHTML = items.join('') || `<a>${esc(A.site.tagline || '')}</a>`;
  tr.style.animationDuration = Math.max(20, tr.scrollWidth / 70) + 's';
  tr.addEventListener('click', e => { const a = e.target.closest('[data-id]'); if (a) { e.preventDefault(); openNews(a.dataset.id); } });
}

/* ---------- slider ---------- */
const SL = { i: 0, items: [], timer: 0, t0: 0, paused: false, auto: store.get('slAuto', '1') === '1', dur: 6000 };
function slider() {
  const featured = A.news.filter(n => n.featured);
  const rest = A.news.filter(n => !n.featured);
  SL.items = [...featured, ...rest.filter(n => n.breaking), ...rest.filter(n => !n.breaking)].slice(0, 5);
  if (!SL.items.length) { $('#hero').hidden = true; return; }
  $('#hero').hidden = false;
  $('#slides').innerHTML = SL.items.map((n, i) => `
    <div class="slide" data-id="${n.id}" role="group" aria-label="${i + 1} من ${SL.items.length}">
      <div class="sl-img">${thumbOf(n) ? `<img src="${esc(thumbOf(n))}" alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>` : `<div class="c-noimg" style="height:100%"><img src="${esc(A.site.logo || 'assets/img/logo.svg')}" alt=""></div>`}${n.type === 'video' ? '<span class="play">▶</span>' : ''}</div>
      <div class="sl-cap"><div class="when"><i></i>${A.ago(n.createdAt)} ${n.breaking ? '<span class="tag">عاجل</span>' : ''}<span class="tag cat">${esc(n.category)}</span></div><h2>${esc(n.title)}</h2><p>${esc(n.summary)}</p></div>
    </div>`).join('');
  $('#dots').innerHTML = SL.items.map((_, i) => `<button aria-label="الخبر ${i + 1}"></button>`).join('');
  $$('#dots button').forEach((b, i) => b.onclick = () => go(i));
  $$('.slide').forEach(s => s.onclick = () => openNews(s.dataset.id));
  $('#slPrev').onclick = () => go(SL.i - 1);
  $('#slNext').onclick = () => go(SL.i + 1);
  const el = $('#slider');
  [el, $('#seisGraph')].forEach(x => { x.addEventListener('mouseenter', () => SL.paused = true); x.addEventListener('mouseleave', () => SL.paused = false); });
  el.addEventListener('keydown', e => { if (e.key === 'ArrowRight') go(SL.i - 1); if (e.key === 'ArrowLeft') go(SL.i + 1); });
  let sx = null, sy = 0;
  el.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; SL.paused = true; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(SL.i + (dx > 0 ? 1 : -1));
    sx = null; SL.paused = false;
  });
  modeBtn(); $('#slMode').onclick = () => { SL.auto = !SL.auto; store.set('slAuto', SL.auto ? '1' : '0'); modeBtn(); };
  seismo(); go(0); requestAnimationFrame(tick);
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { seismo(false); go(SL.i); }, 200); });
}
/* the trace: each story is a spike; height = weight, x = time (now on the left) */
function seismo(animate = true) {
  const box = $('#seisGraph'), W = Math.max(320, box.clientWidth), H = box.clientHeight || 230, base = H * .72;
  const items = A.news.slice(0, 40), now = Date.now();
  const ages = items.map(n => Math.max(0, now - new Date(n.createdAt)));
  const span = Math.max(6 * 36e5, Math.max(...ages, 0) * 1.08);
  const X = age => 24 + (age / span) * (W - 48);
  const amp = n => (n.breaking ? .62 : n.featured ? .52 : .26 + (n.type === 'video' ? .06 : 0)) * base;
  // deterministic tremor
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const pk = items.map((n, i) => ({ n, x: X(ages[i]), a: amp(n) })).sort((p, q) => p.x - q.x);
  const pts = []; let x = 0, k = 0;
  while (x <= W) {
    const near = pk[k];
    if (near && x >= near.x - 7) {
      pts.push([near.x - 6, base + 2], [near.x - 3, base - near.a * .35], [near.x, base - near.a], [near.x + 3, base + near.a * .28], [near.x + 7, base - 3]);
      x = near.x + 9; k++; continue;
    }
    pts.push([x, base + (rnd() - .5) * 6]); x += 6;
  }
  const d = 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
  const hours = span / 36e5, step = hours <= 12 ? 2 : hours <= 48 ? 6 : hours <= 168 ? 24 : 72;
  let ticks = '';
  for (let h = step; h < hours; h += step) { const tx = X(h * 36e5); ticks += `<line x1="${tx}" x2="${tx}" y1="8" y2="${H - 18}"/><text class="sg-tick" x="${tx}" y="${H - 2}" text-anchor="middle">${h < 24 ? `قبل ${h} س` : `قبل ${Math.round(h / 24)} ي`}</text>`; }
  const top = new Set(SL.items.map(n => String(n.id)));
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="خط زمني للأخبار">
    <g class="sg-grid"><line x1="0" x2="${W}" y1="${base}" y2="${base}"/>${ticks}</g>
    <path class="sg-trace${animate ? ' draw' : ''}" d="${d}"/>
    <text class="sg-tick" x="24" y="${H - 2}" text-anchor="middle">الآن</text>
    <circle class="sg-now" cx="18" cy="${base}" r="4"/><circle class="sg-now-r" cx="18" cy="${base}" r="4"/>
    ${pk.map(p => `<g class="sg-pk${p.n.breaking ? ' br' : ''}${top.has(String(p.n.id)) ? ' top' : ''}" data-id="${p.n.id}" tabindex="0" role="button" aria-label="${esc(p.n.title)}"><rect class="hit" x="${p.x - 10}" y="${base - p.a - 12}" width="20" height="${p.a + 24}"/><circle cx="${p.x}" cy="${base - p.a}" r="5.5"/></g>`).join('')}
  </svg><div class="sg-tip" id="sgTip"></div>`;
  const path = $('.sg-trace', box); path.style.setProperty('--len', Math.ceil(path.getTotalLength()));
  const tip = $('#sgTip');
  $$('.sg-pk', box).forEach(g => {
    const n = A.news.find(x => String(x.id) === g.dataset.id), c = g.querySelector('circle');
    const show = () => { tip.textContent = n.title; const r = c.getBoundingClientRect(), b = box.getBoundingClientRect(); tip.style.right = 'auto'; tip.style.left = (r.left - b.left + r.width / 2) + 'px'; tip.style.top = (r.top - b.top) + 'px'; tip.style.transform = `translate(${r.left - b.left > b.width / 2 ? '-90%' : '-10%'},-115%)`; tip.classList.add('on'); };
    g.addEventListener('mouseenter', show); g.addEventListener('focus', show);
    g.addEventListener('mouseleave', () => tip.classList.remove('on')); g.addEventListener('blur', () => tip.classList.remove('on'));
    const act = () => { const i = SL.items.findIndex(x => String(x.id) === g.dataset.id); i >= 0 ? (go(i), SL.auto && (SL.el = 0)) : openNews(g.dataset.id); };
    g.addEventListener('click', act); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
  });
}
function modeBtn() { $('#slMode').textContent = SL.auto ? '⏸ تلقائي' : '▶ يدوي'; }
function go(i) {
  const N = SL.items.length; SL.i = (i + N) % N; SL.t0 = performance.now(); SL.el = 0;
  $$('.slide').forEach((s, k) => s.classList.toggle('on', k === SL.i));
  $$('#dots button').forEach((s, k) => s.classList.toggle('on', k === SL.i));
  const cur = SL.items[SL.i] && String(SL.items[SL.i].id);
  $$('.sg-pk').forEach(g => g.classList.toggle('on', g.dataset.id === cur));
}
let last = performance.now();
function tick(now) {
  const dt = now - last; last = now;
  const stop = !SL.auto || SL.paused || A.open || document.hidden || RM;
  if (!stop) SL.el = (SL.el || 0) + dt;
  const p = Math.min(1, (SL.el || 0) / SL.dur);
  $('#slProg').style.width = (SL.auto && !RM ? p * 100 : 0) + '%';
  if (p >= 1) go(SL.i + 1);
  requestAnimationFrame(tick);
}

/* ---------- grid ---------- */
function filtered() {
  const q = A.norm(query.trim());
  return A.news.filter(n => {
    if (cat === '__video' && n.type !== 'video') return false;
    if (cat === '__breaking' && !n.breaking) return false;
    if (cat === '__saved' && !saved().includes(String(n.id))) return false;
    if (cat === '__mine' && !follows().includes(n.category)) return false;
    if (cat !== 'all' && !cat.startsWith('__') && n.category !== cat) return false;
    if (q && !A.norm(`${n.title} ${n.summary} ${n.body} ${n.category}`).includes(q)) return false;
    return true;
  });
}
function card(n, i = 1) {
  const t = thumbOf(n), wide = i % 7 === 3 && t;
  const d = new Date(n.createdAt);
  let clock = ''; try { clock = d.toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baghdad' }); } catch (e) {}
  return `<article class="row${n.breaking ? ' br' : ''}${wide ? ' wide' : ''}" data-id="${n.id}" tabindex="0">
    <div class="r-time"><b>${n.breaking ? 'عاجل' : esc(n.category)}</b><span>${A.ago(n.createdAt)}</span>${clock ? `<span>${clock}</span>` : ''}</div>
    <div class="r-body"><h3>${esc(n.title)}</h3>${n.summary ? `<p>${esc(n.summary)}</p>` : ''}</div>
    ${t ? `<div class="r-img"><img src="${esc(t)}" alt="" loading="lazy">${n.type === 'video' ? '<span class="play">▶</span>' : ''}</div>` : `<div class="r-img c-noimg"><img src="${esc(A.site.logo || 'assets/img/logo.svg')}" alt=""></div>`}
  </article>`;
}
const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -40px' }) : null;
function render() {
  const home = cat === 'all' && !query.trim();
  $('#blocks').hidden = !home; $('#bubbles').hidden = !home; $('#hero').hidden = !home || !SL.items.length; if (home && !$('#hero').hidden && !document.querySelector('.sg-trace')) seismo(false);
  const list = filtered(), g = $('#grid');
  
  g.innerHTML = list.slice(0, shown).map((n, i) => card(n, home ? i : i + 1)).join('');
  $('#empty').hidden = list.length > 0;
  $('#empty').textContent = cat === '__mine' ? 'لا تتابع أي قسم بعد. افتح خبراً واضغط «تابع» على قسمه.' : cat === '__saved' ? 'لم تحفظ أخباراً بعد. افتح أي خبر واضغط «احفظ» ليظهر هنا.' : 'لا أثر لنتائج مطابقة. جرّب كلمة أخرى أو قسماً آخر.';
  $('#moreBtn').hidden = list.length <= shown;
  const tt = cat === 'all' ? (query ? `نتائج البحث: ${query}` : 'الحصيلة') : cat === '__video' ? 'فيديو' : cat === '__breaking' ? 'عاجل' : cat === '__saved' ? 'محفوظاتك' : cat === '__mine' ? 'أخبارك' : cat;
  $('#feedTitle').textContent = tt;
}
function setCat(c) {
  cat = c; shown = PAGE; drawer(false);
  $$('#cats button, #filterChips button').forEach(b => b.classList.toggle('on', b.dataset.cat === c));
  render();
}

/* ---------- modal ---------- */
function openNews(id, push = true) {
  if (document.startViewTransition && !RM && $('#modal').hidden && !openNews._vt) { openNews._vt = true; const el = document.querySelector(`[data-id="${id}"] img`); if (el) el.style.viewTransitionName = 'story-media'; document.startViewTransition(() => { if (el) el.style.viewTransitionName = ''; openNews(id, push); }).finished.finally(() => openNews._vt = false); return; }
  const n = A.news.find(x => String(x.id) === String(id)); if (!n) return;
  A.open = n;
  const m = $('#mMedia');
  if (n.type === 'video' && n.video) {
    const e = A.embed(n.video);
    const [rw, rh] = (n.ratio || (e.tall ? '9:16' : '16:9')).split(':').map(Number);
    const box = `style="aspect-ratio:${rw}/${rh};width:min(100%,calc(75vh * ${rw / rh}));max-height:none;margin:auto"`;
    m.innerHTML = e.file ? `<div class="vid" ${box}><video src="${esc(e.file)}" controls autoplay playsinline poster="${esc(n.image || '')}"></video></div>`
      : `<div class="vid" ${box}><iframe src="${esc(e.src)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>`;
    const vd = m.querySelector('video');
    if (vd) vd.play().catch(() => { vd.muted = true; vd.play().catch(() => {}); });
  } else { const t = thumbOf(n); m.innerHTML = t ? `<img src="${esc(t)}" alt="" style="view-transition-name:story-media">` : ''; }
  $('#mMeta').innerHTML = `${n.breaking ? '<span class="tag">عاجل</span>' : ''}<span class="tag cat" style="background:var(--line);color:var(--tx)">${esc(n.category)}</span><span>${esc(n.author || '')}</span><span>${A.ago(n.createdAt)}</span>`;
  $('#mTitle').textContent = n.title;
  $('#mSum').textContent = n.summary || ''; $('#mSum').hidden = !n.summary;
  $('#mText').innerHTML = String(n.body || '').split(/\n+/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
  const imgs = (n.images || []).filter(x => x && x !== thumbOf(n) || (n.images || []).length > 1);
  $('#mGal').innerHTML = (n.images || []).length > 1 ? n.images.map(s => `<img src="${esc(s)}" alt="" loading="lazy">`).join('') : '';
  $$('#mGal img').forEach(i => i.onclick = () => { $('#mMedia').innerHTML = `<img src="${i.src}" alt="">`; $('.m-box').scrollTo({ top: 0, behavior: 'smooth' }); });
  const url = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}n/${n.id}.html`, txt = encodeURIComponent(`${n.title}\n${url}`);
  $('#share').innerHTML = `<button id="cp">🔗 نسخ الرابط</button><a target="_blank" rel="noopener" href="https://wa.me/?text=${txt}">واتساب</a><a target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}">فيسبوك</a><a target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(n.title)}">تيليغرام</a>`;
  $('#cp').onclick = async e => { try { await navigator.clipboard.writeText(url); e.target.textContent = '✓ نُسخ الرابط'; } catch (_) { prompt('انسخ الرابط:', url); } };
  $('#share').insertAdjacentHTML('beforeend', `<button id="shImg">🖼️ شارك كصورة</button>`);
  $('#shImg').onclick = () => shareImage(n);
  readerTools(n); related(n); jsonLd(n, url); countView(n); comments(n);
  $('#modal').hidden = false; document.body.style.overflow = 'hidden';
  $('.m-box').scrollTop = 0; $('.m-close').focus({ preventScroll: true });
  if (push) history.pushState({ n: n.id }, '', `?n=${n.id}`);
  document.title = `${n.title} | ${A.site.name || ''}`;
}
A.openNews = openNews;
function closeModal(pop) {
  if ($('#modal').hidden) return;
  stopSpeak(); $('#modal').hidden = true; $('#mMedia').innerHTML = '';
  $('#ld').textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'NewsMediaOrganization', name: A.site.name, alternateName: A.site.nameEn, logo: 'assets/img/icon-512.png' }); document.body.style.overflow = ''; A.open = null;
  document.title = `${A.site.name || ''} | ${A.site.tagline || ''}`;
  if (!pop && new URLSearchParams(location.search).has('n')) history.pushState({}, '', location.pathname);
}
document.addEventListener('click', e => { if (e.target.closest('#modal [data-close]')) closeModal(); if (e.target.closest('#iosTip [data-close]')) $('#iosTip').hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { drawer(false); closeModal(); $('#iosTip').hidden = true; } });
addEventListener('popstate', () => { const id = new URLSearchParams(location.search).get('n'); id ? openNews(id, false) : closeModal(true); });


/* ---------- reader: time, listen, size, save, related, prev/next ---------- */
const saved = () => { try { return JSON.parse(store.get('saved', '[]')); } catch (e) { return []; } };
const setSaved = a => store.set('saved', JSON.stringify(a));
let fs = +store.get('fs', 17.5);
function readerTools(n) {
  const words = `${n.title} ${n.summary} ${n.body}`.split(/\s+/).filter(Boolean).length;
  const mins = Math.max(1, Math.round(words / 180));
  const isSaved = saved().includes(String(n.id));
  $('#mTools').innerHTML = `<span class="rt">⏱ ${mins === 1 ? 'دقيقة قراءة' : mins === 2 ? 'دقيقتا قراءة' : `${mins} دقائق قراءة`}</span>
    <button id="tts" aria-pressed="false">🔊 استمع</button>
    <span class="fsz"><button id="fsDn" aria-label="تصغير الخط">أ−</button><button id="fsUp" aria-label="تكبير الخط">أ+</button></span>
    <button id="svBtn" aria-pressed="${isSaved}">${isSaved ? '🔖 محفوظ' : '🔖 احفظ'}</button>
    <button id="flBtn" aria-pressed="${follows().includes(n.category)}">${follows().includes(n.category) ? `✓ تتابع ${esc(n.category)}` : `＋ تابع ${esc(n.category)}`}</button>`;
  $('#flBtn').onclick = e => { const on = toggleFollow(n.category); e.target.textContent = on ? `✓ تتابع ${n.category}` : `＋ تابع ${n.category}`; e.target.setAttribute('aria-pressed', on); };
  $('#mText').style.fontSize = fs + 'px';
  $('#fsUp').onclick = () => { fs = Math.min(24, fs + 1.5); store.set('fs', fs); $('#mText').style.fontSize = fs + 'px'; };
  $('#fsDn').onclick = () => { fs = Math.max(14, fs - 1.5); store.set('fs', fs); $('#mText').style.fontSize = fs + 'px'; };
  $('#svBtn').onclick = e => {
    const a = saved(), id = String(n.id), i = a.indexOf(id);
    i >= 0 ? a.splice(i, 1) : a.unshift(id); setSaved(a);
    e.target.textContent = i >= 0 ? '🔖 احفظ' : '🔖 محفوظ'; e.target.setAttribute('aria-pressed', i < 0);
    toast(i >= 0 ? 'أُزيل من المحفوظات' : 'حُفظ الخبر. تجده في «المحفوظات»'); chipsCount();
  };
  $('#tts').onclick = () => speak(n);
  // prev / next in time
  const i = A.news.findIndex(x => x.id === n.id), newer = A.news[i - 1], older = A.news[i + 1];
  $('#mNav').innerHTML = `${newer ? `<button data-go="${newer.id}"><small>الخبر الأحدث</small>${esc(newer.title)}</button>` : '<span></span>'}${older ? `<button data-go="${older.id}"><small>الخبر الأقدم</small>${esc(older.title)}</button>` : ''}`;
  $$('#mNav [data-go]').forEach(b => b.onclick = () => openNews(b.dataset.go));
}
function related(n) {
  const norm = A.norm, words = new Set(norm(n.title).split(/\s+/).filter(w => w.length > 3));
  const scored = A.news.filter(x => x.id !== n.id).map(x => {
    let sc = x.category === n.category ? 2 : 0; norm(x.title).split(/\s+/).forEach(w => { if (words.has(w)) sc += 1; }); return [sc, x];
  }).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
  $('#mRel').innerHTML = scored.length ? `<h3>آثار متصلة</h3><div class="rel">${scored.map(x => `<button data-go="${x.id}">${thumbOf(x) ? `<img src="${esc(thumbOf(x))}" alt="" loading="lazy">` : ''}<b>${esc(x.title)}</b><small>${esc(x.category)} · ${A.ago(x.createdAt)}</small></button>`).join('')}</div>` : '';
  $$('#mRel [data-go]').forEach(b => b.onclick = () => openNews(b.dataset.go));
}
function jsonLd(n, url) {
  const abs = p => p ? new URL(p, location.href).href : undefined;
  $('#ld').textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'NewsArticle', headline: n.title, description: n.summary, image: abs(thumbOf(n)) ? [abs(thumbOf(n))] : undefined,
    datePublished: n.createdAt, articleSection: n.category, author: { '@type': 'Organization', name: n.author || A.site.name }, publisher: { '@type': 'Organization', name: A.site.name, logo: { '@type': 'ImageObject', url: abs('assets/img/icon-512.png') } }, mainEntityOfPage: url });
}
/* listen (Arabic text-to-speech in the browser) */
let speaking = false;
function stopSpeak() { if ('speechSynthesis' in window) speechSynthesis.cancel(); speaking = false; const b = $('#tts'); if (b) { b.textContent = '🔊 استمع'; b.setAttribute('aria-pressed', 'false'); } }
function speak(n) {
  if (!('speechSynthesis' in window)) { toast('متصفحك لا يدعم القراءة الصوتية'); return; }
  if (speaking) { stopSpeak(); return; }
  const voices = speechSynthesis.getVoices(), v = voices.find(v => /^ar/i.test(v.lang));
  if (!v && voices.length) { toast('لا يوجد صوت عربي مثبّت على جهازك. يمكنك إضافته من إعدادات النظام.'); return; }
  const parts = [n.title, n.summary, ...String(n.body || '').split(/\n+/)].filter(Boolean);
  parts.forEach((t, i) => { const u = new SpeechSynthesisUtterance(t); u.lang = v ? v.lang : 'ar-SA'; if (v) u.voice = v; u.rate = 1; if (i === parts.length - 1) u.onend = stopSpeak; speechSynthesis.speak(u); });
  speaking = true; $('#tts').textContent = '⏹ أوقف'; $('#tts').setAttribute('aria-pressed', 'true');
}
/* share as a branded image (1080×1350) */
const loadImg = src => new Promise(res => { if (!src) return res(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
function wrap(ctx, text, maxW) { const words = text.split(/\s+/), lines = []; let line = ''; words.forEach(w => { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }); if (line) lines.push(line); return lines; }
async function shareImage(n) {
  const btn = $('#shImg'); btn.disabled = true; btn.textContent = '⏳ جارٍ التجهيز…';
  try {
    await Promise.all([document.fonts.load('700 64px "Reem Kufi"'), document.fonts.load('500 30px "IBM Plex Sans Arabic"')]).catch(() => {});
    const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#D7141A';
    x.fillStyle = '#0D1B2A'; x.fillRect(0, 0, W, H);
    const im = await loadImg(thumbOf(n));
    if (im) { const r = Math.max(W / im.width, 760 / im.height), w = im.width * r, h = im.height * r; x.drawImage(im, (W - w) / 2, (760 - h) / 2, w, h); }
    const g = x.createLinearGradient(0, 380, 0, 780); g.addColorStop(0, 'rgba(13,27,42,0)'); g.addColorStop(1, 'rgba(13,27,42,1)'); x.fillStyle = g; x.fillRect(0, 380, W, 400);
    // seismograph motif across the seam
    x.strokeStyle = 'rgba(232,236,240,.55)'; x.lineWidth = 3; x.beginPath(); let sx = 0, base = 790; x.moveTo(0, base);
    while (sx < W) { sx += 14; const spike = Math.abs(sx - 760) < 20 ? -120 : Math.abs(sx - 330) < 14 ? -60 : (Math.sin(sx * 1.7) * 6); x.lineTo(sx, base + spike); }
    x.stroke(); x.fillStyle = brand; x.beginPath(); x.arc(760, base - 120, 11, 0, 7); x.fill();
    x.direction = 'rtl'; x.textAlign = 'right';
    const label = n.breaking ? 'عاجل' : n.category; x.font = '700 34px "Reem Kufi"'; const lw = x.measureText(label).width + 44;
    x.fillStyle = n.breaking ? brand : '#E8ECF0'; x.fillRect(W - 70 - lw, 840, lw, 62); x.fillStyle = n.breaking ? '#fff' : '#0D1B2A'; x.fillText(label, W - 92, 884);
    x.fillStyle = '#fff'; x.font = '700 62px "Reem Kufi"';
    let lines = wrap(x, n.title, W - 140); if (lines.length > 4) { lines = lines.slice(0, 4); lines[3] += '…'; }
    lines.forEach((l, i) => x.fillText(l, W - 70, 980 + i * 86));
    x.fillStyle = brand; x.fillRect(0, H - 110, W, 110);
    const logo = await loadImg(A.site.logo || 'assets/img/logo.svg'); if (logo) x.drawImage(logo, 70, H - 92, 74, 74);
    x.fillStyle = '#fff'; x.font = '700 40px "Reem Kufi"'; x.fillText(A.site.name || '', W - 70, H - 40);
    x.direction = 'ltr'; x.textAlign = 'left'; x.font = '500 24px "IBM Plex Sans Arabic"'; x.fillText(location.host + location.pathname.replace(/index\.html$/, ''), 164, H - 46);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const file = new File([blob], `athar-${n.id}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: n.title, text: `${n.title}\n${location.href}` }).catch(() => {});
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); toast('نُزّلت الصورة على جهازك'); }
  } catch (e) { toast('تعذّر تجهيز الصورة'); }
  btn.disabled = false; btn.textContent = '🖼️ شارك كصورة';
}

/* ---------- live layer: new-story watcher, counters, saved, shortcuts ---------- */
function toast(m) { let t = $('#toastPub'); if (!t) { t = document.createElement('div'); t.id = 'toastPub'; t.className = 'toast-pub'; t.setAttribute('role', 'status'); document.body.append(t); } t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2800); }
function pulseCount() {
  const day = A.news.filter(n => Date.now() - new Date(n.createdAt) < 864e5), br = day.filter(n => n.breaking).length;
  $('#seisSub').textContent = day.length ? `خلال 24 ساعة: ${day.length} ${day.length > 2 && day.length < 11 ? 'أخبار' : 'خبر'}${br ? `، منها ${br} عاجل` : ''}. ارتفاع النبضة وزن الخبر.` : 'كل نبضة خبر، وارتفاعها وزنه.';
}
function chipsCount() {
  const n = saved().filter(id => A.news.some(x => String(x.id) === id)).length;
  let b = $('#filterChips [data-cat="__saved"]');
  if (!b) { $('#filterChips').insertAdjacentHTML('beforeend', '<button data-cat="__saved"></button>'); b = $('#filterChips [data-cat="__saved"]'); }
  b.textContent = `🔖 المحفوظات${n ? ` (${n})` : ''}`;
  let m = $('#filterChips [data-cat="__mine"]');
  if (!m) { $('#filterChips [data-cat="all"]').insertAdjacentHTML('afterend', '<button data-cat="__mine">⭐ أخبارك</button>'); m = $('#filterChips [data-cat="__mine"]'); }
  m.hidden = !follows().length;
}
function watch() {
  let pending = null;
  const check = async () => {
    if (document.hidden) return;
    try {
      const fresh = await fetch(`data/news.json?v=${Date.now()}`, { cache: 'no-store' }).then(r => r.json());
      const known = new Set(A.news.map(n => String(n.id))), add = fresh.filter(n => !known.has(String(n.id)));
      if (add.length) { pending = fresh; const p = $('#newPill'); p.textContent = `● ${add.length === 1 ? 'خبر جديد' : add.length === 2 ? 'خبران جديدان' : `${add.length} أخبار جديدة`} — اعرض`; p.hidden = false; }
    } catch (e) {}
  };
  setInterval(check, 90000); document.addEventListener('visibilitychange', check);
  $('#newPill').onclick = () => {
    if (!pending) return; A.news = pending.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); pending = null; $('#newPill').hidden = true;
    ticker(); bubbles(); slider(); blocks(); pulseCount(); chipsCount(); setCat('all'); scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' });
  };
}
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,[contenteditable]')) return;
  if (e.key === '/') { e.preventDefault(); $('#q').focus(); }
  if (A.open && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { const i = A.news.findIndex(x => x.id === A.open.id), t = A.news[i + (e.key === 'ArrowLeft' ? 1 : -1)]; if (t) openNews(t.id); }
});


/* ---------- follow sections → «أخبارك» ---------- */
const follows = () => { try { return JSON.parse(store.get('follow', '[]')); } catch (e) { return []; } };
function toggleFollow(c) {
  const a = follows(), i = a.indexOf(c); i >= 0 ? a.splice(i, 1) : a.push(c); store.set('follow', JSON.stringify(a));
  toast(i >= 0 ? `ألغيت متابعة «${c}»` : `تتابع «${c}» الآن. تجد أخباره في «أخبارك»`); bubbles(); chipsCount();
  return i < 0;
}

/* ---------- «أثر سريع»: full-screen vertical stories ---------- */
const seen = () => { try { return new Set(JSON.parse(store.get('seen', '[]'))); } catch (e) { return new Set(); } };
const markSeen = id => { const s = seen(); s.add(String(id)); store.set('seen', JSON.stringify([...s].slice(-300))); };
function bubbles() {
  const f = follows(), sn = seen();
  const cats = (A.site.categories || []).filter(c => A.news.some(n => n.category === c)).sort((a, b) => f.includes(b) - f.includes(a));
  const top = A.news.filter(n => n.breaking || n.featured).slice(0, 8);
  const groups = [...(top.length ? [{ key: '__top', label: 'الأبرز', items: top }] : []), ...cats.map(c => ({ key: c, label: c, items: A.news.filter(n => n.category === c).slice(0, 8) }))];
  A.groups = groups;
  $('#bubbles').innerHTML = groups.map((g, i) => {
    const t = thumbOf(g.items.find(thumbOf) || g.items[0]), unseen = g.items.some(n => !sn.has(String(n.id)));
    return `<button class="bub${unseen ? ' new' : ''}${f.includes(g.key) ? ' fav' : ''}" data-g="${i}"><span class="bub-ring">${t ? `<img src="${esc(t)}" alt="" loading="lazy">` : `<img src="${esc(A.site.logo || 'assets/img/logo.svg')}" alt="">`}</span><b>${esc(g.label)}</b></button>`;
  }).join('');
  $$('#bubbles .bub').forEach(b => b.onclick = () => openStories(+b.dataset.g));
}
const QS = { g: 0, i: 0, t0: 0, el: 0, paused: false, dur: 6500, raf: 0 };
function openStories(g = 0, i) {
  if (!A.groups || !A.groups.length) return;
  QS.g = g; const items = A.groups[g].items, sn = seen();
  QS.i = i ?? Math.max(0, items.findIndex(n => !sn.has(String(n.id))));
  $('#qs').hidden = false; document.body.style.overflow = 'hidden'; QS.paused = false; $('#qsPause').textContent = '⏸';
  showStory(); cancelAnimationFrame(QS.raf); let last = performance.now();
  const loop = now => { const dt = now - last; last = now; if (!QS.paused && !RM) QS.el += dt; const p = Math.min(1, QS.el / QS.dur); const bar = $(`#qsBars i[data-k="${QS.i}"] u`); if (bar) bar.style.width = p * 100 + '%'; if (p >= 1) stepStory(1); if (!$('#qs').hidden) QS.raf = requestAnimationFrame(loop); };
  QS.raf = requestAnimationFrame(loop);
}
function showStory() {
  const items = A.groups[QS.g].items, n = items[QS.i]; QS.el = 0; markSeen(n.id);
  $('#qsBars').innerHTML = items.map((_, k) => `<i data-k="${k}"><u style="width:${k < QS.i ? 100 : 0}%"></u></i>`).join('');
  $('#qsCat').textContent = A.groups[QS.g].key === '__top' ? `الأبرز · ${n.category}` : n.category;
  $('#qsAgo').textContent = A.ago(n.createdAt) + (n.breaking ? ' · عاجل' : '');
  const t = thumbOf(n);
  $('#qsMedia').innerHTML = t ? `<img src="${esc(t)}" alt="">` : `<div class="qs-blank"><img src="${esc(A.site.logo || 'assets/img/logo.svg')}" alt=""></div>`;
  $('#qsTitle').textContent = n.title; $('#qsSum').textContent = n.summary || '';
  $('#qsStage').classList.remove('in'); void $('#qsStage').offsetWidth; $('#qsStage').classList.add('in');
  $('#qsRead').onclick = () => { closeStories(); openNews(n.id); };
}
function stepStory(d) {
  const items = A.groups[QS.g].items, ni = QS.i + d;
  if (ni >= items.length) { if (QS.g + 1 < A.groups.length) { QS.g++; QS.i = 0; showStory(); } else closeStories(); return; }
  if (ni < 0) { if (QS.g > 0) { QS.g--; QS.i = A.groups[QS.g].items.length - 1; showStory(); } else { QS.el = 0; } return; }
  QS.i = ni; showStory();
}
function closeStories() { $('#qs').hidden = true; cancelAnimationFrame(QS.raf); if (!A.open) document.body.style.overflow = ''; bubbles(); }
function storiesUI() {
  // RTL: the "next" tap zone is on the left
  $('#qsNext').onclick = () => stepStory(1); $('#qsPrev').onclick = () => stepStory(-1);
  $('#qsX').onclick = closeStories;
  $('#qsPause').onclick = () => { QS.paused = !QS.paused; $('#qsPause').textContent = QS.paused ? '▶' : '⏸'; };
  $('#qsBtn').onclick = () => openStories(0);
  const st = $('#qsStage'); let y0 = null, x0 = 0, hold;
  st.addEventListener('pointerdown', e => { y0 = e.clientY; x0 = e.clientX; hold = setTimeout(() => QS.paused = true, 220); });
  st.addEventListener('pointerup', e => { clearTimeout(hold); if (QS.paused && $('#qsPause').textContent === '⏸') QS.paused = false; if (y0 !== null && e.clientY - y0 > 90) closeStories(); y0 = null; });
  document.addEventListener('keydown', e => { if ($('#qs').hidden) return; if (e.key === 'Escape') closeStories(); if (e.key === 'ArrowLeft') stepStory(1); if (e.key === 'ArrowRight') stepStory(-1); if (e.key === ' ') { e.preventDefault(); $('#qsPause').click(); } });
}


/* ---------- free backend (Cloudflare Worker): views, most-read, comments, newsletter, push, AI ---------- */
const API = () => (A.site.api || '').replace(/\/+$/, '');
const apiCall = (path, opt = {}) => fetch(API() + path, { ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) } }).then(r => r.json().then(d => (r.ok ? d : Promise.reject(d))));
A.apiCall = apiCall; A.API = API;
async function countView(n) {
  if (!API()) return;
  const k = 'vw' + n.id; let seenNow = false; try { seenNow = sessionStorage.getItem(k); sessionStorage.setItem(k, 1); } catch (e) {}
  try {
    const d = seenNow ? null : await apiCall(`/v/${n.id}`, { method: 'POST' });
    if (d && A.open && A.open.id === n.id) $('#mTools .rt').insertAdjacentHTML('afterend', `<span class="rt">👁 ${Number(d.views).toLocaleString('ar-IQ')} قراءة</span>`);
  } catch (e) {}
}
async function realTop() {
  if (!API()) return;
  try {
    const top = await apiCall('/top'); const list = top.map(t => A.news.find(n => String(n.id) === String(t.id))).filter(Boolean).slice(0, 5);
    if (list.length < 2) return;
    $('#ftrTop').innerHTML = list.map(n => `<li data-id="${n.id}"><a href="?n=${n.id}">${esc(n.title)}</a></li>`).join('');
    $$('#ftrTop li').forEach(li => li.onclick = e => { e.preventDefault(); openNews(li.dataset.id); });
    A.topIds = list.map(n => String(n.id));
  } catch (e) {}
}
async function comments(n) {
  const box = $('#mCm'); if (!API()) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<h3>التعليقات</h3><div class="cm-list" id="cmList"><p class="muted">جارٍ التحميل…</p></div>
    <form class="cm-form" id="cmForm"><input name="name" maxlength="40" placeholder="اسمك (اختياري)"><textarea name="body" required minlength="3" maxlength="1000" rows="3" placeholder="اكتب تعليقك…"></textarea><input name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true"><button>أرسل التعليق</button><small>تظهر التعليقات بعد مراجعة الإدارة.</small></form>`;
  try {
    const list = await apiCall(`/c/${n.id}`);
    $('#cmList').innerHTML = list.length ? list.map(c => `<div class="cm"><b>${esc(c.name)}</b><small>${A.ago(c.at)}</small><p>${esc(c.body)}</p></div>`).join('') : '<p class="muted">لا توجد تعليقات بعد. كن أول من يعلّق.</p>';
  } catch (e) { $('#cmList').innerHTML = '<p class="muted">تعذّر تحميل التعليقات الآن.</p>'; }
  $('#cmForm').onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = f.querySelector('button'); b.disabled = true;
    try { await apiCall(`/c/${n.id}`, { method: 'POST', body: JSON.stringify({ name: f.name.value, body: f.body.value, website: f.website.value }) }); f.reset(); toast('وصل تعليقك. يظهر بعد المراجعة.'); }
    catch (er) { toast(er.error || 'تعذّر إرسال التعليق'); }
    b.disabled = false;
  };
}
function newsletter() {
  if (!API()) return; const f = $('#nlForm'); f.hidden = false;
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector('button'); b.disabled = true;
    try { await apiCall('/sub', { method: 'POST', body: JSON.stringify({ email: f.querySelector('[type=email]').value, website: f.website.value }) }); f.reset(); $('#nlMsg').textContent = 'تم اشتراكك. شكراً لك.'; }
    catch (er) { $('#nlMsg').textContent = er.error || 'تعذّر الاشتراك الآن'; }
    b.disabled = false;
  };
}
const u8 = b => { const s = atob(b.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
async function bell() {
  if (!API() || !('serviceWorker' in navigator) || !('PushManager' in window) || location.protocol === 'file:') return;
  const btn = $('#bellBtn'); btn.hidden = false;
  const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
  const paint = () => { btn.classList.toggle('on', !!sub); btn.title = sub ? 'التنبيهات مفعّلة — اضغط للإيقاف' : 'نبّهني بالأخبار العاجلة'; };
  paint();
  btn.onclick = async () => {
    try {
      if (sub) { await apiCall('/push/sub', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint, remove: true }) }).catch(() => {}); await sub.unsubscribe(); sub = null; toast('أوقفت تنبيهات العاجل'); }
      else {
        if ((await Notification.requestPermission()) !== 'granted') { toast('لم يُسمح بالتنبيهات من المتصفح'); return; }
        const { key } = await apiCall('/vapid');
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(key) });
        await apiCall('/push/sub', { method: 'POST', body: JSON.stringify(sub.toJSON()) });
        toast('ستصلك تنبيهات الأخبار العاجلة 🔔');
      }
    } catch (e) { toast('تعذّر تفعيل التنبيهات على هذا الجهاز'); }
    paint();
  };
}

/* ---------- theme ---------- */
function theme() {
  const set = t => { document.documentElement.dataset.theme = t; store.set('theme', t); $('meta[name=theme-color]').content = t === 'light' ? '#E8ECF0' : '#0D1B2A'; };
  set(document.documentElement.dataset.theme || 'light');
  $('#themeBtn').onclick = () => set(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
}

/* ---------- scroll ui ---------- */
function scrollUI() {
  const rb = $('#readbar'), tt = $('#totop');
  const on = () => { const h = document.documentElement.scrollHeight - innerHeight; rb.style.width = (h > 0 ? scrollY / h * 100 : 0) + '%'; tt.classList.toggle('on', scrollY > 600); };
  addEventListener('scroll', on, { passive: true }); on();
  tt.onclick = () => scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' });
}

/* ---------- PWA install ---------- */
function pwa() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  let deferred = null;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  const snoozed = Date.now() < +store.get('ibarSnooze', 0);
  const btn = $('#installBtn'), bar = $('#ibar');
  const doInstall = async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; btn.hidden = true; bar.hidden = true; }
    else if (ios) $('#iosTip').hidden = false;
  };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; btn.hidden = false; if (!snoozed) setTimeout(() => bar.hidden = false, 4000); });
  if (ios && !standalone) { btn.hidden = false; if (!snoozed) setTimeout(() => bar.hidden = false, 4000); }
  btn.onclick = doInstall; $('#ibarGo').onclick = doInstall;
  $('#ibarX').onclick = () => { bar.hidden = true; store.set('ibarSnooze', Date.now() + 7 * 864e5); };
  addEventListener('appinstalled', () => { btn.hidden = true; bar.hidden = true; });
}


/* ---------- home blocks (section lead + list, video strip, gallery, ranked) ---------- */
const meta = n => `<div class="c-meta"><span class="cn">${esc(n.category)}</span><span>${A.ago(n.createdAt)}</span></div>`;
const img = (n, cls = '') => { const t = thumbOf(n); return t ? `<div class="b-img ${cls}"><img src="${esc(t)}" alt="" loading="lazy">${n.type === 'video' ? '<span class="play">▶</span>' : ''}${n.breaking ? '<span class="tag">عاجل</span>' : ''}</div>` : `<div class="b-img ${cls} c-noimg"><img src="${esc(A.site.logo || 'assets/img/logo.svg')}" alt=""></div>`; };
function blocks() {
  const cats = (A.site.categories || []).filter(c => A.news.some(n => n.category === c));
  const col = c => {
    const [lead, ...rest] = A.news.filter(n => n.category === c).slice(0, 4); const t = thumbOf(lead);
    return `<div class="col"><div class="col-h"><h3>${esc(c)}</h3><button data-cat="${esc(c)}">كل أخبار ${esc(c)}</button></div>
      <article class="col-lead" data-id="${lead.id}">${t ? `<div class="r-img"><img src="${esc(t)}" alt="" loading="lazy">${lead.type === 'video' ? '<span class="play">▶</span>' : ''}</div>` : ''}<h4>${esc(lead.title)}</h4><small>${A.ago(lead.createdAt)}</small></article>
      ${rest.map(n => `<article class="col-it" data-id="${n.id}">${esc(n.title)}<small>${A.ago(n.createdAt)}</small></article>`).join('')}</div>`;
  };
  const out = [];
  if (cats.length) out.push(`<section class="staff"><h2>الأقسام</h2><div class="staff-cols">${cats.map(col).join('')}</div></section>`);
  const v = A.news.filter(n => n.type === 'video').slice(0, 4);
  if (v.length) out.push(`<section class="band"><h2>فيديو <button data-cat="__video">كل الفيديوهات</button></h2><div class="vstrip">${v.map(n => `<article data-id="${n.id}"><div class="r-img">${thumbOf(n) ? `<img src="${esc(thumbOf(n))}" alt="" loading="lazy">` : ''}<span class="play">▶</span></div><h4>${esc(n.title)}</h4><small>${A.ago(n.createdAt)}</small></article>`).join('')}</div></section>`);
  const g = A.news.filter(n => n.type === 'image' && thumbOf(n)).slice(0, 5);
  if (g.length >= 3) out.push(`<section class="staff"><h2>بالصور</h2><div class="gal">${g.map(n => `<article data-id="${n.id}"><img src="${esc(thumbOf(n))}" alt="" loading="lazy"><span>${esc(n.title)}</span></article>`).join('')}</div></section>`);
  $('#blocks').innerHTML = out.join('');
  $$('#blocks [data-id]').forEach(el => { el.tabIndex = 0; el.onclick = () => openNews(el.dataset.id); el.onkeydown = e => { if (e.key === 'Enter') openNews(el.dataset.id); }; });
  const rk = [...A.news.filter(n => n.featured), ...A.news.filter(n => n.breaking && !n.featured), ...A.news.filter(n => !n.breaking && !n.featured)].slice(0, 5);
  $('#ftrTop').innerHTML = rk.map(n => `<li data-id="${n.id}"><a href="?n=${n.id}">${esc(n.title)}</a></li>`).join('');
  $$('#ftrTop li').forEach(li => li.onclick = e => { e.preventDefault(); openNews(li.dataset.id); });
}

/* ---------- top bar: dates, Baghdad clock, weather ---------- */
function topbar() {
  const now = new Date();
  let g = '', h = '';
  try { g = now.toLocaleDateString('ar-IQ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Baghdad' }); } catch (e) {}
  try { h = now.toLocaleDateString('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Baghdad' }); } catch (e) {}
  $('#tbDate').textContent = h ? `${g} — ${h}` : g;
  const tick = () => { try { $('#tbClock').textContent = new Date().toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baghdad' }); } catch (e) {} };
  tick(); setInterval(tick, 20000);
}
const WX = c => c === 0 ? ['☀️', 'صحو'] : c <= 2 ? ['🌤️', 'غائم جزئياً'] : c === 3 ? ['☁️', 'غائم'] : c <= 48 ? ['🌫️', 'ضباب'] : c <= 67 ? ['🌧️', 'ممطر'] : c <= 77 ? ['❄️', 'ثلج'] : c <= 82 ? ['🌦️', 'زخات'] : ['⛈️', 'عواصف'];
async function weather() {
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=33.31&longitude=44.37&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FBaghdad&forecast_days=5').then(r => r.json());
    const c = r.current, [ic, tx] = WX(c.weather_code);
    $('#tbWx').textContent = `${ic} بغداد ${Math.round(c.temperature_2m)}°`;
    if (!$('#wx')) return;
    const days = r.daily.time.map((d, i) => { const [di] = WX(r.daily.weather_code[i]); const dn = i ? new Date(d + 'T12:00').toLocaleDateString('ar-IQ', { weekday: 'short' }) : 'اليوم'; return `<div><small>${dn}</small><span>${di}</span><b>${Math.round(r.daily.temperature_2m_max[i])}°</b><small>${Math.round(r.daily.temperature_2m_min[i])}°</small></div>`; }).join('');
    $('#wx').innerHTML = `<div class="wx-now"><span class="wx-ic">${ic}</span><div><b>${Math.round(c.temperature_2m)}°</b><small>${tx} · رطوبة ${c.relative_humidity_2m}% · رياح ${Math.round(c.wind_speed_10m)} كم/س</small></div></div><div class="wx-days">${days}</div>`;
  } catch (e) { $('#tbWx').textContent = ''; }
}

/* ---------- mobile drawer ---------- */
function drawer(open) { const d = $('#drawer'); if (!d) return; d.hidden = !open; document.body.style.overflow = open ? 'hidden' : (A.open ? 'hidden' : ''); }
document.addEventListener('click', e => { if (e.target.closest('[data-dclose]')) drawer(false); });

/* ---------- boot ---------- */
async function boot() {
  $('#grid').innerHTML = Array.from({ length: 4 }, () => '<div class="row skr sk"></div>').join('');
  theme(); scrollUI(); pwa(); topbar(); weather();
  $('#burger').onclick = () => drawer(true);
  const t0 = performance.now();
  await load();
  applySite(); ticker(); bubbles(); slider(); blocks(); render(); pulseCount(); chipsCount(); watch(); storiesUI(); realTop(); newsletter(); bell();
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if (b) { e.preventDefault(); setCat(b.dataset.cat); if (b.closest('.ftr, #blocks, .drawer')) scrollTo({ top: $('.feed').offsetTop - 120, behavior: 'smooth' }); return; }
    const c = e.target.closest('.row[data-id]'); if (c) openNews(c.dataset.id);
  });
  $('#grid').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.id) openNews(e.target.dataset.id); });
  $('#moreBtn').onclick = () => { shown += PAGE; render(); };
  let qt; $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { query = e.target.value; shown = PAGE; render(); if (query) scrollTo({ top: $('.feed').offsetTop - 120, behavior: 'smooth' }); }, 180); });
  if (location.hash === '#breaking') setCat('__breaking');
  const id = new URLSearchParams(location.search).get('n'); if (id) openNews(id, false);
  const wait = Math.max(0, (RM ? 200 : 1900) - (performance.now() - t0));
  setTimeout(() => { $('#splash').classList.add('out'); setTimeout(() => $('#splash').remove(), 600); }, wait);
  document.dispatchEvent(new Event('athar:ready'));
}
boot();
})();
