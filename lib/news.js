// Gathers headlines about your companies and their industries from Google News,
// keeps only the outlets listed below, drops the filler, merges repeats and puts the most important ones first.
const FRESH_MS = 10 * 60 * 1000;
const DAYS = 30;
const PER_COMPANY = 24;
const PER_INDUSTRY = 5;

/* Only these outlets get through. Each one is matched by its exact web address, so neither a copycat
   name nor a side site (company listings, blogs, sponsored pages) passes. */
export const OUTLETS = {
  'expansion.com': 'Expansión', 'cincodias.elpais.com': 'Cinco Días', 'eleconomista.es': 'elEconomista',
  'elpais.com': 'El País', 'elmundo.es': 'El Mundo', 'lavanguardia.com': 'La Vanguardia', 'abc.es': 'ABC', 'elconfidencial.com': 'El Confidencial',
  'efe.com': 'EFE', 'europapress.es': 'Europa Press', 'rtve.es': 'RTVE',
  'reuters.com': 'Reuters', 'bloomberg.com': 'Bloomberg', 'ft.com': 'Financial Times', 'wsj.com': 'The Wall Street Journal',
  'economist.com': 'The Economist', 'cnbc.com': 'CNBC', 'barrons.com': "Barron's", 'marketwatch.com': 'MarketWatch',
  'apnews.com': 'AP', 'bbc.com': 'BBC', 'bbc.co.uk': 'BBC', 'nytimes.com': 'The New York Times', 'theguardian.com': 'The Guardian',
  'lesechos.fr': 'Les Echos', 'handelsblatt.com': 'Handelsblatt', 'asia.nikkei.com': 'Nikkei Asia',
};

export function outletOf(address) {
  try {
    const { protocol, hostname } = new URL(address);
    const host = hostname.replace(/^www\./, '');
    return /^https?:$/.test(protocol) && Object.hasOwn(OUTLETS, host) ? OUTLETS[host] : null;
  } catch {
    return null;
  }
}

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words = (text) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/* What a headline is about. Matched against text without accents, first match wins. */
const TOPICS = [
  // [id, weight, pattern]
  ['deals', 10, /\b(fusion(es|a|ar)?|opas?|opv|oferta publica|adquisicion|adquiere|adquirir|absorcion|compra (el|la|un|una|a|de)\b|comprara|vende (el|la|un|una|su|sus)|vendera|venta de (el|la|un|una|su|sus|activos)|salida a bolsa|(salir|sacar|saca) .{0,40}\ba bolsa|operacion corporativa|participacion (en|del)|joint venture|merg(er|es|ing)|acqui(re|res|red|sition)|takeover|buyout|ipo|spin-?off|stake in|to buy|divest\w*)\b/],
  ['trade', 10, /\b(arancel\w*|tariffs?|cuotas? .{0,20}(acero|importaci)|salvaguardias?|antidumping|cbam|sancion(es)? (a|de|contra|comercial)|sanctions?|veto|embargo|guerra comercial|trade (war|deal)|acuerdo comercial|gas ruso|russian gas|export (ban|controls?)|duties)\b/],
  ['people', 9, /\b(nombra\w*|designa\w*|dimite|dimision|destitu\w*|releva|relevo|cese de|cupula|reord?ena (las|la|su|sus)|reorganiza (las|la|su|sus)|(nuevo|nueva) (consejer|president|director|ceo|jef)\w*|incorpora a .{3,60} como|ficha a .{3,60} como|appoint\w*|names .{0,60}(ceo|cfo|chief|chair\w*|president|head)|steps? down|resign\w*|successor|new (ceo|cfo|chief|chair\w*))\b/],
  ['law', 8, /\b(demanda (por|contra|de|colectiva)|demandad\w*|tribunal\w*|audiencia nacional|supremo|juez\w*|juicio|multa\w*|hacienda|impuestos?|litigio|investiga(n|cion)?|cnmc|cnmv|bce|regulador\w*|regulacion|ley|decreto|impugna\w*|expediente|ciberataque|acceso no autorizado|lawsuit|sue[sd]?|court|fine[ds]?|probe|regulators?|antitrust|tax(es)?|data breach|ecb|recall)\b/],
  ['results', 7, /\b(resultados?|beneficios?|ganancias|gana [\d.,]+|gano [\d.,]+|pierde [\d.,]+ mill\w*|ebitda|ingresos|previsiones|profit\w*|earnings|revenue|guidance|(third|first|second|fourth)[- ]quarter|quarterly)\b/],
  ['dividends', 6, /\b(dividendos?|recompra|dividends?|buybacks?)\b/],
  ['plans', 6, /\b(invertir\w*|inversion(es)?|invierte|plan estrategico|cambio estrategico|contratos?|planta|fabrica|ere|erte|despidos?|huelga|recorte|expansion|ampliara|construir\w*|desplegara|levantar|reforzara|pujara|invest(s|ment)?|contract|plant|factory|layoffs?|job cuts|strike|partnership|launch(es)?)\b/],
  ['analysts', 3, /\b(precio objetivo|recomenda\w*|potencial|apuesta por|favoritos?|analistas?|valoracion|preve|target price|price target|upgrade[ds]?|downgrade[ds]?|analysts?|overweight|underweight|outperform)\b/],
];
const WEIGHT = Object.fromEntries(TOPICS.map(([id, weight]) => [id, weight]));

// Pages made for search engines, daily price moves and chart reading: never news.
const FILLER = /acciones de .{2,40}( hoy|:)|como comprar|merece la pena invertir|analisis (tecnico|fundamental)|consultorio|comparativa|market cap|statistics|revenue breakdown|rebote tecnico|resistencias|sobreventa|horario|telefono|accionistas e inve|por que (sube|baja) hoy|why is .{2,40} stock|\bibex 35\b.{0,60}(plano|cierra|abre|cede|avanza|retrocesos|consolida|puntos|enteros)|ibex 35 (daily )?analysis|stock (jumps|falls|rises|slips|gains)|(daily|weekly) recap|la primera de|shares (sold|bought|acquired) by|short interest|moving average|^(key facts|datos clave)|earnings call transcript|purchase info|\b(sube|baja|cae|gana|cede|ganan|suben|caen) un [\d.,]+ ?% (en (bolsa|el parque)|hasta)|cierra a la baja|cotiza (sin|con|a|en)\b|(mejores|dos|tres) valores|valores mas|\bibex\b.{0,40}(cae|sube|minimos|maximos)|dividend yield|stocks? to (buy|watch)/;

export function classify(title) {
  const text = plain(title);
  if (FILLER.test(text)) return null;
  return TOPICS.find(([, , pattern]) => pattern.test(text))?.[0] ?? 'other';
}

/* The name the press uses for a company */
const PRESS_NAMES = {
  'BBVA.MC': 'BBVA', 'SAN.MC': 'Santander', 'ITX.MC': 'Inditex', 'IAG.MC': 'IAG', 'IAG.L': 'IAG', 'ACS.MC': 'ACS', 'SAB.MC': 'Sabadell',
  'RED.MC': 'Redeia', 'ANE.MC': 'Acciona Energía', 'ROVI.MC': 'Rovi', 'BBVA': 'BBVA', 'SAN': 'Santander', 'GOOG': 'Google', 'GOOGL': 'Google',
};
const LEGAL = /[,.]?\s+(s\.?\s?a\.?(b\. de c\.v\.)?|s\.?m\.?e\.?|inc\.?|corp(oration)?\.?|company|co\.?|plc|n\.?\s?v\.?|a\.?g\.?|s\.?e\.?|s\.?p\.?a\.?|ltd\.?|limited|holdings?|group|\(the\)|public)$/i;
const VAGUE = new Set(['banco', 'bank', 'grupo', 'american', 'america', 'general', 'first', 'united', 'national', 'international', 'global', 'the', 'new', 'royal', 'compania', 'corporacion', 'industria', 'red', 'southern', 'northern', 'western', 'advanced', 'applied', 'home', 'philip', 'morgan', 'wells', 'linea', 'laboratorios', 'construcciones', 'deutsche', 'credit', 'societe', 'british', 'delta', 'dollar', 'texas', 'ishares', 'vanguard', 'spdr', 'amundi', 'lyxor', 'xtrackers']);

export function pressName(symbol, name) {
  if (PRESS_NAMES[symbol]) return PRESS_NAMES[symbol];
  let clean = name.trim().replace(/^the\s+/i, '');
  while (LEGAL.test(clean)) clean = clean.replace(LEGAL, '');
  const parts = clean.split(/\s+/);
  if (parts.length < 2) return clean;
  if (parts[0].length > 4 && !VAGUE.has(plain(parts[0])) && !/^(&|and|y)$/i.test(parts[1])) return parts[0].replace(/,$/, '');
  return parts.slice(0, /^(&|and|y|of|de|del)$/i.test(parts[1]) ? 3 : 2).join(' ');
}

/* Tariffs, taxes and rules hit a whole industry, often without naming the company. */
const INDUSTRIES = [
  // [Yahoo industry or sector, label, must be in the title, Spanish search, English search]
  [/steel|aluminum|metal|copper/i, 'Steel and metals', /\b(acero|inoxidable|siderurg\w*|aluminio|metales|steel|alumin\w+|metals?|cbam)\b/, 'acero (UE OR Bruselas OR España) (aranceles OR cuotas OR CBAM OR salvaguardia)', 'steel (tariffs OR quotas OR CBAM OR duties)'],
  [/bank/i, 'Banks', /\b(banca|bancos?|bancari\w+|bce|banks?|banking|ecb|fed)\b/, 'banca (impuesto OR BCE OR regulación OR fusión)', 'banks (regulation OR tax OR ECB OR Fed OR merger)'],
  [/utilit/i, 'Energy and utilities', /\b(gas|gnl|electric\w*|energetic\w+|energia|nuclear\w*|cnmc|utilit\w+|energy|power|lng)\b/, 'gas eléctricas (CNMC OR impuesto OR veto OR regulación)', 'utilities gas power (regulation OR tax OR ban)'],
  [/oil|gas|energy|coal|uranium/i, 'Oil and gas', /\b(petrole\w*|crudo|opep|gas|brent|oil|crude|opec|lng)\b/, 'petróleo (OPEP OR sanciones OR impuesto OR aranceles)', 'oil (OPEC OR sanctions OR tariffs OR tax)'],
  [/semiconductor/i, 'Chips', /\b(chips?|semiconductor\w*)\b/, 'chips semiconductores (aranceles OR exportación OR sanciones)', 'semiconductor chips (tariffs OR export controls OR sanctions)'],
  [/auto/i, 'Cars', /\b(coches?|automovil\w*|automocion|cars?|autos?|automak\w+|vehicles?)\b/, 'automoción (aranceles OR regulación OR emisiones)', 'automakers (tariffs OR regulation OR emissions)'],
  [/insurance|financial/i, 'Finance', /\b(financier\w+|seguros|aseguradoras?|fintech|bce|financial|insur\w+|fed|ecb)\b/, 'sector financiero (regulación OR impuesto OR BCE)', 'financial sector (regulation OR tax OR Fed)'],
  [/health|drug|biotech/i, 'Health and medicines', /\b(farmac\w+|medicament\w+|sanidad|drugs?|pharma\w*|medicines?|fda)\b/, 'farmacéuticas (aranceles OR precios OR regulación)', 'pharma drugs (tariffs OR prices OR regulation OR FDA)'],
  [/technology|communication/i, 'Technology', /\b(tecnolog\w+|big tech|inteligencia artificial|tech|ai|telecom\w*)\b/, 'tecnológicas (aranceles OR regulación OR multa)', 'big tech (tariffs OR regulation OR antitrust)'],
  [/consumer|retail|apparel/i, 'Shops and consumer goods', /\b(textil\w*|moda|consumo|minorista\w*|retail\w*|apparel|consumer|imports?|importaciones)\b/, 'comercio textil consumo (aranceles OR impuesto OR regulación)', 'retail consumer (tariffs OR tax OR imports)'],
  [/real estate|reit/i, 'Property', /\b(inmobiliari\w+|vivienda|socimis?|real estate|property|housing|reits?)\b/, 'inmobiliarias socimi (ley OR impuesto OR regulación)', 'real estate REIT (regulation OR tax OR rates)'],
  [/airline|industrial|aerospace/i, 'Industry and transport', /\b(industria\w*|aerolineas?|construct\w+|infraestructuras|industrial\w*|airlines?|manufactur\w+)\b/, 'industria (aranceles OR regulación OR contratos)', 'industrial manufacturers (tariffs OR regulation)'],
  [/material|chemical/i, 'Materials', /\b(materias primas|quimic\w+|cemento|chemicals?|materials|commodit\w+)\b/, 'materias primas (aranceles OR CBAM)', 'chemicals materials (tariffs OR regulation)'],
];

/* Reading the feed */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text) => text
  .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
  .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, code) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? all;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
  })
  .replace(/\s+/g, ' ').trim();

/** Recent headlines from the outlets above; everything else is dropped here. */
export function parseFeed(xml, now = Date.now()) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, item]) => {
    const tag = (name) => decode(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '');
    const source = tag('source');
    let title = tag('title');
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -source.length - 3);
    const outlet = outletOf(decode(item.match(/<source[^>]*\surl="([^"]*)"/)?.[1] ?? ''));
    const time = Date.parse(tag('pubDate'));
    const link = tag('link');
    // Only real links to Google News get through to the page.
    if (!outlet || !title || !(time > now - DAYS * 864e5) || !link.startsWith('https://news.google.com/')) return [];
    return [{ title, source: outlet, link, time }];
  });
}

const COMMON = new Set('a al ante con de del desde el en es esta este la las lo los mas no para por que se sin su sus tras un una y o the of to in on for and with its at by as is from after over'.split(' '));

/** Joins headlines that tell the same story. The first one leads and keeps the others with it. */
export function mergeRepeats(items, ignore = '') {
  const skip = new Set(words(ignore));
  const stories = [];
  for (const item of items) {
    // The first five letters are enough to match "dividendo" with "dividendos".
    const key = new Set(words(item.title).filter((w) => !COMMON.has(w) && !skip.has(w)).map((w) => w.slice(0, 5)));
    const twin = stories.find((story) => {
      const shared = [...key].filter((w) => story.key.has(w)).length;
      const overlap = shared / Math.min(key.size, story.key.size);
      // The same kind of news in the same few days is probably one story told differently.
      const close = item.topic === story.topic && item.topic !== 'other' && Math.abs(item.time - story.time) < 5 * 864e5;
      return shared >= 3 && overlap >= (close ? 0.3 : 0.5);
    });
    if (!twin) stories.push({ ...item, key, more: [] });
    else {
      twin.time = Math.max(twin.time, item.time);
      if (item.source !== twin.source && !twin.more.some((m) => m.source === item.source)) twin.more.push({ title: item.title, source: item.source, link: item.link });
    }
  }
  return stories.map(({ key, ...story }) => story);
}

/** Important kinds of news first, then what many outlets carry and what is recent. */
export function rank(stories, now = Date.now()) {
  const score = (s) => (WEIGHT[s.topic] ?? 1) - (s.minor ? 4 : 0)
    + Math.min(s.more.length, 6) * 0.5
    + 4 * Math.max(0, 1 - (now - s.time) / (DAYS * 864e5));
  return stories.map((s) => ({ ...s, score: score(s) })).sort((a, b) => b.score - a.score).map(({ score: _, minor, ...s }) => s);
}

export function companyStories(items, name, now) {
  const wanted = new RegExp(`(^|[^\\p{L}\\p{N}])${plain(name).replace(/[^\p{L}\p{N}]+/gu, '[^\\p{L}\\p{N}]+')}($|[^\\p{L}\\p{N}])`, 'u');
  const kept = items.flatMap((item) => {
    const title = plain(item.title);
    const topic = classify(item.title);
    if (!topic || !wanted.test(title)) return [];
    // Charity work and prizes matter less.
    const minor = /\b(fundacion|foundation|premio|award|patrocin\w*|sponsor\w*)\b/.test(title);
    return [{ ...item, topic, minor }];
  });
  return rank(mergeRepeats(kept, name), now).slice(0, PER_COMPANY);
}

export function industryStories(items, mustHave, now) {
  const kept = items.flatMap((item) => {
    const topic = classify(item.title);
    return ['deals', 'trade', 'law'].includes(topic) && mustHave.test(plain(item.title)) ? [{ ...item, topic }] : [];
  });
  return rank(mergeRepeats(kept), now).slice(0, PER_INDUSTRY);
}

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res;
}

export function createNews() {
  const saved = new Map(); // key -> { at, value }

  function remember(key, ms, make) {
    const old = saved.get(key);
    if (old && Date.now() - old.at < ms) return old.value;
    const value = make();
    saved.set(key, { at: Date.now(), value });
    value.catch(() => saved.delete(key)); // A failure is tried again next time.
    return value;
  }

  const search = (query, spanish) => remember(`${spanish} ${query}`, FRESH_MS, async () => {
    const [hl, gl, ceid] = spanish ? ['es', 'ES', 'ES:es'] : ['en-US', 'US', 'US:en'];
    const params = new URLSearchParams({ q: `${query} when:${DAYS}d`, hl, gl, ceid });
    const lang = spanish ? 'es' : 'en';
    return parseFeed(await (await get(`https://news.google.com/rss/search?${params}`)).text()).map((item) => ({ ...item, lang }));
  });

  const industryOf = (symbol) => remember(`industry ${symbol}`, 864e5, async () => {
    const res = await get(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&quotesCount=3&newsCount=0`);
    const quote = (await res.json()).quotes?.find((q) => q.symbol === symbol);
    // The exact industry decides; the broad sector is the fallback.
    for (const text of [quote?.industry, quote?.sector]) {
      const found = text && INDUSTRIES.find(([pattern]) => pattern.test(text));
      if (found) return found;
    }
    return null;
  });

  async function company({ symbol, name }) {
    const short = pressName(symbol, name);
    const spanish = /\.(MC|MX|BA|SN|LM|CL)$/.test(symbol);
    const madrid = symbol.endsWith('.MC');
    const about = async () => {
      // Spanish companies are also searched in English: foreign press often breaks deal news.
      const feeds = await Promise.allSettled([search(`"${short}"`, spanish), ...(spanish ? [search(`"${short}"`, false)] : [])]);
      if (feeds.every((f) => f.status === 'rejected')) throw feeds[0].reason;
      return companyStories(feeds.flatMap((f) => f.value ?? []), short);
    };
    const around = async () => {
      const industry = await industryOf(symbol);
      if (!industry) return null;
      const [, label, mustHave, es, en] = industry;
      return { label, stories: industryStories(await search(madrid ? es : en, madrid), mustHave) };
    };
    const [own, industry] = await Promise.allSettled([about(), around()]);
    return {
      symbol, name: short,
      stories: own.value ?? [],
      industry: industry.value ?? null,
      failed: own.status === 'rejected',
    };
  }

  return {
    /** companies: [{ symbol, name }] */
    async report(companies) {
      const found = [];
      // A few at a time, to go easy on the news service.
      for (let i = 0; i < companies.length; i += 5) found.push(...await Promise.all(companies.slice(i, i + 5).map(company)));
      return { at: Date.now(), companies: found, outlets: [...new Set(Object.values(OUTLETS))] };
    },
  };
}
