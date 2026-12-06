import type { Candle } from "./types";
import { bollinger, last, macd, rsi, sma, stdev } from "./indicators";

export interface Point {
  t: number; // ms
  v: number;
}

/** Keep the last value of each calendar day. */
export function toDaily(points: Point[]): Point[] {
  const m = new Map<string, Point>();
  for (const p of points) m.set(new Date(p.t).toISOString().slice(0, 10), p);
  return [...m.values()].sort((a, b) => a.t - b.t);
}

export function returnsOf(values: number[]): number[] {
  const r: number[] = [];
  for (let i = 1; i < values.length; i++) if (values[i - 1] > 0) r.push(values[i] / values[i - 1] - 1);
  return r;
}

export function maxDrawdown(values: number[]) {
  let peak = -Infinity;
  let mdd = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    if (peak > 0) mdd = Math.min(mdd, v / peak - 1);
  }
  return mdd * 100;
}

export function drawdownSeries(points: Point[]): Point[] {
  let peak = -Infinity;
  return points.map((p) => {
    peak = Math.max(peak, p.v);
    return { t: p.t, v: peak > 0 ? (p.v / peak - 1) * 100 : 0 };
  });
}

export interface PerfMetrics {
  totalReturn: number;
  cagr: number | null;
  volatility: number | null;
  sharpe: number | null;
  sortino: number | null;
  maxDrawdown: number;
  bestDay: number | null;
  worstDay: number | null;
  positiveDays: number | null;
  days: number;
}

/**
 * Performance metrics of a value series. `periodsPerYear` = 252 for stock-like, 365 for crypto.
 * `riskFree` is the annual risk-free rate in % (e.g. 4 for 4%).
 */
export function perfMetrics(points: Point[], periodsPerYear = 252, riskFree = 0): PerfMetrics {
  const vals = points.map((p) => p.v);
  const first = vals[0] ?? 0;
  const lastV = vals[vals.length - 1] ?? 0;
  const totalReturn = first > 0 ? (lastV / first - 1) * 100 : 0;
  const years = points.length > 1 ? (points[points.length - 1].t - points[0].t) / (365.25 * 86400_000) : 0;
  const r = returnsOf(vals);
  const enough = r.length >= 5;
  const mean = r.reduce((a, b) => a + b, 0) / (r.length || 1);
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(r.length - 1, 1));
  const downside = Math.sqrt(r.reduce((a, b) => a + Math.min(b, 0) ** 2, 0) / Math.max(r.length, 1));
  const rfPer = riskFree / 100 / periodsPerYear;
  return {
    totalReturn,
    cagr: years >= 0.25 && first > 0 ? ((lastV / first) ** (1 / years) - 1) * 100 : null,
    volatility: enough ? sd * Math.sqrt(periodsPerYear) * 100 : null,
    sharpe: enough && sd > 0 ? ((mean - rfPer) / sd) * Math.sqrt(periodsPerYear) : null,
    sortino: enough && downside > 0 ? ((mean - rfPer) / downside) * Math.sqrt(periodsPerYear) : null,
    maxDrawdown: maxDrawdown(vals),
    bestDay: r.length ? Math.max(...r) * 100 : null,
    worstDay: r.length ? Math.min(...r) * 100 : null,
    positiveDays: r.length ? (r.filter((x) => x > 0).length / r.length) * 100 : null,
    days: points.length,
  };
}

// ---------------- Technical signals ----------------

export type SignalTone = "bull" | "bear" | "neutral";
export interface Signal {
  name: string;
  value: string;
  tone: SignalTone;
  detail: string;
}

export interface TechSummary {
  signals: Signal[];
  score: number; // -100..100
  verdict: string;
  rsi: number;
  sma50: number;
  sma200: number;
  volatility: number;
  maxDrawdown1y: number;
  fromHigh: number;
  perf: { label: string; value: number | null }[];
}

/** Summarise daily candles into readable technical signals. Informational only. */
export function technicalSummary(daily: Candle[], periodsPerYear = 252): TechSummary | null {
  if (daily.length < 30) return null;
  const c = daily.map((d) => d.close);
  const price = c[c.length - 1];
  const s20 = last(sma(c, 20));
  const s50 = last(sma(c, 50));
  const s200 = last(sma(c, 200));
  const r = last(rsi(c, 14));
  const m = macd(c);
  const mLine = last(m.line);
  const mSig = last(m.signal);
  const prevHist = m.hist[m.hist.length - 2];
  const hist = m.hist[m.hist.length - 1];
  const bb = bollinger(c, 20, 2);
  const bbU = last(bb.upper);
  const bbL = last(bb.lower);
  const s50a = sma(c, 50);
  const s200a = sma(c, 200);

  const signals: Signal[] = [];
  let score = 0;
  const add = (s: Signal, w: number) => {
    signals.push(s);
    score += s.tone === "bull" ? w : s.tone === "bear" ? -w : 0;
  };

  if (!Number.isNaN(s200)) {
    add(
      {
        name: "Tendencia largo plazo",
        value: price > s200 ? "Sobre SMA 200" : "Bajo SMA 200",
        tone: price > s200 ? "bull" : "bear",
        detail: `Precio ${((price / s200 - 1) * 100).toFixed(1)}% vs. media de 200 días.`,
      },
      2,
    );
    // Golden / death cross in the last 20 sessions
    let cross: string | null = null;
    for (let i = c.length - 20; i < c.length; i++) {
      if (i < 1 || Number.isNaN(s200a[i - 1])) continue;
      if (s50a[i - 1] <= s200a[i - 1] && s50a[i] > s200a[i]) cross = "golden";
      if (s50a[i - 1] >= s200a[i - 1] && s50a[i] < s200a[i]) cross = "death";
    }
    add(
      {
        name: "Cruce de medias 50/200",
        value: cross === "golden" ? "Cruce dorado reciente" : cross === "death" ? "Cruce de la muerte reciente" : s50 > s200 ? "SMA 50 > SMA 200" : "SMA 50 < SMA 200",
        tone: cross === "golden" || (!cross && s50 > s200) ? "bull" : "bear",
        detail: "Cuando la media de 50 días supera la de 200 se considera tendencia alcista.",
      },
      cross ? 2 : 1,
    );
  }
  if (!Number.isNaN(s50)) {
    add(
      {
        name: "Tendencia mediano plazo",
        value: price > s50 ? "Sobre SMA 50" : "Bajo SMA 50",
        tone: price > s50 ? "bull" : "bear",
        detail: `Precio ${((price / s50 - 1) * 100).toFixed(1)}% vs. media de 50 días.`,
      },
      1,
    );
  }
  add(
    {
      name: "Corto plazo",
      value: price > s20 ? "Sobre SMA 20" : "Bajo SMA 20",
      tone: price > s20 ? "bull" : "bear",
      detail: "Posición del precio frente a la media de 20 días.",
    },
    1,
  );
  add(
    {
      name: "RSI (14)",
      value: r.toFixed(1),
      tone: r < 30 ? "bull" : r > 70 ? "bear" : "neutral",
      detail: r < 30 ? "Sobreventa: posible rebote." : r > 70 ? "Sobrecompra: posible corrección." : "Zona neutral (30–70).",
    },
    2,
  );
  add(
    {
      name: "MACD (12,26,9)",
      value: prevHist < 0 && hist > 0 ? "Cruce alcista" : prevHist > 0 && hist < 0 ? "Cruce bajista" : mLine > mSig ? "Sobre señal" : "Bajo señal",
      tone: mLine > mSig ? "bull" : "bear",
      detail: "Momento: MACD por encima de su línea de señal es alcista.",
    },
    prevHist * hist < 0 ? 2 : 1,
  );
  add(
    {
      name: "Bandas de Bollinger",
      value: price > bbU ? "Sobre banda superior" : price < bbL ? "Bajo banda inferior" : "Dentro de bandas",
      tone: price < bbL ? "bull" : price > bbU ? "bear" : "neutral",
      detail: "Fuera de bandas indica extensión del precio y posible reversión a la media.",
    },
    1,
  );

  const ret = (n: number) => (c.length > n ? (price / c[c.length - 1 - n] - 1) * 100 : null);
  const daysPerMonth = periodsPerYear / 12;
  const perf = [
    { label: "1 semana", value: ret(Math.round(daysPerMonth / 4)) },
    { label: "1 mes", value: ret(Math.round(daysPerMonth)) },
    { label: "3 meses", value: ret(Math.round(daysPerMonth * 3)) },
    { label: "6 meses", value: ret(Math.round(daysPerMonth * 6)) },
    { label: "1 año", value: ret(periodsPerYear) },
  ];
  const m3 = perf[2].value;
  if (m3 != null)
    add(
      {
        name: "Momento 3 meses",
        value: `${m3 > 0 ? "+" : ""}${m3.toFixed(1)}%`,
        tone: m3 > 3 ? "bull" : m3 < -3 ? "bear" : "neutral",
        detail: "Rendimiento de los últimos 3 meses.",
      },
      1,
    );

  const rets = returnsOf(c.slice(-periodsPerYear));
  const vol = (last(stdev(rets, Math.min(rets.length, periodsPerYear))) || 0) * Math.sqrt(periodsPerYear) * 100;
  const yearC = c.slice(-periodsPerYear);
  const high = Math.max(...daily.slice(-periodsPerYear).map((d) => d.high));
  const maxW = signals.reduce((a, s) => a + (s.name === "RSI (14)" ? 2 : 1.5), 0);
  const norm = Math.max(-100, Math.min(100, (score / maxW) * 100));
  const verdict = norm > 40 ? "Compra fuerte" : norm > 12 ? "Compra" : norm < -40 ? "Venta fuerte" : norm < -12 ? "Venta" : "Neutral";
  return {
    signals,
    score: norm,
    verdict,
    rsi: r,
    sma50: s50,
    sma200: s200,
    volatility: vol,
    maxDrawdown1y: maxDrawdown(yearC),
    fromHigh: (price / high - 1) * 100,
    perf,
  };
}
