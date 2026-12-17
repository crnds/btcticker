package com.btcticker.app;

import android.content.Context;
import android.graphics.RectF;

public class CdcWidgetSmallProvider extends BaseWidgetProvider {

    static final String ACTION_REFRESH        = "com.btcticker.app.CDC_WIDGET_SMALL_REFRESH";
    static final String ACTION_MANUAL_REFRESH = "com.btcticker.app.CDC_WIDGET_SMALL_MANUAL_REFRESH";

    @Override protected String actionRefresh()       { return ACTION_REFRESH; }
    @Override protected String actionManualRefresh() { return ACTION_MANUAL_REFRESH; }
    @Override protected long   intervalMs()          { return SLOW_CHECK_MS; }
    @Override protected int    requestCodeBase()     { return 40; }

    @Override
    protected void fetch(Context ctx, boolean manual) {
        KrakenCdc.FEED.refresh(ctx, manual ? 0 : Feed.SLOW_STALE_MS);
    }

    @Override
    protected void draw(Context ctx, WidgetCanvas g) {
        g.header("CDC", g.pad, KrakenCdc.FEED.updatedAt(ctx), KrakenCdc.FEED.isFresh(ctx, SLOW_OLD_MS));
        g.strip(new RectF(g.pad, WidgetCanvas.BELOW_HEADER, g.w - g.pad, g.h - g.pad), KrakenCdc.blocks(ctx));
    }

    @Override protected String describe(Context ctx) { return describeCdc(ctx); }
}
