// ── palette.js ────────────────────────────────────────────
// The ESP32 firmware's 16-colour palette (COL_BASE in ui.cpp) and the three
// ways it gets remapped: red-only night mode, night shift, and brightness.
//
// Every colour on the page comes from here: apply() writes them to :root as CSS
// variables and the chart canvas reads the same object. Dimming by recomputing
// ~16 variables costs nothing per frame, unlike a full-page filter or overlay,
// which forces the whole viewport to be re-composited on every repaint.
// style.css repeats the base values only so the first paint isn't unstyled.
(function (global) {
  'use strict';
  const BTC = global.BTC = global.BTC || {};
  const palette = BTC.palette = {};

  palette.BASE = Object.freeze({
    bg:       '#000000',
    text:     '#F7F7F7',
    text2:    '#9CA2AD',
    text3:    '#73828C',
    good:     '#3BDB7B',
    goodDim:  '#187B42',
    bad:      '#FF5163',
    badDim:   '#8B2D3B',
    amber:    '#FFB221',
    amberDim: '#5A3D10',
    blue:     '#52C2F7',
    bwBull:   '#7B828C',
    panel:    '#101418',
    panelHi:  '#212529',
    border:   '#292D31',
    grid:     '#181D21',
  });

  // firmware WARM_BLUE_PCT / WARM_GREEN_PCT, indexed by night-shift level
  const WARM = [null, { g: 0.95, b: 0.35 }, { g: 0.85, b: 0.20 }];

  const parse = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const toHex = rgb => '#' + rgb
    .map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

  // luminance moved into the red channel: contrast survives, blue/green are 0
  palette.redOnly = function redOnly(hex) {
    const [r, g, b] = parse(hex);
    return toHex([0.299 * r + 0.587 * g + 0.114 * b, 0, 0]);
  };

  palette.warm = function warm(hex, level) {
    const w = WARM[level];
    if (!w) return hex.toLowerCase();
    const [r, g, b] = parse(hex);
    return toHex([r, g * w.g, b * w.b]);
  };

  // A backlight scales linear light, but hex values are gamma-encoded. Scaling
  // them directly would make "1%" pure black; going through gamma makes it
  // about as dim as the device at 1% while staying readable in a dark room.
  palette.dim = function dim(hex, level) {
    if (level >= 1) return hex.toLowerCase();
    const k = Math.pow(Math.max(level, 0), 1 / 2.2);
    return toHex(parse(hex).map(v => v * k));
  };

  // { night, shift: 0-2, level: 0-1 } -> a function mapping any hex colour.
  // Precedence matches the firmware: red-only beats night shift.
  palette.mapper = function mapper({ night, shift, level }) {
    return hex => palette.dim(night ? palette.redOnly(hex) : palette.warm(hex, shift), level);
  };

  palette.resolve = function resolve(state) {
    const map = palette.mapper(state);
    const out = {};
    for (const [k, v] of Object.entries(palette.BASE)) out[k] = map(v);
    return out;
  };

  palette.cssName = k => '--' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());

  palette.apply = function apply(colors, el) {
    for (const [k, v] of Object.entries(colors)) el.style.setProperty(palette.cssName(k), v);
  };
})(window);
