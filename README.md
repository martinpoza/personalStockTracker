# Personal stock tracker

A private tracker for the stocks you buy, drawn as a sea. Each stock is an island whose ridge is its price over the past year, and sea level is the price you paid: gains stand above the water, losses lie under it as coral. It runs on your own computer: no account, no API key, nothing to install besides Node.js.

![Dashboard with made-up sample buys](docs/dashboard.png)

*The screenshot uses made-up buys.*

## What it does

- Stores each buy: stock, date, shares, price and fees.
- Shows your net worth, your all-time gain or loss, and how both changed over time.
- Draws a chart for every stock. Click its box or its island for its full history, your average price and all your buys.
- Changes the sky with the last market day: a clear dawn full of stars when you are up, a cold sky that clouds over when you are down.
- Gives each stock a school of fish under the water: a bigger one for a bigger share, swimming right if the stock rose on the last market day and left if it fell.
- **Scout for news** gathers the past 30 days of headlines about your companies and their industries: mergers, tariffs, appointments, laws and taxes, results, dividends. The most important come first, and repeats are merged.
- Handles stocks in different currencies, using the exchange rate of the day you bought.
- Adjusts your shares for stock splits.

## Start it

1. Install [Node.js](https://nodejs.org) 22 or newer.
2. Download this repository (**Code → Download ZIP**) or clone it.
3. On Windows, double-click `start.bat`. On any system, you can run `npm start` in the folder.

It opens at <http://localhost:4680>. To use another port, set the `PORT` environment variable.

## Your data stays yours

- Your buys are saved in `data/portfolio.json`, inside this folder. Git ignores `data/`, so your buys aren't included when you commit or push.
- The page can only be opened from your own computer, not from your network or by other websites.
- To get prices, the app asks Yahoo Finance for the symbols you own and what you type in the search box. When you scout for news, it also searches Google News for the names of your companies and their industries. It never sends how many shares you have or what you paid.

**Backup:** copy `data/portfolio.json` somewhere safe. The save before the latest one is kept in `data/portfolio.backup.json`. To keep your data in another folder, set the `STOCK_DATA_DIR` environment variable.

If you share the project folder yourself, for example as a ZIP, delete `data/` from the copy first.

## Good to know

- The background moves unless your computer asks for less motion. The button at the bottom of the page turns it on or off.
- The 14 biggest stocks get an island. All of them get a box.
- Prices come from an unofficial Yahoo Finance service. They can be delayed, and the service could change. If it can't be reached, the last saved prices are shown.
- News is sorted by the words in each headline, so a story can be misplaced or missing. Companies on the Madrid and Latin American exchanges are searched in Spanish and English, the rest in English. Sorting understands those two languages.
- Sales and dividends aren't tracked.
- This is a tracker, not financial advice.
- The typeface is [National Park](https://github.com/benhoepner/National-Park), under the license in `public/fonts/LICENSE.txt`.

## Tests

```
npm test
```
