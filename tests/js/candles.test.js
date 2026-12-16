const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load');
const { plain } = load;
const { BTC } = load();
const C = BTC.candles;
const T = 1_800_000_000;   // a multiple of 300
const k = (t, c, o = c) => ({ t, o, h: Math.max(o, c), l: Math.min(o, c), c });

test('tick builds the forming candle and closes it on the bucket boundary', () => {
  const s = C.create(300);
  assert.equal(C.tick(s, 100, T + 10), false);
  C.tick(s, 120, T + 20);
  C.tick(s, 90, T + 30);
  C.tick(s, 110, T + 299);
  assert.deepEqual(plain(s.forming), { t: T, o: 100, h: 120, l: 90, c: 110 });
  assert.equal(C.tick(s, 111, T + 300), true);
  assert.equal(s.closed.length, 1);
  assert.equal(s.forming.t, T + 300);
});

test('tick ignores bad prices and a clock that steps backwards', () => {
  const s = C.create(300);
  C.tick(s, 100, T + 300);
  for (const p of [NaN, 0, -1, null]) C.tick(s, p, T + 301);
  C.tick(s, 500, T);
  assert.deepEqual(plain(s.forming), k(T + 300, 100));
});

test('gap is 1 in normal running and grows when closes are missed', () => {
  const s = C.create(300);
  assert.equal(C.gap(s, T), Infinity);
  C.setClosed(s, k(T, 1));
  assert.equal(C.gap(s, T + 310), 1);
  assert.equal(C.gap(s, T + 1210), 4);
});

test('an outage leaves a hole that backfill then repairs', () => {
  const s = C.create(300);
  C.tick(s, 100, T);
  C.tick(s, 104, T + 1200);             // nothing arrived for 3 buckets
  assert.deepEqual(plain(C.visible(s, 5).map(x => x && x.c)), [100, null, null, null, 104]);
  C.backfill(s, [0, 1, 2, 3, 4].map(i => k(T + i * 300, 100 + i)));
  assert.deepEqual(plain(C.visible(s, 5).map(x => x && x.c)), [100, 101, 102, 103, 104]);
  assert.equal(C.gap(s, T + 1210), 1);
});

test('a backfill older than the forming candle does not replace it', () => {
  const s = C.create(300);
  C.tick(s, 200, T + 600);
  C.backfill(s, [k(T, 1), k(T + 300, 2)]);
  assert.equal(s.forming.t, T + 600);
  assert.equal(s.closed.length, 2);
});

test('the store keeps the newest 288 closed candles, in order, without duplicates', () => {
  const s = C.create(300);
  for (let i = 299; i >= 0; i--) C.setClosed(s, k(T + i * 300, i + 1));
  C.setClosed(s, k(T + 299 * 300, 999));
  assert.ok(s.closed.length <= C.MAX);
  assert.ok(s.closed.every((x, i, a) => !i || x.t > a[i - 1].t));
});

test('klines are parsed and malformed rows dropped', () => {
  const rows = [
    [T * 1000, '10', '12', '9', '11', 'vol'],
    [(T + 7) * 1000, '1', '1', '1', '1'],        // not on a bucket boundary
    [(T + 300) * 1000, 'x', '1', '1', '1'],
  ];
  assert.deepEqual(plain(C.parseKlines(rows, 300)), [{ t: T, o: 10, h: 12, l: 9, c: 11 }]);
  assert.equal(C.parseKlines({ code: -1 }, 300).length, 0);
});

test('a saved store survives a round trip; corrupt entries become gaps', () => {
  const s = C.create(300);
  C.tick(s, 100, T); C.tick(s, 101, T + 300);
  assert.deepEqual(plain(C.deserialize(C.serialize(s), 300)), plain(s));
  assert.equal(C.all(C.deserialize('not json', 300)).length, 0);
  assert.equal(C.all(C.deserialize(null, 300)).length, 0);
  const bad = JSON.stringify([[T, 1, 1, 1, 1], [T + 300, 5, 1, 9, 5], [T + 301, 1, 1, 1, 1], null, [T + 600, 2, 2, 2, 2]]);
  assert.deepEqual(plain(C.all(C.deserialize(bad, 300)).map(x => x.t)), [T, T + 600]);
});

test('CDC zones: EMA values, the four colours, and alternating signals', () => {
  const closes = [100, 110, 121, 133, 146, 120, 100, 80, 70, 60, 50, 90, 130, 170, 210, 250];
  const list = closes.map((c, i) => k(T + i * 300, c));
  const z = [...C.zones(list).values()];
  assert.ok(Math.abs(z[1].fast - (100 + 10 * 2 / 13)) < 1e-9);
  assert.ok(Math.abs(z[1].slow - (100 + 10 * 2 / 27)) < 1e-9);
  const seen = new Set(z.map(x => `${x.bull}/${x.strong}`));
  assert.equal(seen.size, 4, 'all four zones appear: ' + [...seen]);
  const signals = z.flatMap(x => x.buy ? ['buy'] : x.sell ? ['sell'] : []);
  assert.deepEqual(signals, ['sell', 'buy']);
});

test('CDC zones: a wobble inside one trend does not repeat the signal', () => {
  const closes = [100, 120, 140, 110, 150, 160, 130, 170];   // green, weak, green, weak…
  const z = [...C.zones(closes.map((c, i) => k(T + i * 300, c))).values()];
  assert.ok(z.every(x => x.bull && !x.buy && !x.sell));
});
