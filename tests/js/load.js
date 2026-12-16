// Runs the page's classic scripts in a sandbox with a fake window + localStorage.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

module.exports = function load(stored = {}) {
  const data = new Map(Object.entries(stored));
  const ctx = vm.createContext({
    URL, AbortController, setTimeout, clearTimeout, console,
    localStorage: {
      getItem: k => data.has(k) ? data.get(k) : null,
      setItem: (k, v) => data.set(k, String(v)),
      removeItem: k => data.delete(k),
    },
  });
  ctx.window = ctx;
  for (const f of ['shared.js', 'palette.js', 'candles.js', 'sources.js', 'settings.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8'), ctx, { filename: f });
  }
  return { BTC: ctx.BTC, data };
};
// sandbox objects have foreign prototypes, which deepStrictEqual rejects
module.exports.plain = x => JSON.parse(JSON.stringify(x));
