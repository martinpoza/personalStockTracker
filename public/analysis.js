// The analysis pages: one company in depth (#/analysis/SYMBOL), or all of yours side by side (#/analysis).
import { el } from './dom.js';
import { getAnalysis, getHistory, getMadrid, yearsAgo } from './api.js';
import { isoDay } from './calc.js';
import { lineChart } from './chart.js';
import { term } from './glossary.js';
import { againstIndex, changeSince, dividendYears, isBank, ratios, STATEMENTS } from './ratios.js';
import { axisDate, bigMoney, longDate, millions, money, monthYear, percent, plainNumber } from './format.js';

const FRESH_MS = 60 * 60 * 1000;
// The index each stock is measured against, by the ending of its symbol.
const INDEXES = {
  MC: ['^IBEX', 'IBEX 35'], L: ['^FTSE', 'FTSE 100'], DE: ['^GDAXI', 'DAX'], PA: ['^FCHI', 'CAC 40'], AS: ['^AEX', 'AEX'], MI: ['FTSEMIB.MI', 'FTSE MIB'],
  '': ['^GSPC', 'S&P 500'],
};
const indexOf = (symbol) => INDEXES[symbol.split('.')[1] ?? ''] ?? ['^STOXX', 'STOXX Europe 600'];
const isMadrid = (symbol) => symbol.endsWith('.MC');

const monthsAgo = (n) => {
  const date = new Date();
  date.setMonth(date.getMonth() - n);
  return isoDay(date);
};
const SPANS = [['1 month', 1], ['6 months', 6], ['1 year', 12], ['5 years', 60]];
const times = (v) => `${plainNumber(v, 1)}×`;
const tone = (v) => (v > 0.0004 ? 'gain' : v < -0.0004 ? 'loss' : '');
const change = (v) => (v == null ? '–' : el('span', { class: tone(v) }, percent(v)));

/* Each ratio: how it is written and what it means, in words. r: ratios, c: price currency, a: accounts currency */
const FIGURES = [
  ['What the price says', [
    ['Market value', (r, c) => r.marketValue && bigMoney(r.marketValue, c), () => 'What the whole company costs at today’s price.'],
    ['P/E ratio (PER)', (r) => (r.priceToEarnings ? times(r.priceToEarnings) : r.lossMaking && 'No profit'),
      (r, c) => (r.lossMaking ? 'It lost money in this period, so there is no ratio.' : `You pay ${money(r.priceToEarnings, c)} for each ${money(1, c, { maximumFractionDigits: 0 })} of yearly profit.`), 'earned'],
    ['Earnings per share', (r, c) => r.earningsPerShare != null && money(r.earningsPerShare, c, { maximumFractionDigits: 2 }), () => 'Net profit divided by the number of shares.', 'earned'],
    ['Book value per share', (r, c) => r.bookPerShare && money(r.bookPerShare, c), () => 'What would be left for each share after paying everything it owes, by its accounts.', 'equity'],
    ['Price to book', (r) => r.priceToBook && times(r.priceToBook),
      (r) => (r.priceToBook >= 1 ? 'The price is above book value.' : 'The price is below book value.'), 'equity'],
    ['EV/EBITDA', (r) => r.valueToEbitda && times(r.valueToEbitda), () => 'Company value plus its net debt, against a year of profit before interest, tax and wear.', 'ebitda'],
  ]],
  ['Dividends', [
    ['Dividend yield', (r) => percent(r.dividendYield, false), (r) => (r.dividend ? 'Dividends of the past 12 months against today’s price, before tax.' : 'It paid no dividends in the past 12 months.')],
    ['Yield on what you paid', (r) => r.dividend > 0 && percent(r.yieldOnCost, false), () => 'The same dividends against your average price.'],
    ['Dividend per share', (r, c) => r.dividend > 0 && money(r.dividend, c), () => 'Paid in the past 12 months. Special dividends count too.'],
    ['For your shares', (r, c) => r.dividend > 0 && money(r.dividendIncome, c), () => 'What a year like the last one would pay you, before tax. Dividends can change.'],
    ['Payout', (r) => r.payout != null && r.dividend > 0 && percent(r.payout, false),
      (r) => (r.payout > 1 ? 'It paid out more than it earned.' : 'The part of the profit that went to shareholders.'), 'earned'],
  ]],
  ['Profitability', [
    ['Return on equity (ROE)', (r) => r.returnOnEquity != null && percent(r.returnOnEquity, false), () => 'Yearly profit against the money shareholders have in the company.', 'earned'],
    ['Net margin', (r) => r.netMargin != null && percent(r.netMargin, false), () => 'Profit left from each sale after paying everything.', 'net'],
    ['Operating margin', (r) => !r.bank && r.operatingMargin != null && percent(r.operatingMargin, false), () => 'Profit left from each sale before interest and tax.', 'operating'],
  ]],
  ['Debt and strength', [
    ['Net debt', (r, c, a) => r.netDebt != null && bigMoney(r.netDebt, a), (r) => (r.netDebt > 0 ? 'What it owes to lenders, minus its cash.' : 'It has more cash than debt.'), 'netDebt'],
    ['Net debt to EBITDA', (r) => r.debtToEbitda != null && times(r.debtToEbitda), () => 'How many years of EBITDA it would take to pay the net debt.', 'ebitda'],
    ['Debt to equity', (r) => r.debtToEquity != null && percent(r.debtToEquity, false), () => 'Debt against the shareholders’ money.', 'owed'],
    ['Interest cover', (r) => r.interestCover != null && times(r.interestCover), () => 'How many times its profit before interest and tax pays the interest on its debt.', 'cover'],
    ['Equity to assets', (r) => r.equityToAssets != null && percent(r.equityToAssets, false),
      (r) => (r.bank ? 'A bank works with its customers’ deposits, so debt ratios don’t apply. This is the part of its assets that belongs to shareholders.' : 'The part of everything it owns that isn’t owed to others.'), 'assets'],
  ]],
];

/** Bars for a handful of periods. Every bar carries its number, so nothing needs hovering. */
function columns(title, note, bars, write, signed = false) {
  const values = bars.map((b) => b.value);
  const top = Math.max(0, ...values), bottom = Math.min(0, ...values);
  const span = top - bottom || 1;
  return el('figure', { class: 'columns-card' },
    el('figcaption', {}, el('h3', {}, term(title)), el('p', {}, note)),
    el('ol', { class: 'columns' }, bars.map(({ label, value }) => {
      const bar = el('i', { class: signed ? (value < 0 ? 'fall' : 'rise') : 'plain' });
      const number = el('b', {}, write(value));
      bar.style.top = `${((top - Math.max(0, value)) / span) * 100}%`;
      bar.style.height = `${(Math.abs(value) / span) * 100}%`;
      number.style.bottom = `${((Math.max(0, value) - bottom) / span) * 100}%`;
      const zero = el('u', {});
      zero.style.top = `${(top / span) * 100}%`;
      return el('li', {}, el('span', { class: 'plot' }, zero, bar, number), el('span', {}, label));
    })));
}

function statement(sheet, data) {
  const bank = isBank(data);
  const extra = sheet.flow ? data.trailing : data.quarter;
  const periods = extra ? [...data.years, extra] : data.years;
  const rows = sheet.rows.map(([label, read, strong]) => ({ label, strong, values: periods.map((p) => read(p, bank) ?? null) }))
    .filter((row) => row.values.some((v) => v != null));
  if (!rows.length) return null;
  const heading = (p) => (p !== extra ? p.date.slice(0, 4) : sheet.flow ? `12 months to ${monthYear(p.date)}` : longDate(p.date));
  return el('div', { class: 'statement' },
    el('h3', {}, sheet.title),
    el('p', {}, `${sheet.about} In millions of ${data.currency}.${bank && sheet.title === 'Cash flow' ? ' In a bank these jump from year to year, because deposits and loans count as cash moving.' : ''}`),
    el('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': sheet.title }, el('table', { class: 'accounts' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Year'), periods.map((p) => el('th', { scope: 'col' }, heading(p))))),
      el('tbody', {}, rows.map((row) => el('tr', { class: row.strong && 'strong' },
        el('th', { scope: 'row' }, term(row.label)), row.values.map((v) => el('td', {}, v == null ? '–' : millions(v)))))))));
}

/** changed: called when the page has to be drawn again. */
export function createAnalysis(changed) {
  const kept = new Map(); // what was loaded -> { at, value, error }
  let span = '1 year';

  /** The answer if it is here; otherwise asks for it and draws the page again later. */
  function get(key, ask) {
    const old = kept.get(key);
    if (old && (old.busy || Date.now() - old.at < (old.error ? 60_000 : FRESH_MS))) return old;
    const entry = { at: Date.now(), busy: true, value: old?.value };
    kept.set(key, entry);
    ask().then((value) => { entry.value = value; }, (err) => { entry.error = err.message; })
      .finally(() => { entry.busy = false; changed(); });
    return entry;
  }
  const accounts = (symbol) => get(symbol, () => getAnalysis(symbol));
  const indexPrices = (symbol) => get(`index ${symbol}`, () => getHistory(symbol, yearsAgo(5)));

  const switcher = (positions, symbol) => positions.length > 1 && el('div', { class: 'ranges', role: 'group', 'aria-label': 'Company' },
    [['', 'Side by side'], ...positions.map((p) => [p.symbol, p.symbol])].map(([id, text]) => el('button', {
      type: 'button', 'aria-pressed': String(id === symbol), onclick: () => { location.hash = `#/analysis${id ? `/${encodeURIComponent(id)}` : ''}`; },
    }, text)));

  /** Your shares and the indexes of their markets */
  function marketTable(positions) {
    const madrid = positions.some((p) => isMadrid(p.symbol)) ? get('madrid', getMadrid).value ?? [] : [];
    const used = [...new Map(positions.map((p) => indexOf(p.symbol))).entries()];
    const row = (name, level, day, points, href) => el('tr', {},
      el('th', { scope: 'row' }, href ? el('a', { href }, name) : term(name)), el('td', {}, level), el('td', {}, change(day)),
      SPANS.map(([, months]) => el('td', {}, change(points ? changeSince(points, monthsAgo(months)) : null))));
    const indexRow = (symbol, name) => {
      const points = indexPrices(symbol).value?.points;
      const now = madrid.find((m) => m.symbol === symbol);
      if (!points && !now) return null;
      return row(name, plainNumber(now?.level ?? points.at(-1)[1], 1), now?.day ?? (points.length > 1 ? points.at(-1)[1] / points.at(-2)[1] - 1 : null), points);
    };
    const smaller = madrid.filter((m) => !INDEXES.MC.includes(m.symbol));
    return [
      el('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Compared with the market' }, el('table', { class: 'accounts' },
        el('thead', {}, el('tr', {}, ['Share or index', 'Now', 'Last market day', ...SPANS.map(([name]) => name)].map((t) => el('th', { scope: 'col' }, term(t))))),
        el('tbody', {},
          positions.map((p) => {
            const [[, before] = [], [, now] = []] = p.history.points.slice(-2);
            return row(p.symbol, money(p.price, p.currency), now ? now / before - 1 : null, p.history.points, `#/${encodeURIComponent(p.symbol)}`);
          }),
          used.map(([symbol, name]) => indexRow(symbol, name)).filter(Boolean),
          smaller.map((m) => row(m.name, plainNumber(m.level, 1), m.day, null))))),
      el('p', { class: 'small-note' }, `Price changes only: dividends aren’t included.${smaller.length ? ' Past levels of the Medium and Small Cap indexes aren’t available.' : ''}`),
    ];
  }

  const work = (p, data) => ratios(data, { price: p.price, averagePrice: p.averagePrice, shares: p.shares }, isoDay(new Date()));
  const source = (from) => from && (from.kind === 'day' ? `On ${longDate(from.date)}` : `${from.kind === 'year' ? 'Year' : '12 months'} to ${monthYear(from.date)}`);

  function onePage(p, positions) {
    const { value: data, error, busy } = accounts(p.symbol);
    const [index, indexName] = indexOf(p.symbol);
    const levels = indexPrices(index);
    const points = levels.value ? againstIndex(p.history.points, levels.value.points, monthsAgo(SPANS.find(([name]) => name === span)[1])) : [];
    const r = data && work(p, data);
    const lead = points.at(-1);
    const last12 = data?.trailing;
    const flow = (read) => [...(data?.years ?? []).map((y) => ({ label: y.date.slice(0, 4), value: read(y) })), { label: 'Last 12 m', value: last12 && read(last12) }]
      .filter((b) => Number.isFinite(b.value));
    const stock = (read) => [...(data?.years ?? []), ...(data?.quarter ? [data.quarter] : [])]
      .map((y, i) => ({ label: i < data.years.length ? y.date.slice(0, 4) : monthYear(y.date), value: read(y) })).filter((b) => Number.isFinite(b.value));
    const paid = data ? dividendYears(data.dividends, isoDay(new Date())) : [];
    const big = (v) => bigMoney(v, data.currency);
    const bank = data && isBank(data);
    const charts = data ? [
      ['Revenue', 'Everything it took in', flow((y) => y.OperatingRevenue), big],
      ['Net profit', 'What was left at the end', flow((y) => y.NetIncome), big, true],
      bank ? ['Customer deposits', 'Money its customers keep there', stock((y) => y.TotalDeposits), big] : ['Net debt', 'Debt minus cash', stock((y) => y.NetDebt), big],
      ['Dividend per share', 'By the year it was paid', paid.map((y) => ({ label: String(y.year), value: y.amount })), (v) => (v ? money(v, data.priceCurrency, { maximumFractionDigits: 2 }) : '0')],
    ].filter(([, , bars]) => bars.length > 1) : [];

    return [
      el('section', { class: 'hero' },
        el('div', { class: 'hero-text' },
          el('a', { class: 'back', href: `#/${encodeURIComponent(p.symbol)}` }, `← ${p.symbol}`),
          el('h1', {}, `Analysis of ${p.name}`),
          el('p', { class: 'figure' }, money(p.price, p.currency)),
          r ? el('dl', { class: 'stats' }, [
            ['P/E ratio (PER)', r.priceToEarnings ? times(r.priceToEarnings) : '–'], ['Price to book', r.priceToBook ? times(r.priceToBook) : '–'],
            ['Dividend yield', percent(r.dividendYield, false)], ['Return on equity', r.returnOnEquity == null ? '–' : percent(r.returnOnEquity, false)],
            !bank && r.netDebt != null && ['Net debt', big(r.netDebt)],
          ].filter(Boolean).map(([label, text]) => el('div', {}, el('dt', {}, term(label)), el('dd', {}, text))))
            : el('p', { role: 'status' }, busy ? 'Reading its accounts…' : `Couldn’t read its accounts: ${error}`),
          data?.stale && el('p', {}, `Couldn’t update the accounts. Showing the ones saved on ${longDate(isoDay(new Date(data.fetchedAt)))}.`)),
        el('div', { class: 'view' }),
        el('div', { class: 'chart-head switch' }, switcher(positions, p.symbol)),
        el('div', { class: 'chart-head' },
          el('ul', { class: 'legend' }, [['', `${p.symbol} share price`], ['base', `Waterline: ${indexName}`], ['up', 'Ahead of the index'], ['down', 'Behind it']]
            .map(([key, text]) => el('li', {}, el('i', { class: `key ${key}` }), text))),
          el('div', { class: 'ranges', role: 'group', 'aria-label': 'Time range' }, SPANS.map(([name]) => el('button', {
            type: 'button', 'aria-pressed': String(name === span), onclick: () => { span = name; changed(); },
          }, name)))),
        points.length > 1
          ? lineChart(points, {
            label: `${p.symbol} changed ${percent(lead.value)} and the ${indexName} ${percent(lead.base)} from ${longDate(points[0].date)} to ${longDate(lead.date)}`,
            axis: (v) => percent(v), dateLabel: axisDate,
            tip: (q) => [longDate(q.date), el('b', {}, `${p.symbol} ${percent(q.value)}`), `${indexName} ${percent(q.base)}`,
              el('div', { class: tone(q.value - q.base) }, `${plainNumber(Math.abs(q.value - q.base) * 100, 1)} points ${q.value >= q.base ? 'ahead' : 'behind'}`)],
          })
          : el('p', { class: 'chart-note' }, levels.busy ? `Loading the ${indexName}…` : `Couldn’t load the ${indexName} to compare.`)),

      el('section', { class: 'section' }, el('h2', {}, isMadrid(p.symbol) ? 'In the Madrid stock market' : 'In its stock market'),
        el('p', {}, `How ${p.symbol} has moved next to the index of its market.`), marketTable([p])),

      r && !r.hasAccounts && el('section', { class: 'section' }, el('h2', {}, 'No company accounts'),
        el('p', {}, 'Yahoo Finance has no accounts for this one. That is normal for funds and cryptocurrencies.')),
      r && el('section', { class: 'section' }, el('h2', {}, 'Key figures'),
        el('p', {}, r.receipt ? 'This share trades in another currency than its accounts, so it may be a receipt worth several shares. Ratios that need the number of shares are left out.'
          : 'Worked out from its published accounts and today’s price.'),
        el('div', { class: 'panels' }, FIGURES.map(([title, items]) => {
          const shown = items.flatMap(([label, write, explain, from]) => {
            const text = write(r, data.priceCurrency, data.currency);
            return text ? [el('div', {}, el('dt', {}, term(label)), el('dd', {}, text), el('dd', { class: 'why' }, explain(r, data.priceCurrency), source(r.from[from]) && el('small', {}, source(r.from[from]))))] : [];
          });
          return shown.length > 0 && el('section', { class: 'panel' }, el('h3', {}, title), el('dl', {}, shown));
        }))),
      charts.length > 0 && el('section', { class: 'section' }, el('h2', {}, 'Year by year'),
        el('div', { class: 'panels' }, charts.map((c) => columns(...c)))),
      r?.hasAccounts && el('section', { class: 'section' }, el('h2', {}, 'Its accounts'), STATEMENTS.map((sheet) => statement(sheet, data))),
      note(),
    ].filter(Boolean);
  }

  function allPage(positions) {
    const all = positions.map((p) => {
      const entry = accounts(p.symbol);
      return { p, data: entry.value, busy: entry.busy, r: entry.value && work(p, entry.value) };
    });
    const waiting = all.some((c) => c.busy && !c.data);
    const missing = all.filter((c) => !c.busy && !c.data).map((c) => c.p.symbol);
    // Only money in the display currency of each share can be added up, so it is shown one currency at a time.
    const yearly = new Map();
    for (const { p, r } of all) if (r?.dividend) yearly.set(p.currency, (yearly.get(p.currency) ?? 0) + r.dividendIncome);
    return [
      el('section', { class: 'hero lookout' },
        el('div', { class: 'hero-text' },
          el('a', { class: 'back', href: '#/' }, '← All stocks'),
          el('h1', {}, 'Dividends a year like the last one would pay you, before tax'),
          el('p', { class: 'figure' }, waiting ? 'Reading…' : [...yearly].map(([c, v]) => money(v, c)).join(' + ') || '–'),
          el('p', { role: 'status' }, waiting ? 'Reading the accounts of your companies.' : missing.length ? `Couldn’t read the accounts of ${missing.join(', ')}.` : 'Your companies side by side. Choose one to see everything about it.')),
        el('div', { class: 'view' }),
        el('div', { class: 'filters' }, switcher(positions, ''))),
      el('section', { class: 'section' }, el('h2', {}, 'In the stock market'),
        el('p', {}, 'How your shares have moved next to the indexes of their markets.'), marketTable(positions)),
      all.some((c) => c.r) && el('section', { class: 'section' }, el('h2', {}, 'Key figures side by side'),
        el('p', {}, 'Compare companies of the same kind: a normal debt or P/E for an energy company isn’t normal for a bank.'),
        el('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Key figures side by side' }, el('table', { class: 'accounts' },
          el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Figure'),
            all.map(({ p }) => el('th', { scope: 'col' }, el('a', { href: `#/analysis/${encodeURIComponent(p.symbol)}` }, p.symbol))))),
          FIGURES.map(([title, items]) => el('tbody', {},
            el('tr', { class: 'group' }, el('th', { scope: 'rowgroup', colspan: all.length + 1 }, title)),
            items.map(([label, write]) => {
              const cells = all.map(({ data, r }) => (r && write(r, data.priceCurrency, data.currency)) || '–');
              return cells.some((c) => c !== '–') && el('tr', {}, el('th', { scope: 'row' }, term(label)), cells.map((c) => el('td', {}, c)));
            })))))),
      note(),
    ].filter(Boolean);
  }

  const note = () => el('p', { class: 'section scout-note' }, 'Accounts come from Yahoo Finance and can have gaps or mistakes. Other sites may count profit or debt a little differently. Before you decide anything, check the company’s own reports. This is information, not advice.');

  return {
    page: (positions, symbol) => {
      const one = positions.find((p) => p.symbol === symbol);
      return one ? onePage(one, positions) : allPage(positions);
    },
  };
}
