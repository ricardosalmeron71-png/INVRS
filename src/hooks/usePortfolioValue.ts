"use client";
import { useMemo } from "react";
import { usePortfolio } from "@/store/portfolio";
import { fxSymbol, fxToUsd, useLiveQuotes } from "@/store/prices";
import { positionValue, type Position } from "@/lib/trading";
import type { Quote } from "@/lib/types";

export interface PositionRow {
  position: Position;
  quote?: Quote;
  price: number;
  fx: number;
  value: number;
  pnl: number;
  pnlPct: number;
  dayPnl: number;
  weight: number;
}

/** Live valuation of the demo portfolio (USD). */
export function usePortfolioValue() {
  const positions = usePortfolio((s) => s.positions);
  const cash = usePortfolio((s) => s.cash);
  const list = useMemo(() => Object.values(positions), [positions]);
  const keys = useMemo(() => {
    const k = new Set<string>();
    for (const p of list) {
      k.add(p.key);
      const f = fxSymbol(p.currency);
      if (f && p.currency !== "USDT") k.add(f);
    }
    return [...k].sort();
  }, [list]);
  const quotes = useLiveQuotes(keys);

  return useMemo(() => {
    let invested = 0;
    let missing = 0;
    const rows: PositionRow[] = list.map((p) => {
      const q = quotes[p.key];
      const fx = fxToUsd(p.currency, quotes) ?? (p.currency === "USD" ? 1 : NaN);
      const price = q?.price ?? p.avgPrice;
      if (!q || Number.isNaN(fx)) missing++;
      const safeFx = Number.isNaN(fx) ? p.costUsd / (p.qty * p.avgPrice) : fx;
      const v = positionValue(p, price, safeFx);
      invested += v.value;
      // Day change: vs. previous close, or vs. entry price for positions opened within the last 24 h.
      const base = p.openedAt > Date.now() - 86400_000 ? p.avgPrice : q?.prevClose;
      const dayPnl = base ? (price - base) * p.qty * safeFx : 0;
      return { position: p, quote: q, price, fx: safeFx, ...v, dayPnl, weight: 0 };
    });
    const equity = cash + invested;
    rows.forEach((r) => (r.weight = equity > 0 ? (r.value / equity) * 100 : 0));
    rows.sort((a, b) => b.value - a.value);
    const cost = list.reduce((a, p) => a + p.costUsd, 0);
    const dayPnl = rows.reduce((a, r) => a + r.dayPnl, 0);
    return { rows, cash, invested, equity, cost, unrealized: invested - cost, dayPnl, ready: missing === 0 };
  }, [list, quotes, cash]);
}
