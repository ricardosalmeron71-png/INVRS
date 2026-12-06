"use client";
import type { AssetRef, Candle, NewsItem, Quote, SearchResult } from "./types";
import { fetchCryptoQuotes, fetchDailySince, fetchKlines, listCryptoSymbols } from "./binance";
import { cryptoBase, cryptoName } from "./markets";

export type RangeKey = "1D" | "5D" | "1M" | "3M" | "6M" | "1A" | "5A" | "MAX";
export const RANGES: RangeKey[] = ["1D", "5D", "1M", "3M", "6M", "1A", "5A", "MAX"];

const DAY = 86400;
/** Seconds of history visible for each range (the fetch may include extra lookback for indicators). */
export const RANGE_SPAN: Record<RangeKey, number> = {
  "1D": DAY,
  "5D": 5 * DAY,
  "1M": 31 * DAY,
  "3M": 92 * DAY,
  "6M": 183 * DAY,
  "1A": 366 * DAY,
  "5A": 5 * 366 * DAY,
  MAX: Infinity,
};

const YAHOO_RANGE: Record<RangeKey, [string, string]> = {
  "1D": ["1d", "5m"],
  "5D": ["5d", "15m"],
  "1M": ["3mo", "60m"],
  "3M": ["2y", "1d"],
  "6M": ["2y", "1d"],
  "1A": ["2y", "1d"],
  "5A": ["10y", "1wk"],
  MAX: ["max", "1mo"],
};

const BINANCE_RANGE: Record<RangeKey, [string, number]> = {
  "1D": ["5m", 288 + 200],
  "5D": ["15m", 480 + 200],
  "1M": ["1h", 744 + 200],
  "3M": ["1d", 1000],
  "6M": ["1d", 1000],
  "1A": ["1d", 1000],
  "5A": ["1w", 520],
  MAX: ["1w", 1000],
};

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || "Error de red");
  return j as T;
}

export interface ChartData {
  candles: Candle[];
  currency: string;
  name: string;
  type?: string;
  exchange?: string;
}

export async function loadCandles(a: AssetRef, range: RangeKey): Promise<ChartData> {
  if (a.source === "crypto") {
    const [interval, limit] = BINANCE_RANGE[range];
    const candles = await fetchKlines(a.symbol, interval, limit);
    return { candles, currency: "USD", name: cryptoName(a.symbol), type: "CRYPTOCURRENCY", exchange: "Binance" };
  }
  const [r, i] = YAHOO_RANGE[range];
  const j = await getJson<ChartData>(`/api/chart?symbol=${encodeURIComponent(a.symbol)}&range=${r}&interval=${i}`);
  return j;
}

/** Daily closes from a start date (ms) to today — used by backtests and portfolio benchmarks. */
export async function loadDaily(a: AssetRef, fromMs: number): Promise<{ candles: Candle[]; currency: string; name: string }> {
  if (a.source === "crypto") {
    const candles = await fetchDailySince(a.symbol, fromMs);
    return { candles, currency: "USD", name: cryptoName(a.symbol) };
  }
  const years = (Date.now() - fromMs) / (365 * 86400_000);
  const range = years <= 1 ? "1y" : years <= 2 ? "2y" : years <= 5 ? "5y" : years <= 10 ? "10y" : "max";
  const j = await getJson<ChartData & { adjClose?: { time: number; value: number }[] }>(
    `/api/chart?symbol=${encodeURIComponent(a.symbol)}&range=${range}&interval=1d`,
  );
  // Use dividend/split-adjusted closes when available (total-return view).
  const adj = new Map((j.adjClose ?? []).map((p) => [p.time, p.value]));
  const candles = j.candles
    .filter((c) => c.time * 1000 >= fromMs - 86400_000)
    .map((c) => {
      const ac = adj.get(c.time);
      if (ac == null || c.close === 0) return c;
      const f = ac / c.close;
      return { ...c, open: c.open * f, high: c.high * f, low: c.low * f, close: ac };
    });
  return { candles, currency: j.currency, name: j.name };
}

export async function loadQuotes(refs: AssetRef[]): Promise<Quote[]> {
  const crypto = refs.filter((r) => r.source === "crypto").map((r) => r.symbol);
  const yahoo = refs.filter((r) => r.source === "yahoo").map((r) => r.symbol);
  const [c, y] = await Promise.all([
    crypto.length ? fetchCryptoQuotes([...new Set(crypto)]).catch(() => []) : [],
    yahoo.length
      ? getJson<{ quotes: Quote[] }>(`/api/quotes?symbols=${encodeURIComponent([...new Set(yahoo)].join(","))}`)
          .then((j) => j.quotes)
          .catch(() => [])
      : [],
  ]);
  return [...c, ...y];
}

export async function loadSparks(symbols: string[]): Promise<Record<string, number[]>> {
  if (!symbols.length) return {};
  const j = await getJson<{ sparks: Record<string, number[]> }>(`/api/spark?symbols=${encodeURIComponent(symbols.join(","))}`);
  return j.sparks;
}

export async function loadSummary(symbol: string) {
  const j = await getJson<{ summary: import("./server/yahoo").Summary | null }>(`/api/summary?symbol=${encodeURIComponent(symbol)}`);
  return j.summary;
}

export async function loadNews(opts: { symbol: string; crypto?: boolean; name?: string } | { section: string } | { symbols: string[] }): Promise<NewsItem[]> {
  const q = new URLSearchParams();
  if ("section" in opts) q.set("section", opts.section);
  else if ("symbols" in opts) q.set("symbols", opts.symbols.join(","));
  else {
    q.set("symbol", opts.symbol);
    if (opts.crypto) q.set("crypto", "1");
    if (opts.name) q.set("name", opts.name);
  }
  const j = await getJson<{ news: NewsItem[] }>(`/api/news?${q}`);
  return j.news;
}

let cryptoList: Promise<string[]> | null = null;

export async function searchAssets(q: string): Promise<SearchResult[]> {
  const query = q.trim();
  if (!query) return [];
  cryptoList ??= listCryptoSymbols().catch(() => []);
  const up = query.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const lower = query.toLowerCase();
  const syms = await cryptoList;
  const crypto: SearchResult[] = syms
    .filter((s) => {
      const b = cryptoBase(s);
      return b.startsWith(up) || cryptoName(s).toLowerCase().includes(lower);
    })
    .sort((a, b) => (cryptoBase(a) === up ? -1 : cryptoBase(b) === up ? 1 : a.length - b.length))
    .slice(0, 6)
    .map((s) => ({ source: "crypto", symbol: s, name: cryptoName(s), type: "Cripto", exchange: "Binance" }));
  const yahoo = await getJson<{ results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(query)}`)
    .then((j) => j.results.filter((r) => r.type !== "Cryptocurrency" && !/-USD$/.test(r.symbol)))
    .catch(() => []);
  return [...crypto, ...yahoo];
}
