import type { Candle } from "./types";
import { perfMetrics, type PerfMetrics, type Point } from "./analytics";
import { rsi, sma } from "./indicators";

export type Strategy =
  | { kind: "buyhold" }
  | { kind: "dca"; monthly: number }
  | { kind: "sma"; fast: number; slow: number }
  | { kind: "rsi"; period: number; low: number; high: number };

export interface BacktestTrade {
  t: number;
  side: "buy" | "sell";
  price: number;
  qty: number;
}

export interface BacktestResult {
  equity: Point[];
  invested: Point[];
  trades: BacktestTrade[];
  finalValue: number;
  totalInvested: number;
  profit: number;
  metrics: PerfMetrics;
  exposure: number; // % of days invested
}

/**
 * Daily-close backtest. Orders fill at the close of the signal day; commission is a % of traded value.
 * Metrics are time-weighted (unit-value method) so recurring contributions don't distort returns.
 */
export function runBacktest(
  candles: Candle[],
  strategy: Strategy,
  initial: number,
  commissionPct = 0.1,
  periodsPerYear = 252,
): BacktestResult {
  const closes = candles.map((c) => c.close);
  const fee = commissionPct / 100;
  let cash = initial;
  let qty = 0;
  let invested = initial;
  let units = initial > 0 ? initial : 0; // fund units for time-weighted NAV
  const trades: BacktestTrade[] = [];
  const equity: Point[] = [];
  const investedPts: Point[] = [];
  const nav: Point[] = [];
  let daysIn = 0;

  const fast = strategy.kind === "sma" ? sma(closes, strategy.fast) : [];
  const slow = strategy.kind === "sma" ? sma(closes, strategy.slow) : [];
  const r = strategy.kind === "rsi" ? rsi(closes, strategy.period) : [];

  const buyAll = (i: number) => {
    const p = closes[i];
    if (cash <= 0.01) return;
    const q = (cash / (1 + fee)) / p;
    qty += q;
    trades.push({ t: candles[i].time * 1000, side: "buy", price: p, qty: q });
    cash = 0;
  };
  const sellAll = (i: number) => {
    const p = closes[i];
    if (qty <= 0) return;
    cash += qty * p * (1 - fee);
    trades.push({ t: candles[i].time * 1000, side: "sell", price: p, qty });
    qty = 0;
  };

  let lastMonth = -1;
  for (let i = 0; i < candles.length; i++) {
    const p = closes[i];
    const d = new Date(candles[i].time * 1000);
    const valueBefore = cash + qty * p;
    const navBefore = units > 0 ? valueBefore / units : 1;

    switch (strategy.kind) {
      case "buyhold":
        if (i === 0) buyAll(i);
        break;
      case "dca": {
        const month = d.getUTCFullYear() * 12 + d.getUTCMonth();
        if (month !== lastMonth) {
          if (i > 0 && strategy.monthly > 0) {
            cash += strategy.monthly;
            invested += strategy.monthly;
            units += strategy.monthly / navBefore;
          }
          lastMonth = month;
          buyAll(i);
        }
        break;
      }
      case "sma": {
        if (Number.isNaN(slow[i])) break;
        if (fast[i] > slow[i] && qty === 0) buyAll(i);
        else if (fast[i] < slow[i] && qty > 0) sellAll(i);
        break;
      }
      case "rsi": {
        if (Number.isNaN(r[i])) break;
        if (r[i] < strategy.low && qty === 0) buyAll(i);
        else if (r[i] > strategy.high && qty > 0) sellAll(i);
        break;
      }
    }
    if (qty > 0) daysIn++;
    const value = cash + qty * p;
    const t = candles[i].time * 1000;
    equity.push({ t, v: value });
    investedPts.push({ t, v: invested });
    nav.push({ t, v: units > 0 ? value / units : 1 });
  }

  const finalValue = equity.length ? equity[equity.length - 1].v : initial;
  return {
    equity,
    invested: investedPts,
    trades,
    finalValue,
    totalInvested: invested,
    profit: finalValue - invested,
    metrics: perfMetrics(nav, periodsPerYear),
    exposure: candles.length ? (daysIn / candles.length) * 100 : 0,
  };
}

export const STRATEGY_INFO: Record<Strategy["kind"], { name: string; help: string }> = {
  buyhold: { name: "Comprar y mantener", help: "Invierte todo el monto el primer día y no vende." },
  dca: { name: "Promedio de costo (DCA)", help: "Invierte el monto inicial y luego una aportación fija cada mes." },
  sma: { name: "Cruce de medias móviles", help: "Compra cuando la media rápida cruza arriba de la lenta; vende al cruzar abajo." },
  rsi: { name: "Reversión con RSI", help: "Compra en sobreventa (RSI bajo) y vende en sobrecompra (RSI alto)." },
};
