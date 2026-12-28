import test from 'node:test';
import assert from 'node:assert/strict';
import { averagePriceOn, buildPortfolio, buildPosition, gainSince, marketPriceOn, valueAt } from '../public/calc.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);
const history = (points, splits = []) => ({ name: 'Test', currency: 'USD', points, splits });
const buy = (date, shares, price, fees = 0) => ({ id: date, symbol: 'T', date, shares, price, fees });

test('valueAt uses the latest earlier day', () => {
  const points = [['2024-01-02', 1], ['2024-01-05', 2]];
  assert.equal(valueAt(points, '2024-01-01'), null);
  assert.equal(valueAt(points, '2024-01-04'), 1);
  assert.equal(valueAt(points, '2024-02-01'), 2);
});

test('gain includes fees', () => {
  const p = buildPosition('T', [buy('2024-01-02', 10, 100, 5)], history([['2024-01-02', 100], ['2024-01-03', 110]]), null);
  near(p.value, 1100);
  near(p.gain, 95);
  near(p.gainPct, 95 / 1005);
  near(p.dayChange, 100);
});

test('a split after the buy multiplies shares; one on or before it does not', () => {
  const h = history([['2024-01-02', 10], ['2024-01-10', 12]], [{ date: '2024-01-10', ratio: 10 }]);
  near(marketPriceOn(h, '2024-01-02'), 100);
  const before = buildPosition('T', [buy('2024-01-02', 1, 100)], h, null);
  near(before.shares, 10);
  near(before.gain, 20);
  near(before.averagePrice, 10);
  near(buildPosition('T', [buy('2024-01-10', 1, 12)], h, null).shares, 1);
});

test('cost uses the exchange rate of the buy day, value uses the latest', () => {
  const p = buildPosition('T', [buy('2024-01-02', 1, 100)],
    history([['2024-01-02', 100], ['2024-01-03', 100]]), [['2024-01-02', 0.9], ['2024-01-03', 0.8]]);
  near(p.cost, 90);
  near(p.value, 80);
  near(p.gain, -10);
});

test('a buy made in the latest session moves from the price paid', () => {
  const p = buildPosition('T', [buy('2024-01-03', 2, 108)], history([['2024-01-02', 100], ['2024-01-03', 110]]), null);
  near(p.dayChange, 4);
});

test('average price follows each buy', () => {
  const p = buildPosition('T', [buy('2024-01-05', 1, 200), buy('2024-01-02', 1, 100)], history([['2024-01-02', 100], ['2024-01-05', 200]]), null);
  assert.equal(averagePriceOn(p, '2024-01-01'), null);
  near(averagePriceOn(p, '2024-01-03'), 100);
  near(averagePriceOn(p, '2024-01-05'), 150);
});

test('new money is not counted as gain', () => {
  const p = buildPosition('T', [buy('2024-01-02', 1, 100), buy('2024-01-04', 1, 110)],
    history([['2024-01-02', 100], ['2024-01-03', 105], ['2024-01-04', 110], ['2024-01-05', 120]]), null);
  const portfolio = buildPortfolio([p], '2024-01-06');
  assert.deepEqual(portfolio.series.map((s) => [s.value, s.base]), [[100, 100], [105, 100], [220, 210], [240, 210], [240, 210]]);
  near(gainSince(portfolio.series, '2024-01-03').amount, 25);
  near(gainSince(portfolio.series, '2024-01-03').pct, 25 / 215);
  near(gainSince(portfolio.series, '2023-01-01').amount, portfolio.gain);
});
