// What each financial term means. term() writes a word that explains itself on hover, focus or tap.
import { el } from './dom.js';

// Term as written on the page: [what it is, how it is worked out or read, its name in Spanish reports]
export const GLOSSARY = {
  // Your buys
  'Net worth': ['What all your shares are worth at the latest prices.', 'Shares × latest price, added up for all your stocks.', 'Patrimonio'],
  'All-time gain': ['What you have gained or lost since your first buy.', 'Worth now − everything you paid, fees included. Dividends aren’t counted.', 'Plusvalía o minusvalía'],
  'Last market day': ['How much it moved on the latest day the market was open.', 'Latest price against the close of the day before.', 'Variación diaria'],
  'Invested': ['The money you have put in.', 'Everything you paid for your shares, fees included.', 'Capital invertido'],
  'Average price paid': ['What each of your shares cost you on average.', 'Everything you paid, fees included ÷ your shares.', 'Precio medio de compra'],
  'Share of portfolio': ['How much of your money is in this stock.', 'The higher it is, the more this one company moves your total.', 'Peso en cartera'],

  // Indexes
  'IBEX 35': ['The main index of the Spanish stock market.', 'It follows 35 of the most traded companies in Madrid. The bigger the company, the more it counts.'],
  'IBEX Medium Cap': ['An index of medium-sized Spanish companies.', 'It follows the companies that come after those in the IBEX 35.'],
  'IBEX Small Cap': ['An index of smaller Spanish companies.', 'Small companies tend to be traded less, and their prices can jump more.'],

  // Price
  'Market value': ['What the whole company costs on the stock market.', 'Share price × number of shares.', 'Capitalización bursátil'],
  'P/E ratio (PER)': ['How much you pay for each euro, or other unit, of yearly profit.', 'Market value ÷ net profit of a year. A high one can mean that people expect growth, or that profit has just dropped.', 'PER'],
  'Earnings per share': ['The part of the profit that belongs to one share.', 'Net profit ÷ number of shares.', 'Beneficio por acción (BPA)'],
  'Book value per share': ['What one share is worth according to the accounts, not the market.', 'Shareholders’ equity ÷ number of shares.', 'Valor contable por acción'],
  'Price to book': ['The market price against the value in the accounts.', 'Share price ÷ book value per share. At 1× you pay exactly the book value.', 'Precio/valor contable'],
  'EV/EBITDA': ['What the whole business costs, debt included, against what it earns in a year.', '(Market value + net debt + other partners’ part) ÷ EBITDA. It helps to compare companies with different debt.', 'VE/EBITDA'],

  // Dividends
  'Dividend yield': ['What the dividends give you each year against the price of the share.', 'Dividends of the past 12 months ÷ share price. It also rises when the price falls, so a very high one can be a warning.', 'Rentabilidad por dividendo'],
  'Yield on what you paid': ['The yearly dividends against the price you bought at.', 'Dividends of the past 12 months ÷ your average price.', 'Rentabilidad sobre coste'],
  'Dividend per share': ['The cash the company pays for each share.', 'All the payments of the period added up, before tax.', 'Dividendo por acción (DPA)'],
  'For your shares': ['The dividends of a year like the last one for the shares you have.', 'Dividend per share × your shares, before tax. The company can raise, cut or cancel it.', 'Dividendos anuales'],
  'Payout': ['The part of the profit paid as dividends.', 'Yearly dividends ÷ net profit. Above 100% it pays more than it earns, which can’t last for ever.', 'Payout'],

  // Profitability
  'Return on equity (ROE)': ['How well the company uses its shareholders’ money.', 'Yearly net profit ÷ shareholders’ equity. A lot of debt can push it up.', 'Rentabilidad financiera (ROE)'],
  'Net margin': ['What is left as profit from each 100 of sales.', 'Net profit ÷ revenue.', 'Margen neto'],
  'Operating margin': ['What the business itself leaves from each 100 of sales.', 'Operating profit ÷ revenue, before interest and tax.', 'Margen operativo'],

  // Debt
  'Net debt': ['What it would still owe lenders after using its cash.', 'Total debt − cash. Below zero, it has more cash than debt.', 'Deuda neta'],
  'Net debt to EBITDA': ['How heavy the debt is for what the company earns.', 'Net debt ÷ EBITDA. Steady businesses, like energy networks, can usually carry more than those with ups and downs, like steel.', 'Deuda neta/EBITDA'],
  'Debt to equity': ['Lenders’ money against shareholders’ money.', 'Total debt ÷ shareholders’ equity. At 100% both have put in the same.', 'Ratio de endeudamiento'],
  'Interest cover': ['How easily it pays the interest on its debt.', 'Profit before interest and tax ÷ interest. Below 1× it doesn’t earn enough to pay it.', 'Cobertura de intereses'],
  'Equity to assets': ['How much of the company is paid for with its shareholders’ money.', 'Shareholders’ equity ÷ total assets. Banks have a low one because they work with deposits.', 'Fondos propios sobre activos'],

  // Income statement
  'Interest earned, minus interest paid': ['The main income of a bank.', 'What it charges for loans − what it pays for deposits and debt.', 'Margen de intereses'],
  'Fees and other income': ['What a bank earns apart from interest.', 'Cards, accounts, funds, insurance and trading.', 'Comisiones y otros ingresos'],
  'Revenue': ['All the money from its business, before taking off any cost.', 'For a bank: interest, fees and other income together.', 'Ingresos o cifra de negocios'],
  'Cost of what it sold': ['What it cost to make or buy what it sold.', 'Mostly materials, energy and production.', 'Coste de ventas'],
  'Gross profit': ['What is left after the cost of the goods.', 'Revenue − cost of what it sold.', 'Margen bruto'],
  'Running costs': ['The cost of keeping the company working.', 'Staff, offices, transport and the yearly wear of its equipment.', 'Gastos de explotación'],
  'Operating profit': ['What the business itself earns.', 'Gross profit − running costs, before interest and tax.', 'Resultado de explotación'],
  'EBITDA, without one-offs': ['Profit before interest, tax and the wear of its equipment.', 'Unusual gains and losses are left out. It isn’t cash: the equipment still has to be replaced one day.', 'EBITDA ajustado'],
  'Interest paid': ['What its debt costs in a year.', 'It grows with more debt or higher interest rates.', 'Gastos financieros'],
  'Profit before tax': ['What it earned before paying tax.', 'Operating profit − interest, plus or minus anything else.', 'Resultado antes de impuestos'],
  'Tax': ['Tax on its profit.', 'It can be due even in a year of losses, for example when only some countries make money.', 'Impuesto sobre beneficios'],
  'Net profit': ['What is left for shareholders at the end.', 'Revenue − all costs, interest and tax. Below zero, it lost money.', 'Beneficio neto'],

  // Balance sheet
  'Cash': ['Money it can use right away.', 'Cash in the bank and very safe investments that end within about three months.', 'Efectivo y equivalentes'],
  'Owed by customers': ['Sales it hasn’t been paid for yet.', 'If it grows much faster than sales, customers are paying later.', 'Deudores comerciales'],
  'Stock in warehouses': ['Materials and products waiting to be used or sold.', 'If prices fall, they can lose value.', 'Existencias'],
  'Current assets': ['What should turn into cash within a year.', 'Cash, unpaid sales, stock in warehouses and similar.', 'Activo corriente'],
  'Property and equipment': ['Land, buildings, factories and machines.', 'Counted at what they cost, minus their wear.', 'Inmovilizado material'],
  'Goodwill and intangibles': ['Things of value you can’t touch.', 'Brands, licences, software, and what it paid above book value when buying other companies.', 'Fondo de comercio e intangibles'],
  'Total assets': ['Everything the company owns or is owed.', 'Always equal to its liabilities + equity.', 'Total activo'],
  'Customer deposits': ['Money that customers keep in the bank.', 'The bank owes it to them, and lends part of it to others.', 'Depósitos de la clientela'],
  'Current liabilities': ['Everything it has to pay within a year.', 'Compare it with current assets: if those are lower, money could be tight.', 'Pasivo corriente'],
  'Debt due within a year': ['The part of its debt it must soon pay back or renew.', 'Loans and bonds that end in the next 12 months.', 'Deuda a corto plazo'],
  'Long-term debt': ['Debt it has more than a year to pay back.', 'Loans, bonds and long rental contracts.', 'Deuda a largo plazo'],
  'Total debt': ['Everything it borrowed and has to pay back with interest.', 'Short-term + long-term debt.', 'Deuda bruta'],
  'Net debt (debt minus cash)': ['What it would still owe lenders after using its cash.', 'Total debt − cash. Below zero, it has more cash than debt.', 'Deuda neta'],
  'Total liabilities': ['Everything it owes to anyone.', 'Debt, unpaid bills, taxes, pensions and, in a bank, deposits.', 'Total pasivo'],
  'Belongs to other partners': ['The part of its subsidiaries owned by someone else.', 'It appears when the company controls a business but doesn’t own all of it.', 'Intereses minoritarios'],
  'Book value (shareholders’ equity)': ['What would be left for shareholders, by the accounts, after paying everything.', 'Total assets − total liabilities − other partners’ part.', 'Patrimonio neto atribuido'],

  // Cash flow
  'Cash from the business': ['The cash its normal activity really brought in.', 'It differs from profit because sales and bills aren’t always paid in the same year.', 'Flujo de caja operativo'],
  'Investments': ['What it spent on factories, machines and software.', 'It is negative because the money goes out.', 'Inversiones (capex)'],
  'Free cash flow': ['The cash left to pay debt, dividends or growth.', 'Cash from the business − investments. Below zero, it spent more than came in.', 'Flujo de caja libre'],
  'Dividends paid': ['The cash paid to its shareholders in the year.', 'It is negative because the money goes out.', 'Dividendos pagados'],
  'Own shares bought back': ['Money spent on buying its own shares.', 'If it cancels them, each share left owns a bigger part of the company.', 'Recompra de acciones'],
};
GLOSSARY['Return on equity'] = GLOSSARY['Return on equity (ROE)'];

const tip = el('div', { id: 'term-tip', class: 'term-tip', role: 'tooltip', popover: 'manual' });
document.body.append(tip);
let anchor = null;
let timer = 0;

export function hideTerm() {
  clearTimeout(timer);
  anchor?.removeAttribute('aria-describedby');
  anchor = null;
  if (tip.matches(':popover-open')) tip.hidePopover();
}

function show(target) {
  clearTimeout(timer);
  if (target === anchor) return;
  hideTerm();
  const [what, how, spanish] = GLOSSARY[target.dataset.term];
  tip.replaceChildren(...[
    el('b', {}, target.dataset.term), el('p', {}, what), el('p', {}, how),
    spanish && el('small', {}, 'In Spanish: ', el('span', { lang: 'es' }, spanish)),
  ].filter(Boolean));
  anchor = target;
  target.setAttribute('aria-describedby', tip.id);
  tip.showPopover();
  place();
}

function place() {
  // Under the word, or above it when there is no room; never outside the window.
  const word = anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = tip;
  const page = document.documentElement;
  const below = word.bottom + 8;
  tip.style.left = `${Math.max(12, Math.min(word.left, page.clientWidth - width - 12))}px`;
  tip.style.top = `${below + height > page.clientHeight - 8 ? Math.max(8, word.top - height - 8) : below}px`;
}

const wordAt = (event) => event.target.closest?.('.term');
// A short wait leaves time to move the pointer onto the explanation.
const leave = () => {
  clearTimeout(timer);
  timer = setTimeout(hideTerm, 160);
};
document.addEventListener('pointerover', (event) => {
  if (event.pointerType !== 'mouse') return;
  if (wordAt(event)) show(wordAt(event));
  else if (tip.contains(event.target)) clearTimeout(timer);
  else if (anchor && anchor !== document.activeElement) leave();
});
document.documentElement.addEventListener('pointerleave', leave);
document.addEventListener('focusin', (event) => (wordAt(event) ? show(wordAt(event)) : hideTerm()));
document.addEventListener('focusout', leave);
document.addEventListener('click', (event) => {
  if (wordAt(event)) show(wordAt(event));
  else if (!tip.contains(event.target)) hideTerm();
});
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hideTerm(); });
// Moving to a word with the keyboard can scroll the page, so its explanation goes along with it.
const follow = () => {
  if (anchor && anchor === document.activeElement) place();
  else hideTerm();
};
document.addEventListener('scroll', follow, { capture: true, passive: true });

/** The word with its explanation, or just the word when there is none. */
export const term = (label) =>
  (Object.hasOwn(GLOSSARY, label) ? el('button', { type: 'button', class: 'term', 'data-term': label }, label) : label);
