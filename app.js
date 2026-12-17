// ── app.js ────────────────────────────────────────────────
// The ticker page: wires the live price, candle engine, chart and settings
// together, and owns everything on screen. Ported from the ESP32 firmware's
// btc_ticker.ino + uiRender(); the fees, Fear & Greed and CDC strip come from v1.
//
// Layout is pure CSS. Nothing here computes positions; rows are shown or hidden
// and the chart fills what's left.
const $ = id => document.getElementById(id);
const C = BTC.candles;

const STATE = {
  settings: BTC.settings.load(),
  sources:  BTC.sources.load(),
  price: null, change: null, high: null, low: null,
  ref24h: null,        // Binance price 24h ago, for sources that report no change
  okAt: 0,             // when the last price arrived, 0 = never
  pollFailed: false,
  store: null,         // candle store for the current candle size
  history: BTC.history.load(),
  fearGreed: null,
  colors: null,
  mapColor: null,
};
const val = key => BTC.settings.value(STATE.settings, key);
const on  = key => !!STATE.settings[key];
const source = () => STATE.sources.list[STATE.sources.active];
const nowSec = () => Date.now() / 1000;

// Time spent in our own handlers since the last second tick, for the footer's
// LOAD figure (the firmware's CPU% is the same idea: busy time / elapsed time).
let busyMs = 0;
function timed(fn) {
  return (...args) => {
    const t = performance.now();
    try { return fn(...args); } finally { busyMs += performance.now() - t; }
  };
}

// only touch the DOM when the text changed; most ticks change nothing
function setText(el, text) { if (el.textContent !== text) el.textContent = text; }
const fmtInt = n => Math.round(n).toLocaleString('en-US');

// ── BANGKOK TIME ──────────────────────────────────────────
// Fixed to UTC+7 whatever the machine's timezone is. Thailand has no DST, so
// shifting the epoch is exact and far cheaper than Intl once a second.
const DAYS   = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = n => String(n).padStart(2, '0');
const bangkok = () => new Date(Date.now() + 7 * 3600_000);

function renderClock() {
  const d = bangkok();
  if (on('showClock')) {
    setText($('clock-hm'), `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`);
    setText($('clock-s'), `:${pad2(d.getUTCSeconds())}`);
  }
  if (on('showDate')) setText($('date'), `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`);
}

// ── COLORS ────────────────────────────────────────────────
function nightActive() {
  const h = bangkok().getUTCHours();
  return on('nightForce') || (on('night') && (h >= 23 || h < 8));
}

let paletteKey = '';
function updatePalette() {
  const night = nightActive();
  const state = { night, shift: val('nightShift'), level: night ? val('nightBri') : val('bri') };
  const key = JSON.stringify(state);
  if (key === paletteKey) return;
  paletteKey = key;
  STATE.mapColor = BTC.palette.mapper(state);
  STATE.colors = BTC.palette.resolve(state);
  BTC.palette.apply(STATE.colors, document.documentElement);
  renderFng();
  drawChart();
}

// ── PRICE ─────────────────────────────────────────────────
function renderPrice() {
  const row = $('price-row');
  const text = STATE.price === null ? '--' : fmtInt(STATE.price);
  setText($('price-val'), text);
  row.style.setProperty('--chars', Math.max(text.length, 6));
  row.classList.toggle('empty', STATE.price === null);

  const chip = $('chip');
  chip.hidden = on('largePrice') || (STATE.price !== null && (STATE.change === null || !on('change')));
  if (!chip.hidden) {
    if (STATE.price === null) {
      const down = STATE.pollFailed;
      setText(chip, down ? 'OFFLINE' : 'CONNECTING');
      chip.className = down ? 'offline' : 'idle';
    } else {
      // sign comes from the rounded value so -0.4% reads "0%", not "-0%"
      const pct = Math.round(STATE.change) || 0;
      setText(chip, `${pct > 0 ? '+' : ''}${pct}%`);
      chip.className = STATE.change >= 0 ? 'up' : 'down';
    }
  }

  const { price, high, low } = STATE;
  const ranged = price !== null && high !== null && low !== null && high > low;
  $('range-track').hidden = !ranged;
  setText($('range-low'), ranged ? fmtInt(low) : '');
  setText($('range-high'), ranged ? fmtInt(high) : '');
  if (ranged) {
    // the 24h window rolls, so a brand-new price can briefly sit outside it
    const f = Math.min(Math.max((price - low) / (high - low), 0), 1);
    $('range-dot').style.left = `${(f * 100).toFixed(2)}%`;
  }
}

const onPrice = timed(function onPrice(r) {
  const moved = r.price !== STATE.price;
  Object.assign(STATE, r, { okAt: Date.now(), pollFailed: false });
  if (r.change === null) {
    if (STATE.ref24h) STATE.change = (r.price / STATE.ref24h - 1) * 100;
    refreshRef24h();
  }
  if (C.tick(STATE.store, r.price, nowSec())) {
    saveCandles();
    // The candle that just closed was built from samples, so a spike between
    // two polls is missing from it. Fetch the real one; the short delay lets
    // Binance finalise it.
    backfill.verify = true;
    backfill.nextAt = Date.now() + 3000;
  }
  if (!STATE.history.length) snapshotHistory();
  renderPrice();
  renderFooter();
  if (moved || !drawn) drawChart();
  maybeEndSplash();
});

// The reference moves slowly, so one tiny request every 5 minutes is enough.
let refNextAt = 0;
async function refreshRef24h() {
  if (Date.now() < refNextAt) return;
  refNextAt = Date.now() + 5 * 60_000;
  try {
    const rows = await BTC.fetchJSON('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=1' +
      `&startTime=${Date.now() - BTC.DAY_MS}`);
    const [k] = C.parseKlines(rows, 60);
    if (k) STATE.ref24h = k.o;
  } catch {
    refNextAt = Date.now() + 30_000;
  }
}

// ── PRICE POLLING ─────────────────────────────────────────
// One request at a time. `pollId` retires the running chain when the source or
// interval changes, so a late answer from the old source is never shown.
const RETRY_MIN_MS = 1000, RETRY_MAX_MS = 60_000, HIDDEN_POLL_MS = 60_000;
let pollId = 0, pollTimer = 0, pollRetryMs = RETRY_MIN_MS;

async function poll(id) {
  let wait;
  const r = await BTC.sources.fetch(source()).catch(() => null);
  if (id !== pollId) return;
  if (r) {
    pollRetryMs = RETRY_MIN_MS;
    wait = val('priceIv');
  } else {
    wait = pollRetryMs;
    pollRetryMs = Math.min(pollRetryMs * 2, RETRY_MAX_MS);
    STATE.pollFailed = true;
    renderPrice();
    renderFooter();
  }
  // nobody is looking, but the dashboard still wants history snapshots
  if (document.hidden) wait = Math.max(wait, HIDDEN_POLL_MS);
  pollTimer = setTimeout(() => poll(id), wait);
  if (r) onPrice(r);   // last, so an error in rendering can't stop the polling
}

function restartPolling() {
  clearTimeout(pollTimer);
  pollRetryMs = RETRY_MIN_MS;
  poll(++pollId);
}

// ── CANDLES ───────────────────────────────────────────────
const candleKey = sec => BTC.keys.candles + sec;
const SAVE_MS = 5 * 60_000;   // plus on every close; easy on kiosk flash storage
let savedAt = Date.now();

function saveCandles() {
  savedAt = Date.now();
  if (!C.all(STATE.store).length) return;
  try { localStorage.setItem(candleKey(STATE.store.sec), C.serialize(STATE.store)); } catch {}
}

// busyFor: the store a request is running for. Not a plain flag, so switching the
// candle size doesn't have to wait for the old size's request to finish.
const backfill = { done: false, busyFor: null, verify: false, nextAt: 0, retryMs: RETRY_MIN_MS };

function loadStore() {
  const sec = val('candleIv');
  let raw = null;
  try { raw = localStorage.getItem(candleKey(sec)); } catch {}
  STATE.store = C.deserialize(raw, sec);
  Object.assign(backfill, { done: false, verify: false, nextAt: 0, retryMs: RETRY_MIN_MS });
}

// Called every second; does something only on startup, after missed closes, and
// once after each close. The whole store is always loaded, not just the visible
// range: range changes need no request and the CDC EMAs get enough history.
async function maybeBackfill() {
  const store = STATE.store;
  if (backfill.busyFor === store || Date.now() < backfill.nextAt) return;
  const gap = C.gap(store, nowSec());
  if (backfill.done && gap <= 1 && !backfill.verify) return;

  const limit = backfill.done ? Math.min(gap + 2, C.MAX) : C.MAX;
  const interval = BTC.settings.ROWS.find(r => r.key === 'candleIv').options[STATE.settings.candleIv];
  backfill.busyFor = store;
  try {
    const rows = await BTC.fetchJSON(
      `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=${interval}&limit=${limit}`);
    if (store !== STATE.store) return;        // candle size changed meanwhile
    const list = C.parseKlines(rows, store.sec);
    if (list.length < 2) throw new Error('short klines response');
    timed(() => {
      C.backfill(store, list);
      Object.assign(backfill, { done: true, verify: false, retryMs: RETRY_MIN_MS, nextAt: 0 });
      // still behind (clock off, or Binance is late with the new candle):
      // try again soon, not every second
      if (C.gap(store, nowSec()) > 1) backfill.nextAt = Date.now() + 15_000;
      saveCandles();
      drawChart();
      maybeEndSplash();
    })();
  } catch {
    if (store !== STATE.store) return;
    backfill.nextAt = Date.now() + backfill.retryMs;
    backfill.retryMs = Math.min(backfill.retryMs * 2, RETRY_MAX_MS);
  } finally {
    if (backfill.busyFor === store) backfill.busyFor = null;
  }
}

// ── CHART ─────────────────────────────────────────────────
const canvas = $('chart');
let drawQueued = false, drawn = false;

function drawChart() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(timed(() => {
    drawQueued = false;
    const dpr = window.devicePixelRatio || 1;
    BTC.chart.fit(canvas, dpr);
    const range = BTC.chart.draw(canvas, {
      bars: C.visible(STATE.store, BTC.settings.visibleCount(STATE.settings)),
      zones: on('cdcZone') ? C.zones(C.all(STATE.store)) : null,
      style: val('style'),
      price: STATE.price,
      colors: STATE.colors,
      dpr,
    });
    drawn = !!range;
    $('chart-empty').hidden = drawn;
    if (range) {
      const row = k => BTC.settings.ROWS.find(r => r.key === k).options[STATE.settings[k]];
      canvas.setAttribute('aria-label',
        `Bitcoin price chart, ${row('range')} of ${row('candleIv')} candles, from ${fmtInt(range.min)} to ${fmtInt(range.max)} dollars`);
    }
  }));
}
new ResizeObserver(drawChart).observe(canvas);
// canvas text doesn't repaint itself when the web font arrives
document.fonts?.load('400 12px "JetBrains Mono"').then(drawChart, () => {});

// ── FOOTER ────────────────────────────────────────────────
// Freshness is judged against the poll interval: at 5m, a 45s old price is live.
function feedState() {
  if (!STATE.okAt) return STATE.pollFailed ? { cls: 'dead', text: 'OFFLINE' } : { cls: '', text: 'CONNECTING', blink: true };
  const age = Date.now() - STATE.okAt, iv = val('priceIv');
  if (age <= 2 * iv + 3000) return { cls: 'live', text: 'LIVE', blink: true };
  const s = Math.round(age / 1000);
  const text = 'STALE ' + (s < 60 ? `${s}S` : s < 3600 ? `${Math.floor(s / 60)}M` : `${Math.floor(s / 3600)}H`);
  return { cls: age <= 4 * iv + 30_000 ? 'stale' : 'dead', text };
}

const calmMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function renderFooter() {
  const f = feedState();
  const off = f.blink && !calmMotion.matches && Math.floor(Date.now() / 1000) % 2 === 1;
  const cls = [f.cls, off ? 'off' : ''].join(' ').trim();
  if ($('feed-dot').className !== cls) $('feed-dot').className = cls;
  setText($('feed-label'), f.text === 'LIVE' ? `LIVE ${source().title.toUpperCase()}` : f.text);
  $('net-icon').classList.toggle('down', STATE.pollFailed);
  $('chart-dots').hidden = STATE.pollFailed;
  $('chart-offline').hidden = !STATE.pollFailed;
}

let load = 0, storePct = null, lastTickAt = performance.now();
function renderSysmon() {
  const now = performance.now();
  load += 0.2 * (Math.min(100, busyMs / (now - lastTickAt) * 100) - load);
  lastTickAt = now;
  busyMs = 0;
  if (!on('sysmon')) return;
  const m = performance.memory;   // Chromium only
  const show = (id, name, pct) => setText($(id), pct === null ? '' : `${name} ${pad2(Math.round(pct))}%`);
  show('sys-load', 'LOAD', load);
  show('sys-heap', 'HEAP', m ? m.usedJSHeapSize / m.jsHeapSizeLimit * 100 : null);
  show('sys-store', 'STORE', storePct);
}
async function measureStorage() {
  try {
    const { usage, quota } = await navigator.storage.estimate();
    storePct = quota ? usage / quota * 100 : null;
  } catch { storePct = null; }    // not available on file:// or plain http
}
$('sysmon').title = 'LOAD: time this page spends working. HEAP: JavaScript memory used. STORE: browser storage used.';

// ── SPLASH ────────────────────────────────────────────────
// Covers the moment when the chart would be wrong rather than empty: cached
// candles are stale until the first backfill. Timeouts stop an outage from
// stranding the page here (firmware: SPLASH_TIMEOUT_MS / _NO_WIFI_).
const splashAt = Date.now();
let splashOpen = true;
function maybeEndSplash() {
  if (!splashOpen) return;
  const waited = Date.now() - splashAt;
  const offline = STATE.pollFailed && !STATE.okAt;
  if ((STATE.okAt && backfill.done) || waited > (offline ? 8000 : 20_000)) {
    splashOpen = false;
    $('splash').hidden = true;
    return;
  }
  setText($('splash-status'), offline ? 'Connecting to network'
    : !STATE.okAt ? 'Fetching market data' : 'Loading chart history');
}

// ── PRICE HISTORY (for db.html) ───────────────────────────
const SNAPSHOT_MS = 10 * 60_000;
function snapshotHistory() {
  // a dead feed must not keep stamping the old price with new timestamps
  if (STATE.price === null || Date.now() - STATE.okAt >= SNAPSHOT_MS) return;
  const now = Date.now();
  STATE.history.push({ ts: now, price: STATE.price, change: STATE.change });
  STATE.history = STATE.history.filter(e => e.ts >= now - BTC.history.WINDOW_MS);
  BTC.history.save(STATE.history);
}

// ── FEAR & GREED ──────────────────────────────────────────
// Bundled file, refreshed server-side: the CMC API needs a key, so the page
// never calls it.
function renderFng() {
  const f = STATE.fearGreed;
  $('fng').hidden = !f || !on('fng');
  if ($('fng').hidden) return;
  const stale = BTC.fng.isStale(f.updateTime);
  setText($('fng-val'), String(f.value));
  $('fng-val').style.color = STATE.mapColor(BTC.fng.colorFor(f.value));
  $('fng').classList.toggle('stale', stale);
  $('fng').title = `Fear & Greed: ${f.classification}` + (stale ? ` (stale, last updated ${f.updateTime})` : '');
}
{
  const f = window.LOCAL_FNG;
  if (f && Number.isFinite(Number(f.value))) {
    STATE.fearGreed = { value: f.value, classification: f.classification, updateTime: f.update_time || f.generated || '' };
  }
}

// ── CDC STRIP ─────────────────────────────────────────────
// Bars grow from a shared midline (bull up, bear down). Data is the bundled
// data/cdc.js, so it only redraws when the strip's height changes.
const cdcStrip = $('cdc-strip');
const cdcBlocks = (() => {
  const b = window.LOCAL_CDC?.blocks;
  return b?.length === 30 && b[0]?.diff != null ? b : null;
})();

function renderCdcStrip(height) {
  if (!cdcBlocks) { cdcStrip.innerHTML = '<span class="cdc-error">CDC unavailable</span>'; return; }
  const half = Math.max(2, height / 2);
  cdcStrip.innerHTML = BTC.cdc.scale(cdcBlocks).map(b => {
    const h = Math.round(b.frac * half);
    const cls = `cdc-block ${b.bull ? 'bull' : 'bear'}${b.today ? ' today' : ''}`;
    return `<div class="cdc-slot"><div class="${cls}" style="height:${h}px;margin-top:${b.bull ? half - h : half}px"></div></div>`;
  }).join('');
  const bulls = cdcBlocks.filter(b => b.bull).length;
  cdcStrip.setAttribute('aria-label', `CDC Action Zone: ${bulls} of ${cdcBlocks.length} days bullish`);
}
let cdcHeight = 0;
new ResizeObserver(([e]) => {
  const h = e.contentRect.height;
  if (h > 0 && h !== cdcHeight) { cdcHeight = h; renderCdcStrip(h); }
}).observe(cdcStrip);

// ── MEMPOOL FEES ──────────────────────────────────────────
// Derivation, cache and fetch live in shared.js; the dashboard shares the cache.
function renderFees(tiers) {
  for (const key of ['no', 'low', 'med', 'high']) {
    const v = Number(tiers?.[key]);
    if (tiers?.[key] != null && Number.isFinite(v)) setText($('fee-' + key), BTC.fees.fmtFeeRate(v));
  }
}
function loadCachedFees() {
  const cached = BTC.fees.readCache();
  if (cached) renderFees(cached.tiers);
  return cached ? cached.ts : 0;
}
async function fetchFees() {
  if (!on('fees')) return;
  try { renderFees((await BTC.fees.refresh())?.tiers); } catch {}
}
function refreshFeesIfOld() {
  if (Date.now() - loadCachedFees() >= BTC.fees.TTL_MS) fetchFees();
}

// ── CHART SELECTOR ────────────────────────────────────────
// Candle size and time range, one tap away above the chart. Same rules as the
// settings panel: an impossible pair moves the other one, CDC Action Zone locks both.
const chartPicks = [...document.querySelectorAll('.chart-picks')].flatMap(group => {
  const key = group.dataset.key;
  return BTC.settings.ROWS.find(r => r.key === key).options.map((name, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = name;
    btn.addEventListener('click', () => onSet(key, idx));
    group.append(btn);
    return { btn, key, idx };
  });
});
function renderChartPicks() {
  for (const { btn, key, idx } of chartPicks) {
    const locked = BTC.settings.locked(STATE.settings, key);
    btn.setAttribute('aria-pressed', String(STATE.settings[key] === idx));
    btn.disabled = locked;
    btn.title = locked ? 'Set by CDC Action Zone' : '';
  }
}

// ── SETTINGS ──────────────────────────────────────────────
function applySettings() {
  $('clock').hidden     = !on('showClock');
  $('date').hidden      = !on('showDate');
  $('fees').hidden      = !on('fees');
  $('price-row').hidden = !on('showPrice');
  $('range-bar').hidden = !on('rangeBar');
  $('chart-bar').hidden = !on('chartBar');
  $('cdc-strip').hidden = !on('cdcStrip');
  $('sysmon').hidden    = !on('sysmon');
  $('price-row').classList.toggle('large', on('largePrice'));
  renderChartPicks();
  updatePalette();
  renderClock();
  renderFng();
  $('status-bar').hidden = [...$('status-bar').querySelectorAll('#clock, #date, #fees, #fng')].every(e => e.hidden);
  renderPrice();
  renderFooter();
  drawChart();
}

function onSet(key, idx) {
  const prev = STATE.settings;
  const next = BTC.settings.set(prev, key, idx);
  if (next === prev) return;
  // save under the old candle size before the store is swapped
  if (next.candleIv !== prev.candleIv) saveCandles();
  STATE.settings = next;
  BTC.settings.save(next);
  if (next.candleIv !== prev.candleIv) { loadStore(); maybeBackfill(); }
  if (next.priceIv !== prev.priceIv) restartPolling();
  if (key === 'fees') refreshFeesIfOld();
  applySettings();
}

function onSources(st) {
  const before = JSON.stringify(source());
  STATE.sources = BTC.sources.normalize(st);
  BTC.sources.save(STATE.sources);
  if (JSON.stringify(source()) === before) return;
  Object.assign(STATE, { price: null, change: null, high: null, low: null, okAt: 0, pollFailed: false });
  renderPrice();
  renderFooter();
  drawChart();
  restartPolling();
}

// a short window folds some rows away in CSS whatever their switch says;
// say so instead of showing a switch that appears to do nothing
const FOLDS = { fees: 'fees', cdcStrip: 'cdc-strip', rangeBar: 'range-bar', chartBar: 'chart-bar' };
const unavailable = key => FOLDS[key] && on(key) && getComputedStyle($(FOLDS[key])).display === 'none'
  ? 'Hidden right now because the window is too short.' : '';

const panel = BTC.settings.createPanel({
  dialog: $('settings'),
  getSettings: () => STATE.settings,
  getSources: () => STATE.sources,
  onSet, onSources, unavailable,
});
$('settings-btn').addEventListener('click', () => panel.open('page'));
$('chart-settings-btn').addEventListener('click', () => panel.open('chart'));

// ── FULLSCREEN ────────────────────────────────────────────
const EXPAND_D   = 'M1 6V1H6M15 6V1H10M1 10V15H6M15 10V15H10';
const COMPRESS_D = 'M6 1V6H1M10 1V6H15M6 15V10H1M10 15V10H15';
const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

function toggleFullscreen() {
  const root = document.documentElement;
  const fn = isFullscreen()
    ? [document, document.exitFullscreen || document.webkitExitFullscreen]
    : [root, root.requestFullscreen || root.webkitRequestFullscreen];
  fn[1]?.call(fn[0])?.catch?.(() => {});
}
function onFullscreenChange() {
  $('fs-icon').querySelector('path').setAttribute('d', isFullscreen() ? COMPRESS_D : EXPAND_D);
}
$('fullscreen-btn').addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', onFullscreenChange);
document.addEventListener('webkitfullscreenchange', onFullscreenChange);
document.addEventListener('keydown', e => {
  // not while the panel is open: "f" has to be typable in the source editor
  if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && !$('settings').open) toggleFullscreen();
});

// ── TIMERS ────────────────────────────────────────────────
const everySecond = timed(function everySecond() {
  renderSysmon();
  renderClock();
  updatePalette();
  renderFooter();
  maybeBackfill();
  maybeEndSplash();
  if (Date.now() - savedAt >= SAVE_MS) saveCandles();
});
// re-aligned each time so the seconds never skip or drift
(function tick() {
  setTimeout(() => { everySecond(); tick(); }, 1000 - (Date.now() % 1000) + 5);
})();

setInterval(snapshotHistory, SNAPSHOT_MS);
setInterval(() => { if (!document.hidden) fetchFees(); }, BTC.fees.TTL_MS);
setInterval(measureStorage, 60_000);

function wake() {
  backfill.nextAt = 0;
  backfill.retryMs = RETRY_MIN_MS;
  restartPolling();
  refreshFeesIfOld();
  everySecond();
}
document.addEventListener('visibilitychange', () => { document.hidden ? saveCandles() : wake(); });
window.addEventListener('online', wake);
window.addEventListener('pagehide', saveCandles);

// Runs unattended for weeks; a reload at 4am local time resets the heap.
(function scheduleReload() {
  const next = new Date();
  next.setHours(4, 0, 0, 0);
  if (next <= Date.now()) next.setDate(next.getDate() + 1);
  setTimeout(() => location.reload(), next - Date.now());
})();

// ── START ─────────────────────────────────────────────────
loadStore();
{
  // last known price, shown until a live one arrives (the footer says CONNECTING)
  const last = STATE.history[STATE.history.length - 1];
  if (last) Object.assign(STATE, { price: last.price, change: Number.isFinite(last.change) ? last.change : null });
}
applySettings();
restartPolling();
maybeBackfill();
refreshFeesIfOld();
measureStorage();
