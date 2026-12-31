import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, companyStories, industryStories, mergeRepeats, outletOf, parseFeed, pressName } from '../lib/news.js';

const now = Date.UTC(2026, 5, 20);
const item = (title, source = 'Daily', daysAgo = 1) => ({ title, source, link: 'https://news.google.com/x', time: now - daysAgo * 864e5 });

test('only recent headlines from trusted outlets get through', () => {
  const entry = (title, source, { link = 'https://news.google.com/rss/1', date = 'Fri, 19 Jun 2026 08:00:00 GMT' } = {}) =>
    `<item><title>${title} - X &amp; Y</title><link>${link}</link><pubDate>${date}</pubDate><source url="${source}">X &amp; Y</source></item>`;
  const items = parseFeed(`<rss><channel><title>x</title>${[
    entry('Acme &amp; Co buys &quot;Rival&quot; &#8211; report', 'https://www.reuters.com'),
    entry('Bad link', 'https://www.reuters.com', { link: 'javascript:alert(1)' }),
    entry('Too old', 'https://www.reuters.com', { date: 'Fri, 01 May 2026 08:00:00 GMT' }),
    entry('Unknown outlet', 'https://acme-rumours.example'),
  ].join('')}</channel></rss>`, now);
  assert.deepEqual(items, [{ title: 'Acme & Co buys "Rival" – report', source: 'Reuters', link: 'https://news.google.com/rss/1', time: Date.UTC(2026, 5, 19, 8) }]);
});

test('copycat addresses and side sites are not trusted outlets', () => {
  assert.equal(outletOf('https://www.expansion.com'), 'Expansión');
  assert.equal(outletOf('https://cincodias.elpais.com'), 'Cinco Días');
  for (const bad of ['https://expansion.com.fake.example', 'https://myreuters.com', 'https://empresite.eleconomista.es', 'https://constructor', 'reuters.com', '']) {
    assert.equal(outletOf(bad), null, bad);
  }
});

test('headlines are sorted by kind, in Spanish and English', () => {
  const cases = {
    'Acme estudia una fusión con Rival': 'deals',
    'Acme to acquire Rival for $2 billion': 'deals',
    'Bruselas sube los aranceles al acero': 'trade',
    'Acme warns on tariffs': 'trade',
    'Acme nombra a Ana Ruiz consejera delegada': 'people',
    'Acme CFO steps down': 'people',
    'El presidente de Acme habla de la IA': 'other',
    'Acme recurre la multa ante el tribunal': 'law',
    'Acme gana 300 millones hasta junio': 'results',
    'Acme pagará un dividendo de 0,31 euros': 'dividends',
    'Acciones de Acme hoy: ganan un 0,4%': null,
    'Acme: análisis técnico': null,
  };
  for (const [title, topic] of Object.entries(cases)) assert.equal(classify(title), topic, title);
});

test('one story told by several outlets appears once', () => {
  const stories = mergeRepeats([
    item('Acme pagará un dividendo de 0,31 euros el 22 de enero', 'One'),
    item('Acme anuncia dividendo de 0,31 euros para el 22 de enero', 'Two'),
    item('Acme abre una fábrica en Lugo', 'Three'),
  ], 'Acme');
  assert.deepEqual(stories.map((s) => [s.source, s.more.map((m) => m.source)]), [['One', ['Two']], ['Three', []]]);
});

test('important news comes first, and other companies stay out', () => {
  const stories = companyStories([
    item('Analistas ven potencial en Acme'), item('Acmeteca abre un museo'), item('Rival nombra presidente'), item('Acme prepara su fusión con Rival'),
  ], 'Acme', now);
  assert.deepEqual(stories.map((s) => s.topic), ['deals', 'analysts']);
  assert.equal(industryStories([item('Aranceles al acero'), item('Aranceles al vino')], /\bacero\b/, now).length, 1);
});

test('company names are shortened to what the press uses', () => {
  const cases = [['BBVA.MC', 'Banco Bilbao Vizcaya Argentaria, S.A.', 'BBVA'], ['AAPL', 'Apple Inc.', 'Apple'], ['BAC', 'Bank of America Corporation', 'Bank of America'],
    ['KO', 'The Coca-Cola Company', 'Coca-Cola'], ['JNJ', 'Johnson & Johnson', 'Johnson & Johnson'], ['TEF.MC', 'Telefónica, S.A.', 'Telefónica']];
  for (const [symbol, name, short] of cases) assert.equal(pressName(symbol, name), short);
});
