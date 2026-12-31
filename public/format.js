const day = (date) => new Date(`${date}T00:00:00Z`);
const dateFormat = (options) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options });
const long = dateFormat({ day: 'numeric', month: 'short', year: 'numeric' });
const dayMonth = dateFormat({ day: 'numeric', month: 'short' });
const monthAndYear = dateFormat({ month: 'short', year: 'numeric' });

export const longDate = (date) => long.format(day(date));
export const axisDate = (date, spanDays) => (spanDays > 300 ? monthAndYear : dayMonth).format(day(date));

export function money(value, currency, options) {
  // Shares under 1 need more decimals to mean anything.
  const small = value !== 0 && Math.abs(value) < 1;
  return new Intl.NumberFormat(undefined, {
    style: 'currency', currency, maximumFractionDigits: small ? 4 : 2, ...options,
  }).format(value);
}
/** `step` is the distance between two labels: when it isn't whole, the labels need decimals. */
export const axisMoney = (value, currency, step) => {
  const digits = Number.isInteger(step) ? 0 : 2;
  return money(value, currency, { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
export const signedMoney = (value, currency) =>
  money(value, currency, { signDisplay: 'exceptZero', maximumFractionDigits: 2 });
export const percent = (value, sign = true) =>
  new Intl.NumberFormat(undefined, {
    style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: sign ? 'exceptZero' : 'auto',
  }).format(value);
export const quantity = (value) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format(value);
export const monthYear = (date) => monthAndYear.format(day(date));
export const plainNumber = (value, digits = 0) =>
  new Intl.NumberFormat(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
export const bigMoney = (value, currency) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumSignificantDigits: 4 }).format(value);
/** For tables: one unit for every number, so they can be compared at a glance. */
export const millions = (value) => plainNumber(value / 1e6, Math.abs(value) < 1e8 ? 1 : 0);
