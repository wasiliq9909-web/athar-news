/* Athar News — site search assistant (no API, no generative AI) */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lastResults = [];
const STOP = new Set('في من على عن الى إلى ما هو هي هل اي أي كل اخر آخر اخبار أخبار خبر عن لي ابي اريد أريد شنو شو ماذا كيف وين متى مع او أو ثم و ال'.split(' ').map(w => w));

function win(open) { $('#botWin').hidden = !open; if (open) { $('#botIn').focus(); if (!$('#botMsgs').children.length) hello(); } }
function add(html, who = 'b') { const d = document.createElement('div'); d.className = 'msg ' + who; d.innerHTML = html; $('#botMsgs').append(d); d.scrollIntoView({ block: 'end', behavior: 'smooth' }); return d; }
function typing() { const d = document.createElement('div'); d.className = 'msg b typing'; d.innerHTML = '<i></i><i></i><i></i>'; $('#botMsgs').append(d); d.scrollIntoView({ block: 'end' }); return d; }
function cards(list) {
  return list.slice(0, 4).map(n => { const t = n.image || (n.images || [])[0] || ''; return `<div class="res" data-id="${n.id}">${t ? `<img src="${esc(t)}" alt="">` : ''}<b>${esc(n.title)}</b></div>`; }).join('');
}
function chips() {
  const A = window.ATHAR, cats = (A.site.categories || []).slice(0, 4);
  const list = ['آخر الأخبار', 'العاجل', 'الفيديوهات', ...cats.map(c => 'أخبار ' + c), 'لخّص', 'التواصل', 'من أنتم؟'];
  $('#botChips').innerHTML = list.map(c => `<button>${esc(c)}</button>`).join('');
}
function hello() {
  const s = window.ATHAR.site;
  add(`مرحباً 👋 أنا مساعد <b>${esc(s.name || '')}</b>. أبحث لك في أخبار الموقع فقط: اكتب كلمة أو اختر من الاقتراحات.<br><small style="opacity:.7">${window.ATHAR.API && window.ATHAR.API() ? 'أجيب من أخبار الموقع فقط. الأسئلة المعقدة أجيب عنها بالذكاء الاصطناعي (Gemini).' : 'ملاحظة: أنا مساعد بحث داخل الموقع، ولست ذكاءً اصطناعياً توليدياً.'}</small>`);
}
function search(q) {
  const A = window.ATHAR, SN = new Set([...STOP].map(A.norm));
  const terms = A.norm(q).split(/\s+/).map(w => w.replace(/^(و|ب|ل|ف)?ال/, '')).filter(w => w.length > 1 && !SN.has(w));
  if (!terms.length) return [];
  return A.news.map(n => {
    const t = A.norm(n.title), b = A.norm(`${n.summary} ${n.body} ${n.category}`);
    let sc = 0; terms.forEach(w => { if (t.includes(w)) sc += 3; else if (b.includes(w)) sc += 1; });
    return [sc, n];
  }).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0] || new Date(b[1].createdAt) - new Date(a[1].createdAt)).map(x => x[1]);
}
function summarize(n) {
  const sent = String(`${n.summary}. ${n.body}`).split(/[.!؟?\n]+/).map(s => s.trim()).filter(s => s.length > 12);
  const uniq = [...new Set(sent)].slice(0, 3);
  return `<b>ملخص: ${esc(n.title)}</b><ul style="padding-inline-start:18px;margin-top:6px">${uniq.map(s => `<li>${esc(s)}</li>`).join('')}</ul>`;
}
function answer(raw) {
  const A = window.ATHAR, s = A.site, q = A.norm(raw.trim()), news = A.news;
  const has = (...w) => w.some(x => q.includes(A.norm(x)));
  if (!q) return 'اكتب سؤالك 🙂';
  if (has('مرحبا', 'السلام', 'هلا', 'اهلا')) return `أهلاً وسهلاً! كيف أساعدك؟ جرّب «آخر الأخبار» أو اسم قسم.`;
  if (has('لخص', 'تلخيص', 'ملخص')) {
    const rest = raw.replace(/لخ[ّ]?ص|تلخيص|ملخص/g, '').trim();
    const pool = rest ? search(rest) : (lastResults.length ? lastResults : news);
    if (!pool.length) return 'لم أجد خبراً لتلخيصه.';
    return summarize(pool[0]) + cards([pool[0]]);
  }
  if (has('تواصل', 'رقم', 'واتساب', 'ايميل', 'بريد', 'اتصال', 'راسل')) {
    const so = Object.entries(s.social || {}).filter(([, u]) => u).map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" style="color:var(--brand)">${k}</a>`).join(' · ');
    return `📞 للتواصل مع ${esc(s.name)}:<br>${s.whatsapp ? `واتساب: <a style="color:var(--brand)" href="https://wa.me/${String(s.whatsapp).replace(/\D/g, '')}" target="_blank" rel="noopener">+${esc(String(s.whatsapp).replace(/\D/g, ''))}</a><br>` : ''}${s.email ? `البريد: <a style="color:var(--brand)" href="mailto:${esc(s.email)}">${esc(s.email)}</a><br>` : ''}${so}`;
  }
  if (has('من انتم', 'من انت', 'تعريف', 'عن الوكاله', 'عنكم', 'نبذه')) return `<b>${esc(s.name)}</b> — ${esc(s.tagline || '')}<br>${esc(s.about || '')}`;
  let list = null, title = '';
  if (has('عاجل')) { list = news.filter(n => n.breaking); title = '🔴 الأخبار العاجلة'; }
  else if (has('فيديو', 'فديو', 'مقطع', 'مقاطع')) { list = news.filter(n => n.type === 'video'); title = '🎬 آخر الفيديوهات'; }
  else if (has('صور', 'صوره', 'مصور')) { list = news.filter(n => n.type === 'image'); title = '🖼️ الأخبار المصورة'; }
  else {
    const c = (s.categories || []).find(c => q.includes(A.norm(c)));
    if (c) { list = news.filter(n => n.category === c); title = `أخبار ${esc(c)}`; }
    else if (has('اخر', 'جديد', 'احدث', 'اليوم', 'الاخبار')) { list = news; title = '🆕 آخر الأخبار'; }
  }
  if (list) { lastResults = list; return list.length ? `${title}:${cards(list)}` : `لا توجد أخبار في «${title}» حالياً.`; }
  const r = search(raw); lastResults = r;
  if (r.length) return `وجدت ${r.length} ${r.length > 2 && r.length < 11 ? 'أخبار' : 'خبر'} عن «${esc(raw)}»:${cards(r)}<small style="opacity:.7">اكتب «لخّص» لتلخيص أول نتيجة.</small>`;
  return `لم أجد أخباراً عن «${esc(raw)}». جرّب كلمة أخرى أو اسم قسم.`;
}
const looksLikeQuestion = t => /[؟?]|^(لماذا|ليش|كيف|ما هو|ما هي|ماذا|هل|متى|من هو|من هي|اشرح|وضح|قارن)/.test(t.trim()) || t.trim().split(/\s+/).length >= 5;
async function ask(t) {
  if (!t.trim()) return;
  add(esc(t), 'u'); $('#botIn').value = '';
  const ty = typing(), A = window.ATHAR;
  const local = answer(t), noHit = /لم أجد/.test(local);
  if (A.API && A.API() && (noHit || looksLikeQuestion(t))) {
    try {
      const d = await A.apiCall('/ask', { method: 'POST', body: JSON.stringify({ q: t }) });
      ty.remove();
      const refs = (d.ids || []).map(id => A.news.find(n => String(n.id) === String(id))).filter(Boolean);
      add(`<span class="ai-tag">✦ إجابة ذكية من أخبار الموقع</span><br>${esc(d.answer).replace(/\n/g, '<br>')}${cards(refs)}`);
      return;
    } catch (e) { /* AI unavailable: fall back to local search */ }
  }
  setTimeout(() => { ty.remove(); add(local); }, 350 + Math.random() * 300);
}
function init() {
  chips();
  $('#botFab').onclick = () => win($('#botWin').hidden);
  $('#botClose').onclick = () => win(false);
  $('#botForm').onsubmit = e => { e.preventDefault(); ask($('#botIn').value); };
  $('#botChips').onclick = e => { const b = e.target.closest('button'); if (b) ask(b.textContent); };
  $('#botMsgs').onclick = e => { const r = e.target.closest('.res'); if (r) { window.ATHAR.openNews(r.dataset.id); if (innerWidth < 600) win(false); } };
}
document.addEventListener('athar:ready', init);
})();
