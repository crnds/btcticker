package com.btcticker.app;

import android.content.Context;
import android.graphics.RectF;

public class CombinedWidgetProvider extends BaseWidgetProvider {

    static final String ACTION_REFRESH        = "com.btcticker.app.COMBINED_WIDGET_REFRESH";
    static final String ACTION_MANUAL_REFRESH = "com.btcticker.app.COMBINED_WIDGET_MANUAL_REFRESH";

    @Override protected String actionRefresh()       { return ACTION_REFRESH; }
    @Override protected String actionManualRefresh() { return ACTION_MANUAL_REFRESH; }
    @Override protected long   intervalMs()          { return PRICE_CHECK_MS; }
    @Override protected int    requestCodeBase()     { return 50; }

    @Override
    protected void fetch(Context ctx, boolean manual) {
        BinanceFeed.PRICE.refresh(ctx, manual ? 0 : Feed.DEDUPE_MS);
        KrakenCdc.FEED.refresh(ctx, Feed.SLOW_STALE_MS);
    }

    @Override
    protected void draw(Context ctx, WidgetCanvas g) {
        float mid = g.w * 0.5f;
        g.price(new RectF(g.pad, g.pad, mid - 7, g.h - g.pad),
            BinanceFeed.price(ctx), BinanceFeed.change(ctx), WidgetCanvas.UNDER);
        g.divider(mid);
        // the time belongs to the price, which updates far more often
        g.header("", mid + 8, BinanceFeed.PRICE.updatedAt(ctx), BinanceFeed.PRICE.isFresh(ctx, PRICE_OLD_MS));
        g.strip(new RectF(mid + 8, WidgetCanvas.BELOW_HEADER, g.w - g.pad, g.h - g.pad), KrakenCdc.blocks(ctx));
    }

    @Override protected String describe(Context ctx) { return describePrice(ctx) + ". " + describeCdc(ctx); }
}
