package com.btcticker.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import android.widget.RemoteViews;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Shared plumbing for all ticker widgets: repeating-alarm scheduling, refresh
 * routing, background fetches, and drawing at each widget's real size.
 *
 * Every update draws twice: at once from the cache, so a widget is never blank,
 * and again after the fetch. Refresh broadcasts are handled with goAsync() so
 * the process isn't killed mid-fetch when an alarm fires while the app is dead.
 */
public abstract class BaseWidgetProvider extends AppWidgetProvider {

    static final String TAG = "btcticker.widget";

    static final long PRICE_CHECK_MS = 10 * 60_000L;
    // CDC and Fear & Greed look every hour but fetch only data that is
    // Feed.SLOW_STALE_MS old; the next look is the retry after a failure
    static final long SLOW_CHECK_MS = 3600_000L;
    // status dot turns amber: two missed price updates / two missed slow ones
    static final long PRICE_OLD_MS = 25 * 60_000L;
    static final long SLOW_OLD_MS  = 2 * Feed.SLOW_STALE_MS;

    // One executor for every widget class: serialises all fetches and the
    // shared-prefs cache writes behind them
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    protected abstract String actionRefresh();
    protected abstract String actionManualRefresh();
    protected abstract long intervalMs();
    /** Alarm PendingIntent request code; manual refresh uses base + 1. */
    protected abstract int requestCodeBase();

    /** Blocking, on the background executor. manual = the user tapped refresh. */
    protected abstract void fetch(Context ctx, boolean manual);
    /** Draw from the cache only. */
    protected abstract void draw(Context ctx, WidgetCanvas g);
    /** What a screen reader says; the widget itself is a picture. */
    protected abstract String describe(Context ctx);

    // ── AppWidgetProvider callbacks ──────────────────────────
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        scheduleAlarm(ctx);
        update(ctx, mgr, ids, false);
    }

    @Override public void onEnabled(Context ctx)  { scheduleAlarm(ctx); }
    @Override public void onDisabled(Context ctx) { cancelAlarm(ctx); }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle options) {
        post(ctx, mgr, new int[] { id }, false, WidgetCanvas.CONNECTING); // resized: redraw only
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        boolean manual = actionManualRefresh().equals(action);
        if (!manual && !actionRefresh().equals(action)) {
            super.onReceive(ctx, intent); // system actions → onUpdate/onEnabled/…
            return;
        }
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, getClass()));
        if (ids.length > 0) update(ctx, mgr, ids, manual);
    }

    private void update(Context ctx, AppWidgetManager mgr, int[] ids, boolean manual) {
        post(ctx, mgr, ids, manual, WidgetCanvas.CONNECTING);
        PendingResult pr = goAsync();
        EXECUTOR.execute(() -> {
            try {
                fetch(ctx, manual);
                post(ctx, mgr, ids, false, WidgetCanvas.OFFLINE);
            } finally {
                if (pr != null) pr.finish();
            }
        });
    }

    // ── Drawing ──────────────────────────────────────────────
    private void post(Context ctx, AppWidgetManager mgr, int[] ids, boolean busy, String noData) {
        for (int id : ids) {
            try {
                mgr.updateAppWidget(id, render(ctx, mgr, id, busy, noData));
            } catch (Exception e) {
                Log.w(TAG, getClass().getSimpleName() + " draw failed", e);
            }
        }
    }

    private RemoteViews render(Context ctx, AppWidgetManager mgr, int id, boolean busy, String noData) {
        Bundle o = mgr.getAppWidgetOptions(id);
        AppWidgetProviderInfo info = mgr.getAppWidgetInfo(id);
        float density = ctx.getResources().getDisplayMetrics().density;
        int defW = info == null ? 110 : Math.round(info.minWidth / density);
        int defH = info == null ? 64  : Math.round(info.minHeight / density);
        // the launcher reports min width × max height for portrait, and the
        // other way round for landscape
        int minW = size(o, AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,  defW);
        int maxW = size(o, AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,  minW);
        int minH = size(o, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, defH);
        int maxH = size(o, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);
        RemoteViews portrait = view(ctx, minW, maxH, busy, noData);
        if (minW == maxW && minH == maxH) return portrait;
        return new RemoteViews(view(ctx, maxW, minH, busy, noData), portrait);
    }

    private static int size(Bundle o, String key, int fallback) {
        int v = o == null ? 0 : o.getInt(key, 0);
        return v > 0 ? Math.min(Math.max(v, 40), 500) : fallback; // cap: bitmap memory
    }

    private RemoteViews view(Context ctx, int w, int h, boolean busy, String noData) {
        WidgetCanvas g = new WidgetCanvas(ctx, w, h, noData);
        draw(ctx, g);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_canvas);
        v.setImageViewBitmap(R.id.widget_image, g.bitmap);
        v.setContentDescription(R.id.widget_image, describe(ctx));
        v.setInt(R.id.widget_refresh, "setColorFilter", busy ? WidgetCanvas.AMBER : WidgetCanvas.TEXT2);
        v.setOnClickPendingIntent(R.id.widget_refresh, manualRefreshIntent(ctx));
        return v;
    }

    /** "BTC 45,118 dollars, -5 percent in 24 hours, updated 14:05" */
    static String describePrice(Context ctx) {
        String price = BinanceFeed.price(ctx);
        if (price == null) return "BTC price not loaded";
        return "BTC " + price + " dollars, " + Math.round(BinanceFeed.change(ctx))
            + " percent in 24 hours, updated " + WidgetCanvas.stamp(BinanceFeed.PRICE.updatedAt(ctx));
    }

    static String describeCdc(Context ctx) {
        int bulls = 0, n = 0;
        for (KrakenCdc.Block b : KrakenCdc.blocks(ctx)) { n++; if (b.bull) bulls++; }
        return n == 0 ? "CDC Action Zone not loaded" : "CDC Action Zone: " + bulls + " of " + n
            + " days bullish, updated " + WidgetCanvas.stamp(KrakenCdc.FEED.updatedAt(ctx));
    }

    // ── Alarm ────────────────────────────────────────────────

    private void scheduleAlarm(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.setInexactRepeating(AlarmManager.RTC,
            System.currentTimeMillis() + intervalMs(), intervalMs(), alarmIntent(ctx));
    }

    private void cancelAlarm(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(alarmIntent(ctx));
    }

    private PendingIntent alarmIntent(Context ctx) {
        Intent i = new Intent(ctx, getClass());
        i.setAction(actionRefresh());
        return PendingIntent.getBroadcast(ctx, requestCodeBase(), i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    protected PendingIntent manualRefreshIntent(Context ctx) {
        Intent i = new Intent(ctx, getClass());
        i.setAction(actionManualRefresh());
        return PendingIntent.getBroadcast(ctx, requestCodeBase() + 1, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
