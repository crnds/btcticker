package com.btcticker.app;

import android.content.Context;
import android.graphics.RectF;

public class PriceWidgetSmallProvider extends BaseWidgetProvider {

    static final String ACTION_REFRESH        = "com.btcticker.app.PRICE_WIDGET_SMALL_REFRESH";
    static final String ACTION_MANUAL_REFRESH = "com.btcticker.app.PRICE_WIDGET_SMALL_MANUAL_REFRESH";

    @Override protected String actionRefresh()       { return ACTION_REFRESH; }
    @Override protected String actionManualRefresh() { return ACTION_MANUAL_REFRESH; }
    @Override protected long   intervalMs()          { return PRICE_CHECK_MS; }
    @Override protected int    requestCodeBase()     { return 30; }

    @Override
    protected void fetch(Context ctx, boolean manual) {
        BinanceFeed.PRICE.refresh(ctx, manual ? 0 : Feed.DEDUPE_MS);
    }

    @Override
    protected void draw(Context ctx, WidgetCanvas g) {
        g.header("", g.pad, BinanceFeed.PRICE.updatedAt(ctx), BinanceFeed.PRICE.isFresh(ctx, PRICE_OLD_MS));
        g.price(new RectF(g.pad, WidgetCanvas.BELOW_HEADER, g.w - g.pad, g.h - g.pad),
            BinanceFeed.price(ctx), BinanceFeed.change(ctx), WidgetCanvas.UNDER);
    }

    @Override protected String describe(Context ctx) { return describePrice(ctx); }
}
