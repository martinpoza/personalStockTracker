// Turns a company's accounts and today's price into the usual ratios.
// No page or network code, so it can be tested alone.

const DAY = 864e5;
const known = (v) => Number.isFinite(v);
const ratio = (a, b) => (known(a) && known(b) && b > 0 ? a / b : null);
const minus = (v) => (known(v) ? -v : null);

/** Per share, paid during the 365 days before `today` */
export const yearDividend = (dividends, today) => {
  const from = new Date(Date.parse(today) - 365 * DAY).toISOString().slice(0, 10);
  return dividends.reduce((sum, d) => (d.date > from && d.date <= today ? sum + d.amount : sum), 0);
};

/** Dividends per share by calendar year, from the first year that paid. */
export function dividendYears(dividends, today, count = 8) {
  const last = Number(today.slice(0, 4));
  const years = Array.from({ length: count }, (_, i) => last - count + 1 + i).map((year) => ({
    year, amount: dividends.reduce((sum, d) => (d.date.startsWith(String(year)) && d.date <= today ? sum + d.amount : sum), 0),
  }));
  const first = years.findIndex((y) => y.amount > 0);
  return first < 0 ? [] : years.slice(first);
}

/** Price change since `from`, or null when the prices start later. */
export function changeSince(points, from) {
  if (!points.length || points[0][0] > new Date(Date.parse(from) + 7 * DAY).toISOString().slice(0, 10)) return null;
  const start = points.findLast(([date]) => date <= from) ?? points[0];
  return points.at(-1)[1] / start[1] - 1;
}

/** Both series as the change since the first shared day: the share as value, the index as base. */
export function againstIndex(share, index, from) {
  const levels = new Map(index);
  const both = share.filter(([date]) => date >= from && levels.has(date));
  if (both.length < 2) return [];
  const [first, price] = both[0];
  return both.map(([date, value]) => ({ date, value: value / price - 1, base: levels.get(date) / levels.get(first) - 1 }));
}

export const isBank = (data) => data.years.some((y) => known(y.TotalDeposits));

/**
 * @param data     what /api/analysis returns
 * @param holding  { price, averagePrice, shares } in the currency of the price
 * @returns        every ratio that can be worked out; the rest are null
 */
export function ratios(data, holding, today) {
  const { years, trailing, quarter, rate } = data;
  const { price } = holding;
  const last = years.at(-1) ?? {};
  // A US receipt (ADR) can stand for several shares, so its price can't be set against figures per share.
  const receipt = !data.symbol.includes('.') && data.currency != null && data.currency !== data.priceCurrency;

  // Money earned: the past 12 months when every figure asked for is there, otherwise the last full year.
  const period = (...figures) =>
    [trailing, ...years.toReversed()].find((p) => p && figures.every((f) => known(p[f]))) ?? {};
  // Money owned or owed: the latest quarter when it is there, otherwise the last full year.
  const sheet = (...figures) => [quarter, last].find((p) => p && figures.every((f) => known(p[f]))) ?? {};
  const balance = (figure) => sheet(figure)[figure] ?? null;

  const profitName = [trailing, last].some((p) => known(p?.NetIncomeCommonStockholders)) ? 'NetIncomeCommonStockholders' : 'NetIncome';
  const earned = period(profitName);
  const profit = earned[profitName] ?? null;
  const shares = receipt ? null : balance('OrdinarySharesNumber');
  const equity = balance('StockholdersEquity');
  const marketValue = known(shares) ? shares * price : null;
  const inPrice = (v) => (known(v) ? v * rate : null);

  const bank = isBank(data);
  const owed = bank ? {} : sheet('TotalDebt', 'StockholdersEquity');
  const netDebt = bank ? null : balance('NetDebt');
  const ebitda = bank ? {} : period('NormalizedEBITDA');
  const cover = bank ? {} : period('EBIT', 'InterestExpense');
  const net = period(profitName, 'OperatingRevenue');
  const operating = period('OperatingIncome', 'OperatingRevenue');
  const owns = sheet('StockholdersEquity', 'TotalAssets');
  const perShare = yearDividend(data.dividends, today);
  const worth = known(marketValue) && known(netDebt) ? marketValue + inPrice(netDebt + (balance('MinorityInterest') ?? 0)) : null;

  // When each figure is from: { date, kind }, so the page can say it.
  const span = (p) => p.date && { date: p.date, kind: p === trailing ? 'months' : 'year' };
  const day = (p) => p.date && { date: p.date, kind: 'day' };
  return {
    bank, receipt,
    hasAccounts: years.length > 0,
    from: {
      earned: span(earned), net: span(net), operating: span(operating), cover: span(cover), ebitda: span(ebitda),
      equity: day(sheet('StockholdersEquity')), netDebt: day(bank ? {} : sheet('NetDebt')), owed: day(owed), assets: day(owns),
    },
    marketValue, profit, equity, netDebt,
    lossMaking: known(profit) && profit <= 0,
    earningsPerShare: known(shares) ? ratio(inPrice(profit), shares) : null,
    priceToEarnings: profit > 0 ? ratio(marketValue, inPrice(profit)) : null,
    bookPerShare: ratio(inPrice(equity), shares),
    priceToBook: ratio(marketValue, inPrice(equity)),
    valueToEbitda: ratio(worth, inPrice(ebitda.NormalizedEBITDA)),
    dividend: perShare,
    dividendYield: perShare / price,
    yieldOnCost: perShare / holding.averagePrice,
    dividendIncome: perShare * holding.shares,
    payout: known(shares) && profit > 0 ? (perShare * shares) / inPrice(profit) : null,
    returnOnEquity: ratio(profit, equity),
    netMargin: ratio(net[profitName], net.OperatingRevenue),
    operatingMargin: ratio(operating.OperatingIncome, operating.OperatingRevenue),
    debtToEbitda: ratio(netDebt, ebitda.NormalizedEBITDA),
    debtToEquity: ratio(owed.TotalDebt, owed.StockholdersEquity),
    interestCover: ratio(cover.EBIT, cover.InterestExpense),
    equityToAssets: ratio(owns.StockholdersEquity, owns.TotalAssets),
  };
}

/* The three statements. Rows without figures are left out by the page. */
export const STATEMENTS = [
  {
    title: 'Income statement', about: 'What it earned and what it spent.', flow: true,
    rows: [
      ['Interest earned, minus interest paid', (p, bank) => (bank ? p.NetInterestIncome : null)], ['Fees and other income', (p, bank) => (bank ? p.NonInterestIncome : null)],
      ['Revenue', (p) => p.OperatingRevenue, true], ['Cost of what it sold', (p) => minus(p.CostOfRevenue)], ['Gross profit', (p) => p.GrossProfit],
      ['Running costs', (p) => minus(p.OperatingExpense)], ['Operating profit', (p) => p.OperatingIncome, true],
      ['EBITDA, without one-offs', (p) => p.NormalizedEBITDA], ['Interest paid', (p, bank) => (bank ? null : minus(p.InterestExpense))],
      ['Profit before tax', (p) => p.PretaxIncome], ['Tax', (p) => minus(p.TaxProvision)], ['Net profit', (p) => p.NetIncome, true],
    ],
  },
  {
    title: 'Balance sheet', about: 'What it owns, what it owes and what is left for shareholders.', flow: false,
    rows: [
      ['Cash', (p) => p.CashAndCashEquivalents], ['Owed by customers', (p, bank) => (bank ? null : p.AccountsReceivable)], ['Stock in warehouses', (p) => p.Inventory],
      ['Current assets', (p) => p.CurrentAssets], ['Property and equipment', (p) => p.NetPPE], ['Goodwill and intangibles', (p) => p.GoodwillAndOtherIntangibleAssets],
      ['Total assets', (p) => p.TotalAssets, true],
      ['Customer deposits', (p) => p.TotalDeposits], ['Current liabilities', (p) => p.CurrentLiabilities], ['Debt due within a year', (p) => p.CurrentDebt],
      ['Long-term debt', (p) => p.LongTermDebt], ['Total debt', (p) => p.TotalDebt, true], ['Net debt (debt minus cash)', (p, bank) => (bank ? null : p.NetDebt)],
      ['Total liabilities', (p) => p.TotalLiabilitiesNetMinorityInterest, true],
      ['Belongs to other partners', (p) => p.MinorityInterest], ['Book value (shareholders’ equity)', (p) => p.StockholdersEquity, true],
    ],
  },
  {
    title: 'Cash flow', about: 'The money that really came in and went out.', flow: true,
    rows: [
      ['Cash from the business', (p) => p.OperatingCashFlow, true], ['Investments', (p) => p.CapitalExpenditure], ['Free cash flow', (p) => p.FreeCashFlow, true],
      ['Dividends paid', (p) => p.CashDividendsPaid], ['Own shares bought back', (p) => p.RepurchaseOfCapitalStock],
    ],
  },
];
