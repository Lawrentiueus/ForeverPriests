// Forever Priests: rebuilds sitemap.xml from articles.json on every deploy.
// Cloudflare runs this as the Build command, so every new article is in the
// sitemap automatically. Site pages already in sitemap.xml are kept as-is.
const fs = require('fs');
const SITE = 'https://foreverpriests.com';

function articleSlug(art) {
  if (art.slug) return String(art.slug).toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  let s = String(art.title || ('article-' + art.id)).toLowerCase()
    .replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (s.length > 80) s = s.slice(0, 80).replace(/-[^-]*$/, '');
  return s || ('article-' + art.id);
}

function isoDate(d) {
  const t = Date.parse(String(d || '') + ' UTC');
  return isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

try {
  const src = fs.readFileSync('sitemap.xml', 'utf8');
  const articles = JSON.parse(fs.readFileSync('articles.json', 'utf8'));
  // Keep every page except old article entries, then add the current articles.
  const pages = (src.match(/<url>[\s\S]*?<\/url>/g) || []).filter(u => !/\/articles\/[^<]+<\/loc>/.test(u));
  const seen = new Set();
  const arts = [];
  for (const art of articles) {
    const loc = SITE + '/articles/' + articleSlug(art);
    if (seen.has(loc)) continue;
    seen.add(loc);
    const d = isoDate(art.date);
    arts.push('  <url>\n    <loc>' + loc + '</loc>\n' + (d ? '    <lastmod>' + d + '</lastmod>\n' : '') + '  </url>');
  }
  const out = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + pages.map(p => '  ' + p.trim()).join('\n') + '\n' + arts.join('\n') + '\n</urlset>\n';
  fs.writeFileSync('sitemap.xml', out);
  console.log('sitemap.xml: ' + pages.length + ' pages + ' + arts.length + ' articles');
} catch (e) {
  // Never block a deploy over the sitemap; the existing file stays as it was.
  console.log('Sitemap not rebuilt: ' + e.message);
}
