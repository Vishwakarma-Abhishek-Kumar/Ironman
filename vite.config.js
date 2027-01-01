import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { site } from './site/plugin.js'; // search tags, guide pages, sitemap

// Dev-only helper: POST a PNG data URL to /__shot to save a frame to .shots/
const devShots = {
  name: 'dev-shots',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const dir = path.resolve('.shots');
        fs.mkdirSync(dir, { recursive: true });
        const name = (req.headers['x-name'] || 'shot').toString().replace(/[^a-z0-9_-]/gi, '');
        fs.writeFileSync(path.join(dir, `${name}.jpg`), Buffer.from(body.split(',')[1], 'base64'));
        res.end('ok');
      });
    });
  },
};

export default defineConfig({
  base: './',
  plugins: [devShots, site],
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
});
