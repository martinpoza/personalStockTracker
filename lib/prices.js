// Fetches prices from Yahoo Finance and keeps the latest copy on disk,
// so the dashboard still opens when you are offline.
import fs from 'node:fs';
import path from 'node:path';

const YAHOO = 'https://query1.finance.yahoo.com';
const FRESH_MS = 5 * 60 * 1000;
// Some exchanges quote in hundredths of the currency (London quotes in pence).
export const MINOR_UNITS = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ILA: 'ILS' };

export class NotFoundError extends Error {}

export async function yahoo(url) {
  const res = await fetch(YAHOO + url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 404) throw new NotFoundError('No prices were found for this symbol.');
  if (!res.ok) throw new Error(`The price service answered with status ${res.status}.`);
  return res.json();
}

export function parseChart(result) {
  const { meta, timestamp = [], indicators, events } = result;
  const divisor = MINOR_UNITS[meta.currency] ? 100 : 1;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: meta.exchangeTimezoneName || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const day = (seconds) => formatter.format(new Date(seconds * 1000));

  const closes = new Map();
  const raw = indicators?.quote?.[0]?.close ?? [];
  timestamp.forEach((t, i) => {
    if (raw[i] != null) closes.set(day(t), raw[i] / divisor);
  });
  if (meta.regularMarketPrice != null && meta.regularMarketTime) {
    closes.set(day(meta.regularMarketTime), meta.regularMarketPrice / divisor);
  }
  const points = [...closes].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (!points.length) throw new NotFoundError('No prices were found for this symbol.');

  return {
    symbol: meta.symbol,
    name: meta.longName || meta.shortName || meta.symbol,
    exchange: meta.fullExchangeName || meta.exchangeName || '',
    currency: MINOR_UNITS[meta.currency] || meta.currency,
    points,
    splits: Object.values(events?.splits ?? {})
      .filter((s) => s.numerator > 0 && s.denominator > 0)
      .map((s) => ({ date: day(s.date), ratio: s.numerator / s.denominator })),
  };
}

export function createPrices(dir) {
  const pending = new Map();
  const fileFor = (symbol) => path.join(dir, `p_${encodeURIComponent(symbol)}.json`);

  function cached(symbol) {
    try {
      return JSON.parse(fs.readFileSync(fileFor(symbol), 'utf8'));
    } catch {
      return null; // Missing or damaged cache: it is simply fetched again.
    }
  }

  async function load(symbol, from) {
    const old = cached(symbol);
    if (old && old.from <= from && Date.now() - old.fetchedAt < FRESH_MS) return old;
    try {
      const start = Math.floor(Date.parse(`${from}T00:00:00Z`) / 1000);
      const end = Math.floor(Date.now() / 1000);
      const json = await yahoo(
        `/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${start}&period2=${end}&interval=1d&events=splits`,
      );
      const result = json.chart?.result?.[0];
      if (!result) throw new NotFoundError('No prices were found for this symbol.');
      const history = { ...parseChart(result), from, fetchedAt: Date.now() };
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(fileFor(symbol), JSON.stringify(history));
      } catch (err) {
        console.warn(`Could not save prices for ${symbol}: ${err.message}`);
      }
      return history;
    } catch (err) {
      if (old) return { ...old, stale: true };
      throw err;
    }
  }

  return {
    history(symbol, from) {
      const key = `${symbol} ${from}`;
      if (!pending.has(key)) pending.set(key, load(symbol, from).finally(() => pending.delete(key)));
      return pending.get(key);
    },
    async search(query) {
      const json = await yahoo(
        `/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0`,
      );
      return (json.quotes ?? [])
        .filter((q) => q.symbol && ['EQUITY', 'ETF', 'MUTUALFUND', 'CRYPTOCURRENCY'].includes(q.quoteType))
        .map((q) => ({
          symbol: q.symbol,
          name: q.longname || q.shortname || q.symbol,
          exchange: q.exchDisp || q.exchange || '',
          type: q.typeDisp || '',
        }));
    },
  };
}
