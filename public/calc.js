// All portfolio arithmetic. No page or network code, so it can be tested alone.
//
// Yahoo's past prices are already divided by later splits. A buy is stored as it
// happened, so its share count is multiplied by every split after the buy date.

export const isoDay = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function splitFactor(splits, date) {
  return splits.reduce((factor, s) => (s.date > date ? factor * s.ratio : factor), 1);
}

/** Last value on or before `date`, or null when the series starts later. */
export function valueAt(points, date) {
  let low = 0;
  let high = points.length - 1;
  let found = null;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (points[mid][0] <= date) {
      found = points[mid][1];
      low = mid + 1;
    } else high = mid - 1;
  }
  return found;
}

/** The price actually shown on the market that day, before later splits. */
export function marketPriceOn(history, date) {
  const close = valueAt(history.points, date);
  return close == null ? null : close * splitFactor(history.splits, date);
}

/**
 * @param history price history in the stock's own currency
 * @param fx      points converting that currency to the display currency, or null if equal
 */
export function buildPosition(symbol, buys, history, fx) {
  const rate = (date) => (fx ? valueAt(fx, date) ?? fx[0][1] : 1);
  const last = history.points.at(-1);
  const previous = history.points.at(-2) ?? last;
  const rateNow = fx ? fx.at(-1)[1] : 1;

  const lots = buys
    .map((buy) => {
      const factor = splitFactor(history.splits, buy.date);
      const shares = buy.shares * factor;
      const costLocal = buy.shares * buy.price + buy.fees;
      const cost = costLocal * rate(buy.date);
      const value = shares * last[1] * rateNow;
      // Something bought during the latest session only moved from the price paid.
      const reference = buy.date >= last[0] ? buy.price / factor : previous[1];
      return {
        ...buy, sharesNow: shares, costLocal, cost, value, gain: value - cost,
        dayChange: shares * (last[1] - reference) * rateNow,
      };
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const sum = (key) => lots.reduce((total, lot) => total + lot[key], 0);
  const shares = sum('sharesNow');
  const cost = sum('cost');
  const value = sum('value');
  const dayChange = sum('dayChange');
  return {
    symbol, history, lots, shares, cost, value, dayChange,
    name: history.name,
    currency: history.currency,
    price: last[1],
    priceDate: last[0],
    averagePrice: sum('costLocal') / shares,
    gain: value - cost,
    gainPct: (value - cost) / cost,
    dayPct: dayChange / (value - dayChange),
    valueOn: (date) =>
      lots.reduce((total, lot) => {
        if (lot.date > date) return total;
        const close = valueAt(history.points, date);
        return total + (close == null ? lot.cost : lot.sharesNow * close * rate(date));
      }, 0),
    investedOn: (date) => lots.reduce((total, lot) => (lot.date > date ? total : total + lot.cost), 0),
  };
}

/** Average price paid per share as it stood on each day, in today's (split-adjusted) shares. */
export function averagePriceOn(position, date) {
  const held = position.lots.filter((lot) => lot.date <= date);
  if (!held.length) return null;
  return held.reduce((t, l) => t + l.costLocal, 0) / held.reduce((t, l) => t + l.sharesNow, 0);
}

export function buildPortfolio(positions, today) {
  const sum = (key) => positions.reduce((total, p) => total + p[key], 0);
  const value = sum('value');
  const cost = sum('cost');
  const dayChange = sum('dayChange');

  const dates = new Set([today]);
  const first = positions.flatMap((p) => p.lots.map((l) => l.date)).sort()[0];
  for (const p of positions) {
    for (const lot of p.lots) dates.add(lot.date);
    for (const [date] of p.history.points) if (date >= first && date <= today) dates.add(date);
  }
  const series = [...dates].sort().map((date) => ({
    date,
    value: positions.reduce((t, p) => t + p.valueOn(date), 0),
    base: positions.reduce((t, p) => t + p.investedOn(date), 0),
  }));
  // The last point is the same figure as the headline.
  if (series.length && positions.length) series[series.length - 1] = { date: series.at(-1).date, value, base: cost };

  return {
    value, cost, dayChange, series,
    gain: value - cost,
    gainPct: cost ? (value - cost) / cost : 0,
    dayPct: value - dayChange ? dayChange / (value - dayChange) : 0,
  };
}

/** Gain made since `from`, leaving out money added on the way. */
export function gainSince(series, from) {
  const end = series.at(-1);
  const start = series.findLast((p) => p.date <= from) ?? { value: 0, base: 0 };
  const amount = end.value - end.base - (start.value - start.base);
  const capital = start.value + (end.base - start.base);
  return { amount, pct: capital ? amount / capital : 0 };
}
