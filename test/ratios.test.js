import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAccounts, parseDividends } from '../lib/fundamentals.js';
import { againstIndex, changeSince, dividendYears, ratios } from '../public/ratios.js';

const today = '2026-06-30';
const holding = { price: 20, averagePrice: 10, shares: 5 };
const company = (extra = {}) => ({
  symbol: 'ACME.MC', currency: 'EUR', priceCurrency: 'EUR', rate: 1,
  years: [{
    date: '2025-12-31', OperatingRevenue: 1000, OperatingIncome: 150, EBIT: 160, InterestExpense: 20, NetIncome: 100, NormalizedEBITDA: 200,
    StockholdersEquity: 500, TotalAssets: 2000, TotalDebt: 450, NetDebt: 400, OrdinarySharesNumber: 100,
  }],
  trailing: null, quarter: null,
  dividends: [{ date: '2025-01-10', amount: 9 }, { date: '2025-07-10', amount: 0.5 }, { date: '2026-01-10', amount: 0.3 }],
  ...extra,
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('the usual ratios', () => {
  const r = ratios(company(), holding, today);
  const expected = {
    marketValue: 2000, earningsPerShare: 1, priceToEarnings: 20, bookPerShare: 5, priceToBook: 4, valueToEbitda: 12, dividend: 0.8, dividendYield: 0.04,
    yieldOnCost: 0.08, dividendIncome: 4, payout: 0.8, returnOnEquity: 0.2, netMargin: 0.1, operatingMargin: 0.15, debtToEbitda: 2, debtToEquity: 0.9, interestCover: 8, equityToAssets: 0.25,
  };
  for (const [name, value] of Object.entries(expected)) near(r[name], value);
});

test('newer figures win, and a ratio never mixes two periods of earnings', () => {
  const r = ratios(company({
    trailing: { date: '2026-03-31', NetIncome: 200, OperatingRevenue: 1100 }, quarter: { date: '2026-03-31', StockholdersEquity: 800 },
  }), holding, today);
  near(r.priceToEarnings, 10);
  near(r.returnOnEquity, 0.25);
  near(r.operatingMargin, 0.15); // the trailing year has no operating income, so both come from 2025
  near(r.debtToEquity, 0.9); // debt is only known for December, so the equity is December's too
  assert.deepEqual([r.from.earned, r.from.ebitda, r.from.owed], [
    { date: '2026-03-31', kind: 'months' }, { date: '2025-12-31', kind: 'year' }, { date: '2025-12-31', kind: 'day' },
  ]);
});

test('losses, banks, other currencies and funds', () => {
  const base = company();
  const loss = ratios(company({ years: [{ ...base.years[0], NetIncome: -10 }] }), holding, today);
  assert.deepEqual([loss.priceToEarnings, loss.payout, loss.lossMaking], [null, null, true]);

  const bank = ratios(company({ years: [{ ...base.years[0], TotalDeposits: 900 }] }), holding, today);
  assert.deepEqual([bank.bank, bank.netDebt, bank.debtToEquity, bank.valueToEbitda], [true, null, null, null]);

  near(ratios(company({ currency: 'USD', rate: 0.5 }), holding, today).priceToEarnings, 40);
  const receipt = ratios(company({ symbol: 'ACME', currency: 'TWD', priceCurrency: 'USD' }), holding, today);
  assert.deepEqual([receipt.marketValue, receipt.priceToEarnings], [null, null]);

  const fund = ratios(company({ currency: null, years: [] }), holding, today);
  assert.deepEqual([fund.hasAccounts, fund.priceToEarnings, fund.returnOnEquity], [false, null, null]);
  near(fund.dividendYield, 0.04);
});

test('dividends by year and moves against the index', () => {
  assert.deepEqual(dividendYears(company().dividends, today).map((y) => [y.year, y.amount]), [[2025, 9.5], [2026, 0.3]]);
  const share = [['2026-01-01', 10], ['2026-01-02', 11], ['2026-01-05', 12]];
  near(changeSince(share, '2026-01-03'), 12 / 11 - 1);
  assert.equal(changeSince(share, '2025-06-01'), null);
  const [first, last] = againstIndex(share, [['2026-01-02', 100], ['2026-01-05', 90]], '2026-01-01');
  assert.deepEqual(first, { date: '2026-01-02', value: 0, base: 0 });
  near(last.value, 12 / 11 - 1);
  near(last.base, -0.1);
});

test('accounts are lined up by date, and older extras are dropped', () => {
  const list = (type, ...entries) => ({ meta: { type: [type] }, [type]: entries.map((e) => e && { asOfDate: e[0], currencyCode: 'EUR', reportedValue: { raw: e[1] } }) });
  const parsed = parseAccounts([
    list('annualNetIncome', null, ['2024-12-31', 1], ['2025-12-31', 2]), list('annualTotalDebt', ['2025-12-31', 3]),
    list('trailingNetIncome', ['2026-03-31', 4]), list('quarterlyTotalDebt', ['2025-12-31', 3]), { meta: { type: ['annualEBIT'] } },
  ]);
  assert.deepEqual(parsed, {
    currency: 'EUR', years: [{ date: '2024-12-31', NetIncome: 1 }, { date: '2025-12-31', NetIncome: 2, TotalDebt: 3 }], trailing: { date: '2026-03-31', NetIncome: 4 }, quarter: null,
  });
  assert.deepEqual(parseDividends({ meta: { currency: 'GBp', exchangeTimezoneName: 'Europe/London' }, events: { dividends: { a: { date: 1794470400, amount: 30 } } } }),
    [{ date: '2026-11-12', amount: 0.3 }]);
});
