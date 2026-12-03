#!/usr/bin/env python3
"""Daily update of prices.json for the Goldstash iPhone app.

The file format matches the app's bundled seed (see PriceBook.swift in the app):
  {"v": 1, "updated": ..., "ratio": {...}, "today": {"date", "usd", "fx"}, "gold": [[day, xau, twd], ...], "board": []}

Sources (all allow use in a commercial app; attribution is kept in the file's "src" block):
  - Gold / silver / platinum spot, USD per troy ounce: gold-api.com (free endpoint, commercial use permitted)
  - TWD per USD: Central Bank of the Republic of China (Taiwan), interbank closing rate,
    Open Government Data License v1 (https://data.gov.tw/license)
  - Other currencies: European Central Bank euro reference rates, crossed to USD
  - VND: U.S. Treasury Reporting Rates of Exchange (quarterly, public domain)

Usage:
  python3 update_prices.py --file prices.json [--seed seed.json] [--dry-run] [--force]

Exit codes:
  0  written (or nothing to change)
  2  a required value (XAU, TWD) could not be fetched or looked wrong; the file was NOT touched
  3  the existing file could not be read
Only the Python standard library and curl are used.
"""
import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import time

TZ = dt.timezone(dt.timedelta(hours=8))  # Taiwan time
UA = "GoldstashPrices/1.0 (+https://sonaorbit.app/goldstash/)"
PAUSE = 2  # seconds between requests

# Currencies the app offers, as "units per 1 USD".
CURRENCIES = ["USD", "TWD", "CNY", "HKD", "JPY", "KRW", "VND", "THB", "INR",
              "SGD", "MYR", "EUR", "GBP", "BRL", "MXN", "AUD", "CAD"]
METAL_JUMP = 0.15   # a metal moving more than 15% since the last value is treated as bad data
FX_JUMP = 0.10      # a currency moving more than 10% since the last value is treated as bad data
TWD_MAX_AGE = 14    # days; Taiwan has holidays of up to ~9 days (Lunar New Year)
SPOT_MAX_AGE = 4    # days; gold-api's updatedAt older than this means the feed is stale

SRC = {
    "metals": "gold-api.com spot prices (USD/ozt)",
    "twd": "Central Bank of the Republic of China (Taiwan), NTD/USD interbank closing rate; "
           "Open Government Data License v1, https://data.gov.tw/license",
    "fx": "European Central Bank euro foreign exchange reference rates, converted to a USD base; "
          "VND: U.S. Treasury Reporting Rates of Exchange (quarterly)",
    "history": "World Bank Commodity Price Data (The Pink Sheet), CC BY 4.0; "
               "Bank of Taiwan NTD gold passbook prices (data.gov.tw dataset 26404), Open Government Data License v1; "
               "Deutsche Bundesbank (Source: Deutsche Bundesbank) for three 1980s monthly corrections",
    "ratio": "Estimated Taiwan jewelry-shop sell/buy relative to the converted international price; see repository notes",
    "note": "Reference only. Not a live quote and not investment advice.",
}

warnings = []


def log(*a):
    print(*a, file=sys.stderr)


def curl(url, headers=()):
    cmd = ["curl", "-sS", "--fail", "-L", "-m", "40", "--retry", "2", "--retry-delay", "10", "-A", UA]
    for h in headers:
        cmd += ["-H", h]
    r = subprocess.run(cmd + [url], capture_output=True)
    if r.returncode != 0:
        raise RuntimeError(f"curl {url} failed: {r.stderr.decode(errors='replace').strip()}")
    return r.stdout.decode("utf-8", errors="replace")


# ---------- fetchers ----------

def fetch_metal(sym):
    """Spot price in USD per troy ounce and its timestamp (UTC)."""
    j = json.loads(curl(f"https://api.gold-api.com/price/{sym}"))
    p = float(j["price"])
    if not p > 0:
        raise RuntimeError(f"{sym} price looks wrong: {p}")
    when = j.get("updatedAt")
    if when:
        t = dt.datetime.fromisoformat(when.replace("Z", "+00:00"))
        age = (dt.datetime.now(dt.timezone.utc) - t).total_seconds() / 86400
        if age > SPOT_MAX_AGE:
            raise RuntimeError(f"{sym} has not been updated since {when}")
    return round(p, 2), when


def fetch_twd():
    """Latest NTD/USD interbank close from the Central Bank (published 16:00-17:00 Taiwan time)."""
    rows = json.loads(curl("https://cpx.cbc.gov.tw/api/OpenData/FTDOpenData_Day"))
    best = None
    for r in rows:
        d, v = r.get("日期", ""), r.get("NTD_USD", "")
        try:
            day = dt.date(int(d[:4]), int(d[4:6]), int(d[6:8]))
            val = float(v)
        except (ValueError, TypeError):
            continue
        if val > 0 and (best is None or day > best[0]):
            best = (day, val)
    if not best:
        raise RuntimeError("no usable rows in the Central Bank response")
    return best


def fetch_ecb():
    """ECB euro reference rates -> {currency: units per 1 USD}, and the rate date."""
    xml = curl("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml")
    m = re.search(r"<Cube time=['\"](\d{4}-\d{2}-\d{2})['\"]>", xml)
    per_eur = {c: float(r) for c, r in re.findall(r"currency=['\"]([A-Z]{3})['\"] rate=['\"]([\d.]+)['\"]", xml)}
    if not m or "USD" not in per_eur:
        raise RuntimeError("unexpected ECB response")
    usd = per_eur["USD"]
    out = {"EUR": 1 / usd}
    for c, r in per_eur.items():
        if c != "USD":
            out[c] = r / usd
    return m.group(1), out


def fetch_vnd():
    """Latest quarterly VND per USD from the U.S. Treasury Reporting Rates of Exchange."""
    url = ("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange"
           "?fields=record_date,exchange_rate&filter=country_currency_desc:eq:Vietnam-Dong"
           "&sort=-record_date&page%5Bsize%5D=1")
    j = json.loads(curl(url))
    row = j["data"][0]
    v = float(row["exchange_rate"])
    if not v > 0:
        raise RuntimeError(f"VND looks wrong: {v}")
    return row["record_date"], v


def fetch_today(old_usd=None, old_fx=None):
    """Fetch everything for the `today` block. Returns (usd, fx, fatal_errors, info)."""
    old_usd, old_fx = old_usd or {}, old_fx or {}
    fatal, info = [], {}
    usd = {}
    for sym in ("XAU", "XPT", "XAG"):
        try:
            usd[sym], info[sym] = fetch_metal(sym)
        except Exception as e:
            if sym == "XAU":
                fatal.append(f"XAU: {e}")
            elif sym in old_usd:
                usd[sym] = old_usd[sym]
                warnings.append(f"{sym} unavailable, kept the previous value: {e}")
            else:
                warnings.append(f"{sym} unavailable: {e}")
        time.sleep(PAUSE)
    for sym in ("XPT", "XAG"):
        if sym in usd and not jump_ok(usd[sym], old_usd.get(sym), sym, METAL_JUMP):
            if sym in old_usd:
                usd[sym] = old_usd[sym]
            else:
                usd.pop(sym)

    fx = {"USD": 1}
    try:
        day, twd = fetch_twd()
        info["TWD"] = day.isoformat()
        age = (dt.datetime.now(TZ).date() - day).days
        if age > TWD_MAX_AGE:
            fatal.append(f"TWD: latest Central Bank rate is from {day} ({age} days old)")
        elif age > 5:
            warnings.append(f"TWD: latest Central Bank rate is from {day} ({age} days old)")
        fx["TWD"] = round(twd, 4)
    except Exception as e:
        fatal.append(f"TWD: {e}")
    time.sleep(PAUSE)

    try:
        day, rates = fetch_ecb()
        info["ECB"] = day
        for c in CURRENCIES:
            if c in rates and c not in fx:
                fx[c] = rates[c]
    except Exception as e:
        warnings.append(f"ECB rates unavailable, keeping previous values: {e}")
    time.sleep(PAUSE)

    try:
        day, v = fetch_vnd()
        info["VND"] = day
        fx["VND"] = v
    except Exception as e:
        warnings.append(f"VND unavailable, keeping previous value: {e}")

    for c in CURRENCIES:
        if c == "USD":
            continue
        if c in fx and not jump_ok(fx[c], old_fx.get(c), f"FX {c}", FX_JUMP):
            if c == "TWD":
                fatal.append("TWD jumped too far")
            fx.pop(c)
        if c not in fx and c in old_fx:
            fx[c] = old_fx[c]
            if not any(w.startswith(f"FX {c}") for w in warnings):
                warnings.append(f"FX {c}: kept the previous value")
        if c in fx:
            v = fx[c]
            fx[c] = round(v, 6) if v < 10 else round(v, 4) if v < 1000 else round(v, 2)
    missing = [c for c in CURRENCIES if c not in fx]
    if missing:
        warnings.append("no rate for " + ", ".join(missing))
    if "XAU" in usd and not jump_ok(usd["XAU"], old_usd.get("XAU"), "XAU", METAL_JUMP):
        fatal.append("XAU jumped too far")
    return usd, fx, fatal, info


# ---------- checks ----------

def jump_ok(new, old, label, limit):
    if not old:
        return True
    r = abs(new - old) / old
    if r > limit:
        warnings.append(f"{label} moved {r:.1%} ({old} -> {new}); treated as bad data")
        return False
    return True


def valid_file(d):
    try:
        assert d["v"] == 1 and isinstance(d["updated"], str)
        assert d["ratio"]["sell"] > 0 and d["ratio"]["buy"] > 0
        t = d["today"]
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", t["date"]) and t["usd"]["XAU"] > 0 and t["fx"]["TWD"] > 0
        assert isinstance(d["gold"], list) and isinstance(d["board"], list) and len(d["gold"]) > 100
        prev = ""
        for g in d["gold"]:
            assert len(g) == 3 and g[0] > prev and g[1] > 0 and g[2] > 0
            prev = g[0]
        return True
    except (AssertionError, KeyError, TypeError) as e:
        log(f"file check failed: {e!r}")
        return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True, help="prices.json to update")
    ap.add_argument("--seed", help="start from this file when --file does not exist yet")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true",
                    help="skip the jump checks (use after checking a real large move by hand)")
    a = ap.parse_args()
    if a.force:
        global METAL_JUMP, FX_JUMP
        METAL_JUMP = FX_JUMP = float("inf")

    base = a.file if os.path.exists(a.file) else a.seed
    try:
        data = json.load(open(base))
        assert valid_file(data)
    except Exception as e:
        log(f"cannot read {base}: {e}")
        return 3
    log(f"read {base}: {len(data['gold'])} gold points")

    now = dt.datetime.now(TZ)
    today = now.date().isoformat()
    usd, fx, fatal, info = fetch_today(data["today"].get("usd"), data["today"].get("fx"))
    log("fetched: " + json.dumps(info))
    if fatal:
        for w in warnings:
            log("warning: " + w)
        for f in fatal:
            log("error: " + f)
        log("nothing written.")
        return 2

    data["updated"] = now.isoformat(timespec="seconds")
    data["today"] = {"date": today, "usd": usd, "fx": fx}
    data["src"] = SRC
    # One gold point per day (Taiwan date). Sunday morning in Taiwan has no new trading since Saturday's point.
    if now.weekday() != 6:
        point = [today, usd["XAU"], fx["TWD"]]
        data["gold"] = [g for g in data["gold"] if g[0] < today] + [point]

    for w in warnings:
        log("warning: " + w)
    if not valid_file(data):
        log("result failed the file check; nothing written.")
        return 2
    out = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    print(json.dumps({"today": data["today"], "last_points": data["gold"][-3:], "points": len(data["gold"])}, ensure_ascii=False))
    if a.dry_run:
        log("--dry-run: nothing written.")
        return 0
    tmp = a.file + ".tmp"
    with open(tmp, "w") as f:
        f.write(out)
    json.load(open(tmp))  # parse once more before replacing
    os.replace(tmp, a.file)
    log(f"wrote {a.file} ({len(out) / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
