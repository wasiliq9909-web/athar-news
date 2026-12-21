(() => {
const A = window.ATHAR, bl = document.getElementById('blocks'), main = document.getElementById('main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const box = document.createElement('div'); box.id = 'portal'; main.prepend(box);
const thumb = n => n.image || (n.images || [])[0] || (n.type === 'video' && A.embed(n.video)?.thumb) || '';
const card = (n, c = '') => { const t = thumb(n); return `<article class="pc ${c}" data-pid="${esc(n.id)}" tabindex="0"><div class="pi">${t ? `<img src="${esc(t)}" alt="" loading="lazy">` : '<img class="ph" src="assets/img/logo.svg" alt="">'}${n.type === 'video' ? '<i>▶</i>' : ''}</div><div><small>${esc(n.category)}</small><h3>${esc(n.title)}</h3></div></article>`; };
const head = (t, cat) => `<header class="ph-t"><h2>${esc(t)}</h2>${cat ? `<button data-cat="${esc(cat)}">المزيد</button>` : ''}</header>`;
function draw() {
  const all = A.news; if (!all.length) { box.innerHTML = ''; return; }
  const top = [...all.filter(n => n.featured), ...all.filter(n => !n.featured)];
  let h = `<div class="p-top"><div class="p-main">${card(top[0], 'lead')}<div class="p-sub">${top.slice(1, 5).map(n => card(n)).join('')}</div></div>
  <aside>${head('آخر الأخبار')}<ol>${all.slice(0, 8).map(n => `<li data-pid="${esc(n.id)}" tabindex="0"><time>${esc(A.ago(n.createdAt))}</time>${esc(n.title)}</li>`).join('')}</ol></aside></div>`;
  const v = all.filter(n => n.type === 'video').slice(0, 4);
  if (v.length) h += `<section class="p-vid">${head('فيديو أثر', '__video')}<div class="p-row">${v.map(n => card(n)).join('')}</div></section>`;
  for (const c of A.site.categories || []) { const l = all.filter(n => n.category === c).slice(0, 4); if (l.length) h += `<section>${head(c, c)}<div class="p-row">${l.map(n => card(n)).join('')}</div></section>`; }
  box.innerHTML = h;
}
const open = e => { const el = e.target.closest('[data-pid]'); if (el && (e.type === 'click' || e.key === 'Enter')) A.openNews(el.dataset.pid); };
box.addEventListener('click', open); box.addEventListener('keydown', open);
const sync = () => document.body.classList.toggle('home', !bl.hidden && A.news.length > 0);
new MutationObserver(m => { if (m.some(x => x.type === 'childList')) draw(); sync(); }).observe(bl, { childList: true, attributes: true });
if (bl.innerHTML) { draw(); sync(); }
})();
