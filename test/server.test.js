import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { parseChart } from '../lib/prices.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stocks-'));
const server = createApp(dir);
let base;
test.before(() => new Promise((done) => server.listen(0, '127.0.0.1', () => {
  base = `http://127.0.0.1:${server.address().port}`;
  done();
})));
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });

const send = (method, url, body, type = 'application/json') =>
  fetch(base + url, { method, headers: { 'Content-Type': type }, body: JSON.stringify(body) });
const good = { symbol: 'test', name: 'Test', date: '2024-01-02', shares: 1.5, price: 100, fees: 0 };
const portfolio = () => fetch(`${base}/api/portfolio`).then((r) => r.json());

test('add, edit and delete a buy', async () => {
  const added = await (await send('POST', '/api/buys', good)).json();
  assert.equal(added.symbol, 'TEST');
  assert.equal((await send('PUT', `/api/buys/${added.id}`, { ...good, shares: 3 })).status, 200);
  assert.equal((await portfolio()).buys[0].shares, 3);
  assert.equal((await fetch(`${base}/api/buys/${added.id}`, { method: 'DELETE' })).status, 200);
  assert.deepEqual((await portfolio()).buys, []);
});

test('invalid buys are refused', async () => {
  for (const bad of [{ shares: 0 }, { shares: '5' }, { price: -1 }, { date: '2024-02-31' }, { date: '2999-01-01' }, { symbol: '../x' }]) {
    assert.equal((await send('POST', '/api/buys', { ...good, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual((await portfolio()).buys, []);
});

test('other websites cannot reach the data', async () => {
  assert.equal((await send('POST', '/api/buys', good, 'text/plain')).status, 415);
  const status = await new Promise((done) =>
    http.get(`${base}/api/portfolio`, { headers: { Host: 'evil.example' } }, (res) => { res.resume(); done(res.statusCode); }));
  assert.equal(status, 403);
  assert.equal((await fetch(`${base}/..%2fpackage.json`)).status, 404);
});

test('a damaged portfolio file is never overwritten', async () => {
  const file = path.join(dir, 'portfolio.json');
  fs.writeFileSync(file, '{broken');
  assert.equal((await send('POST', '/api/buys', good)).status, 500);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});

test('London prices in pence become pounds, on the exchange’s own dates', () => {
  const parsed = parseChart({
    meta: { symbol: 'V.L', currency: 'GBp', exchangeTimezoneName: 'Europe/London', regularMarketPrice: 130, regularMarketTime: 1721030400 },
    timestamp: [1720738800, 1720998000], // midnight in London during summer time
    indicators: { quote: [{ close: [120, null] }] },
  });
  assert.equal(parsed.currency, 'GBP');
  assert.deepEqual(parsed.points, [['2024-07-12', 1.2], ['2024-07-15', 1.3]]);
});
