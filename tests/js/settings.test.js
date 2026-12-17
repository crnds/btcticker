const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load');
const { plain } = load;
const { BTC } = load();
const S = BTC.settings;
const label = (st, key) => S.ROWS.find(r => r.key === key).options[st[key]];
const pair = st => `${label(st, 'candleIv')}/${label(st, 'range')}`;

test('display defaults: full brightness, no night shift, range bar off', () => {
  const st = S.defaults();
  assert.equal(S.value(st, 'bri'), 1);
  assert.equal(S.value(st, 'nightShift'), 0);
  assert.equal(st.rangeBar, 0);
});

test('every visible setting is in exactly one of the two panels', () => {
  const groups = Object.values(S.PANELS).flatMap(p => [...p.groups]);
  assert.equal(new Set(groups).size, groups.length);
  assert.deepEqual([...new Set(S.ROWS.filter(r => !r.hidden).map(r => r.group))].sort(), [...groups].sort());
});

test('defaults match the firmware: 5m candles over 24h', () => {
  assert.equal(pair(S.defaults()), '5m/24h');
  assert.equal(S.visibleCount(S.defaults()), 288);
});

test('a range too long for the candle size enlarges the candles', () => {
  assert.equal(pair(S.set(S.defaults(), 'range', 2)), '1h/7D');
  assert.equal(pair(S.set(S.defaults(), 'range', 3)), '4h/30D');
});

test('a candle size too small for the range shortens the range', () => {
  const st = S.set(S.defaults(), 'range', 3);
  assert.equal(pair(S.set(st, 'candleIv', 0)), '5m/24h');
  assert.equal(pair(S.set(st, 'candleIv', 3)), '1h/7D');
});

test('a pair that would be nearly empty moves the other setting', () => {
  assert.equal(pair(S.set(S.defaults(), 'candleIv', 5)), '1d/30D');
  assert.equal(pair(S.set(S.defaults(), 'candleIv', 4)), '4h/7D');
  const month = S.set(S.defaults(), 'candleIv', 5);
  assert.equal(pair(S.set(month, 'range', 2)), '4h/7D');
  assert.equal(pair(S.set(month, 'range', 1)), '1h/24h');
  assert.equal(pair(S.set(month, 'range', 0)), '1h/12h');
});

test('a saved pair that no longer fits is corrected on load', () => {
  const { BTC: B } = load({ btcticker_v2_settings: JSON.stringify({ candleIv: 5, range: 1 }) });
  assert.equal(pair(B.settings.load()), '1d/30D');
});

test('every reachable pair draws between 12 and 288 candles, and the clicked option always wins', () => {
  for (let c = 0; c < 6; c++) for (let r = 0; r < 4; r++) {
    for (const st of [S.set(S.set(S.defaults(), 'candleIv', c), 'range', r), S.set(S.set(S.defaults(), 'range', r), 'candleIv', c)]) {
      assert.ok(S.visibleCount(st) >= 12 && S.visibleCount(st) <= BTC.candles.MAX, pair(st));
    }
    for (let c2 = 0; c2 < 6; c2++) {
      const from = S.set(S.set(S.defaults(), 'candleIv', c2), 'range', r);
      assert.equal(from.range, r);
      assert.equal(S.set(from, 'candleIv', c).candleIv, c);
    }
  }
});

test('CDC Action Zone forces 1d/30D, locks both rows, then restores them', () => {
  const before = S.set(S.defaults(), 'candleIv', 1);
  const cdc = S.set(before, 'cdcZone', 1);
  assert.equal(pair(cdc), '1d/30D');
  assert.equal(S.set(cdc, 'range', 0), cdc);
  assert.equal(S.set(cdc, 'candleIv', 0), cdc);
  assert.equal(pair(S.set(cdc, 'cdcZone', 0)), pair(before));
});

test('set never mutates and ignores invalid input', () => {
  const st = Object.freeze(S.defaults());
  S.set(st, 'cdcZone', 1);
  for (const [key, v] of [['nope', 1], ['range', 9], ['range', -1], ['range', 1.5]]) assert.equal(S.set(st, key, v), st);
});

test('corrupt stored settings fall back one field at a time', () => {
  const { BTC: B } = load({ btcticker_v2_settings: JSON.stringify({ style: 2, bri: 99, range: 3, candleIv: 0, night: 'yes' }) });
  const st = B.settings.load();
  assert.equal(st.style, 2);
  assert.equal(st.bri, 5);
  assert.equal(st.night, 0);
  assert.ok(B.settings.visibleCount(st) <= 288);
  assert.deepEqual(plain(load({ btcticker_v2_settings: '{oops' }).BTC.settings.load()), plain(S.defaults()));
});

test('v1 toggles carry over on the first v2 run', () => {
  const { BTC: B } = load({ btcticker_v1_visibility: JSON.stringify({ fees: false, fng: true, cdc: false, nightSchedule: true }) });
  const st = B.settings.load();
  assert.deepEqual([st.fees, st.fng, st.cdcStrip, st.night, st.change], [0, 1, 0, 1, 1]);
});

test('palette: night is pure red, beats night shift, and keeps contrast order', () => {
  const P = BTC.palette;
  const night = P.resolve({ night: true, shift: 2, level: 1 });
  assert.ok(Object.values(night).every(c => /^#[0-9a-f]{2}0000$/.test(c)));
  assert.ok(night.text > night.text2 && night.text2 > night.text3);
  assert.deepEqual(plain(P.resolve({ night: true, shift: 0, level: 1 })), plain(night));
});

test('palette: night shift cuts blue, brightness dims but never to black', () => {
  const P = BTC.palette;
  assert.equal(P.warm('#ffffff', 1), '#fff259');
  assert.equal(P.warm('#ffffff', 2), '#ffd933');
  assert.equal(P.warm('#FFFFFF', 0), '#ffffff');
  assert.equal(P.dim('#FFFFFF', 1), '#ffffff');
  const v = parseInt(P.dim('#ffffff', 0.01).slice(1, 3), 16);
  assert.ok(v > 20 && v < 50, String(v));
});
