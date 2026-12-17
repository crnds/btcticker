package com.btcticker.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.RectF;

import org.json.JSONObject;

public class FearGreedWidgetProvider extends BaseWidgetProvider {

    static final String ACTION_REFRESH        = "com.btcticker.app.FG_WIDGET_REFRESH";
    static final String ACTION_MANUAL_REFRESH = "com.btcticker.app.FG_WIDGET_MANUAL_REFRESH";

    @Override protected String actionRefresh()       { return ACTION_REFRESH; }
    @Override protected String actionManualRefresh() { return ACTION_MANUAL_REFRESH; }
    @Override protected long   intervalMs()          { return SLOW_CHECK_MS; }
    @Override protected int    requestCodeBase()     { return 70; }

    // alternative.me serves the same index keyless; never embed an API key here:
    // anything in the APK is world-readable
    private static final Feed FEED = new Feed("btc_feargreed_widget",
            "https://api.alternative.me/fng/?limit=1") {
        @Override protected void store(String body, SharedPreferences.Editor e) throws Exception {
            JSONObject data = new JSONObject(body).getJSONArray("data").getJSONObject(0);
            e.putInt("value", data.getInt("value"));
            e.putString("label", data.getString("value_classification"));
        }
    };

    @Override
    protected void fetch(Context ctx, boolean manual) {
        FEED.refresh(ctx, manual ? 0 : Feed.SLOW_STALE_MS);
    }

    @Override
    protected void draw(Context ctx, WidgetCanvas g) {
        g.corner("F&G", FEED.updatedAt(ctx), FEED.isFresh(ctx, SLOW_OLD_MS));
        // between the text on the left and the refresh icon
        g.gauge(new RectF(g.pad + 37, g.pad - 2, g.w - g.pad - 14, g.h - g.pad + 2), value(ctx), label(ctx));
    }

    @Override
    protected String describe(Context ctx) {
        return value(ctx) < 0 ? "Fear and Greed not loaded" : "Fear and Greed " + value(ctx) + ", "
            + label(ctx) + ", updated " + WidgetCanvas.stamp(FEED.updatedAt(ctx));
    }

    private static int    value(Context ctx) { return FEED.prefs(ctx).getInt("value", -1); }
    private static String label(Context ctx) { return FEED.prefs(ctx).getString("label", ""); }
}
