// seo-articles.js
// Gives every /articles/<slug> address its own title, description, link preview and article text
// in the HTML itself, so Google, Discord and link previews see the real article, not the homepage.
// Articles still come from articles.json on GitHub, so posting one still needs no deploy.

const SITE_URL = 'https://foreverpriests.com';
const ARTICLE_SOURCES = [
  'https://raw.githubusercontent.com/Lawrentiueus/ForeverPriests/main/articles.json',
  'https://cdn.jsdelivr.net/gh/Lawrentiueus/ForeverPriests@main/articles.json',
];

// Must match articleSlug() in index.html exactly.
function articleSlug(art) {
  if (art.slug) return String(art.slug).toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  let s = String(art.title || ('article-' + art.id)).toLowerCase()
    .replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (s.length > 80) s = s.slice(0, 80).replace(/-[^-]*$/, '');
  return s || ('article-' + art.id);
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function isoDate(d) {
  const t = Date.parse(d);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

async function loadArticles(env, origin) {
  const sources = [...ARTICLE_SOURCES];
  for (const url of sources) {
    try {
      // Cached at Cloudflare's edge for 5 minutes, same freshness as the site itself.
      const r = await fetch(url, { cf: { cacheTtl: 300, cacheEverything: true } });
      if (!r.ok) continue;
      const j = await r.json();
      if (Array.isArray(j)) return j;
    } catch (e) { /* try the next source */ }
  }
  // Last resort: the copy deployed with the site.
  try {
    const r = await env.ASSETS.fetch(new Request(origin + '/articles.json'));
    if (r.ok) { const j = await r.json(); if (Array.isArray(j)) return j; }
  } catch (e) {}
  return [];
}

// Returns a Response for /articles/<slug>, or null if the address isn't an article (let the site handle it).
export async function articlePage(request, env) {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/articles\/([^\/]+)\/?$/);
  if (!m || request.method !== 'GET') return null;

  const slug = decodeURIComponent(m[1]).toLowerCase();
  const articles = await loadArticles(env, url.origin);
  const art = articles.find(a => articleSlug(a) === slug) || articles.find(a => String(a.id) === slug);
  if (!art) return null; // unknown article: the site shows its normal page

  // The site's normal page (same file every address gets).
  const page = await env.ASSETS.fetch(new Request(url.origin + '/', { headers: request.headers }));
  if (!page.ok || !(page.headers.get('content-type') || '').includes('text/html')) return null;

  const path = '/articles/' + articleSlug(art);
  const full = SITE_URL + path;
  const title = `${art.title} | Forever Priests`;
  const desc = art.summary || art.title;
  const image = art.imageUrl ? new URL(art.imageUrl, SITE_URL).href : SITE_URL + '/ForeverPriestsFav.png';
  const date = isoDate(art.date);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: art.title,
    description: desc,
    image: [image],
    author: { '@type': 'Person', name: art.author || 'Lawrentiueus' },
    publisher: { '@type': 'Organization', name: 'Forever Priests', logo: { '@type': 'ImageObject', url: SITE_URL + '/ForeverPriestsFav.png' } },
    mainEntityOfPage: full,
    ...(date ? { datePublished: date, dateModified: date } : {}),
  };

  // The article text in plain HTML for search engines. The site's own script opens the
  // normal article window as usual, and this copy is removed as soon as the page loads.
  const body = `
<article id="seo-article" style="max-width:760px;margin:2rem auto;padding:0 1rem;color:#e5e7eb">
  <p>${esc(art.category || 'Article')}${art.date ? ' · ' + esc(art.date) : ''}</p>
  <h1>${esc(art.title)}</h1>
  <p>By ${esc(art.author || 'Lawrentiueus')}</p>
  ${art.content || `<p>${esc(art.summary || '')}</p>`}
</article>
<script>(function(){var a=document.getElementById('seo-article');if(a)a.remove();})();</script>`;

  const setContent = (v) => ({ element(el) { el.setAttribute('content', v); } });

  const out = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', setContent(desc))
    .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', full); } })
    .on('meta[property="og:type"]', setContent('article'))
    .on('meta[property="og:title"]', setContent(title))
    .on('meta[property="og:description"]', setContent(desc))
    .on('meta[property="og:url"]', setContent(full))
    .on('meta[property="og:image"]', setContent(image))
    .on('head', { element(el) {
      el.append(`<meta name="twitter:card" content="summary_large_image">`, { html: true });
      el.append(`<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`, { html: true });
    } })
    .on('body', { element(el) { el.prepend(body, { html: true }); } })
    .transform(page);

  const headers = new Headers(out.headers);
  headers.set('Cache-Control', 'public, max-age=300');
  headers.delete('content-length');
  return new Response(out.body, { status: 200, headers });
}
