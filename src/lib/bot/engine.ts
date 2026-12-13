/**
 * INVRS autopilot ("piloto automático"): a rules-based trading engine that runs on the server every
 * 30 seconds against a separate DEMO account (fictitious money). Pure functions, no I/O: the same
 * file is unit-tested here and bundled into the Supabase edge function (`npm run bundle:bot`).
 *
 * How it decides, per asset (hourly candles):
 *  - Trend:      EMA 50 vs EMA 200, and price vs EMA 50.
 *  - Momentum:   MACD histogram (and fresh crosses), 24 h and 7-day change.
 *  - Strength:   RSI 14 (healthy 50–68 is good, >75 overheated, <30 oversold only counts in an uptrend).
 *  - Plus the app's own daily technical analysis (the same "Análisis técnico" shown on every asset page:
 *    SMA 20/50/200, golden/death cross, RSI, MACD, Bollinger, 3-month momentum). Final score =
 *    50 % hourly + 50 % daily, and it never buys when the daily analysis says "Venta".
 *  - "Más activo" mode (cfg.active): 70 % hourly + 30 % daily, buy threshold 25 points lower, no daily
 *    veto, half the risk per trade. Trades more often, including against the daily trend.
 *  - Score -100..100. Buys the best scores above the profile's threshold; exits on a low score,
 *    a stop loss, a take profit or a trailing stop. Position size = fixed risk per trade / stop distance (ATR).
 */
import { atr, ema, macd, rsi } from "../indicators";
import { technicalSummary } from "../analytics";
import type { Candle } from "../types";

export type RiskProfile = "conservador" | "moderado" | "agresivo";

export interface BotAsset {
  key: string; // "crypto:BTCUSDT" | "yahoo:AAPL"
  source: "crypto" | "yahoo";
  symbol: string;
  name: string;
}

export interface BotConfig {
  enabled: boolean;
  risk: RiskProfile;
  startCash: number;
  maxPositions: number;
  commissionPct: number;
  universe: BotAsset[];
  /** Push notification on every bot trade (default true). */
  notify?: boolean;
  /** "Más activo": trades more often (see ACTIVE). */
  active?: boolean;
  /** Also scan every liquid crypto on Binance (top ALL_CRYPTO_LIMIT USDT pairs by 24 h volume, refreshed by the server). */
  allCrypto?: boolean;
}

export const ALL_CRYPTO_LIMIT = 100;

/** Stablecoins, fiat and leveraged tokens: never worth trading on signals. */
export function tradableCrypto(symbol: string) {
  if (!/^[A-Z0-9]+USDT$/.test(symbol)) return false;
  const base = symbol.slice(0, -4);
  if (/(UP|DOWN|BULL|BEAR)$/.test(base) && base.length > 4) return false;
  return !["USDC", "FDUSD", "TUSD", "DAI", "USDP", "BUSD", "USDE", "PYUSD", "RLUSD", "USD1", "XUSD", "EUR", "EURI", "AEUR", "GBP", "TRY", "BRL", "PAXG", "WBTC", "WBETH", "BFUSD", "USDS", "RWUSD", "U"].includes(base);
}

export interface BotPosition extends BotAsset {
  currency: string;
  qty: number;
  avgPrice: number;
  costUsd: number;
  openedAt: number;
  stop: number;
  take: number;
  peak: number;
}

export interface BotTrade extends BotAsset {
  id: string;
  side: "buy" | "sell";
  qty: number;
  price: number;
  currency: string;
  fx: number;
  valueUsd: number;
  commissionUsd: number;
  realizedUsd?: number;
  reason: string;
  score: number;
  time: number;
}

export interface Analysis {
  key: string;
  symbol: string;
  name: string;
  source: "crypto" | "yahoo";
  price: number;
  currency: string;
  score: number;
  verdict: string;
  reasons: string[];
  open: boolean;
  /** Short-term score from hourly candles. */
  hourly?: number;
  /** The app's daily technical-analysis score and verdict. */
  daily?: number;
  dailyVerdict?: string;
}

export interface BotState {
  version: 1;
  createdAt: number;
  startCash: number;
  cash: number;
  positions: Record<string, BotPosition>;
  trades: BotTrade[];
  equity: { t: number; v: number }[];
  analysis: Analysis[];
  lastRun: number;
  runs: number;
}

export interface MarketData {
  candles: { time: number; high: number; low: number; close: number }[];
  price: number;
  currency: string;
  /** Multiply by this to convert to USD. */
  fx: number;
  /** Market currently trading (stocks closed at night/weekends; crypto always open). */
  open: boolean;
  /** Daily candles (~1–2 years) for the app's technical analysis. Optional. */
  daily?: Candle[];
}

export const PROFILES: Record<
  RiskProfile,
  { label: string; buyAt: number; sellAt: number; stopAtr: number; takeAtr: number; riskPct: number; maxWeight: number; reserve: number; desc: string }
> = {
  conservador: {
    label: "Conservador",
    buyAt: 50,
    sellAt: -10,
    stopAtr: 2,
    takeAtr: 4,
    riskPct: 0.5,
    maxWeight: 15,
    reserve: 20,
    desc: "Solo compra con señales muy claras, posiciones pequeñas y stops cercanos. Deja 20 % en efectivo.",
  },
  moderado: {
    label: "Moderado",
    buyAt: 40,
    sellAt: -20,
    stopAtr: 2.5,
    takeAtr: 5,
    riskPct: 1,
    maxWeight: 20,
    reserve: 10,
    desc: "Equilibrio entre oportunidades y riesgo. Arriesga ~1 % del capital por operación.",
  },
  agresivo: {
    label: "Agresivo",
    buyAt: 30,
    sellAt: -30,
    stopAtr: 3,
    takeAtr: 7,
    riskPct: 2,
    maxWeight: 30,
    reserve: 5,
    desc: "Entra antes, aguanta más volatilidad y busca ganancias más grandes. Más operaciones y más riesgo.",
  },
};

export const DEFAULT_UNIVERSE: BotAsset[] = [
  ["crypto", "BTCUSDT", "Bitcoin"],
  ["crypto", "ETHUSDT", "Ethereum"],
  ["crypto", "SOLUSDT", "Solana"],
  ["crypto", "BNBUSDT", "BNB"],
  ["crypto", "XRPUSDT", "XRP"],
  ["crypto", "ADAUSDT", "Cardano"],
  ["crypto", "DOGEUSDT", "Dogecoin"],
  ["crypto", "LINKUSDT", "Chainlink"],
  ["yahoo", "AAPL", "Apple"],
  ["yahoo", "MSFT", "Microsoft"],
  ["yahoo", "NVDA", "NVIDIA"],
  ["yahoo", "GOOGL", "Alphabet"],
  ["yahoo", "AMZN", "Amazon"],
  ["yahoo", "META", "Meta"],
  ["yahoo", "TSLA", "Tesla"],
  ["yahoo", "SPY", "S&P 500 ETF"],
  ["yahoo", "QQQ", "Nasdaq 100 ETF"],
].map(([source, symbol, name]) => ({ key: `${source}:${symbol}`, source: source as "crypto" | "yahoo", symbol, name }));

export const DEFAULT_CONFIG: BotConfig = {
  enabled: false,
  risk: "moderado",
  startCash: 10_000,
  maxPositions: 6,
  commissionPct: 0.1,
  universe: DEFAULT_UNIVERSE,
  notify: true,
};

export function newState(startCash: number, now = Date.now()): BotState {
  return { version: 1, createdAt: now, startCash, cash: startCash, positions: {}, trades: [], equity: [{ t: now, v: startCash }], analysis: [], lastRun: 0, runs: 0 };
}

const lastOf = (a: number[]) => a[a.length - 1];
const pct = (a: number, b: number) => (a / b - 1) * 100;
const id = () => Math.random().toString(36).slice(2, 10);

/** Score one asset from hourly candles. */
export function analyze(candles: MarketData["candles"]): { score: number; verdict: string; reasons: string[]; atr: number } | null {
  if (candles.length < 210) return null;
  const c = candles.map((k) => k.close);
  const price = lastOf(c);
  const e50 = lastOf(ema(c, 50));
  const e200 = lastOf(ema(c, 200));
  const r = rsi(c, 14);
  const rNow = lastOf(r);
  const rPrev = r[r.length - 4];
  const m = macd(c);
  const h = m.hist;
  const hNow = lastOf(h);
  const hPrev = h[h.length - 2];
  const a = lastOf(atr(candles.map((k) => k.high), candles.map((k) => k.low), c, 14));
  const ch24 = pct(price, c[c.length - 25]);
  const ch7d = c.length > 169 ? pct(price, c[c.length - 169]) : 0;

  let s = 0;
  const why: [number, string][] = [];
  const add = (w: number, text: string) => {
    s += w;
    why.push([w, text]);
  };

  const up = e50 > e200;
  add(up ? 25 : -25, up ? "Tendencia alcista: EMA 50 sobre EMA 200" : "Tendencia bajista: EMA 50 bajo EMA 200");
  add(price > e50 ? 15 : -15, price > e50 ? `Precio ${pct(price, e50).toFixed(1)}% sobre su media de 50 h` : `Precio ${pct(price, e50).toFixed(1)}% bajo su media de 50 h`);

  if (hPrev <= 0 && hNow > 0) add(20, "MACD acaba de cruzar al alza (impulso nuevo)");
  else if (hPrev >= 0 && hNow < 0) add(-20, "MACD acaba de cruzar a la baja (pierde impulso)");
  else add(hNow > 0 ? 10 : -10, hNow > 0 ? "MACD positivo: impulso alcista" : "MACD negativo: impulso bajista");

  if (rNow > 75) add(-20, `RSI ${rNow.toFixed(0)}: sobrecomprado, riesgo de corrección`);
  else if (rNow >= 50 && rNow <= 68 && rNow > rPrev) add(10, `RSI ${rNow.toFixed(0)} subiendo en zona sana`);
  else if (rNow < 30 && up) add(15, `RSI ${rNow.toFixed(0)}: sobreventa dentro de tendencia alcista (posible rebote)`);
  else if (rNow < 30) add(-10, `RSI ${rNow.toFixed(0)}: sobreventa en tendencia bajista (puede seguir cayendo)`);
  else if (rNow < 45) add(-5, `RSI ${rNow.toFixed(0)}: fuerza débil`);

  if (ch24 > 1) add(Math.min(10, ch24 * 2), `+${ch24.toFixed(1)}% en 24 h`);
  else if (ch24 < -1) add(Math.max(-10, ch24 * 2), `${ch24.toFixed(1)}% en 24 h`);
  if (ch7d > 3) add(Math.min(10, ch7d), `+${ch7d.toFixed(1)}% en 7 días`);
  else if (ch7d < -3) add(Math.max(-10, ch7d), `${ch7d.toFixed(1)}% en 7 días`);

  const score = Math.max(-100, Math.min(100, Math.round(s)));
  const verdict = score >= 50 ? "Compra fuerte" : score >= 25 ? "Compra" : score <= -50 ? "Venta fuerte" : score <= -25 ? "Venta" : "Neutral";
  const reasons = why.sort((x, y) => Math.abs(y[0]) - Math.abs(x[0])).map(([, t]) => t);
  return { score, verdict, reasons, atr: a };
}

const verdictOf = (score: number) =>
  score >= 50 ? "Compra fuerte" : score >= 25 ? "Compra" : score <= -50 ? "Venta fuerte" : score <= -25 ? "Venta" : "Neutral";

export interface Evaluation {
  score: number;
  verdict: string;
  reasons: string[];
  atr: number;
  hourly: number;
  daily?: number;
  dailyVerdict?: string;
  /** Daily analysis is bearish: never open a new position. */
  blockBuy: boolean;
}

/** Combine the short-term hourly read with the app's daily technical analysis. */
/** Tweaks for the "más activo" mode. */
export const ACTIVE = { hourlyWeight: 0.7, buyAtDelta: 25, minBuyAt: 5, riskFactor: 0.5 };

/** Buy threshold and risk per trade, after the "más activo" mode. */
export function rulesOf(cfg: Pick<BotConfig, "risk" | "active">) {
  const P = PROFILES[cfg.risk] ?? PROFILES.moderado;
  return cfg.active
    ? { ...P, buyAt: Math.max(ACTIVE.minBuyAt, P.buyAt - ACTIVE.buyAtDelta), riskPct: P.riskPct * ACTIVE.riskFactor, dailyVeto: false }
    : { ...P, dailyVeto: true };
}

export function evaluate(d: MarketData, source: "crypto" | "yahoo", active = false): Evaluation | null {
  const h = analyze(d.candles);
  if (!h) return null;
  const tech = d.daily && d.daily.length >= 30 ? technicalSummary(d.daily, source === "crypto" ? 365 : 252) : null;
  if (!tech) return { ...h, hourly: h.score, blockBuy: false };
  const daily = Math.round(tech.score);
  const score = Math.max(-100, Math.min(100, Math.round((active ? ACTIVE.hourlyWeight : 0.5) * h.score + (active ? 1 - ACTIVE.hourlyWeight : 0.5) * daily)));
  const dailySignals = tech.signals
    .filter((x) => x.tone !== "neutral")
    .sort((a, b) => (b.tone === (daily >= 0 ? "bull" : "bear") ? 1 : 0) - (a.tone === (daily >= 0 ? "bull" : "bear") ? 1 : 0))
    .slice(0, 2)
    .map((x) => `Diario · ${x.name}: ${x.value}`);
  return {
    score,
    verdict: verdictOf(score),
    reasons: [`Análisis técnico diario: ${tech.verdict} (${daily > 0 ? "+" : ""}${daily})`, ...dailySignals, ...h.reasons.map((r) => `1 h · ${r}`)],
    atr: h.atr,
    hourly: h.score,
    daily,
    dailyVerdict: tech.verdict,
    blockBuy: !active && daily <= -12,
  };
}

export function equityOf(st: BotState, data: Record<string, MarketData>) {
  let v = st.cash;
  for (const p of Object.values(st.positions)) {
    const d = data[p.key];
    v += p.qty * (d?.price ?? p.avgPrice) * (d?.fx ?? 1);
  }
  return v;
}

/** Equity history: one point per 5 minutes for the last 24 h, then one per day. */
function compress(points: { t: number; v: number }[], now: number) {
  const cut = now - 86400_000;
  const buckets = new Map<string, { t: number; v: number }>();
  for (const p of points) buckets.set(p.t >= cut ? `m${Math.floor(p.t / 300_000)}` : new Date(p.t).toISOString().slice(0, 10), p);
  return [...buckets.values()].sort((x, y) => x.t - y.t).slice(-2000);
}

/** One autopilot cycle. Returns the new state and the trades made in this cycle. */
export function step(cfg: BotConfig, prev: BotState, data: Record<string, MarketData>, now = Date.now()): { state: BotState; trades: BotTrade[] } {
  const P = rulesOf(cfg);
  const st: BotState = { ...prev, positions: { ...prev.positions }, trades: [...prev.trades] };
  const made: BotTrade[] = [];
  const analysis: Analysis[] = [];
  const scored = new Map<string, Evaluation | null>();

  for (const a of cfg.universe) {
    const d = data[a.key];
    if (!d) continue;
    const r = evaluate(d, a.source, !!cfg.active);
    scored.set(a.key, r);
    if (r)
      analysis.push({
        ...a,
        price: d.price,
        currency: d.currency,
        score: r.score,
        verdict: r.verdict,
        reasons: r.reasons.slice(0, 5),
        open: d.open,
        hourly: r.hourly,
        daily: r.daily,
        dailyVerdict: r.dailyVerdict,
      });
  }
  // Held assets outside the universe still need managing.
  for (const p of Object.values(st.positions)) {
    if (!scored.has(p.key) && data[p.key]) scored.set(p.key, evaluate(data[p.key], p.source, !!cfg.active));
  }

  const sell = (p: BotPosition, d: MarketData, reason: string, score: number) => {
    const value = p.qty * d.price * d.fx;
    const comm = value * (cfg.commissionPct / 100);
    const realized = value - comm - p.costUsd;
    st.cash += value - comm;
    delete st.positions[p.key];
    made.push({ id: id(), key: p.key, source: p.source, symbol: p.symbol, name: p.name, side: "sell", qty: p.qty, price: d.price, currency: d.currency, fx: d.fx, valueUsd: value, commissionUsd: comm, realizedUsd: realized, reason, score, time: now });
  };

  // 1) Manage open positions: stops, targets, trailing stop, weakening signals.
  for (const p of Object.values(st.positions)) {
    const d = data[p.key];
    if (!d || !d.open || !(d.price > 0)) continue;
    const r = scored.get(p.key);
    const peak = Math.max(p.peak, d.price);
    let stop = p.stop;
    if (r && r.atr > 0) stop = Math.max(stop, peak - P.stopAtr * r.atr); // trailing stop only moves up
    const pos = { ...p, peak, stop };
    st.positions[p.key] = pos;
    const pl = pct(d.price, p.avgPrice);
    if (d.price <= stop)
      sell(pos, d, stop > p.avgPrice ? `Stop de seguimiento: aseguró ganancia (${pl >= 0 ? "+" : ""}${pl.toFixed(1)}%)` : `Stop loss: el precio cayó a ${d.price.toPrecision(6)} (${pl.toFixed(1)}%), se corta la pérdida`, r?.score ?? 0);
    else if (d.price >= p.take) sell(pos, d, `Objetivo alcanzado: toma de ganancia (+${pl.toFixed(1)}%)`, r?.score ?? 0);
    else if (r && r.score <= P.sellAt) sell(pos, d, `Señales bajistas (puntaje ${r.score}): ${r.reasons.slice(0, 2).join("; ")}`, r.score);
  }

  // 2) Open new positions with the best signals.
  const equity = equityOf(st, data);
  const slots = cfg.maxPositions - Object.keys(st.positions).length;
  const candidates = cfg.universe
    .filter((a) => !st.positions[a.key] && data[a.key]?.open && (scored.get(a.key)?.score ?? -999) >= P.buyAt && !scored.get(a.key)!.blockBuy)
    .sort((x, y) => scored.get(y.key)!.score - scored.get(x.key)!.score)
    .slice(0, Math.max(0, slots));
  for (const a of candidates) {
    const d = data[a.key];
    const r = scored.get(a.key)!;
    if (!(r.atr > 0) || !(d.price > 0)) continue;
    const stopDist = P.stopAtr * r.atr;
    const riskUsd = equity * (P.riskPct / 100);
    const free = st.cash - equity * (P.reserve / 100);
    let valueUsd = Math.min((riskUsd / stopDist) * d.price * d.fx, equity * (P.maxWeight / 100), free / (1 + cfg.commissionPct / 100));
    if (valueUsd < 25) continue;
    const qty = valueUsd / (d.price * d.fx);
    valueUsd = qty * d.price * d.fx;
    const comm = valueUsd * (cfg.commissionPct / 100);
    st.cash -= valueUsd + comm;
    st.positions[a.key] = {
      ...a,
      currency: d.currency,
      qty,
      avgPrice: d.price,
      costUsd: valueUsd + comm,
      openedAt: now,
      stop: d.price - stopDist,
      take: d.price + P.takeAtr * r.atr,
      peak: d.price,
    };
    made.push({
      id: id(),
      ...a,
      side: "buy",
      qty,
      price: d.price,
      currency: d.currency,
      fx: d.fx,
      valueUsd,
      commissionUsd: comm,
      reason: `Puntaje ${r.score} (${r.verdict}): ${r.reasons.slice(0, 3).join("; ")}`,
      score: r.score,
      time: now,
    });
  }

  st.trades = [...made.reverse(), ...st.trades].slice(0, 500);
  st.analysis = analysis.sort((x, y) => y.score - x.score);
  st.equity = compress([...st.equity, { t: now, v: equityOf(st, data) }], now);
  st.lastRun = now;
  st.runs = (st.runs ?? 0) + 1;
  return { state: st, trades: made };
}
