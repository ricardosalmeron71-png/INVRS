"use client";
import { create } from "zustand";
import { useEffect, useMemo } from "react";
import type { Quote } from "@/lib/types";
import { BINANCE_WS, fetchCryptoQuotes, tickerToQuote } from "@/lib/binance";
import { parseKey } from "@/lib/types";

/**
 * Live price engine.
 * - Crypto: one Binance WebSocket with a combined `@ticker` stream (tick-by-tick, real time).
 * - Everything else: Yahoo quotes polled every few seconds through our /api/quotes route.
 * Components declare interest with `useLiveQuotes(keys)`; subscriptions are ref-counted.
 */

interface PriceState {
  quotes: Record<string, Quote>;
  connected: boolean;
  lastUpdate: number;
  merge: (qs: Quote[]) => void;
}

export const usePrices = create<PriceState>((set) => ({
  quotes: {},
  connected: false,
  lastUpdate: 0,
  merge: (qs) =>
    set((s) => {
      if (!qs.length) return s;
      const quotes = { ...s.quotes };
      for (const q of qs) {
        const prev = quotes[q.key];
        // Keep metadata (name, market cap…) from richer earlier snapshots.
        quotes[q.key] = prev ? { ...prev, ...stripUndefined(q), name: prev.name && prev.name !== prev.symbol ? prev.name : q.name } : q;
      }
      return { quotes, lastUpdate: Date.now() };
    }),
}));

function stripUndefined<T extends object>(o: T): Partial<T> {
  const r: Partial<T> = {};
  for (const k in o) if (o[k] !== undefined) r[k] = o[k];
  return r;
}

// ---------------- subscription manager ----------------
const refs = new Map<string, number>();
let reconcileTimer: ReturnType<typeof setTimeout> | null = null;
let ws: WebSocket | null = null;
let wsSymbols = "";
let wsRetry = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;
const POLL_MS = 5000;

// Batch WS ticks to avoid re-rendering on every message.
let pending: Quote[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
function queue(q: Quote) {
  pending.push(q);
  if (!flushTimer)
    flushTimer = setTimeout(() => {
      const batch = pending;
      pending = [];
      flushTimer = null;
      usePrices.getState().merge(batch);
    }, 400);
}

function subscribedBy(source: "crypto" | "yahoo") {
  return [...refs.keys()].filter((k) => k.startsWith(source + ":")).map((k) => parseKey(k).symbol);
}

function openSocket(symbols: string[]) {
  const key = symbols.sort().join(",");
  if (key === wsSymbols && ws && ws.readyState <= 1) return;
  wsSymbols = key;
  if (ws) {
    ws.onclose = null;
    ws.close();
    ws = null;
  }
  if (!symbols.length) {
    usePrices.setState({ connected: false });
    return;
  }
  const streams = symbols.map((s) => `${s.toLowerCase()}@ticker`).join("/");
  const sock = new WebSocket(`${BINANCE_WS}?streams=${streams}`);
  ws = sock;
  sock.onopen = () => {
    wsRetry = 0;
    usePrices.setState({ connected: true });
  };
  sock.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg?.data?.e === "24hrTicker") queue(tickerToQuote(msg.data));
    } catch {
      /* ignore */
    }
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    usePrices.setState({ connected: false });
    ws = null;
    wsSymbols = "";
    const delay = Math.min(30_000, 1000 * 2 ** wsRetry++);
    setTimeout(() => openSocket(subscribedBy("crypto")), delay);
  };
}

async function pollYahoo(symbols?: string[]) {
  const list = symbols ?? subscribedBy("yahoo");
  if (!list.length) return;
  if (typeof document !== "undefined" && document.hidden && !symbols) return;
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    try {
      const r = await fetch(`/api/quotes?symbols=${encodeURIComponent(chunk.join(","))}`);
      if (!r.ok) continue;
      const j = (await r.json()) as { quotes: Quote[] };
      usePrices.getState().merge(j.quotes);
    } catch {
      /* network hiccup: next poll retries */
    }
  }
}

function reconcile() {
  reconcileTimer = null;
  const crypto = subscribedBy("crypto");
  const have = usePrices.getState().quotes;
  const missingCrypto = crypto.filter((s) => !have[`crypto:${s}`]);
  if (missingCrypto.length)
    fetchCryptoQuotes(missingCrypto)
      .then((qs) => usePrices.getState().merge(qs))
      .catch(() => {
        // Unknown pair in the batch: fetch one by one so the valid ones still load.
        missingCrypto.forEach((s) =>
          fetchCryptoQuotes([s])
            .then((qs) => usePrices.getState().merge(qs))
            .catch(() => {}),
        );
      });
  openSocket(crypto);

  const yahoo = subscribedBy("yahoo");
  const missingY = yahoo.filter((s) => !have[`yahoo:${s}`]);
  if (missingY.length) pollYahoo(missingY);
  if (yahoo.length && !pollTimer) pollTimer = setInterval(() => pollYahoo(), POLL_MS);
  if (!yahoo.length && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function schedule() {
  if (!reconcileTimer) reconcileTimer = setTimeout(reconcile, 150);
}

export function subscribeKeys(keys: string[]) {
  for (const k of keys) refs.set(k, (refs.get(k) ?? 0) + 1);
  schedule();
  return () => {
    for (const k of keys) {
      const n = (refs.get(k) ?? 1) - 1;
      if (n <= 0) refs.delete(k);
      else refs.set(k, n);
    }
    schedule();
  };
}

/** Subscribe to live quotes for the given asset keys and return the latest values. */
export function useLiveQuotes(keys: string[]) {
  const sig = keys.join("|");
  useEffect(() => {
    if (!sig) return;
    return subscribeKeys(sig.split("|"));
  }, [sig]);
  const quotes = usePrices((s) => s.quotes);
  return useMemo(() => {
    const out: Record<string, Quote | undefined> = {};
    for (const k of keys) out[k] = quotes[k];
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotes, sig]);
}

export function useLiveQuote(key: string | null) {
  const map = useLiveQuotes(key ? [key] : []);
  return key ? map[key] : undefined;
}

// ---------------- FX ----------------
/** Yahoo symbol giving the USD value of 1 unit of `currency`. */
export function fxSymbol(currency: string) {
  const c = normCurrency(currency);
  return c === "USD" ? null : `yahoo:${c}USD=X`;
}

export function normCurrency(c: string) {
  if (c === "GBp" || c === "GBX") return "GBP";
  if (c === "ZAc") return "ZAR";
  if (c === "ILA") return "ILS";
  return c || "USD";
}

/** Multiplier from a quoted price in `currency` to USD (handles pence-type minor units). */
export function fxToUsd(currency: string, quotes: Record<string, Quote | undefined>): number | null {
  if (!currency || currency === "USD" || currency === "USDT") return 1;
  const minor = currency === "GBp" || currency === "GBX" || currency === "ZAc" || currency === "ILA" ? 0.01 : 1;
  const sym = fxSymbol(currency);
  const q = sym ? quotes[sym] : undefined;
  return q?.price ? q.price * minor : null;
}
