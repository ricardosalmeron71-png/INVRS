export type Source = "crypto" | "yahoo";

export interface AssetRef {
  source: Source;
  symbol: string;
}

export interface Quote {
  key: string;
  source: Source;
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePct: number;
  currency: string;
  prevClose?: number;
  open?: number;
  high?: number;
  low?: number;
  volume?: number;
  quoteVolume?: number;
  marketCap?: number;
  marketState?: string;
  exchange?: string;
  type?: string;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  time: number;
}

export interface Candle {
  /** Unix time in seconds */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SearchResult {
  source: Source;
  symbol: string;
  name: string;
  type: string;
  exchange: string;
}

export interface NewsItem {
  title: string;
  publisher: string;
  link: string;
  time: number;
  thumbnail?: string;
}

export const assetKey = (a: AssetRef) => `${a.source}:${a.symbol}`;

export function parseKey(key: string): AssetRef {
  const i = key.indexOf(":");
  return { source: key.slice(0, i) as Source, symbol: key.slice(i + 1) };
}

export function assetHref(a: AssetRef) {
  return `/activo/${a.source === "crypto" ? "cripto" : "bolsa"}/${encodeURIComponent(a.symbol)}`;
}

/** Instruments that can be viewed but not bought (indices, yields). */
export function isTradable(symbol: string, type?: string) {
  if (type === "INDEX") return false;
  return !symbol.startsWith("^");
}
