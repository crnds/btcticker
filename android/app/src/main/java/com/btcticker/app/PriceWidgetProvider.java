package com.btcticker.app;

import android.content.Context;
import android.graphics.RectF;

public class PriceWidgetProvider extends BaseWidgetProvider {

    static final String ACTION_REFRESH        = "com.btcticker.app.PRICE_WIDGET_REFRESH";
    static final String ACTION_MANUAL_REFRESH = "com.btcticker.app.PRICE_WIDGET_MANUAL_REFRESH";

    @Override protected String actionRefresh()       { return ACTION_REFRESH; }
    @Override protected String actionManualRefresh() { return ACTION_MANUAL_REFRESH; }
    @Override protected long   intervalMs()          { return PRICE_CHECK_MS; }
    @Override protected int    requestCodeBase()     { return 10; }

    @Override
    protected void fetch(Context ctx, boolean manual) {
        BinanceFeed.PRICE.refresh(ctx, manual ? 0 : Feed.DEDUPE_MS);
        BinanceFeed.CANDLES.refresh(ctx, manual ? 0 : Feed.DEDUPE_MS);
    }

    @Override
    protected void draw(Context ctx, WidgetCanvas g) {
        // price row on top, 24h of candles in whatever height is left
        float rowH = Math.min(g.h * 0.36f, 40);
        float right = g.price(new RectF(g.pad, g.pad - 2, g.w - g.pad - 20, g.pad - 2 + rowH),
            BinanceFeed.price(ctx), BinanceFeed.change(ctx), WidgetCanvas.BESIDE);

        RectF chart = new RectF(g.pad, g.pad + rowH + 4, g.w - g.pad, g.h - g.pad);
        long at = BinanceFeed.PRICE.updatedAt(ctx);
        boolean fresh = BinanceFeed.PRICE.isFresh(ctx, PRICE_OLD_MS);
        if (!g.timeAtIcon(right, at, fresh)) {
            // under a tall chart, beside a short one: never on top of the candles
            g.time(g.pad, chart.bottom - 5, at, fresh);
            if (chart.height() > 45) chart.bottom -= 14;
            else chart.left += WidgetCanvas.timeWidth(at) + 6;
        }
        g.candles(chart, BinanceFeed.candles(ctx));
    }

    @Override protected String describe(Context ctx) { return describePrice(ctx); }
}
