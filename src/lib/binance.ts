/* eslint-disable @typescript-eslint/no-explicit-any -- parses untyped third-party JSON */
import type { Candle, Quote } from "./types";
import { STABLE_BASES, cryptoBase, cryptoName } from "./markets";

/** Binance public market data (no account, CORS-enabled, real-time WebSocket). */
export const BINANCE_REST = "https://data-api.binance.vision/api/v3";
export const BINANCE_WS = "wss://data-stream.binance.vision/stream";

export function tickerToQuote(t: any): Quote {
  const price = +t.lastPrice || +t.c;
  const pct = +(t.priceChangePercent ?? t.P);
  const change = +(t.priceChange ?? t.p);
  return {
    key: `crypto:${t.symbol ?? t.s}`,
    source: "crypto",
    symbol: t.symbol ?? t.s,
    name: cryptoName(t.symbol ?? t.s),
    price,
    change,
    changePct: pct,
    currency: "USD",
    prevClose: price - change,
    open: +(t.openPrice ?? t.o),
    high: +(t.highPrice ?? t.h),
    low: +(t.lowPrice ?? t.l),
    volume: +(t.volume ?? t.v),
    quoteVolume: +(t.quoteVolume ?? t.q),
    marketState: "REGULAR",
    exchange: "Binance",
    type: "CRYPTOCURRENCY",
    time: +(t.closeTime ?? t.E ?? Date.now()),
  };
}

function isListedUsdt(sym: string) {
  if (!/^[A-Z0-9]+USDT$/.test(sym)) return false;
  const b = cryptoBase(sym);
  if (STABLE_BASES.has(b)) return false;
  if (/(UP|DOWN|BULL|BEAR)$/.test(b) && b.length > 4) return false;
  return true;
}

export async function fetchCryptoTickers(): Promise<Quote[]> {
  const r = await fetch(`${BINANCE_REST}/ticker/24hr`);
  if (!r.ok) throw new Error("Binance no disponible");
  const all: any[] = await r.json();
  return all
    .filter((t) => isListedUsdt(t.symbol) && +t.quoteVolume > 0 && +t.count > 0)
    .map(tickerToQuote)
    .sort((a, b) => (b.quoteVolume ?? 0) - (a.quoteVolume ?? 0));
}

export async function fetchCryptoQuotes(symbols: string[]): Promise<Quote[]> {
  if (!symbols.length) return [];
  const r = await fetch(`${BINANCE_REST}/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`);
  if (!r.ok) throw new Error("Par no encontrado en Binance");
  return ((await r.json()) as any[]).map(tickerToQuote);
}

export async function fetchKlines(symbol: string, interval: string, limit = 500, startTime?: number): Promise<Candle[]> {
  const u = new URL(`${BINANCE_REST}/klines`);
  u.searchParams.set("symbol", symbol);
  u.searchParams.set("interval", interval);
  u.searchParams.set("limit", String(Math.min(limit, 1000)));
  if (startTime) u.searchParams.set("startTime", String(startTime));
  const r = await fetch(u);
  if (!r.ok) throw new Error("No hay historial para este par");
  const rows: any[][] = await r.json();
  return rows.map((k) => ({
    time: Math.floor(k[0] / 1000),
    open: +k[1],
    high: +k[2],
    low: +k[3],
    close: +k[4],
    volume: +k[5],
  }));
}

/** Daily candles from a start date to today (paginated). */
export async function fetchDailySince(symbol: string, fromMs: number): Promise<Candle[]> {
  const out: Candle[] = [];
  let start = fromMs;
  for (let i = 0; i < 10; i++) {
    const page = await fetchKlines(symbol, "1d", 1000, start);
    if (!page.length) break;
    out.push(...page);
    if (page.length < 1000) break;
    start = (page[page.length - 1].time + 86400) * 1000;
  }
  return out;
}

export async function listCryptoSymbols(): Promise<string[]> {
  const r = await fetch(`${BINANCE_REST}/exchangeInfo?permissions=SPOT&symbolStatus=TRADING`);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.symbols as any[]).map((s) => s.symbol as string).filter(isListedUsdt);
}
