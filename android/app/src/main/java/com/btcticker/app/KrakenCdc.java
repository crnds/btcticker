package com.btcticker.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/** CDC Action Zone: daily candles from Kraken → 30 days of EMA12/26 blocks. */
final class KrakenCdc {
    private static final int CANDLE_LIMIT  = 100;
    private static final int DISPLAY_COUNT = 30;

    static class Block {
        boolean bull;
        boolean today;
        double  diff;
    }

    private KrakenCdc() {}

    static final Feed FEED = new Feed("btc_cdc_widget",
            "https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440") {
        @Override protected void store(String body, SharedPreferences.Editor e) throws Exception {
            e.putString("blocks", compute(new JSONObject(body).getJSONObject("result")).toString());
        }
    };

    private static JSONArray compute(JSONObject result) throws Exception {
        String pairKey = null;
        Iterator<String> keys = result.keys();
        while (keys.hasNext()) {
            String k = keys.next();
            if (!"last".equals(k)) { pairKey = k; break; }
        }
        if (pairKey == null) throw new Exception("no pair key");

        JSONArray candles = result.getJSONArray(pairKey);
        int total = candles.length();
        int from  = Math.max(0, total - CANDLE_LIMIT);
        double[] closes = new double[total - from];
        for (int i = from; i < total; i++) {
            closes[i - from] = Double.parseDouble(candles.getJSONArray(i).getString(4));
        }
        // EMA26 warmup + display window; fewer candles would index out of bounds
        if (closes.length < DISPLAY_COUNT + 26) {
            throw new Exception("only " + closes.length + " candles");
        }

        double[] ema12 = calcEMA(closes, 12);
        double[] ema26 = calcEMA(closes, 26);
        JSONArray out = new JSONArray();
        for (int i = closes.length - DISPLAY_COUNT; i < closes.length; i++) {
            out.put(new JSONObject()
                .put("bull",  ema12[i] > ema26[i])
                .put("today", i == closes.length - 1)
                .put("diff",  Math.abs(ema12[i] - ema26[i])));
        }
        return out;
    }

    private static double[] calcEMA(double[] closes, int period) {
        double   k   = 2.0 / (period + 1);
        double[] out = new double[closes.length];
        double   sum = 0;
        for (int i = 0; i < period; i++) sum += closes[i];
        out[period - 1] = sum / period;
        for (int i = period; i < closes.length; i++) {
            out[i] = closes[i] * k + out[i - 1] * (1 - k);
        }
        return out;
    }

    /** Oldest first; empty before the first fetch. */
    static List<Block> blocks(Context ctx) {
        List<Block> list = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(FEED.prefs(ctx).getString("blocks", "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                Block b = new Block();
                b.bull  = o.getBoolean("bull");
                b.today = o.getBoolean("today");
                b.diff  = o.getDouble("diff");
                list.add(b);
            }
        } catch (Exception e) { list.clear(); }
        return list;
    }
}
