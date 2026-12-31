export async function api(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("The tracker isn't running. Start it again, then reload this page.");
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

export function yearsAgo(years) {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  return date.toISOString().slice(0, 10);
}

/** Five years of prices, or more when the first buy is older than that. */
export function historyStart(firstBuy) {
  const five = yearsAgo(5);
  if (!firstBuy || firstBuy > five) return five;
  // A few days earlier, so a weekend buy still has a price before it.
  return new Date(Date.parse(firstBuy) - 10 * 864e5).toISOString().slice(0, 10);
}

export const getNews = () => api('news');
export const getAnalysis = (symbol) => api(`analysis?symbol=${encodeURIComponent(symbol)}`);
export const getMadrid = () => api('madrid');
export const getHistory = (symbol, from) =>
  api(`history?symbol=${encodeURIComponent(symbol)}&from=${from}`);
