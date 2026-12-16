// ── candles.js ────────────────────────────────────────────
// Candle engine, ported from the firmware's candles.cpp + the CDC Action Zone
// half of drawChart() in ui.cpp. No DOM in here, so tests/js can run it in Node.
//
// A store is { sec, closed: [candle…] ascending, forming: candle|null } and a
// candle is { t, o, h, l, c } with t = open time in UTC seconds, always a
// multiple of `sec`.
(function (global) {
  'use strict';
  const BTC = global.BTC = global.BTC || {};
  const candles = BTC.candles = {};

  candles.MAX = 288;   // most candles any size/range pair shows (5m x 24h)

  candles.create = sec => ({ sec, closed: [], forming: null });

  function isCandle(k, sec) {
    return !!k && [k.t, k.o, k.h, k.l, k.c].every(Number.isFinite) &&
      k.t > 0 && k.t % sec === 0 && k.l > 0 &&
      k.h >= Math.max(k.o, k.c) && k.l <= Math.min(k.o, k.c);
  }

  // insert or overwrite by open time; out-of-order writes are fine
  candles.setClosed = function setClosed(store, k) {
    if (!isCandle(k, store.sec)) return;
    const a = store.closed;
    let i = a.length;
    while (i > 0 && a[i - 1].t > k.t) i--;
    if (i > 0 && a[i - 1].t === k.t) a[i - 1] = k;
    else a.splice(i, 0, k);
    if (a.length > candles.MAX) a.splice(0, a.length - candles.MAX);
  };

  // Feed one live price. Returns true when this price closed a candle.
  // Call it only with prices that just arrived. The firmware also ticks on the
  // last known price while offline, which writes flat candles over the outage
  // and hides it from gap repair; leaving a hole lets backfill fill it properly.
  candles.tick = function tick(store, price, nowSec) {
    if (!(price > 0)) return false;
    const t = Math.floor(nowSec / store.sec) * store.sec;
    const f = store.forming;
    if (f && t < f.t) return false;             // clock stepped backwards
    if (f && t === f.t) {
      f.h = Math.max(f.h, price);
      f.l = Math.min(f.l, price);
      f.c = price;
      return false;
    }
    if (f) candles.setClosed(store, f);
    store.forming = { t, o: price, h: price, l: price, c: price };
    return !!f;
  };

  // How many buckets "now" is past the newest closed candle. 1 is normal (only
  // the forming one is open); more means closes were missed.
  candles.gap = function gap(store, nowSec) {
    const last = store.closed[store.closed.length - 1];
    return last ? Math.floor(nowSec / store.sec) - last.t / store.sec : Infinity;
  };

  // Binance klines: [[openMs, "o", "h", "l", "c", …], …], newest still forming
  candles.parseKlines = function parseKlines(rows, sec) {
    if (!Array.isArray(rows)) return [];
    return rows
      .map(r => ({ t: Math.floor(r[0] / 1000), o: +r[1], h: +r[2], l: +r[3], c: +r[4] }))
      .filter(k => isCandle(k, sec));
  };

  candles.backfill = function backfill(store, list) {
    if (!list.length) return;
    const newest = list[list.length - 1];
    for (const k of list.slice(0, -1)) candles.setClosed(store, k);
    // a response that left just before a bucket boundary can be older than the
    // candle already forming here; then its last row is simply a closed one
    if (!store.forming || newest.t >= store.forming.t) store.forming = { ...newest };
    else candles.setClosed(store, newest);
  };

  // closed + forming, oldest first, without holes
  candles.all = store => store.forming ? [...store.closed, store.forming] : store.closed.slice();

  // Exactly `count` slots ending at the forming candle; a missing candle is null
  // so the chart shows the hole instead of silently closing it up.
  candles.visible = function visible(store, count) {
    const list = candles.all(store);
    if (!list.length) return [];
    const end = list[list.length - 1].t;
    const byTime = new Map(list.map(k => [k.t, k]));
    return Array.from({ length: count }, (_, i) => byTime.get(end - (count - 1 - i) * store.sec) || null);
  };

  // ── persistence ─────────────────────────────────────────
  candles.serialize = store => JSON.stringify(
    candles.all(store).map(k => [k.t, k.o, k.h, k.l, k.c]));

  // Anything malformed is dropped candle by candle and becomes a gap. The last
  // one comes back as `forming`; tick() or backfill() closes it if it's old.
  candles.deserialize = function deserialize(raw, sec) {
    const store = candles.create(sec);
    let rows;
    try { rows = JSON.parse(raw); } catch { return store; }
    if (!Array.isArray(rows)) return store;
    for (const r of rows) {
      if (Array.isArray(r)) candles.setClosed(store, { t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] });
    }
    store.forming = store.closed.pop() || null;
    return store;
  };

  // ── CDC Action Zone V3 ──────────────────────────────────
  // EMA(12) / EMA(26) on close. bull = fast >= slow; strong = price confirms the
  // trend (beyond the fast EMA on the trend's side). That gives four colours:
  //   bull+strong green | bull+weak orange | bear+strong red | bear+weak blue
  // buy / sell fire on the first green / red bar, but only if the previous
  // signal was the opposite one, so a wobble doesn't repeat the dot.
  //
  // Pass the whole store, not just the visible bars: EMAs need history to
  // settle. Returns a Map keyed by candle open time.
  candles.zones = function zones(list) {
    const out = new Map();
    let fast, slow, wasGreen = false, wasRed = false, side = 0;
    list.forEach((k, i) => {
      if (i === 0) fast = slow = k.c;
      else {
        fast += (2 / 13) * (k.c - fast);
        slow += (2 / 27) * (k.c - slow);
      }
      const bull   = fast >= slow;
      const strong = bull ? k.c > fast : k.c < fast;
      const green  = bull && strong;
      const red    = !bull && strong;
      const turnedGreen = green && !wasGreen;
      const turnedRed   = red && !wasRed;
      out.set(k.t, { fast, slow, bull, strong, buy: turnedGreen && side < 0, sell: turnedRed && side > 0 });
      if (turnedGreen) side = 1;
      else if (turnedRed) side = -1;
      wasGreen = green;
      wasRed = red;
    });
    return out;
  };
})(window);
