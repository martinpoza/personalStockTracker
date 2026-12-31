// Company accounts, dividends and market indexes from Yahoo Finance.
// Accounts change a few times a year, so a copy is kept on disk for half a day.
import fs from 'node:fs';
import path from 'node:path';
import { MINOR_UNITS, NotFoundError, yahoo } from './prices.js';

const FRESH_MS = 12 * 60 * 60 * 1000;
const INDEX_FRESH_MS = 5 * 60 * 1000;
const MADRID = [['^IBEX', 'IBEX 35'], ['INDC.MC', 'IBEX Medium Cap'], ['INDS.MC', 'IBEX Small Cap']];

const FLOWS = [
  'OperatingRevenue', 'NetInterestIncome', 'NonInterestIncome', 'CostOfRevenue', 'GrossProfit', 'OperatingExpense', 'OperatingIncome',
  'NormalizedEBITDA', 'EBIT', 'InterestExpense', 'PretaxIncome', 'TaxProvision', 'NetIncome', 'NetIncomeCommonStockholders',
  'OperatingCashFlow', 'CapitalExpenditure', 'FreeCashFlow', 'CashDividendsPaid', 'RepurchaseOfCapitalStock',
];
const BALANCES = [
  'CashAndCashEquivalents', 'AccountsReceivable', 'Inventory', 'CurrentAssets', 'NetPPE', 'GoodwillAndOtherIntangibleAssets', 'TotalAssets',
  'TotalDeposits', 'CurrentLiabilities', 'CurrentDebt', 'LongTermDebt', 'TotalDebt', 'TotalLiabilitiesNetMinorityInterest',
  'MinorityInterest', 'StockholdersEquity', 'NetDebt', 'OrdinarySharesNumber',
];
const TYPES = [
  ...[...FLOWS, ...BALANCES].map((f) => `annual${f}`), ...FLOWS.map((f) => `trailing${f}`), ...BALANCES.map((f) => `quarterly${f}`),
];

/** Yahoo sends one list per figure. This lines them up by date. */
export function parseAccounts(results) {
  const found = { annual: new Map(), trailing: new Map(), quarterly: new Map() }; // date -> { figure: value }
  let currency = null;
  for (const result of results) {
    const type = result.meta?.type?.[0] ?? '';
    const [, period, figure] = type.match(/^(annual|trailing|quarterly)(\w+)$/) ?? [];
    if (!period) continue;
    for (const entry of result[type] ?? []) {
      const value = entry?.reportedValue?.raw;
      if (!Number.isFinite(value)) continue;
      currency = entry.currencyCode ?? currency;
      const dates = found[period];
      if (!dates.has(entry.asOfDate)) dates.set(entry.asOfDate, {});
      dates.get(entry.asOfDate)[figure] = value;
    }
  }
  const list = (period) => [...found[period]].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, values]) => ({ date, ...values }));
  const years = list('annual').slice(-4);
  const lastYear = years.at(-1)?.date ?? '';
  // These only add something when they are newer than the last full year.
  const newer = (entry) => (entry && entry.date > lastYear ? entry : null);
  return { currency, years, trailing: newer(list('trailing').at(-1)), quarter: newer(list('quarterly').at(-1)) };
}

export function parseDividends(result) {
  const minor = MINOR_UNITS[result.meta.currency];
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: result.meta.exchangeTimezoneName || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  return Object.values(result.events?.dividends ?? {})
    .map((d) => ({ date: formatter.format(new Date(d.date * 1000)), amount: d.amount / (minor ? 100 : 1) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

const chart = async (symbol, query) => {
  const result = (await yahoo(`/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`)).chart?.result?.[0];
  if (!result) throw new NotFoundError(`Nothing was found for ${symbol}.`);
  return result;
};

export function createFundamentals(dir) {
  const pending = new Map();
  let indexes = null; // { at, value }

  async function load(symbol) {
    const file = path.join(dir, `f_${encodeURIComponent(symbol)}.json`);
    let old = null;
    try {
      old = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch { /* Missing or damaged copy: it is simply fetched again. */ }
    if (old && Date.now() - old.fetchedAt < FRESH_MS) return old;
    try {
      const now = Math.floor(Date.now() / 1000);
      const [series, prices] = await Promise.all([
        yahoo(`/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?type=${TYPES.join()}&period1=1420070400&period2=${now}`),
        chart(symbol, 'range=10y&interval=1mo&events=div'),
      ]);
      const accounts = parseAccounts(series.timeseries?.result ?? []);
      const priceCurrency = MINOR_UNITS[prices.meta.currency] || prices.meta.currency;
      let rate = 1; // turns the currency of the accounts into the currency of the price
      if (accounts.currency && accounts.currency !== priceCurrency) {
        rate = (await chart(`${accounts.currency}${priceCurrency}=X`, 'range=5d&interval=1d')).meta.regularMarketPrice;
      }
      const value = { symbol, ...accounts, priceCurrency, rate, dividends: parseDividends(prices), fetchedAt: Date.now() };
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(value));
      } catch (err) {
        console.warn(`Could not save the accounts of ${symbol}: ${err.message}`);
      }
      return value;
    } catch (err) {
      if (old) return { ...old, stale: true };
      throw err;
    }
  }

  return {
    company(symbol) {
      if (!pending.has(symbol)) pending.set(symbol, load(symbol).finally(() => pending.delete(symbol)));
      return pending.get(symbol);
    },
    /** Today's level of the Madrid indexes. One that fails is left out. */
    async madrid() {
      if (indexes && Date.now() - indexes.at < INDEX_FRESH_MS) return indexes.value;
      const found = await Promise.allSettled(MADRID.map(async ([symbol, name]) => {
        const { meta } = await chart(symbol, 'range=5d&interval=1d');
        return { symbol, name, level: meta.regularMarketPrice, day: (meta.regularMarketChangePercent ?? 0) / 100 };
      }));
      const value = found.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []));
      if (value.length === MADRID.length) indexes = { at: Date.now(), value };
      return value;
    },
  };
}
