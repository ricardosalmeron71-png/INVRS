"use client";
import { useEffect, useMemo } from "react";
import { usePortfolio } from "@/store/portfolio";
import { fxSymbol, fxToUsd, subscribeKeys, usePrices } from "@/store/prices";
import { usePortfolioValue } from "@/hooks/usePortfolioValue";

/**
 * Background engine (mounted once in the app shell):
 * - keeps live prices for every asset with pending orders or alerts,
 * - fills limit/stop orders and fires price alerts when prices cross,
 * - stores a portfolio value snapshot every minute for the performance charts.
 * Runs only while the app is open in a browser tab.
 */
export function LiveEngine() {
  const orders = usePortfolio((s) => s.orders);
  const alerts = usePortfolio((s) => s.alerts);
  const watched = useMemo(() => {
    const k = new Set<string>();
    for (const o of orders) {
      k.add(o.key);
      const f = fxSymbol(o.currency);
      if (f) k.add(f);
    }
    for (const a of alerts) if (!a.triggeredAt) k.add(a.key);
    return [...k].sort();
  }, [orders, alerts]);
  const sig = watched.join("|");

  useEffect(() => {
    if (!sig) return;
    const keys = sig.split("|");
    const unsub = subscribeKeys(keys);
    const check = (quotes: ReturnType<typeof usePrices.getState>["quotes"], prev?: typeof quotes) => {
      const st = usePortfolio.getState();
      for (const key of keys) {
        const q = quotes[key];
        if (!q?.price || (prev && prev[key]?.price === q.price)) continue;
        if (!st.orders.some((o) => o.key === key) && !st.alerts.some((a) => a.key === key && !a.triggeredAt)) continue;
        const cur = st.orders.find((o) => o.key === key)?.currency ?? st.alerts.find((a) => a.key === key)?.currency ?? "USD";
        const fx = fxToUsd(cur, quotes);
        if (fx == null) continue;
        st.onPrice(key, q.price, fx);
      }
    };
    check(usePrices.getState().quotes);
    const unsubPrices = usePrices.subscribe((s, p) => {
      if (s.quotes !== p.quotes) check(s.quotes, p.quotes);
    });
    return () => {
      unsub();
      unsubPrices();
    };
  }, [sig]);

  const { equity, ready } = usePortfolioValue();
  const record = usePortfolio((s) => s.recordEquity);
  useEffect(() => {
    // recordEquity keeps at most one point per minute.
    if (ready && equity > 0) record(equity);
  }, [ready, equity, record]);

  return null;
}
