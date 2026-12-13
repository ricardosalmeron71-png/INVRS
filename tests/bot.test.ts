import { describe, expect, it } from "vitest";
import { analyze, DEFAULT_CONFIG, newState, PROFILES, rulesOf, step, tradableCrypto, type BotConfig, type MarketData } from "@/lib/bot/engine";

const series = (n: number, f: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => {
    const c = f(i);
    return { time: i * 3600, high: c * 1.004, low: c * 0.996, close: c };
  });
const md = (candles: MarketData["candles"], open = true): MarketData => ({ candles, price: candles[candles.length - 1].close, currency: "USD", fx: 1, open });
const cfg: BotConfig = { ...DEFAULT_CONFIG, enabled: true, universe: [{ key: "crypto:AAAUSDT", source: "crypto", symbol: "AAAUSDT", name: "AAA" }] };
// Steady uptrend with a small wiggle so indicators are well defined.
const up = series(300, (i) => 100 * Math.exp(i * 0.002) * (1 + 0.02 * Math.sin(i / 3)));
const down = series(300, (i) => 100 * Math.exp(-i * 0.002) * (1 + 0.02 * Math.sin(i / 3)));

describe("autopilot engine", () => {
  it("scores an uptrend positive and a downtrend negative", () => {
    expect(analyze(up)!.score).toBeGreaterThan(30);
    expect(analyze(down)!.score).toBeLessThan(-30);
    expect(analyze(up.slice(0, 100))).toBeNull();
  });

  it("buys in an uptrend with a stop and target, never spending the cash reserve", () => {
    const { state, trades } = step(cfg, newState(10_000, 0), { "crypto:AAAUSDT": md(up) }, 1);
    expect(trades).toHaveLength(1);
    expect(trades[0].side).toBe("buy");
    const p = state.positions["crypto:AAAUSDT"];
    expect(p.stop).toBeLessThan(p.avgPrice);
    expect(p.take).toBeGreaterThan(p.avgPrice);
    expect(state.cash).toBeGreaterThanOrEqual(10_000 * 0.1 - 1e-6);
    expect(p.costUsd).toBeLessThanOrEqual(10_000 * 0.2 * 1.001 + 1e-6);
    expect(state.cash + p.costUsd).toBeCloseTo(10_000, 6);
  });

  it("does not buy in a downtrend or when the market is closed", () => {
    expect(step(cfg, newState(10_000, 0), { "crypto:AAAUSDT": md(down) }, 1).trades).toHaveLength(0);
    expect(step(cfg, newState(10_000, 0), { "crypto:AAAUSDT": md(up, false) }, 1).trades).toHaveLength(0);
  });

  it("sells at the stop loss when the price crashes", () => {
    const first = step(cfg, newState(10_000, 0), { "crypto:AAAUSDT": md(up) }, 1).state;
    const p = first.positions["crypto:AAAUSDT"];
    const crash = [...up.slice(0, -1), { ...up[up.length - 1], close: p.stop * 0.98, low: p.stop * 0.97 }];
    const { state, trades } = step(cfg, first, { "crypto:AAAUSDT": md(crash) }, 2);
    expect(trades[0].side).toBe("sell");
    expect(trades[0].reason).toMatch(/Stop/);
    expect(trades[0].realizedUsd!).toBeLessThan(0);
    expect(state.positions["crypto:AAAUSDT"]).toBeUndefined();
  });

  it("respects maxPositions", () => {
    const many: BotConfig = {
      ...cfg,
      maxPositions: 2,
      universe: ["A", "B", "C", "D"].map((s) => ({ key: `crypto:${s}USDT`, source: "crypto" as const, symbol: `${s}USDT`, name: s })),
    };
    const data = Object.fromEntries(many.universe.map((a) => [a.key, md(up)]));
    const { state } = step(many, newState(10_000, 0), data, 1);
    expect(Object.keys(state.positions)).toHaveLength(2);
  });
});

describe("equity history", () => {
  it("keeps it small with runs every 30 s", () => {
    let st = newState(10_000, 0);
    const data = { "crypto:AAAUSDT": md(down) };
    for (let i = 1; i <= 2 * 60 * 24 * 3; i++) st = step(cfg, st, data, i * 30_000).state;
    expect(st.equity.length).toBeLessThan(300 + 5);
    expect(st.runs).toBe(8640);
  });
});

describe("uses the app's daily technical analysis", () => {
  const daily = (dir: 1 | -1) =>
    Array.from({ length: 400 }, (_, i) => {
      const c = 100 * Math.exp(dir * i * 0.003) * (1 + 0.03 * Math.sin(i / 4));
      return { time: i * 86400, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1 };
    });

  it("blends daily and hourly scores and explains both", () => {
    const { state, trades } = step(cfg, newState(10_000, 0), { "crypto:AAAUSDT": { ...md(up), daily: daily(1) } }, 1);
    const a = state.analysis[0];
    expect(a.daily).toBeGreaterThan(0);
    expect(a.hourly).toBeGreaterThan(0);
    expect(a.score).toBe(Math.round(0.5 * a.hourly! + 0.5 * a.daily!));
    expect(a.reasons[0]).toMatch(/Análisis técnico diario/);
    if (trades.length) expect(trades[0].reason).toMatch(/Análisis técnico diario/);
  });

  it("never buys when the daily analysis is bearish, even if the hourly chart looks great", () => {
    const aggressive: BotConfig = { ...cfg, risk: "agresivo" };
    const { state, trades } = step(aggressive, newState(10_000, 0), { "crypto:AAAUSDT": { ...md(up), daily: daily(-1) } }, 1);
    expect(state.analysis[0].daily!).toBeLessThan(-12);
    expect(trades).toHaveLength(0);
  });

  it("más activo: weighs the short term more, has no daily veto and risks half as much", () => {
    const busy: BotConfig = { ...cfg, risk: "agresivo", active: true };
    expect(rulesOf(busy).buyAt).toBe(5);
    expect(rulesOf(busy).riskPct).toBe(PROFILES.agresivo.riskPct / 2);
    expect(rulesOf({ risk: "conservador", active: true }).buyAt).toBe(25);
    const { state, trades } = step(busy, newState(10_000, 0), { "crypto:AAAUSDT": { ...md(up), daily: daily(-1) } }, 1);
    const a = state.analysis[0];
    expect(a.score).toBe(Math.round(0.7 * a.hourly! + 0.3 * a.daily!));
    expect(a.score).toBeGreaterThanOrEqual(5);
    expect(trades).toHaveLength(1);
    // Same market in normal mode: vetoed by the daily analysis.
    expect(step({ ...busy, active: false }, newState(10_000, 0), { "crypto:AAAUSDT": { ...md(up), daily: daily(-1) } }, 1).trades).toHaveLength(0);
  });
});

describe("todas las cripto", () => {
  it("skips stablecoins, fiat and leveraged tokens", () => {
    for (const s of ["BTCUSDT", "PEPEUSDT", "SUIUSDT"]) expect(tradableCrypto(s)).toBe(true);
    for (const s of ["USDCUSDT", "FDUSDUSDT", "EURUSDT", "BTCUPUSDT", "ETHDOWNUSDT", "BTCUSDC", "USD1USDT"]) expect(tradableCrypto(s)).toBe(false);
  });
});
