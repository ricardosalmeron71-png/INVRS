import { describe, expect, it } from "vitest";
import { runBacktest } from "@/lib/backtest";

const day = 86400;
const series = (f: (i: number) => number, n = 400) =>
  Array.from({ length: n }, (_, i) => ({ time: Date.UTC(2023, 0, 1) / 1000 + i * day, open: f(i), high: f(i), low: f(i), close: f(i), volume: 0 }));

describe("backtest", () => {
  it("buy & hold doubles with price", () => {
    const r = runBacktest(series((i) => 100 + (i * 100) / 399), { kind: "buyhold" }, 1000, 0);
    expect(r.finalValue).toBeCloseTo(2000, 0);
    expect(r.trades).toHaveLength(1);
  });
  it("dca adds monthly contributions to invested", () => {
    const r = runBacktest(series(() => 50), { kind: "dca", monthly: 100 }, 1000, 0);
    expect(r.totalInvested).toBeGreaterThan(1000 + 100 * 11);
    expect(r.finalValue).toBeCloseTo(r.totalInvested, 3);
    expect(r.metrics.totalReturn).toBeCloseTo(0, 6);
  });
  it("sma crossover exits a crash", () => {
    const f = (i: number) => (i < 250 ? 100 + i : 350 - (i - 250) * 2);
    const bh = runBacktest(series(f), { kind: "buyhold" }, 1000, 0);
    const sm = runBacktest(series(f), { kind: "sma", fast: 10, slow: 30 }, 1000, 0);
    expect(sm.finalValue).toBeGreaterThan(bh.finalValue);
  });
});
