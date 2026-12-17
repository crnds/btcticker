// ── settings.js ───────────────────────────────────────────
// Settings model (firmware settings.cpp) and the settings panel, including the
// price-source editor (firmware net_config.cpp's web page).
//
// Adding a setting means one ROWS entry: the model, storage and panel all read
// from that table. Values are stored as option indexes, like the firmware.
(function (global) {
  'use strict';
  const BTC = global.BTC = global.BTC || {};
  const settings = BTC.settings = {};

  const OFF_ON = ['Off', 'On'];
  const HOUR = 3600;

  // one footer button each; the groups appear in this order
  settings.PANELS = {
    page:  { title: 'Page settings',  groups: ['Price', 'Show on screen', 'Brightness and night'] },
    chart: { title: 'Chart settings', groups: ['Candles', 'Around the chart'] },
  };

  // values[] runs parallel to options[]
  const ROWS = settings.ROWS = [
    { key: 'candleIv', group: 'Candles', label: 'Candle size', desc: 'Time covered by each candle.',
      options: ['5m', '15m', '30m', '1h', '4h', '1d'],   // also Binance's interval names
      values: [300, 900, 1800, HOUR, 4 * HOUR, 24 * HOUR], def: 0 },
    { key: 'range', group: 'Candles', label: 'Time range', desc: 'Total time shown on the chart.',
      options: ['12h', '24h', '7D', '30D'], values: [12 * HOUR, 24 * HOUR, 7 * 24 * HOUR, 30 * 24 * HOUR], def: 1 },
    { key: 'style', group: 'Candles', label: 'Chart style', desc: 'Candle colors, monochrome, or a line.',
      options: ['Red/Green', 'Black/White', 'Line'], values: ['rg', 'bw', 'line'], def: 0 },
    { key: 'cdcZone', group: 'Candles', label: 'CDC Action Zone', desc: 'Colors candles by 12/26 EMA trend. Sets candle size to 1d and time range to 30D while on. Not drawn on the line chart.', options: OFF_ON, def: 0 },

    { key: 'priceIv', group: 'Price', label: 'Price fetch', desc: 'How often the price is fetched.',
      options: ['1s', '5s', '10s', '1m', '5m'], values: [1000, 5000, 10_000, 60_000, 300_000], def: 0 },
    { key: 'largePrice', group: 'Price', label: 'Large price', desc: 'Doubles the price size, hides the 24h change and shrinks the chart.', options: OFF_ON, def: 0 },
    { key: 'change', group: 'Price', label: '24h change', desc: 'Percent change next to the price.', options: OFF_ON, def: 1 },

    { key: 'showPrice', group: 'Show on screen', label: 'Price', desc: 'The live price and 24h change.', options: OFF_ON, def: 1 },
    { key: 'chartBar', group: 'Around the chart', label: 'Chart selector', desc: 'Candle size and time range buttons above the chart.', options: OFF_ON, def: 1 },
    { key: 'rangeBar', group: 'Show on screen', label: 'Range bar', desc: 'Where the price sits between the 24h low and high.', options: OFF_ON, def: 0 },
    { key: 'cdcStrip', group: 'Around the chart', label: 'CDC strip', desc: '30-day trend bars under the chart.', options: OFF_ON, def: 1 },
    { key: 'showClock', group: 'Show on screen', label: 'Clock', desc: 'Bangkok time in the top bar.', options: OFF_ON, def: 1 },
    { key: 'showDate', group: 'Show on screen', label: 'Date', desc: 'Date in the top bar.', options: OFF_ON, def: 1 },
    { key: 'fees', group: 'Show on screen', label: 'TX fees', desc: 'Bitcoin network fees in sat/vB.', options: OFF_ON, def: 1 },
    { key: 'fng', group: 'Show on screen', label: 'Fear & Greed', desc: 'CoinMarketCap index, 0 to 100.', options: OFF_ON, def: 1 },
    { key: 'sysmon', group: 'Show on screen', label: 'System monitor', desc: 'App load, JavaScript memory and storage use in the footer.', options: OFF_ON, def: 1 },

    { key: 'bri', group: 'Brightness and night', label: 'Brightness', desc: 'Dims everything on the page.',
      options: ['1%', '5%', '25%', '50%', '75%', '100%'], values: [0.01, 0.05, 0.25, 0.5, 0.75, 1], def: 5 },
    { key: 'night', group: 'Brightness and night', label: 'Night schedule', desc: 'Dim red-only screen from 23:00 to 08:00, Bangkok time.', options: OFF_ON, def: 0 },
    { key: 'nightForce', group: 'Brightness and night', label: 'Force night mode', desc: 'Keep night mode on, ignoring the schedule.', options: OFF_ON, def: 0 },
    { key: 'nightBri', group: 'Brightness and night', label: 'Night brightness', desc: 'Brightness while night mode is active.',
      options: ['1%', '10%', '20%', '30%'], values: [0.01, 0.1, 0.2, 0.3], def: 1 },
    { key: 'nightShift', group: 'Brightness and night', label: 'Night shift', desc: 'Warmer colors with less blue light.',
      options: ['Off', 'Mild', 'Strong'], values: [0, 1, 2], def: 0 },

    // hidden: what to go back to when CDC Action Zone is switched off
    { key: 'prevCandleIv', hidden: true, options: 6, def: 0 },
    { key: 'prevRange', hidden: true, options: 4, def: 1 },
  ];
  const ROW = Object.fromEntries(ROWS.map(r => [r.key, r]));
  const count = r => Array.isArray(r.options) ? r.options.length : r.options;

  settings.defaults = () => Object.fromEntries(ROWS.map(r => [r.key, r.def]));
  settings.value = (st, key) => ROW[key].values ? ROW[key].values[st[key]] : st[key];
  settings.visibleCount = st => settings.value(st, 'range') / settings.value(st, 'candleIv');
  settings.locked = (st, key) => !!st.cdcZone && (key === 'candleIv' || key === 'range');

  // A pair must need no more candles than the store holds, and enough to look
  // like a chart. The firmware has no minimum: there, 1d over 24h is one candle.
  const MIN_CANDLES = 12;
  const fits = (range, candleIv) => {
    const n = ROW.range.values[range] / ROW.candleIv.values[candleIv];
    return n >= MIN_CANDLES && n <= BTC.candles.MAX;
  };
  // the option closest to `from` that passes `ok`
  const nearest = (key, from, ok) => ROW[key].values.map((_, i) => i).filter(ok)
    .reduce((a, b) => Math.abs(b - from) < Math.abs(a - from) ? b : a);
  const fitRange    = (range, candleIv) => nearest('range', range, r => fits(r, candleIv));
  const fitCandleIv = (range, candleIv) => nearest('candleIv', candleIv, c => fits(range, c));

  // Returns a new settings object. Changing candle size or range moves the other
  // one when the two don't fit together.
  settings.set = function set(st, key, idx) {
    if (!ROW[key] || !Number.isInteger(idx) || idx < 0 || idx >= count(ROW[key])) return st;
    if (idx === st[key] || settings.locked(st, key)) return st;
    const next = { ...st, [key]: idx };

    if (key === 'cdcZone') {
      if (idx) {
        next.prevCandleIv = st.candleIv;
        next.prevRange = st.range;
        next.candleIv = 5;   // 1d
        next.range = 3;      // 30D
      } else {
        next.candleIv = st.prevCandleIv;
        next.range = st.prevRange;
      }
    } else if (key === 'candleIv') {
      next.range = fitRange(st.range, idx);
    } else if (key === 'range') {
      next.candleIv = fitCandleIv(idx, st.candleIv);
    }
    return next;
  };

  // out-of-range or missing values fall back to their default, one by one
  settings.normalize = function normalize(raw) {
    const st = settings.defaults();
    for (const r of ROWS) {
      const v = raw?.[r.key];
      if (Number.isInteger(v) && v >= 0 && v < count(r)) st[r.key] = v;
    }
    st.prevRange = fitRange(st.prevRange, st.prevCandleIv);
    if (st.cdcZone) { st.candleIv = 5; st.range = 3; }
    else st.range = fitRange(st.range, st.candleIv);
    return st;
  };

  // v1 menu checkboxes -> v2 rows
  const V1_KEYS = { fees: 'fees', fng: 'fng', change: 'change', cdc: 'cdcStrip', nightSchedule: 'night', nightForce: 'nightForce' };
  settings.fromV1 = function fromV1(vis) {
    const raw = {};
    for (const [from, to] of Object.entries(V1_KEYS)) {
      if (typeof vis?.[from] === 'boolean') raw[to] = vis[from] ? 1 : 0;
    }
    return raw;
  };

  settings.load = function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(BTC.keys.settings));
      if (saved) return settings.normalize(saved);
      return settings.normalize(settings.fromV1(JSON.parse(localStorage.getItem(BTC.keys.visibility))));
    } catch { return settings.defaults(); }
  };

  settings.save = function save(st) {
    try { localStorage.setItem(BTC.keys.settings, JSON.stringify(st)); } catch {}
  };

  // ── panel ───────────────────────────────────────────────
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k in n) n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...kids.filter(k => k !== null && k !== undefined));
    return n;
  };

  // ctx: { dialog, getSettings, onSet(key, idx), getSources, onSources(state),
  //        unavailable(key) -> reason string or '' }
  settings.createPanel = function createPanel(ctx) {
    const { dialog } = ctx;
    const listView = dialog.querySelector('#settings-list');
    const editView = dialog.querySelector('#source-editor');
    const title    = dialog.querySelector('#settings-title');
    const backBtn  = dialog.querySelector('#settings-back');
    const dashboard = dialog.querySelector('#dashboard-link');
    let panel = settings.PANELS.page;
    let draft = null;   // sources being edited; nothing is live until Save

    function show(view) {
      const editing = view === editView;
      listView.hidden = editing;
      editView.hidden = !editing;
      backBtn.hidden = !editing;
      title.textContent = editing ? 'Price sources' : panel.title;
      dashboard.hidden = editing || panel !== settings.PANELS.page;
      dialog.querySelector('.panel-body').scrollTop = 0;
      if (!editing) draft = null;
    }

    function row(r) {
      const st = ctx.getSettings();
      const locked = settings.locked(st, r.key);
      const why = locked ? 'Set by CDC Action Zone.' : ctx.unavailable(r.key);
      const descId = 'desc-' + r.key;
      const isToggle = r.options === OFF_ON;

      let control;
      if (isToggle) {
        control = el('input', { type: 'checkbox', role: 'switch', class: 'toggle', id: 'set-' + r.key,
          checked: !!st[r.key], 'aria-describedby': descId });
        control.addEventListener('change', () => { ctx.onSet(r.key, control.checked ? 1 : 0); renderList(); });
      } else {
        control = el('div', { class: 'segments', role: 'radiogroup', 'aria-label': r.label, 'aria-describedby': descId });
        r.options.forEach((name, i) => {
          const input = el('input', { type: 'radio', name: 'set-' + r.key, id: `set-${r.key}-${i}`, checked: st[r.key] === i, disabled: locked });
          input.addEventListener('change', () => { ctx.onSet(r.key, i); renderList(); });
          control.append(el('label', { class: 'segment' }, input, el('span', { textContent: name })));
        });
      }
      const name = isToggle
        ? el('label', { class: 'row-label', htmlFor: 'set-' + r.key, textContent: r.label })
        : el('span', { class: 'row-label', textContent: r.label });
      return el('div', { class: 'set-row' + (isToggle ? ' is-toggle' : '') + (locked ? ' locked' : '') },
        name, control, el('p', { class: 'row-desc', id: descId, textContent: why ? `${r.desc} ${why}` : r.desc }));
    }

    function sourceRow() {
      const { list, active } = ctx.getSources();
      const control = el('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'Price source' });
      list.forEach((s, i) => {
        const input = el('input', { type: 'radio', name: 'set-source', id: 'set-source-' + i, checked: i === active });
        input.addEventListener('change', () => { ctx.onSources({ list, active: i }); renderList(); });
        control.append(el('label', { class: 'segment' }, input, el('span', { textContent: s.title })));
      });
      const configure = el('button', { type: 'button', class: 'link-btn', id: 'configure-sources', textContent: 'Configure sources…' });
      configure.addEventListener('click', openEditor);
      return el('div', { class: 'set-row' }, el('span', { class: 'row-label', textContent: 'Price source' }), control,
        el('p', { class: 'row-desc', textContent: 'Where the live price comes from. Candle history always comes from Binance.' }), configure);
    }

    // rebuilt after every change because one row can move another (candle size
    // and range, CDC Action Zone); focus is put back by id
    function renderList() {
      const focusId = dialog.contains(document.activeElement) ? document.activeElement.id : '';
      listView.replaceChildren(...panel.groups.map(g => el('section', { class: 'set-group' },
        el('h3', { textContent: g }),
        g === 'Price' ? sourceRow() : null,
        ...ROWS.filter(r => r.group === g).map(row))));
      if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
    }

    // ── source editor ─────────────────────────────────────
    function openEditor() {
      const { list, active } = ctx.getSources();
      draft = { list: list.map(s => ({ ...s })), active };
      show(editView);
      renderEditor();
      backBtn.focus();
    }

    const PATHS = [['change', '24h change, in percent'], ['high', '24h high'], ['low', '24h low'],
                   ['open', 'Price 24h ago (used when there is no change field)']];

    function field(s, key, label, opts = {}) {
      const input = el('input', { type: 'text', value: s[key], autocomplete: 'off', spellcheck: false,
        readOnly: !!opts.readOnly, placeholder: opts.placeholder || '' });
      input.addEventListener('input', () => { s[key] = input.value; });
      return el('label', { class: 'field' }, el('span', { textContent: label }), input);
    }

    function sourceCard(s, i) {
      const locked = !!sources().builtin(s.url) && !s.isNew;
      const result = el('p', { class: 'test-result', role: 'status' });
      const button = (text, label, fn, disabled) => {
        const b = el('button', { type: 'button', class: 'small-btn', textContent: text, disabled: !!disabled, 'aria-label': `${label} ${s.title || 'new source'}` });
        b.addEventListener('click', () => fn(b));
        return b;
      };
      const move = d => {
        const activeSource = draft.list[draft.active];
        [draft.list[i], draft.list[i + d]] = [draft.list[i + d], draft.list[i]];
        draft.active = draft.list.indexOf(activeSource);
        renderEditor();
        editView.children[1].children[i + d]?.querySelector('input[type=radio]').focus();
      };
      const pick = el('input', { type: 'radio', name: 'draft-active', checked: i === draft.active });
      pick.addEventListener('change', () => { draft.active = i; });

      return el('li', { class: 'source-card' },
        el('div', { class: 'card-head' },
          el('label', { class: 'card-pick' }, pick, el('span', { textContent: s.title || 'New source' })),
          locked ? el('span', { class: 'tag', textContent: 'Built-in' }) : null,
          button('Up', 'Move up', () => move(-1), i === 0),
          button('Down', 'Move down', () => move(1), i === draft.list.length - 1),
          locked ? null : button('Remove', 'Remove', () => {
            const activeSource = draft.list[draft.active];
            draft.list.splice(i, 1);
            draft.active = Math.max(0, draft.list.indexOf(activeSource));
            renderEditor();
          })),
        locked ? null : field(s, 'title', 'Name', { placeholder: 'My exchange' }),
        field(s, 'url', 'URL', { readOnly: locked, placeholder: 'https://…' }),
        field(s, 'price', 'Path to price', { placeholder: 'data.0.last' }),
        el('details', {}, el('summary', { textContent: 'Optional paths' }), ...PATHS.map(([k, l]) => field(s, k, l))),
        el('div', { class: 'card-test' },
          button('Test', 'Test', async b => {
            const clean = sources().clean(s);
            const problem = sources().problem(clean);
            result.className = 'test-result';
            if (problem) { result.classList.add('bad'); result.textContent = problem; return; }
            b.disabled = true;
            result.textContent = 'Testing…';
            try {
              const r = await sources().fetch(clean);
              const n = v => v === null ? 'none' : v.toLocaleString('en-US', { maximumFractionDigits: 2 });
              result.classList.add('good');
              result.textContent = `Price ${n(r.price)} · change ${r.change === null ? 'none' : r.change.toFixed(2) + '%'} · high ${n(r.high)} · low ${n(r.low)}`;
            } catch (e) {
              result.classList.add('bad');
              // a CORS refusal, a dead host and being offline all look the same here
              result.textContent = e instanceof TypeError
                ? "Couldn't reach this API. It may be offline or may not allow requests from a web page."
                : e.name === 'AbortError' ? 'No answer within 8 seconds.' : `Test failed: ${e.message}.`;
            }
            b.disabled = false;
          }), result));
    }

    const sources = () => BTC.sources;

    function renderEditor() {
      const msg = el('p', { class: 'editor-msg bad', role: 'alert' });
      const add = el('button', { type: 'button', class: 'small-btn', textContent: 'Add source', disabled: draft.list.length >= sources().MAX });
      add.addEventListener('click', () => {
        draft.list.push({ title: '', url: '', price: '', change: '', high: '', low: '', open: '', isNew: true });
        renderEditor();
        editView.querySelector('.source-card:last-child input[type=text]').focus();
      });
      const reset = el('button', { type: 'button', class: 'small-btn', textContent: 'Reset to built-ins' });
      reset.addEventListener('click', () => { draft = sources().defaults(); renderEditor(); });
      const save = el('button', { type: 'button', class: 'primary-btn', textContent: 'Save' });
      save.addEventListener('click', () => {
        const list = draft.list.map(sources().clean);
        const bad = sources().listProblem(list);
        if (bad) {
          msg.textContent = bad.index < 0 ? bad.message : `${list[bad.index].title || `Source ${bad.index + 1}`}: ${bad.message}`;
          return;
        }
        ctx.onSources({ list, active: draft.active });
        show(listView);
        renderList();
        document.getElementById('configure-sources').focus();
      });
      editView.replaceChildren(
        el('p', { class: 'row-desc', textContent: 'Any HTTPS JSON API that needs no key. Paths use dots, with numbers for list positions. Nothing changes until you save.' }),
        el('ul', { class: 'source-cards' }, ...draft.list.map(sourceCard)),
        el('div', { class: 'editor-actions' }, add, reset, save), msg);
    }

    backBtn.addEventListener('click', () => {
      show(listView);
      renderList();
      document.getElementById('configure-sources').focus();
    });
    dialog.querySelector('#settings-close').addEventListener('click', () => dialog.close());
    // a click on the <dialog> itself is a click on its backdrop
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

    return {
      open(name) { panel = settings.PANELS[name]; show(listView); renderList(); dialog.showModal(); },
    };
  };
})(window);
