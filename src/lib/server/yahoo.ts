/* eslint-disable @typescript-eslint/no-explicit-any -- parses untyped third-party JSON */
import "server-only";
import type { Candle, NewsItem, Quote, SearchResult } from "../types";

/**
 * Thin client for Yahoo Finance's public (keyless) endpoints.
 * Runs only on the server: Yahoo does not allow browser CORS calls.
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];

// ---------- small TTL cache ----------
const cache = new Map<string, { exp: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.value as T;
  const value = await fn();
  cache.set(key, { exp: Date.now() + ttlMs, value });
  if (cache.size > 2000) {
    const now = Date.now();
    for (const [k, v] of cache) if (v.exp < now) cache.delete(k);
  }
  return value;
}

// ---------- cookie + crumb (needed by quote / quoteSummary) ----------
let session: { cookie: string; crumb: string; exp: number } | null = null;
let sessionPromise: Promise<{ cookie: string; crumb: string; exp: number }> | null = null;

async function getSession(force = false) {
  if (!force && session && session.exp > Date.now()) return session;
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const r = await fetch("https://fc.yahoo.com", {
        headers: { "User-Agent": UA },
        redirect: "manual",
        cache: "no-store",
      });
      const cookie = r.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      const c = await fetch(`${HOSTS[0]}/v1/test/getcrumb`, {
        headers: { "User-Agent": UA, Cookie: cookie },
        cache: "no-store",
      });
      const crumb = (await c.text()).trim();
      if (!c.ok || !crumb || crumb.includes("<")) throw new Error("No se pudo obtener sesión de Yahoo");
      session = { cookie, crumb, exp: Date.now() + 30 * 60_000 };
      return session;
    })().finally(() => {
      sessionPromise = null;
    });
  }
  return sessionPromise;
}

async function yget(path: string, opts: { crumb?: boolean } = {}): Promise<any> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const host = HOSTS[attempt % HOSTS.length];
    try {
      const headers: Record<string, string> = { "User-Agent": UA, Accept: "application/json" };
      let url = `${host}${path}`;
      if (opts.crumb) {
        const s = await getSession(attempt > 0);
        headers.Cookie = s.cookie;
        url += `${url.includes("?") ? "&" : "?"}crumb=${encodeURIComponent(s.crumb)}`;
      }
      const r = await fetch(url, { headers, cache: "no-store" });
      if (r.status === 404) {
        const body = await r.json().catch(() => null);
        if (body) return body;
      }
      if (!r.ok) throw new Error(`Yahoo ${r.status}`);
      return await r.json();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Yahoo no disponible");
}

const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : (v as { raw?: number })?.raw;

// ---------- quotes ----------
function mapQuote(q: any): Quote {
  const price = num(q.regularMarketPrice) ?? 0;
  const prev = num(q.regularMarketPreviousClose);
  const change = num(q.regularMarketChange) ?? (prev ? price - prev : 0);
  return {
    key: `yahoo:${q.symbol}`,
    source: "yahoo",
    symbol: q.symbol,
    name: q.longName || q.shortName || q.symbol,
    price,
    change,
    changePct: num(q.regularMarketChangePercent) ?? (prev ? (change / prev) * 100 : 0),
    currency: q.currency || "USD",
    prevClose: prev,
    open: num(q.regularMarketOpen),
    high: num(q.regularMarketDayHigh),
    low: num(q.regularMarketDayLow),
    volume: num(q.regularMarketVolume),
    marketCap: num(q.marketCap),
    marketState: q.marketState,
    exchange: q.fullExchangeName || q.exchange,
    type: q.quoteType,
    fiftyTwoWeekHigh: num(q.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: num(q.fiftyTwoWeekLow),
    time: (num(q.regularMarketTime) ?? Date.now() / 1000) * 1000,
  };
}

async function quotesBatch(symbols: string[]): Promise<Quote[]> {
  const path = `/v7/finance/quote?symbols=${encodeURIComponent(symbols.join(","))}`;
  try {
    const j = await yget(path, { crumb: true });
    return (j?.quoteResponse?.result ?? []).map(mapQuote);
  } catch {
    // Fallback: chart meta per symbol (no crumb needed)
    const out = await Promise.all(symbols.map((s) => chartQuote(s).catch(() => null)));
    return out.filter((q): q is Quote => !!q);
  }
}

async function chartQuote(symbol: string): Promise<Quote> {
  const j = await yget(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`);
  const m = j?.chart?.result?.[0]?.meta;
  if (!m) throw new Error("sin datos");
  const prev = m.chartPreviousClose ?? m.previousClose;
  return mapQuote({
    symbol: m.symbol,
    longName: m.longName,
    shortName: m.shortName,
    regularMarketPrice: m.regularMarketPrice,
    regularMarketPreviousClose: prev,
    regularMarketDayHigh: m.regularMarketDayHigh,
    regularMarketDayLow: m.regularMarketDayLow,
    regularMarketVolume: m.regularMarketVolume,
    currency: m.currency,
    fullExchangeName: m.fullExchangeName,
    quoteType: m.instrumentType,
    regularMarketTime: m.regularMarketTime,
    fiftyTwoWeekHigh: m.fiftyTwoWeekHigh,
    fiftyTwoWeekLow: m.fiftyTwoWeekLow,
  });
}

export async function getQuotes(symbols: string[]): Promise<Quote[]> {
  const uniq = [...new Set(symbols.filter(Boolean))].slice(0, 150);
  const chunks: string[][] = [];
  for (let i = 0; i < uniq.length; i += 50) chunks.push(uniq.slice(i, i + 50));
  const res = await Promise.all(
    chunks.map((c) => cached(`q:${c.join(",")}`, 3_000, () => quotesBatch(c))),
  );
  return res.flat();
}

// ---------- charts ----------
export async function getChart(symbol: string, range: string, interval: string) {
  const intraday = /m$|h$/.test(interval);
  return cached(`c:${symbol}:${range}:${interval}`, intraday ? 20_000 : 10 * 60_000, async () => {
    const j = await yget(
      `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false&events=div%2Csplits`,
    );
    const r = j?.chart?.result?.[0];
    if (!r) throw new Error(j?.chart?.error?.description || "Símbolo no encontrado");
    const ts: number[] = r.timestamp ?? [];
    const q = r.indicators?.quote?.[0] ?? {};
    const adj: (number | null)[] | undefined = r.indicators?.adjclose?.[0]?.adjclose;
    const candles: Candle[] = [];
    for (let i = 0; i < ts.length; i++) {
      const c = q.close?.[i];
      if (c == null || q.open?.[i] == null) continue;
      candles.push({
        time: ts[i],
        open: q.open[i],
        high: q.high[i] ?? c,
        low: q.low[i] ?? c,
        close: c,
        volume: q.volume?.[i] ?? 0,
      });
    }
    // Adjusted close series (dividends/splits) for long-range analysis.
    const adjClose = adj && adj.length === ts.length ? ts.map((t, i) => ({ time: t, value: adj[i] })).filter((p) => p.value != null) : undefined;
    return {
      symbol: r.meta.symbol as string,
      currency: (r.meta.currency as string) ?? "USD",
      name: (r.meta.longName || r.meta.shortName || r.meta.symbol) as string,
      type: r.meta.instrumentType as string,
      exchange: r.meta.fullExchangeName as string,
      timezone: r.meta.exchangeTimezoneName as string,
      candles,
      adjClose: adjClose as { time: number; value: number }[] | undefined,
    };
  });
}

// ---------- sparks (small intraday lines for tables) ----------
export async function getSparks(symbols: string[]): Promise<Record<string, number[]>> {
  const uniq = [...new Set(symbols)].slice(0, 100);
  const chunks: string[][] = [];
  for (let i = 0; i < uniq.length; i += 20) chunks.push(uniq.slice(i, i + 20));
  const parts = await Promise.all(
    chunks.map((c) =>
      cached(`s:${c.join(",")}`, 120_000, async () => {
        const j = await yget(`/v8/finance/spark?symbols=${encodeURIComponent(c.join(","))}&range=5d&interval=1h`);
        const out: Record<string, number[]> = {};
        for (const [sym, v] of Object.entries<any>(j ?? {})) {
          const closes: (number | null)[] = v?.close ?? [];
          out[sym] = closes.filter((x): x is number => typeof x === "number");
        }
        return out;
      }).catch(() => ({}) as Record<string, number[]>),
    ),
  );
  return Object.assign({}, ...parts);
}

// ---------- fundamentals ----------
export async function getSummary(symbol: string) {
  return cached(`sum:${symbol}`, 60 * 60_000, async () => {
    const modules = "price,summaryDetail,defaultKeyStatistics,assetProfile,financialData,calendarEvents,fundProfile";
    const j = await yget(`/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules}`, {
      crumb: true,
    });
    const r = j?.quoteSummary?.result?.[0];
    if (!r) return null;
    const sd = r.summaryDetail ?? {};
    const ks = r.defaultKeyStatistics ?? {};
    const fd = r.financialData ?? {};
    const ap = r.assetProfile ?? {};
    const earnings = r.calendarEvents?.earnings?.earningsDate?.[0];
    return {
      sector: ap.sector as string | undefined,
      industry: ap.industry as string | undefined,
      country: ap.country as string | undefined,
      website: ap.website as string | undefined,
      employees: num(ap.fullTimeEmployees),
      description: (ap.longBusinessSummary || r.fundProfile?.description) as string | undefined,
      marketCap: num(sd.marketCap) ?? num(r.price?.marketCap),
      trailingPE: num(sd.trailingPE),
      forwardPE: num(sd.forwardPE) ?? num(ks.forwardPE),
      priceToBook: num(ks.priceToBook),
      pegRatio: num(ks.pegRatio),
      eps: num(ks.trailingEps),
      beta: num(sd.beta) ?? num(ks.beta3Year),
      dividendYield: num(sd.dividendYield) ?? num(sd.yield),
      payoutRatio: num(sd.payoutRatio),
      fiftyTwoWeekHigh: num(sd.fiftyTwoWeekHigh),
      fiftyTwoWeekLow: num(sd.fiftyTwoWeekLow),
      fiftyDayAverage: num(sd.fiftyDayAverage),
      twoHundredDayAverage: num(sd.twoHundredDayAverage),
      averageVolume: num(sd.averageVolume),
      profitMargins: num(fd.profitMargins) ?? num(ks.profitMargins),
      revenueGrowth: num(fd.revenueGrowth),
      earningsGrowth: num(fd.earningsGrowth),
      returnOnEquity: num(fd.returnOnEquity),
      debtToEquity: num(fd.debtToEquity),
      totalRevenue: num(fd.totalRevenue),
      freeCashflow: num(fd.freeCashflow),
      targetMeanPrice: num(fd.targetMeanPrice),
      targetHighPrice: num(fd.targetHighPrice),
      targetLowPrice: num(fd.targetLowPrice),
      recommendationKey: fd.recommendationKey as string | undefined,
      analystCount: num(fd.numberOfAnalystOpinions),
      expenseRatio: num(ks.annualReportExpenseRatio) ?? num(r.fundProfile?.feesExpensesInvestment?.annualReportExpenseRatio),
      totalAssets: num(sd.totalAssets),
      nextEarnings: earnings ? (num(earnings) ?? 0) * 1000 : undefined,
    };
  });
}

export type Summary = NonNullable<Awaited<ReturnType<typeof getSummary>>>;

// ---------- search & news ----------
export async function search(q: string, newsCount = 0) {
  return cached(`search:${q}:${newsCount}`, 5 * 60_000, async () => {
    const j = await yget(
      `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=${newsCount}&enableFuzzyQuery=true`,
    );
    const results: SearchResult[] = (j?.quotes ?? [])
      .filter((x: any) => x.symbol && x.quoteType && x.quoteType !== "OPTION")
      .map((x: any) => ({
        source: "yahoo" as const,
        symbol: x.symbol,
        name: x.longname || x.shortname || x.symbol,
        type: x.typeDisp || x.quoteType,
        exchange: x.exchDisp || x.exchange,
      }));
    const news: NewsItem[] = (j?.news ?? []).map((n: any) => ({
      title: n.title,
      publisher: n.publisher,
      link: n.link,
      time: (n.providerPublishTime ?? 0) * 1000,
      thumbnail: n.thumbnail?.resolutions?.find((r: any) => r.width < 300)?.url ?? n.thumbnail?.resolutions?.[0]?.url,
    }));
    return { results, news };
  });
}
