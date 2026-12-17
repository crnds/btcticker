package com.btcticker.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** BTCUSDT from Binance: the live price with its 24h change, and 24h of candles. */
final class BinanceFeed {
    private static final String API = "https://api.binance.com/api/v3/";

    private BinanceFeed() {}

    static final Feed PRICE = new Feed("btc_price_widget", API + "ticker/24hr?symbol=BTCUSDT") {
        @Override protected void store(String body, SharedPreferences.Editor e) throws Exception {
            JSONObject json = new JSONObject(body);
            double p = Double.parseDouble(json.getString("lastPrice"));
            e.putString("price", String.format(Locale.US, "%,d", Math.round(p)));
            e.putFloat("change_val", (float) Double.parseDouble(json.getString("priceChangePercent")));
        }
    };

    // 48 half-hour candles: as many as stay readable on a 2×1 widget
    static final Feed CANDLES = new Feed("btc_candles_widget",
            API + "klines?symbol=BTCUSDT&interval=30m&limit=48") {
        @Override protected void store(String body, SharedPreferences.Editor e) throws Exception {
            JSONArray in = new JSONArray(body), out = new JSONArray();
            for (int i = 0; i < in.length(); i++) {
                JSONArray k = in.getJSONArray(i), ohlc = new JSONArray();
                for (int f = 1; f <= 4; f++) ohlc.put(Double.parseDouble(k.getString(f)));
                out.put(ohlc);
            }
            if (out.length() == 0) throw new Exception("no candles");
            e.putString("ohlc", out.toString());
        }
    };

    /** Formatted price without the dollar sign, or null before the first fetch. */
    static String price(Context ctx)  { return PRICE.prefs(ctx).getString("price", null); }
    static float  change(Context ctx) { return PRICE.prefs(ctx).getFloat("change_val", 0f); }

    /** {open, high, low, close} per candle, oldest first; empty before the first fetch. */
    static List<double[]> candles(Context ctx) {
        List<double[]> out = new ArrayList<>();
        try {
            JSONArray in = new JSONArray(CANDLES.prefs(ctx).getString("ohlc", "[]"));
            for (int i = 0; i < in.length(); i++) {
                JSONArray k = in.getJSONArray(i);
                out.add(new double[] { k.getDouble(0), k.getDouble(1), k.getDouble(2), k.getDouble(3) });
            }
        } catch (Exception e) { out.clear(); }
        return out;
    }
}
