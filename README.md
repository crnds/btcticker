```
 ██████╗██████╗ ███╗   ██╗    ████████╗██╗ ██████╗██╗  ██╗███████╗██████╗
██╔════╝██╔══██╗████╗  ██║    ╚══██╔══╝██║██╔════╝██║ ██╔╝██╔════╝██╔══██╗
██║     ██████╔╝██╔██╗ ██║       ██║   ██║██║     █████╔╝ █████╗  ██████╔╝
██║     ██╔══██╗██║╚██╗██║       ██║   ██║██║     ██╔═██╗ ██╔══╝  ██╔══██╗
╚██████╗██║  ██║██║ ╚████║       ██║   ██║╚██████╗██║  ██╗███████╗██║  ██║
 ╚═════╝╚═╝  ╚═╝╚═╝  ╚═══╝       ╚═╝   ╚═╝ ╚═════╝╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝
```

*Real-time BTC price ticker — static web app + Android APK, no server, no dependencies.*

<img src="docs/hero.png" width="720" alt="BTC Ticker showing the live Bitcoin price, candlestick chart and CDC strip">

*Works as a dedicated Bitcoin dashboard or always-on Bitcoin clock — mount any screen, open the browser, done.*

---

## Live

[**crnds.github.io/btcticker**](https://crnds.github.io/btcticker) — open in any browser, no install required.

---

## Android

[**Download the latest APK**](https://github.com/crnds/btcticker/releases/latest) — sideload on any Android device (API 24+).

Enable **Install unknown apps** in Android Settings, then open the APK to install.

> Upgrading from v1.9.0 or earlier? Those builds were debug-signed; v1.10.0 is the first release-signed build, so Android requires a one-time **uninstall → reinstall** (widgets need re-adding). Future updates install in place.

<img src="docs/widgets.jpg" width="480" alt="Android home screen showing four BTC widgets">

*Four widgets on a single home screen: the wide BTC Large (top-left) shows the full price with last-fetch time and % change; the compact BTC Small (top-right) gives a square glanceable price; the Combined Small (bottom-left) combines price and a mini CDC strip in one cell; and the CDC Large (bottom-right) shows the full 30-day EMA crossover chart. All update independently and share a background cache.*

---

## How It Works

```
price API (REST) ── every 1s–5m ──► app.js ──► price, 24h chip, range bar
                                      │
                                      ▼
Binance klines ── start / gaps ──► candles.js ──► chart.js (canvas)
```

The page layout, chart and settings are a port of the BTC app from the ESP32 "CYD" firmware. The browser polls the selected exchange's public API and builds the current candle from those prices. Candle history always comes from Binance, whichever price source is selected: 288 candles at startup, and only the missing ones after an outage or sleep. Each time a candle closes, the official one is fetched to replace the sampled one.

**Built to run unattended for weeks on weak hardware.** Text nodes are only touched when their value changes, the chart redraws only when its data, size or colours change, candles are saved on close and at most every 5 minutes, polling slows to once a minute while the page is hidden, and the page reloads itself daily at 4am local time.

---

## Price Sources

Pick one in **Settings → Price source**. All are plain REST requests from the browser.

| Source | Pair | 24h change |
|---|---|---|
| Binance, Gate.io, Bitkub | BTC/USDT | reported by the API |
| Bitstamp | BTC/USD | reported by the API |
| Bybit, Bitget, OKX | BTC/USDT | worked out from the price 24h ago |
| Coinbase | BTC/USD | worked out from the price 24h ago |
| Kraken | BTC/USDT | compared with Binance's price 24h ago (Kraken only reports today's UTC open) |

**Configure sources…** adds any keyless HTTPS JSON API (up to 24 sources). Paths are dotted, with numbers for list positions, for example `result.list.0.lastPrice`. Sources can be tested, reordered and removed. Built-in ones can be reordered and have their paths edited, but not renamed, re-pointed or removed. An API that doesn't allow cross-origin requests can't be used from a web page.

A failed request is retried after 1s, 2s, 4s … up to 60s.

---

## Display

```
┌────────────────────────────────────────────────────────────────┐
│ NO 0.4 LOW 0.6 MED 0.8 HIGH 1   21:37:05    F&G 38  Wed 16 Dec │
├────────────────────────────────────────────────────────────────┤
│ $104,888  (+6%)                                                │
│ 98,120 ├──────────────────●─────────────────────────┤ 105,310  │
│ [5m] 15m 30m 1h 4h 1d                      12h [24h] 7D 30D    │
│ 105,310 ───────────────────────────────────────────────────    │
│            candlestick chart                                   │
│ - - - - - - - - - - - - 104,888 - - - - - - - - - - - - - -    │
│  98,120 ───────────────────────────────────────────────────    │
│  ▄▄ ▂▂ ██ ▃▃ ▅▅ ██ ▄▄ ▂▂ ▇▇ ▅▅ ▃▃ ██ ▆▆ ▂▂ ▄▄ ▇▇ ██ ▃▃ ▅▅ ▄▄   │
├────────────────────────────────────────────────────────────────┤
│ ● LIVE BINANCE  LOAD 01%  HEAP 00%  STORE 00%       settings ⛶ │
└────────────────────────────────────────────────────────────────┘
```

Every row can be switched off in settings, and the chart grows into the space.

- **Price** is rounded to whole dollars. Its size is worked out from the number of digits (the font is fixed-width), so it never clips. *Large price* doubles it and drops the 24h change.
- **Range bar** shows where the price sits between the 24h low and high. Off by default.
- **Feed status** is judged against the fetch interval: `LIVE` up to 2 intervals + 3s, then `STALE 45S` in amber, and red after 4 intervals + 30s.
- **LOAD / HEAP / STORE** are the page's own busy time, JavaScript memory (Chromium only) and browser storage. A browser can't read the machine's real CPU or RAM.
- `F` or the footer button toggles fullscreen.

### Chart

Candle size and time range have buttons above the chart. Everything is also in settings.

| Setting | Options |
|---|---|
| Candle size | 5m, 15m, 30m, 1h, 4h, 1d |
| Time range | 12h, 24h, 7D, 30D |
| Style | Red/Green, Black/White, Line |

The chart shows between 12 and 288 candles. Choosing a pair outside that moves the other setting to the nearest one that fits: 7D with 5m candles becomes 7D with 1h, and 1d candles over 24h becomes 1d over 30D. The candle still forming is drawn hollow.

**CDC Action Zone** colours candles by EMA(12) / EMA(26) trend and draws both lines. It locks the chart to 1d candles over 30D, and restores your previous choice when switched off.

| Colour | Meaning |
|---|---|
| Green | uptrend, price above the fast EMA |
| Orange | uptrend, price slipped below the fast EMA |
| Red | downtrend, price below the fast EMA |
| Blue | downtrend, price back above the fast EMA |

A green dot under a candle marks a buy signal and a red dot above one a sell signal: the first green or red candle after the opposite signal.

**CDC strip** is the separate 30-day bar row under the chart, from `data/cdc.js`: bull bars grow up, bear bars hang down, height follows |EMA12 − EMA26|, today is at 40% opacity.

### Short and narrow screens

| Window | What changes |
|---|---|
| width ≤ 620px | fees move to their own row |
| height ≤ 340px | CDC strip is hidden |
| height ≤ 260px and width ≤ 620px | fees are hidden |
| height ≤ 260px | candle size and time range buttons are hidden (still in settings) |
| height ≤ 150px | range bar and fees are hidden |

Settings says so when a row is hidden for this reason.

---

## Clock, Night Mode & Brightness

The clock and date are **pinned to Asia/Bangkok**, whatever the machine's own timezone.

| Setting | Behaviour |
|---|---|
| **Brightness** | 1% to 100% |
| **Night schedule** | Red-only screen from 23:00 to 08:00 Bangkok time. Off by default. |
| **Force night mode** | Red-only screen at any hour |
| **Night brightness** | 1%, 10%, 20% or 30%, used instead of Brightness while night mode is active |
| **Night shift** | Off, Mild or Strong: less blue light. Night mode wins when both are on. |

All of these recalculate the page's 16 colours (`palette.js`) instead of laying a filter or a dark overlay over the page, which would make the browser re-composite the whole screen on every update.

---

## Android Widgets

Seven home screen widgets across three sizes. All show a live preview thumbnail in the widget picker, have an orange refresh button, and automatically reschedule their alarms after device reboot.

| Widget | Size | Refresh | Data source |
|---|---|---|---|
| BTC Large | 2×1 | 10 min | Binance REST |
| CDC Large | 2×1 | Daily | Kraken OHLC |
| BTC Small | 1×1 | 10 min | Binance REST |
| CDC Small | 1×1 | Daily | Kraken OHLC |
| Combined Large | 2×1 | 10 min (CDC lazy) | Binance + Kraken |
| Combined Small | 1×1 | 10 min (CDC lazy) | Binance + Kraken |
| Fear & Greed | 2×1 | Daily | CoinMarketCap |

### BTC Large (2×1)

```
┌──────────────────────────────────┐
│ 104,888                        ↻ │
│  at 23:24 (5m ago)          +6% │
└──────────────────────────────────┘
```

Price autoscales to fill the full widget height. % change and last-fetch time (absolute 24hr clock + relative age) overlaid at bottom-right.

### CDC Large (2×1)

```
┌──────────────────────────────────┐
│ CDC · at 23:24 (3h ago)        ↻ │
│ ▄▄▂▂██▃▃▅▅██▄▄▂▂▇▇▄▄▂▂██       │
└──────────────────────────────────┘
```

30-day EMA(12)/EMA(26) crossover strip. Green bars = bull, red bars = bear, today's bar at 40% opacity. Refreshes once daily; falls back to cached data when offline.

### BTC Small (1×1)

```
┌──────────────┐
│           ↻  │
│  104,888     │
│         +6%  │
└──────────────┘
```

Compact single-cell price widget. Same autoscaled price, % change overlaid bottom-right.

### CDC Small (1×1)

```
┌──────────────┐
│ CDC       ↻  │
│ ▄▂█▃▅█▄▂▇▄  │
│ ▅█▄▂▄█▅▂██  │
└──────────────┘
```

CDC strip squeezed into a single cell — 30 bars with no gaps to fit the full history.

### Combined Large (2×1)

```
┌─────────────────┬───────────────────────┐
│                 │ CDC · at 23:24 (3h ago)│
│    104,888      │ ▄▂█▃▅█▄▂▇▄          ↻ │
│           +6%   │ ▅█▄▂▄█▅▂██            │
└─────────────────┴───────────────────────┘
```

Combined widget — price on the left half, CDC strip on the right half, 50/50 split. Price refreshes every 10 minutes; CDC re-fetches only when the cache is older than 12 hours.

### Combined Small (1×1)

```
┌──────────────┐
│  104,888  ↻  │
│         +6%  │
├──────────────┤
│ ▄▂█▃▅█▄▂▇▄  │
└──────────────┘
```

Compact single-cell combined widget — price with % change in the top half, CDC strip in the bottom half, 50/50 vertical split. Price refreshes every 10 minutes; CDC re-fetches only when the cache is older than 12 hours.

### Fear & Greed (2×1)

```
┌──────────────────────────────────┐
│ Fear & Greed                   ↻ │
│      ●                           │
│   ██ ██ ██ ██ ██                 │
│        15                        │
│    Extreme fear                  │
└──────────────────────────────────┘
```

Semicircular gauge with 5 colour-coded arc segments (red → orange → yellow → light green → green). A white dot marks the current value position on the arc. Fetches the [alternative.me Fear & Greed Index](https://alternative.me/crypto/fear-and-greed-index/) (keyless API) once daily; falls back to cached value when offline.

The value number is coloured by the same quintile bands as the arc:

| Range | Colour |
|---|---|
| 0–19 | `#ff1744` red |
| 20–39 | `#ff6d00` orange |
| 40–59 | `#ffeb3b` yellow |
| 60–79 | `#69f0ae` light green |
| 80–100 | `#00e676` bright green |

---

## CDC Data

Two-tier fallback so the strip always renders:

1. **`localStorage`** — cached for 1 hour after last read
2. **`data/cdc.js`** — bundled snapshot committed to the repo by CI, refreshed daily

There's no live client-side fetch to Kraken — `data/cdc.js` is always bundled with the app, so a browser-side fallback would never actually run. Refreshing the data means updating the committed file, which happens automatically:

```bash
python3 fetch_cdc.py
```

This only rewrites `data/cdc.js` when the blocks themselves changed, or the on-disk timestamp is more than ~20 hours old — pass `--force` to write unconditionally. See [Data Refresh Pipeline](#data-refresh-pipeline) below.

---

## Transaction Fees

Four priority tiers (No / Low / Med / High) shown in the top bar, sourced from mempool.space's [`/api/v1/fees/mempool-blocks`](https://mempool.space/docs/api/rest#get-mempool-blocks-fees) — each projected block holds ~10 min of pending transactions, and the median fee at a given block depth becomes that tier:

| Tier | Depth | ETA |
|---|---|---|
| High | 1st projected block | ~10 min |
| Med | 3rd projected block | ~30 min |
| Low | 6th projected block | ~1 hr |
| No | cheapest projected block | economy |

This gives genuinely fractional sat/vB values, unlike the whole-number `/fees/recommended` endpoint. Polled every 60s and cached in `localStorage` (shared with the dashboard) so the bar repaints instantly on load.

**Display rounding** happens client-side only — values ≥1 sat/vB round to a whole number, values below 1 round to 1 decimal (e.g. `0.27` → `0.3`). The fetched and cached values themselves always stay fractional-precise; only the on-screen text is rounded.

---

## Fear & Greed Index (Ticker)

Shown in the top bar (see [Display](#display)), coloured by quintile band (red → orange → yellow → light green → green). Unlike the Android widget (which uses the keyless alternative.me API), the ticker's reading comes from **CoinMarketCap**, which requires a private API key — so it's never fetched from the browser. Instead, a GitHub Actions workflow (`update-fng.yml`) fetches it server-side every 6 hours and commits the result to `data/fng.js`:

1. **`localStorage`** — cached for 1 hour after last read
2. **`data/fng.js`** — bundled snapshot committed by CI, refreshed 6-hourly
3. A reading older than 48 hours is flagged **stale** in the UI (dimmed, dotted underline) — a signal the refresh pipeline (e.g. the `CMC_API_KEY` secret) needs attention

To refresh the bundled snapshot manually (requires `CMC_API_KEY`):

```bash
CMC_API_KEY=xxxxxxxx python3 fetch_fng.py
```

Like `fetch_cdc.py`, this only writes when the reading actually changed or the on-disk stamp is stale enough to need refreshing — pass `--force` to write unconditionally.

---

## Data Refresh Pipeline

`fetch_cdc.py` and `fetch_fng.py` are run on a schedule by `.github/workflows/update-cdc.yml` (daily, 00:05 UTC) and `update-fng.yml` (every 6 hours), each committing straight to `main` as `github-actions[bot]`.

Both scripts skip the write — and so skip the commit — unless the data actually changed:

- **Semantic fields only.** `fetch_cdc.py` compares the `blocks` array; `fetch_fng.py` compares `value` and `classification`. The `generated` wall-clock stamp is deliberately excluded from that comparison (every run would otherwise "change" the file) but is never dropped from the payload itself — `db.html` anchors its CDC day labels and both pages' staleness checks to it.
- **A ~20 hour heartbeat** forces a write even with no semantic change, so the on-disk stamp can't go stale enough to make a healthy pipeline look broken under the 24h/48h freshness checks described above.
- **`--force`** on either script bypasses the guard entirely.

The two workflows share a `concurrency: data-commit` group (they queue rather than cancel each other — a cancelled run would silently drop a data point) and retry a rejected `git push` by rebasing onto `origin/main`, up to 3 times, since GitHub's scheduler routinely runs these jobs hours late and the two crons are only 5 minutes apart.

Both fetch scripts retry transient network failures with exponential backoff before giving up.

---

## Testing

```bash
npm test           # everything
npm run test:js    # just the page logic
```

No dependencies to install: Node's built-in test runner for the page logic, Python's `unittest` for the fetch scripts.

- **`tests/js/`** — candle building and gap repair, CDC zones, settings rules, source parsing and validation, palette conversion.

- **`tests/test_ema.py`** — golden-vector tests for `fetch_cdc.py`'s EMA recurrence and its 30-block builder, against a frozen fixture (`tests/fixtures/ema_golden.json`) that is never regenerated from the implementation under test.
- **`tests/test_freshness.py`** — tests for the `should_write()` commit-spam guard described above.
- **`tests/test_data_files.py`** — smoke tests on the committed `data/cdc.js` / `data/fng.js` artefacts.

`.github/workflows/ci.yml` runs this suite plus a version-consistency check (`package.json` vs `package-lock.json` vs `android/app/build.gradle`) on every push and pull request.

---

## Building the Android APK

Requires [Android Studio](https://developer.android.com/studio).

```bash
# 1. Stage web assets into www/ and sync the Android project
npm run sync:android

# 2. Open in Android Studio
npx cap open android

# 3. Build → Build APK(s) → app-debug.apk
```

`npm run sync:android` stages `index.html`, `db.html`, `style.css`, the scripts, `assets/` and `data/` into the gitignored `www/` directory (Capacitor's `webDir`, per `capacitor.config.json`) and then runs `npx cap sync android`. It shares its file list with `npm run build` (below), so the Cloudflare output and the Android bundle can't drift out of sync with each other — see [Deployment](#deployment).

### Release build

Release builds are signed and minified (R8). Signing material lives in
`android/keystore.properties` + `android/btcticker-release.keystore` — both
gitignored, **back them up**; losing the keystore means users must uninstall
and reinstall to upgrade.

```bash
cd android && ./gradlew assembleRelease
# → app/build/outputs/apk/release/app-release.apk
```

If `keystore.properties` is absent the release build falls back to unsigned.
To regenerate signing material:

```bash
keytool -genkeypair -keystore android/btcticker-release.keystore \
  -alias btcticker -keyalg RSA -keysize 2048 -validity 10000
# then write android/keystore.properties:
#   storeFile=btcticker-release.keystore
#   storePassword=…
#   keyAlias=btcticker
#   keyPassword=…
```

---

## Deployment

The web app has no build step of its own — `index.html`, `db.html`, `style.css` and the scripts are plain files you can open directly (see [Usage](#usage)). Three deployment targets share that source, each with its own packaging:

| Target | Command | Output | Notes |
|---|---|---|---|
| **GitHub Pages** | none — serves the repo root directly | — | what [crnds.github.io/btcticker](https://crnds.github.io/btcticker) runs |
| **Cloudflare Workers** | `npx wrangler deploy` | `dist/` | runs automatically on push; settings are in `wrangler.jsonc`, which also runs `npm run build`. Wrangler is pinned in `package.json` so a new release can't break the build |
| **Android APK** | `npm run sync:android` | `www/` → APK | `webDir` in `capacitor.config.json` is `www`, not `dist` — see [Building the Android APK](#building-the-android-apk) |

`npm run build` exists purely for Cloudflare: it copies only the web assets into `dist/`, which keeps `node_modules` and the rest of the repo out of the deployed site. Both `dist/` and `www/` are produced by the same `build:www` step, so they can never end up with a different file list between them.

---

## File Structure

```
btcticker/
├── index.html              — ticker page
├── style.css               — layout, font, responsive rules
├── shared.js               — logic shared with db.html: fetch-with-timeout, storage keys, F&G ramp/staleness, fee tiers, CDC bar scaling
├── palette.js              — the 16 colours, night mode, night shift, brightness
├── candles.js              — candle engine, gap repair, CDC Action Zone calculation
├── sources.js              — price source list, JSON paths, validation
├── settings.js             — settings rules, settings panel, source editor
├── chart.js                — canvas chart
├── app.js                  — wires it all together: polling, rendering, timers
├── db.html                 — dashboard: CDC stats + fee tiers + price history
├── fetch_cdc.py            — fetches daily OHLC from Kraken, writes data/cdc.js (only when it changed — see Data Refresh Pipeline)
├── fetch_fng.py            — fetches CoinMarketCap Fear & Greed index, writes data/fng.js (same write-guard)
├── tests/                  — test suites (`npm test`)
│   ├── js/                 — page logic (Node's built-in test runner)
│   ├── fixtures/ema_golden.json — frozen EMA/CDC-block golden vectors, shared with the Android test below
│   ├── test_ema.py         — calc_ema() + block-builder golden-vector tests
│   ├── test_freshness.py   — should_write() commit-spam guard tests
│   └── test_data_files.py  — smoke tests on the committed data/*.js files
├── data/
│   ├── cdc.js              — bundled CDC data (the only tier the browser actually reads)
│   └── fng.js              — bundled Fear & Greed snapshot (ditto)
├── assets/
│   ├── jetbrains-mono-800.woff2 — self-hosted UI font, price weight (17.4 KB, ASCII subset)
│   └── jetbrains-mono-400.woff2 — same face, label weight (17.4 KB, ASCII subset)
├── install.sh              — Linux kiosk installer (browser launcher + autostart)
├── .github/workflows/
│   ├── ci.yml              — runs the test suite + a version-consistency check on push/PR
│   ├── update-cdc.yml      — daily GitHub Actions refresh of data/cdc.js
│   └── update-fng.yml      — 6-hourly GitHub Actions refresh of data/fng.js
├── docs/                   — README screenshots
├── android/                — Capacitor Android project (build APK in Android Studio)
│   └── app/src/main/java/com/btcticker/app/
│       ├── BaseWidgetProvider.java        — shared alarm/refresh/fetch plumbing
│       ├── BinanceApi.java                — BTCUSDT ticker fetch + prefs cache
│       ├── KrakenCdc.java                 — CDC blocks fetch/cache + strip renderer
│       ├── Http.java                      — small HTTP response reader
│       ├── PriceWidgetProvider.java       — BTC Large widget (2×1)
│       ├── CdcWidgetProvider.java         — CDC Large widget (2×1)
│       ├── PriceWidgetSmallProvider.java  — BTC Small widget (1×1)
│       ├── CdcWidgetSmallProvider.java    — CDC Small widget (1×1)
│       ├── CombinedWidgetProvider.java    — Combined Large widget (2×1)
│       ├── MiniCombinedWidgetProvider.java — Combined Small widget (1×1)
│       ├── FearGreedWidgetProvider.java   — Fear & Greed widget (2×1)
│       └── BootReceiver.java              — reschedules alarms after reboot
├── capacitor.config.json   — Capacitor config (webDir: www)
├── wrangler.jsonc          — Cloudflare Workers config (serves dist/)
├── package.json            — build/test scripts + Capacitor dependencies
├── package-lock.json
└── CTD.MD                  — design notes for a possible ESP32/CYD firmware port
```

---

## Usage

Open `index.html` directly in a browser. No build step or server required.

```bash
open index.html         # macOS
xdg-open index.html     # Linux
```

For kiosk / fullscreen display:

```bash
# Chromium
chromium-browser --kiosk index.html

# Firefox
firefox --kiosk index.html
```

`install.sh` builds the full kiosk setup for Linux: a dedicated Firefox profile at `.firefox-kiosk/` (with low-memory / low-write prefs, no session restore, no disk cache), a launcher at `~/.local/bin/btcticker-kiosk`, and an XDG autostart entry. With Chromium, the launcher uses your normal Chromium profile. Re-running the script is idempotent; delete `.firefox-kiosk/` to reset the kiosk profile.

---

## Local Storage Keys

Everything here survives closing the browser and restarting the computer. Settings are lost only if the browser throws its storage away: a private or incognito window, or a "clear data on exit" option. They are also separate for each browser and each address, so the GitHub Pages site, the Cloudflare site and a local copy each keep their own.

| Key | Contents |
|---|---|
| `btcticker_v2_settings` | All settings, as option indexes |
| `btcticker_v2_sources` | Price source list and the selected one |
| `btcticker_v2_candles_<seconds>` | Candles, one entry per candle size |
| `btcticker_v2_fees` | Mempool fee tiers cache (60s TTL), shared with the dashboard |
| `btcticker_v1_history` | Price snapshots for the dashboard (rolling 24h) |

On the first v2 run, the exchange and show/hide choices from v1 (`btcticker_v1_exchange`, `btcticker_v1_visibility`) are carried over. The old keys are left in place.

The older `btcticker_v1_cdc` and `btcticker_v1_fng` cache keys are no longer written: `data/cdc.js` and `data/fng.js` are always bundled and loaded before `app.js`, so the ticker reads the CDC blocks and F&G index straight from `window.LOCAL_CDC` / `window.LOCAL_FNG`.

`shared.js` (`window.BTC.keys`) is the single source of truth for every key name.

---

## Font

**JetBrains Mono**, self-hosted at two weights — `assets/jetbrains-mono-800.woff2` (the price and the 24h change) and `assets/jetbrains-mono-400.woff2` (every label). No external font requests on load; both are preloaded ahead of `style.css`, the 800 first since it's the text that has to paint.

Both files are subset to printable ASCII plus `…` and `—` (17.4 KB each, 35.0 KB total, against 13.7 KB for the single Bebas Neue file this replaced). `font-display: block` on both is deliberate — see `OPUS-PLAN.md`.

A side benefit of the fallback chain being `ui-monospace, monospace`: SF Mono, Menlo and Roboto Mono all use the same 0.60 em advance, so if the woff2 never arrives the price still fits the row exactly rather than clipping. Under Bebas the fallback rendered 40–50% wider.

One family covers the whole ticker page. `db.html` is deliberately *not* included; it remains its own `system-ui` design system.

The price size depends on the face: `--adv` in `#price-row` is its digit advance (0.60 em). A face with a different advance would mis-fit the price.

---

## Data Sources & Credits

BTC Ticker has no backend of its own — every number on screen is fetched straight from a public API. Thanks to these providers for making free market data available:

| Provider | Used for |
|---|---|
| [Binance](https://www.binance.com) | Default live price, all candle history, and the Android widgets' price |
| [Kraken](https://www.kraken.com) | Live price, and the daily candles behind the CDC strip |
| [Bybit](https://www.bybit.com), [Bitget](https://www.bitget.com), [Gate.io](https://www.gate.io), [Bitstamp](https://www.bitstamp.net), [Bitkub](https://www.bitkub.com), [Coinbase](https://www.coinbase.com), [OKX](https://www.okx.com) | Live price |
| [mempool.space](https://mempool.space) | Transaction fee tiers, via their [mempool-blocks endpoint](https://mempool.space/docs/api/rest#get-mempool-blocks-fees) |
| [CoinMarketCap](https://coinmarketcap.com) | Fear & Greed Index for the ticker (fetched server-side only, via a private API key) |
| [Alternative.me](https://alternative.me/crypto/fear-and-greed-index/) | Fear & Greed Index for the Android widget (keyless, public endpoint) |

None of these providers endorse or are affiliated with this project — they're credited here simply because this app couldn't exist without their free, public data. In return, BTC Ticker tries to be a good citizen of each API: requests are read-only, only the selected source is polled, and failed requests back off exponentially.

---

## Changelog

### v2.0.0
- **New ticker page**, ported from the ESP32 firmware's BTC app: candlestick chart (6 candle sizes, 4 ranges, 3 styles), CDC Action Zone, 24h range bar, date, large price, night shift, brightness, system monitor and a settings panel.
- **Price sources**: Bybit, Bitget, Gate.io and Bitkub added, plus your own. Prices are polled over REST; the WebSocket code is gone.
- The price is shown in whole dollars, without decimals.
- **Fixed**: price history for the dashboard kept 24 days instead of 24 hours.

### v1.12.0
- **Layout**: the fee bar moved from centre-top to the top-left (beside the `···` menu button); the F&G and 24H badges moved from below the price to the top-right (beside the fullscreen button) — both now live in a single in-flow `#topbar` row instead of absolutely-positioned overlays, so nothing can collide. CDC strip and the F&G/24H badges enlarged.
- **Correctness**: `[hidden]` now actually hides the F&G/24H badges (an author `display` rule was silently overriding the browser default, leaving an empty pill on screen); fixed a WebSocket exchange-switch race where a stale `await` continuation could write the previous exchange's 24h change onto the new one; a corrupt/malformed `localStorage` history entry can no longer strand the kiosk at boot; settings-menu toggles for TX Fees/CDC Strip now go disabled (with a tooltip) instead of silently doing nothing when a short viewport has folded them away via container query.
- **Performance**: the CDC strip repaints via a `ResizeObserver` instead of polling `clientHeight` on a debounced window resize (fixes a bug where a height change with no window resize — e.g. a container-query fold — could bake in 1px-tall bars); repeated CDC re-renders with identical data are now skipped via a signature check; the clock ticks once a minute, minute-aligned, instead of every second; fee/CDC network activity pauses while the tab is hidden and catches up on return; the display font is preloaded and all scripts load with `defer`.
- **Refactor**: extracted `shared.js` — fetch-with-timeout, storage keys, the Fear & Greed colour ramp, mempool fee-tier derivation, and CDC bar-height scaling, all previously duplicated between `app.js` and `db.html` (in one case with three separate copies of the same colour ramp). Removes ~115 duplicated lines and closes a drift risk between the ticker's and dashboard's CDC-strip renderers. Also deleted the dead Kraken CDC REST fallback and its `calcEMA()` in `app.js` — unreachable, since `data/cdc.js` is always bundled and always satisfies the tier ahead of it.
- **CI/data pipeline**: `fetch_cdc.py`/`fetch_fng.py` now only commit when the underlying reading actually changed, or a ~20h heartbeat requires a refresh — previously every scheduled run committed regardless, even when nothing had changed. Added retry-with-backoff to both fetches. The two GitHub Actions workflows now share a `concurrency` group and retry a rejected push by rebasing, since their schedules are 5 minutes apart and GitHub's scheduler routinely runs them hours late.
- **Tests**: added a stdlib-only `unittest` suite — EMA golden-vector tests (`fetch_cdc.calc_ema`), tests for the new commit-spam guard, and smoke tests on the committed `data/*.js` files — plus a CI workflow that runs it and checks `package.json`/`package-lock.json`/`build.gradle` version numbers agree.

### v1.11.1
*(Tagged as a patch; in substance a minor release — 21 commits.)*
- Added mempool.space transaction fee tiers (No/Low/Med/High) to both the ticker and the dashboard, with fluid `min(vw, vh)`-scaled sizing and fractional display rounding.
- Added per-metric show/hide toggles to the settings menu (TX Fees, F&G Index, 24H % Change, CDC Strip).
- Added a Bangkok-time wall clock and Night Mode (23:00–08:00 schedule toggle + a force-on toggle), rendered via an SVG `feColorMatrix` red filter.
- Reworked the layout onto CSS grid + container queries to fix collisions on small windows; retuned the price sizing formula.
- Moved the WS-Status indicator to the bottom-right and made it a static (non-animated) dot to cut rendering cost; switched fixed UI chrome to absolute positioning to reduce GPU compositor layers on low-power kiosk hardware.
- Fixed Bitstamp's 24h change to derive from local price history instead of a REST endpoint that started returning bot-protection challenge pages.
- Fixed an Android widget boot-lifecycle issue and a divide-by-zero in the widget code.
- Added the Cloudflare Pages build script (`npm run build`) to isolate the deployed web assets from `node_modules`.

### v1.11.0 — dashboard redesign & 6-hourly Fear & Greed
- Fear & Greed Index sourced from CoinMarketCap via a server-side-fetched, committed data file (`fetch_fng.py`, `update-fng.yml`) — shown above the 24h change in the ticker and as its own section on the dashboard.
- Refresh cadence moved from daily to every 6 hours, to track CMC's intraday index movement.
- A Fear & Greed reading older than 48 hours is now flagged **stale** in the UI (dimmed, dotted underline) instead of being served silently.
- Dashboard redesign: compact 1280×720 layout with a live Binance price poll in the header.
- Fixed the settings menu wrapping the dashboard link onto its own line after the button/anchor menu refactor.

### v1.10.0
- **Security**: removed the hardcoded CoinMarketCap API key — Fear & Greed widget now uses the keyless [alternative.me](https://alternative.me/crypto/fear-and-greed-index/) API; widget receivers are no longer exported (third-party apps can't trigger refresh fetches); release builds are now signed and R8-minified (`android/keystore.properties`, gitignored); `allowBackup` disabled.
- **Android refactor**: extracted `BaseWidgetProvider` + `BinanceApi`/`KrakenCdc`/`Http` helpers — 1,933 → ~950 lines across the widget code. Refresh broadcasts now use `goAsync()` so updates aren't killed mid-fetch; all network failures are logged (`btcticker.widget` tag); connections closed via try-with-resources.
- **Fetch dedupe**: widget families sharing a data source reuse a fetch made within the last 60 s — multiple widgets (or a boot restart) trigger one Binance/Kraken call instead of four; manual tap always forces a fresh fetch.
- Failed CDC fetch with no cache now shows "CDC · failed" instead of being stuck on "fetching…"; manual refresh no longer wipes the displayed price; small widgets expose data age via accessibility content description; Fear & Greed value colour now uses the same quintile bands as the arc (Neutral 50 is yellow, not green).
- **Ticker fixes**: WebSocket backoff actually backs off now (was resetting to 1 s on every retry); pending reconnect timers cleared on exchange switch; price history is no longer fabricated while the socket is down; cached prices show their real age on load; CDC strip shows an error state when all data tiers fail.
- **Conventions**: single `STATE` object, CSS custom-property tokens in `style.css`, `prefers-reduced-motion` support, visible focus rings, keyboard-accessible exchange menu (real buttons + ARIA), localStorage keys versioned to `btcticker_v1_*` with automatic migration.
- **Pipeline**: `fetch_cdc.py` validates the Kraken response (error field, ≥56 candles) and writes atomically; GitHub Actions pinned to commit SHAs; `install.sh` is idempotent and runs `apt-get update` first.

### v1.9.0
- **Widget picker previews**: All 7 widgets now show high-quality, representative preview thumbnails in the Android widget selection screen (long-press home → Widgets).
- Removed the generic app launcher icon as `previewImage` fallback across all widget providers — was displaying the wrong icon on many devices and launchers.
- Significantly improved the Fear & Greed preview layout to include the 5 colour-coded arc segments, position indicator dot, value, classification label, and timestamp — now visually matches the actual rendered gauge.
- Widgets no longer appear blank or empty on first placement from the picker: added immediate skeleton states (`—` for prices, `CDC · –` for strips, etc.) in `onUpdate` before network fetches complete.
- Added missing default `—` placeholder to the Combined Large (2×1) price pane.
- Fixed incorrect "1×1" comment for the Fear & Greed widget in `AndroidManifest.xml`.
- Added `android/.idea/` to `.gitignore` (prevented IDE files from leaking into the repo).
- Minor preview layout polish (refresh button sizes, padding, and positioning for better visual parity with runtime widgets).

### v1.8.0
- Added Fear & Greed widget (2×1) — semicircular gauge with 5 colour-coded segments, white dot indicator, and value/label rendered as a Canvas bitmap; fetches CoinMarketCap Fear & Greed Index once daily

### v1.7.0
- Renamed all six widget picker labels: BTC Large, BTC Small, CDC Large, CDC Small, Combined Large, Combined Small
- Fixed 2×1 widget grid size: `minWidth` corrected from 180dp to 110dp — was occupying 3 columns instead of 2 on POCO and Samsung launchers
- Last-fetch time now shows absolute 24hr clock + relative age: `at 23:24 (5m ago)`
- Last-fetch time colour changed to white (#ffffff) across all widgets
- Fixed missing initial label text on CDC Small widget (showed blank until first alarm)
- Added missing `minResizeWidth`/`minResizeHeight` to Combined Small widget info

### v1.6.0
- Added 1×1 BTC Mini widget — price in the top half, CDC strip in the bottom half, 50/50 vertical split

### v1.5.0
- Refresh button restored to original orange (#F4620E) and original sizes (24dp / 28dp / 20dp / 24dp) across all widgets

### v1.4.0
- Audit fixes: added `textSize` fallback on price widgets for API 24–25 compatibility; added `—` placeholder on 1×1 price widget initial state
- BootReceiver refactored — each of the 5 providers restarts independently with isolated error handling
- Combined widget (BTC + CDC) crash fix: replaced unsupported `<View>` divider with `<TextView>` for RemoteViews compatibility

### v1.3.0
- Added 1×1 BTC Price widget
- Added 1×1 CDC widget
- Added 2×1 BTC + CDC combined widget
- All 5 widgets have live preview thumbnails in the widget picker

### v1.2.0
- Widget picker thumbnails (previewLayout) for BTC Ticker and CDC Strip
- Renamed widget picker labels to "BTC Ticker" and "CDC Strip"

### v1.1.0
- BTC Ticker home screen widget (2×1) — Binance price, 10-min auto-refresh
- CDC Strip home screen widget (2×1) — Kraken OHLC, daily auto-refresh
- BootReceiver to reschedule alarms after device reboot
