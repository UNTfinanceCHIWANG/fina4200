"""Download daily prices and a few fundamentals from Yahoo Finance and write data/market.json.

Runs every US trading evening from .github/workflows/update-data.yml. You can also run it on your
own computer:  pip install -r scripts/requirements.txt  then  python scripts/fetch_data.py

Edit scripts/universe.csv to change which stocks students can trade.
If Yahoo fails or returns too little, the previous data/market.json is kept unchanged.
"""
import csv
import json
import math
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import yfinance as yf

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "market.json"
UNIVERSE = ROOT / "scripts" / "universe.csv"
START = "2019-01-02"      # fixed so that day numbers in saved student accounts stay valid
BENCHMARK = "SPY"


def load_universe():
    with open(UNIVERSE, newline="", encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if r.get("ticker")]


def clean(x, nd=4):
    if x is None:
        return None
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return round(x, nd) if math.isfinite(x) else None


def download_closes(tickers):
    df = yf.download(tickers, start=START, auto_adjust=True, progress=False, threads=True, group_by="column")
    closes = df["Close"] if isinstance(df.columns, pd.MultiIndex) else df[["Close"]].rename(columns={"Close": tickers[0]})
    return closes.dropna(how="all")


def fundamentals(ticker, old):
    """Price-to-book, return on equity and market cap today. Keeps last known values on failure."""
    keep = old.get(ticker, {})
    for attempt in range(3):
        try:
            info = yf.Ticker(ticker).info or {}
            return {
                "pb": clean(info.get("priceToBook")) or keep.get("pb"),
                "roe": clean(info.get("returnOnEquity")) or keep.get("roe"),
                "mcap": clean(info.get("marketCap"), 0) or keep.get("mcap"),
            }
        except Exception as e:  # network or rate limit
            print(f"  {ticker}: {e}", file=sys.stderr)
            time.sleep(2 * (attempt + 1))
    return {"pb": keep.get("pb"), "roe": keep.get("roe"), "mcap": keep.get("mcap")}


def build(universe, closes, fund):
    dates = [d.strftime("%Y-%m-%d") for d in closes.index]
    stocks = []
    for u in universe:
        t = u["ticker"]
        if t not in closes.columns or closes[t].notna().sum() < 300:
            print(f"  skipping {t}: not enough price history", file=sys.stderr)
            continue
        stocks.append({"ticker": t, "name": u.get("name") or t, "sector": u.get("sector") or "Other",
                       **fund.get(t, {}), "close": [clean(v) for v in closes[t].tolist()]})
    return {
        "source": "Yahoo Finance via yfinance (adjusted closes)",
        "asof": dates[-1],
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "dates": dates,
        "benchmark": {"ticker": BENCHMARK, "close": [clean(v) for v in closes[BENCHMARK].tolist()]},
        "stocks": stocks,
    }


def main():
    universe = load_universe()
    old = {}
    if OUT.exists():
        try:
            old = {s["ticker"]: s for s in json.loads(OUT.read_text())["stocks"]}
        except Exception:
            old = {}
    tickers = [u["ticker"] for u in universe] + [BENCHMARK]
    print(f"Downloading {len(tickers)} tickers from {START}")
    closes = download_closes(tickers)
    if BENCHMARK not in closes.columns or len(closes) < 300:
        sys.exit("Yahoo returned too little data; keeping the previous market.json")
    fund = {}
    for u in universe:
        fund[u["ticker"]] = fundamentals(u["ticker"], old)
        time.sleep(0.4)
    data = build(universe, closes, fund)
    if len(data["stocks"]) < 0.8 * len(universe):
        sys.exit(f"Only {len(data['stocks'])} stocks downloaded; keeping the previous market.json")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":")))
    print(f"Wrote {OUT} with {len(data['stocks'])} stocks, {len(data['dates'])} days, as of {data['asof']}")


if __name__ == "__main__":
    main()
