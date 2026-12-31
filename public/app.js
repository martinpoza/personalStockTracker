import { el, $ } from './dom.js';
import { api, getHistory, historyStart, yearsAgo } from './api.js';
import { averagePriceOn, buildPortfolio, buildPosition, gainSince, isoDay } from './calc.js';
import { createScout } from './scout.js';
import { createAnalysis } from './analysis.js';
import { lineChart } from './chart.js';
import { hideTerm, term } from './glossary.js';
import { createSea } from './sea.js';
import { isStill, setMotion } from './motion.js';
import { openBuyForm, setupBuyForm } from './buy-form.js';
import { axisDate, axisMoney, longDate, money, percent, quantity, signedMoney } from './format.js';

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY', 'SEK', 'NOK', 'DKK', 'PLN', 'MXN', 'BRL', 'INR'];
const RANGES = { '1M': 1, '6M': 6, '1Y': 12, '5Y': 60, All: null };

const main = $('main');
const sea = createSea($('sea'));
let state = null; // { currency, buys, positions, failed, portfolio }
let ranges = { home: 'All', stock: '1Y' };
let loadRun = 0;
const scout = createScout(() => { if (state && onScout()) render(); });
const analysis = createAnalysis(() => { if (state && onAnalysis()) render(); });

const defaultCurrency = () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  if (zone === 'Europe/London') return 'GBP';
  if (zone === 'Europe/Zurich') return 'CHF';
  return zone.startsWith('Europe/') || zone === 'Atlantic/Canary' ? 'EUR' : 'USD';
};

async function load() {
  const run = ++loadRun;
  try {
    const saved = await api('portfolio');
    const currency = saved.currency ?? defaultCurrency();
    const groups = Map.groupBy(saved.buys, (buy) => buy.symbol);
    const stale = [];

    const loaded = await Promise.all([...groups].map(async ([symbol, buys]) => {
      try {
        const from = historyStart(buys.map((b) => b.date).sort()[0]);
        const history = await getHistory(symbol, from);
        const rates = history.currency === currency ? null : await getHistory(`${history.currency}${currency}=X`, from);
        for (const source of [history, rates]) if (source?.stale) stale.push(source.fetchedAt);
        return buildPosition(symbol, buys, history, rates?.points ?? null);
      } catch (err) {
        return { symbol, buys, error: err.message };
      }
    }));
    if (run !== loadRun) return;

    const positions = loaded.filter((p) => !p.error).sort((a, b) => b.value - a.value);
    state = {
      currency, positions,
      buys: saved.buys,
      failed: loaded.filter((p) => p.error),
      portfolio: buildPortfolio(positions, isoDay(new Date())),
    };
    if (!CURRENCIES.includes(currency)) CURRENCIES.push(currency);
    $('currency').replaceChildren(...CURRENCIES.map((c) => el('option', { value: c, selected: c === currency }, c)));

    const notes = state.failed.map((p) => `${p.symbol} isn't included in these figures: ${p.error}`);
    if (stale.length) {
      notes.push(`Couldn't update prices. Showing the ones saved on ${new Date(Math.min(...stale)).toLocaleString()}.`);
    }
    $('notice').textContent = notes.join(' ');
    sea.setStocks(positions.map((p) => ({
      symbol: p.symbol,
      weight: p.value / state.portfolio.value,
      day: p.dayChange,
      gains: yearOf(p).map(([, price]) => price / p.averagePrice - 1),
    })), state.portfolio.dayPct);
    render();
  } catch (err) {
    if (run !== loadRun) return;
    $('notice').textContent = err.message;
    if (!state) main.replaceChildren();
  }
}

/* Shared pieces */
const tone = (value) => (value > 0.004 ? 'gain' : value < -0.004 ? 'loss' : '');
const arrow = (value) => (value > 0.004 ? '▲ ' : value < -0.004 ? '▼ ' : '');
const change = (amount, pct) =>
  el('span', { class: tone(amount) }, `${arrow(amount)}${signedMoney(amount, state.currency)} (${percent(pct)})`);
const stats = (rows) =>
  el('dl', { class: 'stats' }, rows.filter(Boolean).map(([label, value]) => el('div', {}, el('dt', {}, term(label)), el('dd', {}, value))));
const legend = (...items) =>
  el('ul', { class: 'legend' }, items.map(([key, text]) => el('li', {}, el('i', { class: `key ${key}` }), text)));

function rangeStart(name) {
  if (RANGES[name] == null) return '';
  const date = new Date();
  date.setMonth(date.getMonth() - RANGES[name]);
  return isoDay(date);
}

function rangePicker(page) {
  return el('div', { class: 'ranges', role: 'group', 'aria-label': 'Time range' },
    Object.keys(RANGES).map((name) => el('button', {
      type: 'button', 'aria-pressed': String(ranges[page] === name),
      onclick: () => {
        ranges[page] = name;
        render();
        main.querySelector('.ranges [aria-pressed="true"]')?.focus();
      },
    }, name)));
}

function valueTip(currency, valueName, baseName) {
  return (p) => [
    longDate(p.date),
    el('b', {}, `${valueName} ${money(p.value, currency)}`),
    ...(p.base == null ? [] : [
      `${baseName} ${money(p.base, currency)}`,
      el('div', { class: tone(p.value - p.base) },
        `${arrow(p.value - p.base)}${signedMoney(p.value - p.base, currency)} (${percent((p.value - p.base) / p.base)})`),
    ]),
  ];
}

const yearOf = (position) => {
  const year = position.history.points.filter(([date]) => date >= yearsAgo(1));
  return year.length > 1 ? year : position.history.points.slice(-2);
};
const stockPoints = (position, from) =>
  position.history.points
    .filter(([date]) => date >= from)
    .map(([date, value]) => ({ date, value, base: averagePriceOn(position, date) }));

const pageLinks = (symbol) => {
  const end = symbol ? `/${encodeURIComponent(symbol)}` : '';
  return el('p', { class: 'page-links' },
    el('a', { class: 'button', href: `#/analysis${end}` }, symbol ? `Analyse ${symbol}` : 'Analyse your companies'),
    el('a', { class: 'button', href: `#/news${end}` }, symbol ? `Scout for news about ${symbol}` : 'Scout for news'));
};

/* Pages */
function card(p) {
  const points = stockPoints(p, yearsAgo(1));
  return el('a', { class: 'card', href: `#/${encodeURIComponent(p.symbol)}` },
    el('div', { class: 'card-top' },
      el('div', {}, el('strong', {}, p.symbol), el('span', { class: 'name', title: p.name }, p.name)),
      el('div', {}, el('strong', {}, money(p.price, p.currency)), el('span', {}, 'per share'))),
    points.length > 1
      ? lineChart(points, { small: true, markers: p.lots.map((l) => l.date), label: `${p.symbol} price over the past year` })
      : el('p', { class: 'chart-note' }, 'Not enough prices for a chart yet.'),
    el('div', { class: 'card-bottom' },
      el('div', {}, el('strong', {}, money(p.value, state.currency)),
        el('span', {}, `${percent(p.value / state.portfolio.value, false)} of portfolio`)),
      el('div', {}, el('strong', { class: tone(p.gain) }, `${arrow(p.gain)}${percent(p.gainPct)}`),
        el('span', { class: tone(p.gain) }, signedMoney(p.gain, state.currency)))));
}

function home() {
  const { portfolio, positions, currency } = state;
  if (!state.buys.length) {
    return [el('section', { class: 'empty' }, el('div', { class: 'empty-text' },
      el('h1', {}, 'Open water, no land yet'),
      el('p', {}, 'Add your first buy and it rises here as an island. The sea is the price you paid, so whatever stands above it is your gain.'),
      el('button', { type: 'button', class: 'primary', onclick: () => openBuyForm() }, 'Add a buy')))];
  }

  const range = ranges.home;
  const from = rangeStart(range);
  const points = portfolio.series.filter((p) => p.date >= from);
  const recent = range === 'All' ? null : gainSince(portfolio.series, from);

  return [
    positions.length > 0 && el('section', { class: 'hero' },
      el('div', { class: 'hero-text' },
        el('h1', {}, term('Net worth')),
        el('p', { class: 'figure' }, money(portfolio.value, currency)),
        stats([
          ['All-time gain', change(portfolio.gain, portfolio.gainPct)],
          recent && [`Past ${range}`, change(recent.amount, recent.pct)],
          ['Last market day', change(portfolio.dayChange, portfolio.dayPct)],
          ['Invested', money(portfolio.cost, currency)],
        ]),
        pageLinks()),
      el('div', { class: 'view' }, positions.map((p) =>
        el('a', { class: 'buoy', 'data-symbol': p.symbol, href: `#/${encodeURIComponent(p.symbol)}` },
          el('b', {}, p.symbol), ' ', el('span', { class: tone(p.gain) }, percent(p.gainPct))))),
      portfolio.series.length > 1 && el('div', { class: 'chart-head' },
        legend(['', 'Net worth'], ['base', 'Waterline: what you invested'], ['up', 'Gain'], ['down', 'Loss']),
        rangePicker('home')),
      points.length > 1
        ? lineChart(points, {
          label: `Net worth compared with money invested, ${longDate(points[0].date)} to ${longDate(points.at(-1).date)}`,
          axis: (v, step) => axisMoney(v, currency, step), dateLabel: axisDate,
          tip: valueTip(currency, 'Net worth', 'Invested'),
        })
        : el('p', { class: 'chart-note' }, 'Your chart starts tomorrow, once there are two days to compare.')),
    el('section', { class: 'section' },
      el('h2', {}, 'Your stocks'),
      el('p', {}, 'The past year of each one. The waterline is your average price: land above it is gain, coral below it is loss. Each has its own school of fish, which swims to the right if the stock rose on the last market day.'),
      el('div', { class: 'cards' }, positions.map(card),
        state.failed.map((p) => el('a', { class: 'card', href: `#/${encodeURIComponent(p.symbol)}` },
          el('div', { class: 'card-top' }, el('div', {}, el('strong', {}, p.symbol), el('span', {}, 'Price unavailable'))))))),
  ].filter(Boolean);
}

async function removeBuy(buy) {
  const dialog = $('delete-dialog');
  $('delete-text').textContent = `${quantity(buy.shares)} ${buy.symbol} bought on ${longDate(buy.date)}. This can't be undone.`;
  dialog.returnValue = 'no';
  dialog.showModal();
  await new Promise((done) => dialog.addEventListener('close', done, { once: true }));
  if (dialog.returnValue !== 'yes') return;
  try {
    await api(`buys/${buy.id}`, 'DELETE');
    await load();
  } catch (err) {
    $('notice').textContent = err.message;
  }
}

function buysTable(symbol, lots, position) {
  const local = (value) => (position ? money(value, position.currency) : quantity(value));
  return el('div', { class: 'table-wrap' }, el('table', {},
    el('thead', {}, el('tr', {},
      ['Date', 'Shares', 'Price paid', 'Fees', 'Total paid', position && 'Worth now', position && 'Gain']
        .filter(Boolean).map((t) => el('th', { scope: 'col' }, t)),
      el('th', { scope: 'col' }, el('span', { class: 'sr' }, 'Actions')))),
    el('tbody', {}, [...lots].reverse().map((lot) => el('tr', {},
      el('td', {}, longDate(lot.date)),
      el('td', {}, quantity(lot.shares),
        position && Math.abs(lot.sharesNow - lot.shares) > 1e-9 && el('small', {}, `${quantity(lot.sharesNow)} after split`)),
      el('td', {}, local(lot.price)),
      el('td', {}, local(lot.fees)),
      el('td', {}, local(lot.shares * lot.price + lot.fees),
        position && position.currency !== state.currency && el('small', {}, money(lot.cost, state.currency))),
      position && el('td', {}, money(lot.value, state.currency)),
      position && el('td', {}, change(lot.gain, lot.gain / lot.cost)),
      el('td', {},
        el('button', { type: 'button', class: 'link', 'aria-label': `Edit buy from ${longDate(lot.date)}`, onclick: () => openBuyForm({ buy: lot }) }, 'Edit'),
        el('button', { type: 'button', class: 'link', 'aria-label': `Delete buy from ${longDate(lot.date)}`, onclick: () => removeBuy(lot) }, 'Delete')))))));
}

function stockPage(symbol) {
  const back = el('a', { class: 'back', href: '#/' }, '← All stocks');
  const failed = state.failed.find((p) => p.symbol === symbol);
  const p = state.positions.find((q) => q.symbol === symbol);
  const buysSection = (lots) => el('section', { class: 'section' },
    el('div', { class: 'section-head' }, el('h2', {}, 'Your buys'),
      el('button', { type: 'button', class: 'quiet', onclick: () => openBuyForm({ stock: { symbol, name: lots[0].name } }) }, `Buy more ${symbol}`)),
    buysTable(symbol, lots, p));

  if (failed) {
    return [el('div', { class: 'hero-text' }, back, el('p', { class: 'figure' }, symbol), el('p', {}, failed.error)), buysSection(failed.buys)];
  }

  const { currency } = state;
  const points = stockPoints(p, rangeStart(ranges.stock));
  const priceChange = points.length > 1 ? points.at(-1).value / points[0].value - 1 : 0;
  return [
    el('section', { class: 'hero' },
      el('div', { class: 'hero-text' },
        back,
        el('h1', {}, `${p.name} (${p.symbol})${p.history.exchange ? `, ${p.history.exchange}` : ''}`),
        el('p', { class: 'figure' }, money(p.value, currency)),
        stats([
          ['All-time gain', change(p.gain, p.gainPct)],
          ['Last market day', change(p.dayChange, p.dayPct)],
          ['Invested', money(p.cost, currency)],
          ['Shares', quantity(p.shares)],
          ['Average price paid', money(p.averagePrice, p.currency)],
          [`Price on ${longDate(p.priceDate)}`, money(p.price, p.currency)],
          ['Share of portfolio', percent(p.value / state.portfolio.value, false)],
        ]),
        pageLinks(p.symbol)),
      el('div', { class: 'view' }),
      el('div', { class: 'chart-head' },
        legend(['', `Share price in ${p.currency}`], ['base', 'Waterline: your average price'], ['buy', 'You bought']),
        el('span', { class: 'hint' }, `Share price ${percent(priceChange)} in this range`),
        rangePicker('stock')),
      points.length > 1
        ? lineChart(points, {
          label: `${p.symbol} share price, ${longDate(points[0].date)} to ${longDate(points.at(-1).date)}`,
          markers: p.lots.map((l) => l.date),
          axis: (v, step) => axisMoney(v, p.currency, step), dateLabel: axisDate,
          tip: valueTip(p.currency, 'Price', 'Your average'),
        })
        : el('p', { class: 'chart-note' }, 'Not enough prices for a chart yet.')),
    buysSection(p.lots),
  ];
}

const onScout = () => /^#\/news(\/|$)/.test(location.hash);
const onAnalysis = () => /^#\/analysis(\/|$)/.test(location.hash);

function currentSymbol() {
  try {
    return decodeURIComponent(location.hash.replace(/^#\/?((news|analysis)(\/|$))?/, ''));
  } catch {
    return '';
  }
}

function render() {
  if (!state) return;
  hideTerm();
  const symbol = currentSymbol();
  const known = state.buys.some((b) => b.symbol === symbol);
  const news = onScout() && state.buys.length > 0;
  const study = onAnalysis() && state.positions.length > 0;
  const pressed = (news || study) && main.contains(document.activeElement) && document.activeElement.textContent;
  main.replaceChildren(...(news ? scout.page(state.buys, known ? symbol : '') : study ? analysis.page(state.positions, symbol) : known ? stockPage(symbol) : home()));
  // Drawing the page again replaces its buttons, so the keyboard goes back to the one just used.
  if (pressed) [...main.querySelectorAll('button')].find((b) => b.textContent === pressed)?.focus({ preventScroll: true });
  sea.setView({
    place: main.querySelector('.view'),
    hero: main.querySelector('.hero, .empty'),
    words: main.querySelector('.hero-text, .empty-text'),
    labels: [...main.querySelectorAll('.buoy')],
    focus: known && !news ? symbol : null,
  });
  document.title = news ? 'News · Stock tracker' : study ? `${known ? `${symbol} analysis` : 'Analysis'} · Stock tracker` : known ? `${symbol} · Stock tracker` : 'Stock tracker';
}

/* Start */
const nameMotion = () => { $('motion').textContent = isStill() ? 'Turn motion on' : 'Turn motion off'; };
$('motion').addEventListener('click', () => { setMotion(isStill()); nameMotion(); });
nameMotion();
window.addEventListener('hashchange', (event) => {
  render();
  // Choosing another company in the news or the analysis keeps your place; any other change starts at the top.
  if (!(onScout() && event.oldURL.includes('#/news')) && !(onAnalysis() && event.oldURL.includes('#/analysis/') && currentSymbol())) window.scrollTo(0, 0);
});
$('add').addEventListener('click', () => {
  const symbol = currentSymbol();
  const buy = state?.buys.find((b) => b.symbol === symbol);
  openBuyForm(buy ? { stock: { symbol, name: buy.name } } : {});
});
$('currency').addEventListener('change', async (event) => {
  try {
    await api('settings', 'PUT', { currency: event.target.value });
    await load();
  } catch (err) {
    $('notice').textContent = err.message;
  }
});
setupBuyForm(load);
setInterval(() => { if (!document.hidden && !onScout() && !onAnalysis()) load(); }, 5 * 60 * 1000);
load();
