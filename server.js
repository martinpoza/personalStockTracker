import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createStore, InputError } from './lib/store.js';
import { createPrices, NotFoundError } from './lib/prices.js';
import { createNews } from './lib/news.js';
import { createFundamentals } from './lib/fundamentals.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SYMBOL = /^[A-Z0-9.^=&-]{1,24}$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readJson(req) {
  // Other websites can't send this content type here without the browser blocking them.
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) {
    throw new HttpError(415, 'Expected JSON.');
  }
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000) throw new HttpError(413, 'Request too large.');
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
}

export function createApp(dataDir) {
  const store = createStore(dataDir);
  const prices = createPrices(path.join(dataDir, 'cache'));
  const news = createNews();
  const fundamentals = createFundamentals(path.join(dataDir, 'cache'));

  async function api(req, url) {
    const [, , resource, id] = url.pathname.split('/');
    const route = `${req.method} ${resource}${id ? '/:id' : ''}`;
    switch (route) {
      case 'GET ping':
        return { app: 'personal-stock-tracker' };
      case 'GET portfolio':
        return store.read();
      case 'PUT settings':
        return store.setCurrency((await readJson(req)).currency);
      case 'POST buys':
        return store.addBuy(await readJson(req));
      case 'PUT buys/:id': {
        const buy = store.updateBuy(id, await readJson(req));
        if (!buy) throw new HttpError(404, 'That buy no longer exists.');
        return buy;
      }
      case 'DELETE buys/:id':
        if (!store.deleteBuy(id)) throw new HttpError(404, 'That buy no longer exists.');
        return { ok: true };
      case 'GET search': {
        const query = (url.searchParams.get('q') ?? '').trim().slice(0, 60);
        return query ? prices.search(query) : [];
      }
      case 'GET history': {
        const symbol = url.searchParams.get('symbol') ?? '';
        const from = url.searchParams.get('from') ?? '';
        if (!SYMBOL.test(symbol) || !/^\d{4}-\d{2}-\d{2}$/.test(from) || Number.isNaN(Date.parse(from))) {
          throw new HttpError(400, 'Invalid symbol or date.');
        }
        return prices.history(symbol, from);
      }
      case 'GET analysis': {
        const symbol = url.searchParams.get('symbol') ?? '';
        if (!SYMBOL.test(symbol)) throw new HttpError(400, 'Invalid symbol.');
        return fundamentals.company(symbol);
      }
      case 'GET madrid':
        return fundamentals.madrid();
      case 'GET news': {
        const companies = new Map(store.read().buys.map(({ symbol, name }) => [symbol, { symbol, name }]));
        return news.report([...companies.values()]);
      }
      default:
        throw new HttpError(404, 'Not found.');
    }
  }

  async function asset(url) {
    const name = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const file = path.join(PUBLIC, name);
    if (!file.startsWith(PUBLIC + path.sep)) throw new HttpError(404, 'Not found.');
    try {
      return { body: await fs.readFile(file), type: TYPES[path.extname(file)] ?? 'application/octet-stream' };
    } catch {
      throw new HttpError(404, 'Not found.');
    }
  }

  return http.createServer(async (req, res) => {
    const send = (status, body, type) => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      });
      res.end(body);
    };
    const json = (status, value) => send(status, JSON.stringify(value), TYPES['.js'].replace('text/javascript', 'application/json'));
    try {
      // Refuse any other host name, so a website can't point its own domain at this server.
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (host !== 'localhost' && host !== '127.0.0.1') throw new HttpError(403, 'Local access only.');

      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return json(200, await api(req, url));
      if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
      const { body, type } = await asset(url);
      send(200, body, type);
    } catch (err) {
      const status =
        err.status ?? (err instanceof InputError ? 400 : err instanceof NotFoundError ? 404 : err instanceof URIError ? 400 : 500);
      if (status === 500) console.error(err);
      const offline = err.name === 'TimeoutError' || err.message === 'fetch failed';
      json(status, { error: offline ? "Couldn't reach the price service. Check your internet connection." : err.message });
    }
  });
}

function openBrowser(url) {
  if (process.argv.includes('--no-open')) return;
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 4680;
  const url = `http://localhost:${port}`;
  const dataDir = process.env.STOCK_DATA_DIR || path.join(ROOT, 'data');
  const server = createApp(dataDir);

  server.on('error', async (err) => {
    if (err.code === 'EADDRINUSE') {
      const running = await fetch(`http://127.0.0.1:${port}/api/ping`).then((r) => r.json()).catch(() => null);
      if (running?.app === 'personal-stock-tracker') {
        console.log(`Already running at ${url}`);
        return openBrowser(url);
      }
      console.error(`Port ${port} is used by another program. Set the PORT environment variable to a free one.`);
    } else {
      console.error(err.message);
    }
    process.exitCode = 1;
  });
  // 127.0.0.1 keeps it reachable from this computer only, not from the network.
  server.listen(port, '127.0.0.1', () => {
    console.log(`Stock tracker: ${url}\nYour data: ${dataDir}\nClose this window to stop it.`);
    openBrowser(url);
  });
}
