package com.btcticker.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Draws widgets with the web page's design: palette.js colours, JetBrains Mono,
 * and the price row, chart and CDC strip rules of style.css, chart.js and app.js.
 *
 * Everything is one bitmap because RemoteViews can't load the font or draw a
 * chart. All sizes are in dp; the canvas is scaled once. Text widths are plain
 * arithmetic: the font is fixed-width, 0.6em per character. The font files are
 * an ASCII subset (plus … and —), so draw no other characters.
 */
final class WidgetCanvas {
    // palette.js BASE
    static final int BG = 0xFF000000, TEXT = 0xFFF7F7F7, TEXT2 = 0xFF9CA2AD, TEXT3 = 0xFF73828C,
        GOOD = 0xFF3BDB7B, GOOD_DIM = 0xFF187B42, BAD = 0xFFFF5163, BAD_DIM = 0xFF8B2D3B,
        AMBER = 0xFFFFB221, AMBER_DIM = 0xFF5A3D10, PANEL = 0xFF101418, BORDER = 0xFF292D31,
        GRID = 0xFF181D21;
    // shared.js fng.COLORS: extreme fear → extreme greed
    private static final int[] FNG = { 0xFFff1744, 0xFFff6d00, 0xFFffeb3b, 0xFF69f0ae, 0xFF00e676 };

    /** Where price() puts the 24h change. */
    static final int BESIDE = 0, UNDER = 1, NONE = 2;

    static final String CONNECTING = "CONNECTING", OFFLINE = "OFFLINE";

    private static final float ADV = 0.6f;          // glyph advance, em
    private static final float CAP = 0.73f;         // digit height, em
    private static final float LABEL = 8.5f;        // small text, dp
    private static final float HEAD_Y = 16f;        // centre of the refresh icon (widget_canvas.xml)
    private static final float ICON_W = 17f;        // room the icon takes from the right
    /** Where content starts when there is a header row above it. */
    static final float BELOW_HEADER = 25f;

    private static Typeface regular, bold;

    final Bitmap bitmap;
    final float w, h, pad;
    private final String noData;
    private boolean saidNoData;                     // once per widget is enough
    private final Canvas c;
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float px;                         // one device pixel, in dp

    /** noData is shown in place of data that has never loaded. */
    WidgetCanvas(Context ctx, float wDp, float hDp, String noData) {
        if (regular == null) {
            regular = Typeface.createFromAsset(ctx.getAssets(), "fonts/jetbrains-mono-400.ttf");
            bold    = Typeface.createFromAsset(ctx.getAssets(), "fonts/jetbrains-mono-800.ttf");
        }
        float d = ctx.getResources().getDisplayMetrics().density;
        w = wDp;
        h = hDp;
        pad = w < 110 ? 8 : 10;
        px = 1 / d;
        this.noData = noData;
        bitmap = Bitmap.createBitmap(Math.round(w * d), Math.round(h * d), Bitmap.Config.ARGB_8888);
        c = new Canvas(bitmap);
        c.scale(d, d);
    }

    // ── text ─────────────────────────────────────────────────
    private static float width(String s, float size) { return s.length() * ADV * size; }

    /** Vertically centred on cy. Returns the width. */
    private float text(String s, float x, float cy, float size, boolean heavy, int color) {
        p.setStyle(Paint.Style.FILL);
        p.setTypeface(heavy ? bold : regular);
        p.setTextSize(size);
        p.setColor(color);
        c.drawText(s, x, cy + size * CAP / 2, p);
        return width(s, size);
    }

    /**
     * When the data was fetched: "14:05", or "16 Dec" if that wasn't today.
     * Never a relative age: a widget is only redrawn when it updates, so
     * "8s ago" would stay on screen for hours.
     */
    static String stamp(long ts) {
        SimpleDateFormat day = new SimpleDateFormat("d MMM", Locale.ENGLISH);
        String d = day.format(new Date(ts));
        if (!d.equals(day.format(new Date()))) return d;
        return new SimpleDateFormat("HH:mm", Locale.ENGLISH).format(new Date(ts));
    }

    private void fill(int color) {
        p.setStyle(Paint.Style.FILL);
        p.setColor(color);
    }

    private void dot(float x, float y, boolean fresh) {
        fill(fresh ? GOOD : AMBER);
        c.drawCircle(x, y, 2, p);
    }

    // ── rows ─────────────────────────────────────────────────
    /**
     * Top row, level with the refresh icon: label, then a status dot and the
     * fetch time. Drops the label, then the dot, when there's no room.
     */
    void header(String label, float x, long ts, boolean fresh) {
        float right = w - pad - ICON_W;
        String time = ts > 0 ? stamp(ts) : "";
        float timeW = width(time, LABEL), dotW = time.isEmpty() ? 0 : 7, gap = LABEL;
        if (!label.isEmpty() && x + width(label, LABEL) + gap + dotW + timeW <= right) {
            x += text(label, x, HEAD_Y, LABEL, false, TEXT3) + gap;
        }
        if (time.isEmpty()) return;
        if (x + dotW + timeW <= right) {
            dot(x + 2, HEAD_Y, fresh);
            x += dotW;
        }
        text(time, x, HEAD_Y, LABEL, false, TEXT2);
    }

    /** Status dot and fetch time, vertically centred on cy. */
    void time(float x, float cy, long ts, boolean fresh) {
        if (ts == 0) return;
        dot(x + 2, cy, fresh);
        text(stamp(ts), x + 7, cy, LABEL, false, TEXT2);
    }
    static float timeWidth(long ts) { return ts == 0 ? 0 : 7 + width(stamp(ts), LABEL); }

    /** Beside the refresh icon, if it fits after x. */
    boolean timeAtIcon(float x, long ts, boolean fresh) {
        float left = w - pad - ICON_W - 3 - timeWidth(ts);
        if (left < x + 6) return false;
        time(left, HEAD_Y, ts, fresh);
        return true;
    }

    /** Label with the time on a second line, for a widget whose middle is taken. */
    void corner(String label, long ts, boolean fresh) {
        text(label, pad, HEAD_Y, LABEL, false, TEXT3);
        time(pad, HEAD_Y + 13, ts, fresh);
    }

    /** The 24h change in the header row, then the status dot: no room for a time. */
    void chipHeader(String price, float change, boolean fresh) {
        if (price == null) return;
        dot(chip(pct(change), pad, HEAD_Y, 8, change >= 0 ? GOOD : BAD, BG) + 6, HEAD_Y, fresh);
    }

    private static String pct(float change) {
        int v = Math.round(change);
        return (v > 0 ? "+" : "") + v + "%";
    }

    /**
     * Small grey dollar sign, heavy white price, and the 24h change on a filled
     * chip: BESIDE it, UNDER it, or not drawn (NONE). Returns the right edge.
     */
    float price(RectF r, String price, float change, int chipAt) {
        if (price == null) {
            saidNoData = true;
            float s = Math.min(LABEL * 1.2f, r.width() / (noData.length() * ADV + 0.9f));
            return chip(noData, r.left, r.centerY(), s, PANEL, noDataColor());
        }
        String tag = pct(change);
        int tagColor = change >= 0 ? GOOD : BAD;
        float figure = price.length() * ADV + 0.36f;     // em, dollar sign included
        float chipEm = 0.5f * (tag.length() * ADV + 0.9f);

        float size, cy, chipSize;
        if (chipAt == UNDER) {
            size = Math.min(r.width() / figure, r.height() / 1.75f);
            chipSize = Math.max(size * 0.5f, 8);
            float total = size * (CAP + 0.35f) + chipSize * 1.4f;
            cy = r.centerY() - total / 2 + size * CAP / 2;
        } else {
            size = Math.min(r.width() / (figure + (chipAt == BESIDE ? 0.25f + chipEm : 0)), r.height() / 0.85f);
            chipSize = size * 0.5f;
            cy = r.centerY();
        }
        text("$", r.left, cy + size * CAP / 4, size * 0.5f, false, TEXT2); // on the price's baseline
        float x = r.left + 0.36f * size;
        x += text(price, x, cy, size, true, TEXT);
        if (chipAt == BESIDE) return chip(tag, x + 0.25f * size, cy, chipSize, tagColor, BG);
        if (chipAt == UNDER) chip(tag, r.left, cy + size * (CAP / 2 + 0.35f) + chipSize * 0.7f, chipSize, tagColor, BG);
        return x;
    }

    private float chip(String s, float x, float cy, float size, int fill, int color) {
        float cw = width(s, size) + 0.9f * size, r = 0.3f * size;
        fill(fill);
        c.drawRoundRect(new RectF(x, cy - 0.7f * size, x + cw, cy + 0.7f * size), r, r, p);
        text(s, x + 0.45f * size, cy, size, color == BG, color);
        return x + cw;
    }

    private int noDataColor() { return OFFLINE.equals(noData) ? BAD : TEXT2; }

    /** In place of a chart that has no data yet. */
    private void note(RectF r) {
        if (saidNoData) return;
        saidNoData = true;
        float s = Math.min(LABEL, r.width() / (noData.length() * ADV));
        text(noData, r.centerX() - width(noData, s) / 2, r.centerY(), s, false, noDataColor());
    }

    void divider(float x) {
        fill(BORDER);
        c.drawRect(x, pad, x + Math.max(1, px), h - pad, p);
    }

    // ── chart.js: red/green candles, the newest one hollow ───
    void candles(RectF r, List<double[]> ks) {
        int n = ks.size();
        if (n == 0) { note(r); return; }
        double min = Double.MAX_VALUE, max = -Double.MAX_VALUE;
        for (double[] k : ks) { max = Math.max(max, k[1]); min = Math.min(min, k[2]); }
        double span = max > min ? max - min : 1;
        float lw = Math.max(px, 0.5f);

        fill(GRID);
        for (int i = 0; i <= 2; i++) {
            float y = r.top + (r.height() - lw) * i / 2;
            c.drawRect(r.left, y, r.right, y + lw, p);
        }
        float last = y(r, ks.get(n - 1)[3], min, span);
        p.setColor(AMBER_DIM);
        for (float x = r.left; x < r.right; x += 4) {
            c.drawRect(x, last, Math.min(x + 2.3f, r.right), last + lw, p);
        }

        float slot = r.width() / n, bw = slot * 0.8f;
        for (int i = 0; i < n; i++) {
            double[] k = ks.get(i);
            boolean bull = k[3] >= k[0];
            float x = r.left + i * slot, mid = x + bw / 2;
            float top = y(r, Math.max(k[0], k[3]), min, span);
            float bot = Math.max(y(r, Math.min(k[0], k[3]), min, span), top + lw);
            p.setColor(bull ? GOOD_DIM : BAD_DIM);
            c.drawRect(mid - lw / 2, y(r, k[1], min, span), mid + lw / 2, y(r, k[2], min, span), p);
            p.setColor(bull ? GOOD : BAD);
            c.drawRect(x, top, x + bw, bot, p);
            if (i == n - 1 && bw > 3 * lw && bot - top > 3 * lw) {
                p.setColor(BG);
                c.drawRect(x + lw, top + lw, x + bw - lw, bot - lw, p);
            }
        }
    }

    private static float y(RectF r, double v, double min, double span) {
        return r.bottom - (float) ((v - min) / span) * r.height();
    }

    // ── app.js renderCdcStrip: up = bull, down = bear ────────
    void strip(RectF r, List<KrakenCdc.Block> blocks) {
        int n = blocks.size();
        if (n == 0) { note(r); return; }
        double min = Double.MAX_VALUE, max = -Double.MAX_VALUE;
        for (KrakenCdc.Block b : blocks) { min = Math.min(min, b.diff); max = Math.max(max, b.diff); }
        double range = max > min ? max - min : 1;
        float mid = r.centerY(), half = r.height() / 2;
        float slot = r.width() / n, gap = Math.min(slot * 0.2f, 1.5f), rad = Math.min(1, slot * 0.2f);

        fill(BORDER);
        c.drawRect(r.left, mid, r.right, mid + Math.max(px, 0.5f), p);
        for (int i = 0; i < n; i++) {
            KrakenCdc.Block b = blocks.get(i);
            float len = half * (float) (0.08 + (b.diff - min) / range * 0.92);
            float x = r.left + i * slot;
            p.setColor(b.bull ? GOOD : BAD);
            p.setAlpha(b.today ? 102 : 255);
            c.drawRoundRect(new RectF(x, b.bull ? mid - len : mid, x + slot - gap,
                b.bull ? mid : mid + len), rad, rad, p);
        }
        p.setAlpha(255);
    }

    // ── Fear & Greed gauge ───────────────────────────────────
    void gauge(RectF r, int value, String label) {
        if (value < 0) { note(r); return; }
        float labelSize = Math.min(LABEL, r.width() / (Math.max(label.length(), 1) * ADV));
        float stroke = Math.min(r.height() * 0.13f, 8);
        float below = 5 + labelSize;             // the label's room under the arc
        float radius = Math.min(r.height() - below - stroke / 2, (r.width() - stroke) / 2);
        float cx = r.centerX(), cy = r.centerY() + (radius + stroke / 2 - below) / 2;
        RectF oval = new RectF(cx - radius, cy - radius, cx + radius, cy + radius);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(stroke);
        for (int i = 0; i < 5; i++) {            // 5 × 34° + 4 × 2.5° gaps = 180°
            p.setColor(FNG[i]);
            c.drawArc(oval, 180f + i * 36.5f, 34f, false, p);
        }
        double rad = Math.toRadians(180 + value * 1.8);
        float dx = cx + radius * (float) Math.cos(rad), dy = cy + radius * (float) Math.sin(rad);
        fill(BG);
        c.drawCircle(dx, dy, stroke * 0.8f, p);
        p.setColor(TEXT);
        c.drawCircle(dx, dy, stroke * 0.55f, p);

        String v = String.valueOf(value);
        float size = radius * 0.85f;
        text(v, cx - width(v, size) / 2, cy - size * CAP / 2, size, true, FNG[Math.min(value / 20, 4)]);
        text(label, cx - width(label, labelSize) / 2, cy + 5 + labelSize / 2, labelSize, false, TEXT2);
    }
}
