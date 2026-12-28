// Reads and writes the portfolio file. Everything personal is in this one file.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export class InputError extends Error {}

const SYMBOL = /^[A-Z0-9.^=&-]{1,24}$/;

function number(value, label, { allowZero = false } = {}) {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n) || n < 0 || (n === 0 && !allowZero)) {
    throw new InputError(`${label} must be ${allowZero ? 'zero or more' : 'more than zero'}.`);
  }
  return n;
}

export function cleanBuy(input) {
  const symbol = String(input?.symbol ?? '').trim().toUpperCase();
  if (!SYMBOL.test(symbol)) throw new InputError('Choose a stock from the search results.');

  const date = String(input.date ?? '');
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== date) {
    throw new InputError('Enter a valid purchase date.');
  }
  if (date < '1970-01-01') throw new InputError('The purchase date is too far back.');
  // One day of slack, because the browser's "today" can be ahead of UTC.
  if (+parsed > Date.now() + 864e5) throw new InputError('The purchase date is in the future.');

  return {
    symbol,
    name: String(input.name ?? symbol).slice(0, 120),
    date,
    shares: number(input.shares, 'Shares'),
    price: number(input.price, 'Price per share'),
    fees: number(input.fees ?? 0, 'Fees', { allowZero: true }),
  };
}

export function createStore(dir) {
  const file = path.join(dir, 'portfolio.json');

  function read() {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return { currency: null, buys: [] };
      throw err;
    }
    // A damaged file must stop here: treating it as empty would let the next save erase it.
    try {
      const data = JSON.parse(text);
      if (!Array.isArray(data.buys)) throw new Error('no buys list');
      return data;
    } catch (err) {
      throw new Error(`${file} can't be read (${err.message}). portfolio.backup.json holds the previous save.`);
    }
  }

  function write(data) {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file)) fs.copyFileSync(file, path.join(dir, 'portfolio.backup.json'));
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 2));
    // Sync tools such as OneDrive can hold the file for a moment, so rename retries.
    for (let attempt = 0; ; attempt++) {
      try {
        fs.renameSync(temp, file);
        return data;
      } catch (err) {
        if (attempt >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60);
      }
    }
  }

  return {
    read,
    addBuy(input) {
      const buy = { id: randomUUID(), ...cleanBuy(input) };
      const data = read();
      data.buys.push(buy);
      write(data);
      return buy;
    },
    updateBuy(id, input) {
      const data = read();
      const index = data.buys.findIndex((b) => b.id === id);
      if (index < 0) return null;
      data.buys[index] = { id, ...cleanBuy(input) };
      write(data);
      return data.buys[index];
    },
    deleteBuy(id) {
      const data = read();
      const buys = data.buys.filter((b) => b.id !== id);
      if (buys.length === data.buys.length) return false;
      write({ ...data, buys });
      return true;
    },
    setCurrency(currency) {
      if (!/^[A-Z]{3}$/.test(String(currency))) throw new InputError('Unknown currency.');
      return write({ ...read(), currency });
    },
  };
}
