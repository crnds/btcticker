package com.btcticker.app;

import android.content.Context;
import android.graphics.RectF;

public class MiniCombinedWidgetProvider extends BaseWidgetProvider {

    static final String ACTION_REFRESH        = "com.btcticker.app.MINI_COMBINED_WIDGET_REFRESH";
    static final String ACTION_MANUAL_REFRESH = "com.btcticker.app.MINI_COMBINED_WIDGET_MANUAL_REFRESH";

    @Override protected String actionRefresh()       { return ACTION_REFRESH; }
    @Override protected String actionManualRefresh() { return ACTION_MANUAL_REFRESH; }
    @Override protected long   intervalMs()          { return PRICE_CHECK_MS; }
    @Override protected int    requestCodeBase()     { return 60; }

    @Override
    protected void fetch(Context ctx, boolean manual) {
        BinanceFeed.PRICE.refresh(ctx, manual ? 0 : Feed.DEDUPE_MS);
        KrakenCdc.FEED.refresh(ctx, Feed.SLOW_STALE_MS);
    }

    @Override
    protected void draw(Context ctx, WidgetCanvas g) {
        g.chipHeader(BinanceFeed.price(ctx), BinanceFeed.change(ctx), BinanceFeed.PRICE.isFresh(ctx, PRICE_OLD_MS));
        float top = WidgetCanvas.BELOW_HEADER, split = top + (g.h - g.pad - top) * 0.42f;
        g.price(new RectF(g.pad, top, g.w - g.pad, split),
            BinanceFeed.price(ctx), BinanceFeed.change(ctx), WidgetCanvas.NONE);
        g.strip(new RectF(g.pad, split + 3, g.w - g.pad, g.h - g.pad), KrakenCdc.blocks(ctx));
    }

    @Override protected String describe(Context ctx) { return describePrice(ctx) + ". " + describeCdc(ctx); }
}
