// The add/edit dialog: stock search, price suggestion for the chosen day, saving.
import { el, $ } from './dom.js';
import { api, getHistory, historyStart } from './api.js';
import { isoDay, marketPriceOn } from './calc.js';
import { money, longDate } from './format.js';

const dialog = $('buy-dialog');
const symbolInput = $('f-symbol');
const results = $('f-results');
const fields = { date: $('f-date'), shares: $('f-shares'), price: $('f-price'), fees: $('f-fees') };

let onSaved = () => {};
let editing = null;
let chosen = null; // { symbol, name, currency? }
let priceTyped = false;
let options = [];
let active = -1;
let searchTimer;
let searchRun = 0;
let priceRun = 0;

export function setupBuyForm(saved) {
  onSaved = saved;
}

export function openBuyForm({ buy = null, stock = null } = {}) {
  editing = buy;
  chosen = buy ? { symbol: buy.symbol, name: buy.name } : stock;
  priceTyped = Boolean(buy);
  $('buy-title').textContent = buy ? 'Edit buy' : 'Add a buy';
  $('f-save').textContent = buy ? 'Save changes' : 'Save buy';
  symbolInput.value = chosen?.symbol ?? '';
  fields.date.max = isoDay(new Date());
  fields.date.value = buy?.date ?? isoDay(new Date());
  fields.shares.value = buy?.shares ?? '';
  fields.price.value = buy?.price ?? '';
  fields.fees.value = buy?.fees || '';
  $('f-error').textContent = '';
  closeResults();
  showChosen();
  suggestPrice();
  dialog.showModal();
  (chosen ? fields.shares : symbolInput).focus();
}

function showChosen() {
  $('f-chosen').textContent = chosen ? chosen.name : '';
  for (const unit of document.querySelectorAll('.unit')) unit.textContent = chosen?.currency ? `in ${chosen.currency}` : '';
  updateTotal();
}

function updateTotal() {
  const total = fields.shares.valueAsNumber * fields.price.valueAsNumber + (fields.fees.valueAsNumber || 0);
  $('f-total').textContent = !Number.isFinite(total) ? '–'
    : chosen?.currency ? money(total, chosen.currency) : total.toFixed(2);
}

async function suggestPrice() {
  const run = ++priceRun;
  const hint = $('f-price-hint');
  hint.textContent = '';
  const date = fields.date.value;
  if (!chosen || !date) return;
  const stock = chosen;
  try {
    const history = await getHistory(stock.symbol, historyStart(date));
    if (run !== priceRun) return;
    stock.currency = history.currency;
    const price = marketPriceOn(history, date);
    if (price != null) {
      if (!priceTyped) fields.price.value = Number(price.toPrecision(6));
      hint.textContent = `Market price on ${longDate(date)}: ${money(price, history.currency)}. Enter what you actually paid.`;
    } else {
      hint.textContent = 'No market price is available for that day.';
    }
    showChosen();
  } catch (err) {
    if (run === priceRun) hint.textContent = err.message;
  }
}

/* Search */
function closeResults() {
  searchRun++;
  clearTimeout(searchTimer);
  results.hidden = true;
  options = [];
  active = -1;
  symbolInput.setAttribute('aria-expanded', 'false');
  symbolInput.removeAttribute('aria-activedescendant');
}

function highlight(index) {
  active = index;
  [...results.children].forEach((li, i) => li.setAttribute('aria-selected', i === index));
  symbolInput.setAttribute('aria-activedescendant', `f-option-${index}`);
  results.children[index]?.scrollIntoView({ block: 'nearest' });
}

function choose(option) {
  chosen = { symbol: option.symbol, name: option.name };
  symbolInput.value = option.symbol;
  if (!editing) priceTyped = false;
  if (!priceTyped) fields.price.value = '';
  closeResults();
  showChosen();
  suggestPrice();
  fields.shares.focus();
}

function showMessage(text) {
  results.replaceChildren(el('li', { class: 'hint' }, text));
  results.hidden = false;
}

symbolInput.addEventListener('input', () => {
  closeResults();
  priceRun++;
  chosen = null;
  $('f-price-hint').textContent = '';
  showChosen();
  const query = symbolInput.value.trim();
  if (!query) return;
  const run = searchRun;
  searchTimer = setTimeout(async () => {
    try {
      const found = await api(`search?q=${encodeURIComponent(query)}`);
      if (run !== searchRun) return;
      if (!found.length) return showMessage(`Nothing found for “${query}”.`);
      options = found;
      results.replaceChildren(...found.map((o, i) =>
        el('li', { role: 'option', id: `f-option-${i}`, onpointerdown: (e) => { e.preventDefault(); choose(o); } },
          el('strong', {}, o.symbol), ` ${o.name}`, el('small', {}, [o.exchange, o.type].filter(Boolean).join(', ')))));
      results.hidden = false;
      symbolInput.setAttribute('aria-expanded', 'true');
      highlight(0);
    } catch (err) {
      if (run === searchRun) showMessage(err.message);
    }
  }, 220);
});

symbolInput.addEventListener('keydown', (event) => {
  if (results.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeResults();
  } else if (options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    highlight((active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
  } else if (options.length && event.key === 'Enter') {
    event.preventDefault();
    choose(options[active]);
  }
});
symbolInput.addEventListener('blur', closeResults);

fields.price.addEventListener('input', () => { priceTyped = fields.price.value !== ''; });
fields.date.addEventListener('change', suggestPrice);
for (const field of Object.values(fields)) field.addEventListener('input', updateTotal);
$('f-cancel').addEventListener('click', () => dialog.close());

$('buy-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('f-error');
  const fail = (text, field) => { error.textContent = text; field.focus(); };
  error.textContent = '';
  if (!chosen) return fail('Choose a stock from the search results.', symbolInput);
  if (!fields.date.value) return fail('Enter the date you bought it.', fields.date);
  if (!(fields.shares.valueAsNumber > 0)) return fail('Enter how many shares you bought.', fields.shares);
  if (!(fields.price.valueAsNumber > 0)) return fail('Enter the price you paid per share.', fields.price);
  if (fields.fees.validity.badInput || fields.fees.valueAsNumber < 0) return fail('Fees must be zero or more.', fields.fees);

  $('f-save').disabled = true;
  try {
    await api(editing ? `buys/${editing.id}` : 'buys', editing ? 'PUT' : 'POST', {
      symbol: chosen.symbol,
      name: chosen.name,
      date: fields.date.value,
      shares: fields.shares.valueAsNumber,
      price: fields.price.valueAsNumber,
      fees: fields.fees.valueAsNumber || 0,
    });
    dialog.close();
    onSaved();
  } catch (err) {
    error.textContent = err.message;
  } finally {
    $('f-save').disabled = false;
  }
});
