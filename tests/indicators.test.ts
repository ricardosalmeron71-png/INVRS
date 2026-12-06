import { describe, expect, it } from "vitest";
import { bollinger, ema, macd, rsi, sma } from "@/lib/indicators";
import { maxDrawdown, perfMetrics, technicalSummary } from "@/lib/analytics";

describe("indicators", () => {
  it("sma", () => {
    const r = sma([1, 2, 3, 4, 5], 3);
    expect(r[1]).toBeNaN();
    expect(r.slice(2)).toEqual([2, 3, 4]);
  });
  it("ema seeds with sma and converges to constant", () => {
    const r = ema([2, 2, 2, 2, 2, 2], 3);
    expect(r[2]).toBe(2);
    expect(r[5]).toBe(2);
  });
  it("rsi is 100 in a straight uptrend and ~0 in a downtrend", () => {
    const up = Array.from({ length: 30 }, (_, i) => i + 1);
    expect(rsi(up)[29]).toBe(100);
    const down = up.slice().reverse();
    expect(rsi(down)[29]).toBeLessThan(1);
  });
  it("rsi matches the classic Wilder reference value", () => {
    // Values from Wilder's/StockCharts' RSI example (first RSI ≈ 70.53)
    const c = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28];
    expect(rsi(c, 14)[14]).toBeCloseTo(70.46, 0);
  });
  it("macd hist = line - signal", () => {
    const v = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 3) * 5);
    const m = macd(v);
    expect(m.hist[59]).toBeCloseTo(m.line[59] - m.signal[59]);
  });
  it("bollinger bands wrap the mean", () => {
    const v = Array.from({ length: 40 }, (_, i) => 100 + (i % 5));
    const b = bollinger(v);
    expect(b.upper[39]).toBeGreaterThan(b.mid[39]);
    expect(b.lower[39]).toBeLessThan(b.mid[39]);
  });
});

describe("analytics", () => {
  it("max drawdown", () => {
    expect(maxDrawdown([100, 120, 60, 130])).toBeCloseTo(-50);
  });
  it("perf metrics on a doubling series", () => {
    const pts = Array.from({ length: 366 }, (_, i) => ({ t: Date.UTC(2024, 0, 1) + i * 86400_000, v: 100 * 2 ** (i / 365) }));
    const m = perfMetrics(pts, 365);
    expect(m.totalReturn).toBeCloseTo(100, 0);
    expect(m.cagr!).toBeGreaterThan(95);
    expect(m.maxDrawdown).toBe(0);
  });
  it("technical summary flags a strong uptrend as buy", () => {
    const candles = Array.from({ length: 260 }, (_, i) => {
      const c = 100 + i + Math.sin(i) * 2;
      return { time: i * 86400, open: c, high: c + 1, low: c - 1, close: c, volume: 1 };
    });
    const t = technicalSummary(candles)!;
    expect(t.score).toBeGreaterThan(0);
    expect(t.signals.length).toBeGreaterThan(4);
  });
});
