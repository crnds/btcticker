package com.btcticker.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

/**
 * One data source, cached in its own shared prefs file. Widgets draw only from
 * the cache; refresh() is the only thing that touches the network.
 */
abstract class Feed {
    /** Scheduled updates reuse data this recent, so several widgets share one request. */
    static final long DEDUPE_MS = 60_000L;
    /** CDC and Fear & Greed change slowly. */
    static final long SLOW_STALE_MS = 6 * 3600_000L;

    private final String prefsName, url;
    private volatile long lastFailure;

    Feed(String prefsName, String url) {
        this.prefsName = prefsName;
        this.url = url;
    }

    /** Parse the response and put what the widgets need into the editor. */
    protected abstract void store(String body, SharedPreferences.Editor e) throws Exception;

    /**
     * Blocking. Fetches unless the cache is at most maxAgeMs old (0 = always).
     * On failure the old cache stays, and scheduled updates don't try again for
     * a minute: otherwise every widget would wait for its own timeout.
     */
    final void refresh(Context ctx, long maxAgeMs) {
        if (maxAgeMs > 0 && (isFresh(ctx, maxAgeMs) || within(lastFailure, DEDUPE_MS))) return;
        try {
            SharedPreferences.Editor e = prefs(ctx).edit();
            store(Http.get(url), e);
            e.putLong("last_update", System.currentTimeMillis()).apply();
            lastFailure = 0;
        } catch (Exception ex) {
            lastFailure = System.currentTimeMillis();
            Log.w(BaseWidgetProvider.TAG, prefsName + " fetch failed", ex);
        }
    }

    final SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(prefsName, Context.MODE_PRIVATE);
    }

    /** When the cached data was fetched; 0 = never. */
    final long updatedAt(Context ctx) { return prefs(ctx).getLong("last_update", 0); }

    final boolean isFresh(Context ctx, long maxAgeMs) { return within(updatedAt(ctx), maxAgeMs); }

    /** A future timestamp (clock moved back) is not fresh. */
    private static boolean within(long ts, long maxAgeMs) {
        long age = System.currentTimeMillis() - ts;
        return ts > 0 && age >= 0 && age <= maxAgeMs;
    }
}
