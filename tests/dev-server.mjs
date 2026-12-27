// Local stand-in for Firebase: serves the site, keeps games in memory, and enforces database.rules.json.
// `npm run dev` is this computer only; `npm run dev:wifi` also lets phones on your Wi-Fi connect.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import targaryen from 'targaryen';

const root = fileURLToPath(new URL('..', import.meta.url));
const rules = JSON.parse(await readFile(path.join(root, 'database.rules.json'), 'utf8'));
const port = Number(process.env.PORT) || 5173;
const lan = process.argv.includes('--lan');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const publicFile = /^\/(index\.html|style\.css|icon\.svg|sw\.js|manifest\.webmanifest|icons\/[\w-]+\.png|js\/[\w-]+\.js)$/;

let data = { games: {} };
const watchers = new Set();
const send = (w) => w.res.write(`data: ${JSON.stringify(data.games?.[w.code] ?? null)}\n\n`);

async function api(req, res, url) {
  const action = url.pathname.slice('/__dev/'.length);
  if (action === 'ping') return res.end('bank-dev');
  if (action === 'watch') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    const w = { res, code: url.searchParams.get('code') };
    watchers.add(w); send(w);
    return req.on('close', () => watchers.delete(w));
  }
  let raw = ''; for await (const chunk of req) raw += chunk;
  const now = Date.now();
  const { uid, code, value, patch } = JSON.parse(raw.replaceAll('{".sv":"timestamp"}', now));
  if (action === 'get') return res.end(JSON.stringify(data.games?.[code] ?? null));
  const db = targaryen.database(rules, data, now).as({ uid });
  const out = action === 'set' ? db.write(`games/${code}`, value, undefined, now) : db.update(`games/${code}`, patch, now);
  if (!out.allowed) { res.statusCode = 403; return res.end('PERMISSION_DENIED'); }
  data = out.newDatabase.root.$value() ?? { games: {} };
  for (const w of watchers) if (w.code === code) send(w);
  res.end('{}');
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/__dev/')) return await api(req, res, url);
    const file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (!publicFile.test(file)) { res.statusCode = 404; return res.end('Not found'); }
    // Always use the local games here, never the real Firebase project.
    const body = file === '/js/firebase-config.js' ? 'export const firebaseConfig = {};' : await readFile(path.join(root, file));
    res.writeHead(200, { 'content-type': types[path.extname(file)], 'cache-control': 'no-store' });
    res.end(body);
  } catch (e) { console.error(e); res.statusCode = 500; res.end('Error'); }
}).listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Bank is running at http://localhost:${port}`);
  if (lan) for (const a of Object.values(networkInterfaces()).flat())
    if (a.family === 'IPv4' && !a.internal) console.log(`On your Wi-Fi: http://${a.address}:${port}`);
});
