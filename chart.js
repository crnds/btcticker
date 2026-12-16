// ── chart.js ──────────────────────────────────────────────
// Canvas chart, ported from drawChart() in the firmware's ui.cpp. All geometry
// is in whole device pixels so one-pixel lines stay sharp at any DPR.
(function (global) {
  'use strict';
  const BTC = global.BTC = global.BTC || {};
  const chart = BTC.chart = {};

  const fmt = n => Math.round(n).toLocaleString('en-US');

  // canvas: already sized to its box (see chart.fit)
  // m: { bars: [candle|null…], zones: Map|null, style: 'rg'|'bw'|'line',
  //      price: number|null, colors, dpr }
  // Returns { min, max } of the drawn range, or null when there was nothing.
  chart.draw = function draw(canvas, m) {
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height, c = m.colors;
    g.clearRect(0, 0, W, H);

    const n = m.bars.length;
    const zoneOf = k => m.zones && m.style !== 'line' ? m.zones.get(k.t) : null;
    let min = Infinity, max = -Infinity;
    for (const k of m.bars) {
      if (!k) continue;
      min = Math.min(min, k.l);
      max = Math.max(max, k.h);
      // the EMAs carry history from before the visible window and can sit
      // outside its candles, so the scale has to make room for them too
      const z = zoneOf(k);
      if (z) { min = Math.min(min, z.fast, z.slow); max = Math.max(max, z.fast, z.slow); }
    }
    if (!Number.isFinite(min) || W < 20 || H < 20) return null;
    const span = Math.max(max - min, 1);   // a dead-flat market must not divide by 0

    // the device is 320 px wide; `u` is one of its pixels, scaled up gently
    const dpr = m.dpr;
    const u  = Math.min(Math.max(Math.min(W / dpr / 640, H / dpr / 240), 1), 2.5) * dpr;
    const lw = Math.max(1, Math.round(u));
    const fontPx = Math.round(Math.min(Math.max(Math.min(H / dpr * 0.05, W / dpr * 0.034), 11), 20) * dpr);

    const pad = Math.round(6 * u);          // keeps CDC dots inside the canvas
    const x0 = 0, y0 = pad, plotW = W, plotH = H - 2 * pad;
    const yOf = p => y0 + Math.round((1 - (p - min) / span) * (plotH - lw));
    const xOf = i => x0 + Math.floor(i * plotW / n);

    const yMax = yOf(max), yMin = yOf(min), yMid = yOf((max + min) / 2);
    g.fillStyle = c.grid;
    for (const y of [yMax, yMid, yMin]) g.fillRect(x0, y, plotW, lw);

    if (m.style === 'line') drawLine(); else { if (m.zones) drawEmas(); drawCandles(); }
    drawLabels();
    if (m.price !== null) drawLastPrice(m.price);
    return { min, max };

    function slot(i) {
      const x = xOf(i), cw = Math.max(1, xOf(i + 1) - x);
      const gap = cw >= 3 * lw ? Math.max(1, Math.round(cw * 0.15)) : cw >= 3 ? 1 : 0;
      const bw = cw - gap;
      return { x, cw, bw, mid: x + bw / 2 };
    }

    // calls fn(prev, cur) for neighbours only, so lines break across gaps
    function segments(fn) {
      for (let i = 1; i < n; i++) if (m.bars[i - 1] && m.bars[i]) fn(i - 1, i);
    }

    function drawLine() {
      const bottom = y0 + plotH;
      let run = [];
      const flush = () => {
        if (!run.length) return;
        if (run.length === 1) run.push([run[0][0] + lw, run[0][1]]);
        g.beginPath();
        run.forEach(([x, y]) => g.lineTo(x, y));
        g.lineTo(run[run.length - 1][0], bottom);
        g.lineTo(run[0][0], bottom);
        g.fillStyle = c.amberDim;
        g.fill();
        g.beginPath();
        run.forEach(([x, y]) => g.lineTo(x, y));
        g.strokeStyle = c.amber;
        g.lineWidth = 2 * lw;
        g.lineJoin = 'round';
        g.stroke();
        run = [];
      };
      m.bars.forEach((k, i) => { if (k) run.push([(i + 0.5) * plotW / n, yOf(k.c)]); else flush(); });
      flush();
    }

    function drawEmas() {
      const pt = i => {
        const z = m.zones.get(m.bars[i].t);
        return { x: slot(i).mid, fast: yOf(z.fast), slow: yOf(z.slow), bull: z.bull };
      };
      g.globalAlpha = 0.45;
      segments((a, b) => {
        const p = pt(a), q = pt(b);
        g.fillStyle = q.bull ? c.goodDim : c.badDim;
        g.beginPath();
        g.moveTo(p.x, p.fast); g.lineTo(q.x, q.fast); g.lineTo(q.x, q.slow); g.lineTo(p.x, p.slow);
        g.fill();
      });
      g.globalAlpha = 1;
      g.lineWidth = lw;
      for (const [key, color] of [['fast', c.bad], ['slow', c.blue]]) {
        g.strokeStyle = color;
        g.beginPath();
        segments((a, b) => { const p = pt(a), q = pt(b); g.moveTo(p.x, p[key]); g.lineTo(q.x, q[key]); });
        g.stroke();
      }
    }

    function drawCandles() {
      const dots = [];
      m.bars.forEach((k, i) => {
        if (!k) return;
        const { x, bw, mid } = slot(i);
        const z = zoneOf(k);
        const bull = z ? z.bull : k.c >= k.o;
        const wide = bw >= 3 * lw;              // room for an outline
        const forming = i === n - 1;

        let body, wick, hollow = forming && wide;
        if (z) {
          body = z.bull ? (z.strong ? c.good : c.amber) : (z.strong ? c.bad : c.blue);
          wick = z.bull ? (z.strong ? c.goodDim : c.amberDim) : (z.strong ? c.badDim : c.blue);
        } else if (m.style === 'rg') {
          body = bull ? c.good : c.bad;
          wick = bull ? c.goodDim : c.badDim;
        } else {
          // Black/White: hollow = up, solid = down, the live candle included
          body = bull && !wide ? c.bwBull : c.text;
          wick = c.text;
          hollow = bull && wide;
        }

        const yH = yOf(k.h), yL = yOf(k.l);
        const top = Math.min(yOf(k.o), yOf(k.c));
        const len = Math.max(Math.abs(yOf(k.o) - yOf(k.c)), lw);
        const ww = Math.min(lw, bw);
        g.fillStyle = wick;
        g.fillRect(Math.round(mid - ww / 2), yH, ww, Math.max(yL - yH, lw));
        if (hollow && len > 2 * lw) {
          g.fillStyle = c.bg;
          g.fillRect(x, top, bw, len);
          g.strokeStyle = body;
          g.lineWidth = lw;
          g.strokeRect(x + lw / 2, top + lw / 2, bw - lw, len - lw);
        } else {
          g.fillStyle = body;
          g.fillRect(x, top, bw, len);
        }
        const r = 2.5 * u;
        if (z?.sell) dots.push([mid, Math.max(yH - r - 3 * u, r), r, c.bad]);
        if (z?.buy)  dots.push([mid, Math.min(yL + r + 3 * u, H - r), r, c.good]);
      });
      for (const [x, y, r, color] of dots) {
        g.fillStyle = color;
        g.beginPath();
        g.arc(x, y, r, 0, 2 * Math.PI);
        g.fill();
      }
    }

    // text on a background-coloured tag, readable over any candles
    function tag(text, x, yMidLine, color) {
      const w = g.measureText(text).width + 6 * dpr, h = fontPx + 4 * dpr;
      const y = Math.min(Math.max(yMidLine - h / 2, 0), H - h);
      g.fillStyle = c.bg;
      g.fillRect(x, y, w, h);
      g.fillStyle = color;
      g.fillText(text, x + 3 * dpr, y + h / 2 + dpr / 2);
    }

    function setFont() {
      g.font = `400 ${fontPx}px "JetBrains Mono", ui-monospace, monospace`;
      g.textBaseline = 'middle';
      g.textAlign = 'left';
    }

    function drawLabels() {
      setFont();
      tag(fmt(max), x0, yMax + fontPx * 0.8, c.text2);
      tag(fmt((max + min) / 2), x0, yMid, c.text2);
      tag(fmt(min), x0, yMin - fontPx * 0.8, c.text2);
    }

    // dashed line at the live price, with the price itself mid-chart
    function drawLastPrice(price) {
      const half = fontPx / 2 + 2 * dpr;
      const y = Math.round(Math.min(Math.max(yOf(price), y0 + half), y0 + plotH - half));
      const text = fmt(price);
      const w = g.measureText(text).width + 6 * dpr;
      const tx = Math.round(x0 + (plotW - w) / 2);
      const dash = Math.round(4 * u), step = Math.round(7 * u);
      g.fillStyle = c.amberDim;
      for (let x = x0; x + dash <= tx - 2 * u; x += step) g.fillRect(x, y, dash, lw);
      for (let x = tx + w + 2 * u; x + dash <= x0 + plotW; x += step) g.fillRect(Math.round(x), y, dash, lw);
      tag(text, tx, y, c.amber);
    }
  };

  // match the bitmap to the element's CSS box
  chart.fit = function fit(canvas, dpr) {
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  };
})(window);
