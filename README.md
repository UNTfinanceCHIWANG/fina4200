# FINA4200 Trading Lab

A static trading game and factor lab for FINA4200, served by GitHub Pages at https://untfinancechiwang.github.io/fina4200/.

| Page | What it is |
| --- | --- |
| `index.html` | Home: sign-up (real name, nickname, class code) and links to the three sections |
| `lab.html` | Trading: trade stocks, factor lab backtests, portfolio |
| `ranking.html` | Class ranking by total return (nicknames only) |
| `learn.html` | Factor knowledge and the factor zoo |

## Settings

- **Live quotes:** put a free Finnhub key in `config.js` (`finnhubKey`). Without it, orders fill at the latest daily close.
- **Stocks students can trade:** edit `scripts/universe.csv` (ticker, name, sector).

## Market data

`.github/workflows/update-data.yml` runs `scripts/fetch_data.py` every weekday at 22:30 UTC.
It downloads adjusted closes from Yahoo Finance since 2019-01-02 and commits `data/market.json`.
Run it by hand from the repo's **Actions** tab ("Update market data" → Run workflow).
If Yahoo fails, the previous file is kept. Until the first run, the lab uses a simulated market.

## Factor zoo

`data/factor_zoo.json` is built from `SignalDoc.csv` in Chen and Zimmermann's
[Open Source Asset Pricing](https://www.openassetpricing.com) project (212 predictors).

## Class accounts (Firebase)

Student accounts and the live ranking use the Firebase project in `config.js`.
`firestore.rules` holds the database rules: paste them into Firebase console → Firestore Database → Rules.
`instructor.html` (not linked from the site) lets the instructor sign in with Google and download every
student's real name, nickname, performance and full account as CSV or JSON.
