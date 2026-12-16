const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load');
const { plain } = load;
const { BTC } = load();
const S = BTC.sources;
const by = t => S.DEFAULTS.find(s => s.title === t);
const custom = over => ({ title: 'Mine', url: 'https://example.com/t', price: 'last', change: '', high: '', low: '', open: '', ...over });

test('jsonPath walks objects, arrays and a top-level array', () => {
  assert.equal(S.jsonPath({ a: { b: [5, { c: 7 }] } }, 'a.b.1.c'), 7);
  assert.equal(S.jsonPath([{ last: '9' }], '0.last'), '9');
  for (const p of ['a.x', 'a.b.9', 'a.b.0.z', '', 'constructor', 'a.b.length.x']) {
    assert.equal(S.jsonPath({ a: { b: [5] } }, p), undefined, p);
  }
});

test('change is read directly, or derived from the open price', () => {
  const b = S.extract({ lastPrice: '110', priceChangePercent: '-3.5', highPrice: '120', lowPrice: '90' }, by('Binance'));
  assert.deepEqual(plain(b), { price: 110, change: -3.5, high: 120, low: 90 });
  const o = S.extract({ data: [{ last: '110', open24h: '100', high24h: '120', low24h: '90' }] }, by('OKX'));
  assert.ok(Math.abs(o.change - 10) < 1e-9);
});

test("Kraken's `o` is today's open, so it must not become a 24h change", () => {
  const k = S.extract({ result: { XBTUSDT: { c: ['110', '1'], h: ['1', '120'], l: ['1', '90'], o: '100' } } }, by('Kraken'));
  assert.deepEqual(plain(k), { price: 110, change: null, high: 120, low: 90 });
});

test('missing fields are null, never 0; a missing price is an error', () => {
  const r = S.extract({ last: 5, change: '', high: null }, custom({ change: 'change', high: 'high', low: 'low', open: 'open' }));
  assert.deepEqual(plain(r), { price: 5, change: null, high: null, low: null });
  for (const last of [undefined, '', null, 'abc', 0, -1, {}]) assert.throws(() => S.extract({ last }, custom()));
});

test('validation', () => {
  assert.equal(S.problem(custom()), null);
  for (const bad of [{ title: '' }, { title: 'x'.repeat(21) }, { url: 'http://example.com' }, { url: 'nope' }, { url: 'javascript:alert(1)' },
    { url: 'https://user:pw@example.com' }, { price: '' }, { high: 'x'.repeat(81) }]) {
    assert.equal(typeof S.problem(custom(bad)), 'string', JSON.stringify(bad));
  }
  assert.ok(S.DEFAULTS.every(d => S.problem(d) === null));
  assert.equal(S.listProblem([]).index, -1);
  assert.equal(S.listProblem([custom(), custom({ title: 'Again' })]).index, 1);
  assert.equal(S.listProblem([custom()]), null);
});

test('a saved list keeps order, edits and selection; built-ins stay locked and complete', () => {
  const saved = { active: 1, list: [{ ...by('OKX'), title: 'Renamed', price: 'data.0.bidPx' }, custom(), { title: 'bad' }] };
  const st = S.normalize(saved);
  assert.equal(st.list[0].title, 'OKX');
  assert.equal(st.list[0].price, 'data.0.bidPx');
  assert.equal(st.list[st.active].title, 'Mine');
  assert.equal(st.list.length, S.DEFAULTS.length + 1);
});

test('loading: garbage gives defaults, and the v1 exchange choice carries over', () => {
  const title = s => { const st = load(s).BTC.sources.load(); return st.list[st.active].title; };
  assert.equal(title({}), 'Binance');
  assert.equal(title({ btcticker_v2_sources: '{oops' }), 'Binance');
  assert.equal(title({ btcticker_v1_exchange: 'okx' }), 'OKX');
  assert.equal(title({ btcticker_exchange: 'coinbase' }), 'Coinbase');
});

test('price history keeps 24 hours', () => {
  assert.equal(BTC.history.WINDOW_MS, 24 * 3600 * 1000);
});
