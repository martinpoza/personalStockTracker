// The news page: what the scout found about your companies.
import { el } from './dom.js';
import { getNews } from './api.js';

const TOPICS = {
  deals: 'Mergers and deals',
  trade: 'Tariffs and trade',
  people: 'Appointments',
  law: 'Law and taxes',
  results: 'Results',
  dividends: 'Dividends',
  plans: 'Plans',
  analysts: 'Analysts',
  other: 'Other',
};
const FRESH_MS = 10 * 60 * 1000;
const FIRST = 6; // stories shown for each company before "Show more"

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function ago(time) {
  const hours = (time - Date.now()) / 36e5;
  if (hours > -1) return 'just now';
  return hours > -24 ? relative.format(Math.round(hours), 'hour') : relative.format(Math.round(hours / 24), 'day');
}

/** changed: called when the page has to be drawn again. */
export function createScout(changed) {
  let report = null;
  let problem = '';
  let busy = false;
  let topic = '';
  let scoutedFor = '';
  let triedAt = 0;
  const open = new Set(); // companies showing all their stories
  // Stories published after your last visit are marked as new.
  let lastVisit = 0;
  try {
    lastVisit = Number(localStorage.getItem('scouted')) || 0;
  } catch { /* Private windows may block storage. Nothing is marked then. */ }

  async function look(owned) {
    busy = true;
    scoutedFor = owned;
    triedAt = Date.now();
    problem = '';
    try {
      const next = await getNews();
      if (report) lastVisit = report.at;
      report = next;
      try {
        localStorage.setItem('scouted', String(report.at));
      } catch { /* See above. */ }
    } catch (err) {
      problem = err.message;
    }
    busy = false;
    changed();
  }

  const outside = (link, lang, ...content) => el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', lang }, ...content);

  const story = (s) => el('li', { class: 'story' },
    el('p', { class: 'story-kind' }, el('span', {}, TOPICS[s.topic]),
      lastVisit > 0 && s.time > lastVisit && el('b', { class: 'fresh' }, 'New')),
    el('h3', {}, outside(s.link, s.lang, s.title)),
    el('p', { class: 'story-from' }, `${s.source}, ${ago(s.time)}`),
    s.more.length > 0 && el('details', {},
      el('summary', {}, `Also in ${s.more.length} other ${s.more.length === 1 ? 'outlet' : 'outlets'}`),
      el('ul', {}, s.more.map((m) => el('li', {}, outside(m.link, s.lang, m.title), ` ${m.source}`)))));

  const matches = (s) => (topic ? s.topic === topic : s.topic !== 'other');

  function companySection(c) {
    const own = c.stories.filter(matches);
    const around = (c.industry?.stories ?? []).filter(matches);
    if (topic && !own.length && !around.length) return null;
    const shown = open.has(c.symbol) ? own : own.slice(0, FIRST);
    return el('section', { class: 'section report' },
      el('h2', {}, el('a', { href: `#/${encodeURIComponent(c.symbol)}` }, c.name)),
      c.failed ? el('p', {}, `Couldn't reach the news about ${c.name}. Check your internet connection, then scout again.`)
        : own.length ? el('ul', { class: 'stories' }, shown.map(story))
          : !topic && el('p', {}, 'No recent news about it in the trusted outlets.'),
      own.length > shown.length && el('button', {
        type: 'button', class: 'quiet',
        onclick: () => {
          open.add(c.symbol);
          changed();
        },
      }, `Show ${own.length - shown.length} more about ${c.name}`),
      around.length > 0 && el('div', { class: 'around' },
        el('h3', {}, `Around it: ${c.industry.label.toLowerCase()}`),
        el('ul', { class: 'stories' }, around.map(story))));
  }

  return {
    page(buys, symbol) {
      const owned = [...new Set(buys.map((b) => b.symbol))].sort().join();
      if (!busy && (scoutedFor !== owned || Date.now() - triedAt > FRESH_MS)) look(owned);

      const companies = (report?.companies ?? []).filter((c) => !symbol || c.symbol === symbol);
      const all = companies.flatMap((c) => [...c.stories, ...(c.industry?.stories ?? [])]);
      if (topic && report && !all.some((s) => s.topic === topic)) topic = '';
      const count = all.filter((s) => s.topic !== 'other').length;
      const choice = (text, pressed, onclick) => el('button', { type: 'button', 'aria-pressed': String(pressed), onclick }, text);

      return [
        el('section', { class: 'hero lookout' },
          el('div', { class: 'hero-text' },
            el('a', { class: 'back', href: '#/' }, '← All stocks'),
            el('h1', {}, 'News from the past 30 days'),
            el('p', { class: 'figure' }, busy ? 'Scouting…' : problem ? 'No signal' : `${count} ${count === 1 ? 'story' : 'stories'}`),
            el('p', { role: 'status' }, busy ? 'Looking for news about your companies and their industries.'
              : problem || `Last scouted at ${new Date(report.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`),
            el('button', { type: 'button', class: 'primary', disabled: busy, onclick: () => { look(owned); changed(); } }, 'Scout again')),
          el('div', { class: 'view' }),
          report && el('div', { class: 'filters' },
            report.companies.length > 1 && el('div', { class: 'ranges', role: 'group', 'aria-label': 'Company' },
              choice('All', !symbol, () => { location.hash = '#/news'; }),
              report.companies.map((c) => choice(c.name, c.symbol === symbol, () => { location.hash = `#/news/${encodeURIComponent(c.symbol)}`; }))),
            el('div', { class: 'ranges', role: 'group', 'aria-label': 'Kind of news' },
              choice('Everything important', !topic, () => { topic = ''; changed(); }),
              Object.entries(TOPICS).filter(([id]) => all.some((s) => s.topic === id))
                .map(([id, label]) => choice(label, topic === id, () => { topic = id; changed(); }))))),
        ...companies.map(companySection).filter(Boolean),
        report && el('div', { class: 'section scout-note' },
          el('p', {}, `Only these outlets are shown: ${report.outlets.join(', ')}. If none of them has written about a company lately, nothing appears.`),
          el('p', {}, 'Headlines are found and sorted automatically by the words in them, so one can be misplaced or missing. Open the article before you act on it.')),
      ].filter(Boolean);
    },
  };
}
