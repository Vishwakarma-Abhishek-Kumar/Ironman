// The reel's recorder: runs the real game in a hidden browser and steps it a frame at a time.
//   node tools/reel/studio.mjs <folder for frames>
// POST a piece of script to http://localhost:5297/eval to run it in the page. Nothing here ships.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2]), PORT = 5296, HAND = 5297, DEBUG = 9477, W = 1080, H = 1920;
fs.mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const vite = await createServer({ configFile: 'vite.config.js', cacheDir: path.join(OUT, '.vite'), server: { port: PORT, strictPort: true, hmr: false, watch: null, host: 'localhost' } });
await vite.listen();
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${path.join(OUT, '.chrome')}`, '--no-first-run', '--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 80 && !page; i++) { await wait(300); page = await fetch(`http://127.0.0.1:${DEBUG}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const calls = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { calls.get(m.id)?.(m); calls.delete(m.id); }
  else if (m.method === 'Runtime.exceptionThrown') console.log('PAGE ERROR', m.params.exceptionDetails.exception?.description?.slice(0, 800));
  else if (m.method === 'Runtime.consoleAPICalled') console.log(m.params.type, m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400));
};
const send = (method, params = {}) => new Promise((r) => { calls.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `http://localhost:${PORT}/` });

const body = (req) => new Promise((r) => { const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => r(Buffer.concat(parts))); });
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', `http://localhost:${PORT}`);
  if (url.pathname === '/eval') {
    const r = await send('Runtime.evaluate', { expression: `(async()=>{${await body(req)}})()`, awaitPromise: true, returnByValue: true });
    const bad = r.result?.exceptionDetails;
    return res.end(bad ? `ERROR ${bad.exception?.description || bad.text}` : JSON.stringify(r.result?.result?.value, null, 1) ?? 'done');
  }
  if (url.pathname === '/save') { // a frame, a sound or a log, by its place under the folder
    const to = path.join(OUT, url.searchParams.get('to'));
    if (!to.startsWith(OUT + path.sep)) { res.statusCode = 400; return res.end(); }
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, await body(req)); return res.end('ok');
  }
  if (url.pathname === '/file') { // and back again
    const from = path.join(OUT, url.searchParams.get('from'));
    if (!from.startsWith(OUT + path.sep) || !fs.existsSync(from)) { res.statusCode = 404; return res.end(); }
    return res.end(fs.readFileSync(from));
  }
  if (url.pathname === '/shots.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end(fs.readFileSync('tools/reel/shots.js')); }
  if (url.pathname === '/director.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end(fs.readFileSync('tools/reel/director.js')); }
  if (url.pathname === '/quit') { res.end('bye'); await send('Browser.close'); await vite.close(); process.exit(0); }
  res.statusCode = 404; res.end();
}).listen(HAND, '127.0.0.1');
console.log('ready');
