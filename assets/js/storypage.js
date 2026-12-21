/* Builds a static, crawlable page for one story: n/{id}.html
   Social apps (WhatsApp, Facebook, X, Telegram) and Google read its tags without running JavaScript. */
(function (root) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ytId = u => (String(u || '').match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/) || [])[1];
  function storyPage(n, site, base) {
    const abs = p => !p ? '' : /^https?:/.test(p) ? p : base + p.replace(/^\.?\//, '');
    const img = abs(n.image || (n.images || [])[0] || (ytId(n.video) ? `https://i.ytimg.com/vi/${ytId(n.video)}/hqdefault.jpg` : '') || 'assets/img/og.jpg');
    const url = `${base}n/${n.id}.html`, home = `${base}?n=${n.id}`;
    const desc = (n.summary || String(n.body || '').slice(0, 180)).replace(/\s+/g, ' ').trim();
    const date = new Date(n.createdAt);
    const body = String(n.body || '').split(/\n+/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
    const ld = { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: n.title, description: desc, image: [img], datePublished: date.toISOString(), dateModified: date.toISOString(), articleSection: n.category, inLanguage: 'ar', mainEntityOfPage: url, author: { '@type': 'Organization', name: n.author || site.name }, publisher: { '@type': 'NewsMediaOrganization', name: site.name, logo: { '@type': 'ImageObject', url: abs('assets/img/icon-512.png') } } };
    let when = date.toISOString().slice(0, 10);
    try { when = date.toLocaleString('ar-IQ', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Baghdad' }); } catch (e) {}
    return `<!doctype html>
<html lang="ar" dir="rtl" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(n.title)} | ${esc(site.name)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#E8ECF0">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:locale" content="ar_IQ">
<meta property="og:title" content="${esc(n.title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:url" content="${url}">
<meta property="article:published_time" content="${date.toISOString()}">
<meta property="article:section" content="${esc(n.category)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(n.title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="../assets/img/logo.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;700&family=Reem+Kufi:wght@500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../assets/css/style.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>.sp{max-width:760px;margin:auto;padding:22px 20px 60px}.sp-top{display:flex;align-items:center;gap:10px;border-bottom:2px solid var(--tx);padding:12px 20px;max-width:760px;margin:auto}.sp-top img{width:38px;height:38px;border-radius:6px}.sp-top b{font:700 22px var(--kufi)}.sp-top a.go{margin-inline-start:auto;font-size:14px;border:1.5px solid var(--tx);border-radius:99px;padding:4px 14px}.sp h1{font-size:clamp(26px,4vw,38px);margin:12px 0}.sp .meta{color:var(--tx2);font-size:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center}.sp .lead{width:100%;border-radius:8px;margin:16px 0}.sp .sum{font-size:19px;color:var(--tx2);font-weight:500;border-inline-start:3px solid var(--brand);padding-inline-start:14px;margin-bottom:16px}.sp .txt p{font-size:18px;line-height:1.95;margin-bottom:14px}.sp .more{margin-top:28px}</style>
</head>
<body>
<header class="sp-top"><a href="../"><img src="../assets/img/logo.svg" alt="${esc(site.name)}"></a><b>${esc(site.name)}</b><a class="go" href="${home}">افتح في الموقع</a></header>
<main class="sp">
<article>
<div class="meta">${n.breaking ? '<span class="tag">عاجل</span>' : ''}<span class="tag cat">${esc(n.category)}</span><time datetime="${date.toISOString()}">${esc(when)}</time>${n.author ? `<span>${esc(n.author)}</span>` : ''}</div>
<h1>${esc(n.title)}</h1>
${n.summary ? `<p class="sum">${esc(n.summary)}</p>` : ''}
${ytId(n.video) ? `<div class="vid"><iframe src="https://www.youtube-nocookie.com/embed/${ytId(n.video)}" allowfullscreen loading="lazy" title="${esc(n.title)}"></iframe></div>` : img && !/og\.jpg$/.test(img) ? `<img class="lead" src="${esc(img)}" alt="">` : ''}
<div class="txt">${body}</div>
</article>
<a class="more" href="${home}">اقرأ المزيد من أخبار ${esc(site.name)}</a>
</main>
</body>
</html>`;
  }
  root.AtharStoryPage = storyPage;
  if (typeof module !== 'undefined') module.exports = storyPage;
})(typeof window !== 'undefined' ? window : globalThis);
