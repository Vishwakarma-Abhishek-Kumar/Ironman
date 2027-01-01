// Vite plugin: everything search engines and shared links read. It fills the head of index.html and makes the guide
// pages, sitemap.xml, robots.txt and Cloudflare's _headers, all from site/site.js and site/pages.js.
import fs from 'node:fs';
import { URL, HIDDEN, HOME, GOOGLE, gameData } from './site.js';
import { PAGES, headTags, jsonLd, renderPage } from './pages.js';

const read = (file) => fs.readFileSync(new globalThis.URL(file, import.meta.url), 'utf8');

function files() {
  const analytics = read('../index.html').match(/<!-- Cloudflare Web Analytics[\s\S]*?<\/script>/)?.[0] || '';
  const css = read('./guide.css').replace(/\s*\n\s*/g, '');
  const made = Object.fromEntries(PAGES.map((p) => [`${p.path}.html`, renderPage(p, { css, analytics })]));
  made['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...PAGES.map((p) => p.path)].map((p) => `  <url><loc>${URL}/${p}</loc></url>`).join('\n')}
</urlset>
`;
  made['robots.txt'] = `User-agent: *\nDisallow: /api/\n\nSitemap: ${URL}/sitemap.xml\n`;
  made['_headers'] = `# Copies of the site stay out of search results
${HIDDEN.map((host) => `${host}/*\n  X-Robots-Tag: noindex`).join('\n')}

# The name of a built file changes whenever it does, so browsers may keep it
/assets/index-*
  Cache-Control: public, max-age=31536000, immutable
/assets/humanWorker-*
  Cache-Control: public, max-age=31536000, immutable
`;
  return made;
}

export const site = {
  name: 'vikrant-site',
  transformIndexHtml: { order: 'pre', handler: (html) => html.replace('<!-- site:head -->', () => `${headTags({ ...HOME, url: `${URL}/` })}\n  <meta name="google-site-verification" content="${GOOGLE}" />\n  ${jsonLd(gameData())}`) },
  generateBundle() {
    for (const [fileName, source] of Object.entries(files())) this.emitFile({ type: 'asset', fileName, source });
  },
  configureServer(server) { // the same pages while developing
    server.middlewares.use((req, res, next) => {
      const name = decodeURI(req.url.split('?')[0]).slice(1), page = PAGES.find((p) => p.path === name);
      if (!page && name !== 'sitemap.xml' && name !== 'robots.txt') return next();
      res.setHeader('Content-Type', page ? 'text/html; charset=utf-8' : name.endsWith('.xml') ? 'application/xml' : 'text/plain');
      res.end(files()[page ? `${name}.html` : name]);
    });
  },
};
