// ── sources.js ────────────────────────────────────────────
// Where the live price comes from, ported from the firmware's sources.cpp /
// net_price.cpp. A source is any keyless HTTPS JSON API plus dotted paths that
// say where its numbers live ("lastPrice", "result.XBTUSDT.c.0"), so one parser
// covers every exchange, including ones the user adds.
//
// Candle history is separate and always comes from Binance (see app.js).
(function (global) {
  'use strict';
  const BTC = global.BTC = global.BTC || {};
  const sources = BTC.sources = {};

  sources.MAX = 24;
  sources.FIELDS = Object.freeze(['title', 'url', 'price', 'change', 'high', 'low', 'open']);
  const LIMITS = { title: 20, url: 300, path: 80 };

  const src = (title, url, price, change, high, low, open) =>
    Object.freeze({ title, url, price, change, high, low, open });

  // `change` must already be a percent. Bybit and Bitget report a fraction
  // under a similar name, and Coinbase/OKX report none, so those give `open`
  // (the price 24h ago) instead and extract() works the percentage out.
  // Kraken has neither: its `o` is today's UTC open, which the firmware uses
  // and which can be off by several percent or even have the wrong sign. With
  // both left empty, app.js compares against Binance's price 24h ago.
  sources.DEFAULTS = Object.freeze([
    src('Binance', 'https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT',
      'lastPrice', 'priceChangePercent', 'highPrice', 'lowPrice', ''),
    src('Kraken', 'https://api.kraken.com/0/public/Ticker?pair=XBTUSDT',
      'result.XBTUSDT.c.0', '', 'result.XBTUSDT.h.1', 'result.XBTUSDT.l.1', ''),
    src('Bybit', 'https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT',
      'result.list.0.lastPrice', '', 'result.list.0.highPrice24h', 'result.list.0.lowPrice24h', 'result.list.0.prevPrice24h'),
    src('Bitget', 'https://api.bitget.com/api/v2/spot/market/tickers?symbol=BTCUSDT',
      'data.0.lastPr', '', 'data.0.high24h', 'data.0.low24h', 'data.0.open'),
    src('Gate.io', 'https://api.gateio.ws/api/v4/spot/tickers?currency_pair=BTC_USDT',
      '0.last', '0.change_percentage', '0.high_24h', '0.low_24h', ''),
    src('Bitstamp', 'https://www.bitstamp.net/api/v2/ticker/btcusd/',
      'last', 'percent_change_24', 'high', 'low', ''),
    src('Bitkub', 'https://api.bitkub.com/api/v3/market/ticker?sym=BTC_USDT',
      '0.last', '0.percent_change', '0.high_24_hr', '0.low_24_hr', ''),
    // not in the firmware; kept because the v1 page offered them
    src('Coinbase', 'https://api.exchange.coinbase.com/products/BTC-USD/stats',
      'last', '', 'high', 'low', 'open'),
    src('OKX', 'https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT',
      'data.0.last', '', 'data.0.high24h', 'data.0.low24h', 'data.0.open24h'),
  ]);

  // a source's identity is its URL; built-ins can be reordered and have their
  // paths edited, but not renamed, re-pointed or removed
  sources.builtin = url => sources.DEFAULTS.find(d => d.url === url) || null;

  sources.jsonPath = function jsonPath(root, path) {
    if (!path) return undefined;
    let cur = root;
    for (const seg of path.split('.')) {
      if (cur === null || typeof cur !== 'object' || !Object.hasOwn(cur, seg)) return undefined;
      cur = cur[seg];
    }
    return cur;
  };

  // '' / null / objects must read as "missing", not as Number('') === 0
  function num(root, path) {
    const v = sources.jsonPath(root, path);
    if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  // -> { price, change, high, low }, the last three null when not available
  sources.extract = function extract(json, s) {
    const price = num(json, s.price);
    if (price === null || price <= 0) throw new Error(`no price at "${s.price}"`);
    let change = num(json, s.change);
    if (change === null) {
      const open = num(json, s.open);
      if (open) change = (price / open - 1) * 100;
    }
    return { price, change, high: num(json, s.high), low: num(json, s.low) };
  };

  sources.fetch = async s => sources.extract(await BTC.fetchJSON(s.url), s);

  // ── validation ──────────────────────────────────────────
  sources.clean = function clean(s) {
    const out = {};
    for (const f of sources.FIELDS) out[f] = typeof s?.[f] === 'string' ? s[f].trim() : '';
    return out;
  };

  // returns a message for the user, or null when the source is fine
  sources.problem = function problem(s) {
    if (!s.title) return 'Give the source a name.';
    if (s.title.length > LIMITS.title) return `Keep the name to ${LIMITS.title} characters.`;
    if (s.url.length > LIMITS.url) return `Keep the URL to ${LIMITS.url} characters.`;
    let u;
    try { u = new URL(s.url); } catch { return 'Enter a full URL, starting with https://.'; }
    if (u.protocol !== 'https:') return 'The URL must start with https://.';
    if (u.username || u.password) return 'Remove the username and password from the URL.';
    if (!s.price) return 'Enter the path to the price, for example lastPrice.';
    for (const f of ['price', 'change', 'high', 'low', 'open']) {
      if (s[f].length > LIMITS.path) return `Keep each path to ${LIMITS.path} characters.`;
    }
    return null;
  };

  // -> { index, message } for the first bad entry, or null
  sources.listProblem = function listProblem(list) {
    if (!list.length) return { index: -1, message: 'Keep at least one source.' };
    if (list.length > sources.MAX) return { index: -1, message: `Keep the list to ${sources.MAX} sources.` };
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      const message = sources.problem(list[i]) || (seen.has(list[i].url) ? 'This URL is already in the list.' : null);
      if (message) return { index: i, message };
      seen.add(list[i].url);
    }
    return null;
  };

  // ── persistence ─────────────────────────────────────────
  sources.defaults = () => ({ list: sources.DEFAULTS.map(d => ({ ...d })), active: 0 });

  // Bad entries are dropped, built-in names restored, and any built-in missing
  // from the saved list (added in a later version) is appended.
  sources.normalize = function normalize(saved) {
    const list = [];
    for (const raw of Array.isArray(saved?.list) ? saved.list : []) {
      const s = sources.clean(raw);
      const b = sources.builtin(s.url);
      if (b) s.title = b.title;
      if (!sources.problem(s) && !list.some(x => x.url === s.url)) list.push(s);
    }
    for (const d of sources.DEFAULTS) {
      if (list.length < sources.MAX && !list.some(x => x.url === d.url)) list.push({ ...d });
    }
    const activeUrl = saved?.list?.[saved.active]?.url;
    return { list, active: Math.max(0, list.findIndex(s => s.url === activeUrl)) };
  };

  sources.load = function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(BTC.keys.sources));
      if (saved) return sources.normalize(saved);
      // first v2 run: carry over the exchange picked on the v1 page
      const old = localStorage.getItem(BTC.keys.exchange) || localStorage.getItem(BTC.keys.exchangeLegacy);
      const st = sources.defaults();
      st.active = Math.max(0, st.list.findIndex(s => s.title.toLowerCase() === old));
      return st;
    } catch { return sources.defaults(); }
  };

  sources.save = function save(st) {
    try { localStorage.setItem(BTC.keys.sources, JSON.stringify(st)); return true; } catch { return false; }
  };
})(window);
