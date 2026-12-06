"use client";
import { getActiveProfile } from "./storage";

/**
 * Read-only connection to the user's real Binance account.
 * Requests are signed in the browser (the API secret never leaves the device) and relayed by
 * /api/binance, which only allows read-only endpoints.
 */

export interface Credentials {
  apiKey: string;
  apiSecret: string;
}

const KEY = () => `${getActiveProfile()}::invrs-binance-credentials`;

export function loadCredentials(): Credentials | null {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(KEY()) ?? window.localStorage.getItem(KEY());
  try {
    return raw ? (JSON.parse(raw) as Credentials) : null;
  } catch {
    return null;
  }
}

export function saveCredentials(c: Credentials, remember: boolean) {
  clearCredentials();
  (remember ? window.localStorage : window.sessionStorage).setItem(KEY(), JSON.stringify(c));
}

export function clearCredentials() {
  window.localStorage.removeItem(KEY());
  window.sessionStorage.removeItem(KEY());
}

export class BinanceError extends Error {
  constructor(
    message: string,
    public code?: number | string,
    public status?: number,
  ) {
    super(message);
  }
}

async function hmac(secret: string, data: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const ERRORS: Record<string, string> = {
  "-2014": "La API key tiene un formato inválido.",
  "-2015": "API key inválida, sin permiso de lectura, o tu IP no está autorizada en esa key.",
  "-1022": "La firma no es válida: revisa que la clave secreta (Secret Key) sea correcta.",
  "-1021": "La hora de tu dispositivo no está sincronizada. Ajusta el reloj automático e inténtalo de nuevo.",
  "-1003": "Demasiadas solicitudes a Binance. Espera un minuto.",
};

export class BinanceClient {
  private offset = 0;
  private synced = false;
  constructor(private creds: Credentials) {}

  private async relay(path: string, query: string, withKey: boolean) {
    const r = await fetch("/api/binance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, query, apiKey: withKey ? this.creds.apiKey : "" }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 451 || j?.error === "REGION_BLOQUEADA")
      throw new BinanceError(
        "Binance bloquea la región del servidor donde está publicada esta app (EE. UU.). Úsala en tu computadora (npm run dev) o publícala en Vercel con región São Paulo.",
        "REGION",
        451,
      );
    if (!r.ok) {
      const code = j?.code != null ? String(j.code) : undefined;
      throw new BinanceError((code && ERRORS[code]) || j?.msg || j?.error || `Error ${r.status}`, code, r.status);
    }
    return j;
  }

  private async sync() {
    if (this.synced) return;
    try {
      const t = await this.relay("/api/v3/time", "", false);
      this.offset = t.serverTime - Date.now();
    } catch (e) {
      if (e instanceof BinanceError && e.code === "REGION") throw e;
    }
    this.synced = true;
  }

  async signed<T = unknown>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    await this.sync();
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v));
    qs.set("recvWindow", "20000");
    qs.set("timestamp", String(Date.now() + this.offset));
    const q = qs.toString();
    const signature = await hmac(this.creds.apiSecret, q);
    return this.relay(path, `${q}&signature=${signature}`, true) as Promise<T>;
  }
}

// ---------------- Data model ----------------

export interface Restrictions {
  enableReading: boolean;
  enableSpotAndMarginTrading: boolean;
  enableWithdrawals: boolean;
  enableInternalTransfer: boolean;
  enableMargin: boolean;
  enableFutures: boolean;
  permitsUniversalTransfer: boolean;
  enableVanillaOptions: boolean;
  ipRestrict: boolean;
}

/** Permissions that let a key move or trade money — we refuse keys that have any of them. */
export function dangerousPermissions(r: Restrictions): string[] {
  const out: string[] = [];
  if (r.enableWithdrawals) out.push("Retiros");
  if (r.enableSpotAndMarginTrading) out.push("Trading spot y margen");
  if (r.enableFutures) out.push("Futuros");
  if (r.enableMargin) out.push("Margen");
  if (r.enableInternalTransfer) out.push("Transferencias internas");
  if (r.permitsUniversalTransfer) out.push("Transferencia universal");
  if (r.enableVanillaOptions) out.push("Opciones");
  return out;
}

export interface Holding {
  asset: string;
  spot: number;
  funding: number;
  earn: number;
  locked: number; // in open orders
  total: number;
}

export interface MyTrade {
  symbol: string;
  id: number;
  orderId: number;
  price: number;
  qty: number;
  quoteQty: number;
  commission: number;
  commissionAsset: string;
  time: number;
  isBuyer: boolean;
}

export interface CostBasis {
  qty: number; // quantity covered by tracked trades
  cost: number; // remaining cost in USD for that qty
  avgPrice: number;
  realized: number;
  invested: number; // total ever bought (USD)
  trades: number;
}

export interface Transfer {
  type: "deposit" | "withdraw";
  asset: string;
  amount: number;
  network?: string;
  status: string;
  time: number;
}

export interface AccountData {
  holdings: Holding[];
  trades: MyTrade[];
  cost: Record<string, CostBasis>;
  openOrders: { symbol: string; side: string; type: string; price: number; origQty: number; executedQty: number; time: number }[];
  transfers: Transfer[];
  snapshots: { t: number; btc: number }[];
  canTrade: boolean;
  fetchedAt: number;
  warnings: string[];
}

export const USD_LIKE = new Set(["USDT", "USDC", "FDUSD", "BUSD", "TUSD", "USDP", "DAI", "USD", "USD1"]);
const QUOTES = ["USDT", "USDC", "FDUSD"];

/** Earn positions sometimes appear with an "LD" prefix in the spot wallet (e.g. LDBTC). */
export function normalizeAsset(a: string) {
  return /^LD[A-Z0-9]{2,}$/.test(a) && a !== "LDO" ? a.slice(2) : a;
}

/** Average-cost basis from trades against USD-like quotes. */
export function computeCostBasis(trades: MyTrade[], base: string): CostBasis {
  let qty = 0;
  let cost = 0;
  let realized = 0;
  let invested = 0;
  const sorted = trades.slice().sort((a, b) => a.time - b.time);
  for (const t of sorted) {
    if (t.isBuyer) {
      let q = t.qty;
      let c = t.quoteQty;
      if (t.commissionAsset === base) q -= t.commission;
      else if (USD_LIKE.has(t.commissionAsset)) c += t.commission;
      qty += q;
      cost += c;
      invested += c;
    } else {
      const q = Math.min(t.qty, qty);
      const part = qty > 0 ? cost * (q / qty) : 0;
      let proceeds = t.quoteQty;
      if (USD_LIKE.has(t.commissionAsset)) proceeds -= t.commission;
      realized += proceeds - part;
      cost -= part;
      qty -= q;
    }
  }
  return { qty: Math.max(qty, 0), cost: Math.max(cost, 0), avgPrice: qty > 0 ? cost / qty : 0, realized, invested, trades: sorted.length };
}

const n = (v: unknown) => (typeof v === "number" ? v : parseFloat(String(v ?? 0))) || 0;

export async function fetchAccount(client: BinanceClient, onProgress?: (msg: string) => void): Promise<AccountData> {
  const warnings: string[] = [];
  const safe = async <T,>(label: string, p: Promise<T>, fallback: T): Promise<T> => {
    try {
      return await p;
    } catch (e) {
      if (e instanceof BinanceError && (e.code === "REGION" || e.code === "-2015" || e.code === "-1022")) throw e;
      warnings.push(`${label}: ${e instanceof Error ? e.message : "error"}`);
      return fallback;
    }
  };

  onProgress?.("Leyendo saldos…");
  type Acc = { balances: { asset: string; free: string; locked: string }[]; canTrade: boolean };
  const acc = await client.signed<Acc>("/api/v3/account", { omitZeroBalances: true });
  const [funding, flex, locked] = await Promise.all([
    safe("Billetera Funding", client.signed<{ asset: string; free: string; locked: string; freeze: string }[]>("/sapi/v1/asset/get-funding-asset", {}), []),
    safe("Earn flexible", client.signed<{ rows: { asset: string; totalAmount: string }[] }>("/sapi/v1/simple-earn/flexible/position", { size: 100 }), { rows: [] }),
    safe("Earn bloqueado", client.signed<{ rows: { asset: string; amount: string }[] }>("/sapi/v1/simple-earn/locked/position", { size: 100 }), { rows: [] }),
  ]);

  const map = new Map<string, Holding>();
  const get = (a: string) => {
    const k = normalizeAsset(a);
    if (!map.has(k)) map.set(k, { asset: k, spot: 0, funding: 0, earn: 0, locked: 0, total: 0 });
    return map.get(k)!;
  };
  for (const b of acc.balances) {
    const h = get(b.asset);
    if (b.asset !== h.asset) h.earn += n(b.free) + n(b.locked);
    else {
      h.spot += n(b.free) + n(b.locked);
      h.locked += n(b.locked);
    }
  }
  for (const f of funding) get(f.asset).funding += n(f.free) + n(f.locked) + n(f.freeze);
  for (const r of flex.rows ?? []) get(r.asset).earn += n(r.totalAmount);
  for (const r of locked.rows ?? []) get(r.asset).earn += n(r.amount);
  const holdings = [...map.values()].map((h) => ({ ...h, total: h.spot + h.funding + h.earn })).filter((h) => h.total > 0);

  // Trades for every held asset (and USD quotes) — weight 20 each, done sequentially in small batches.
  onProgress?.("Leyendo historial de operaciones…");
  const symbols = holdings.filter((h) => !USD_LIKE.has(h.asset)).flatMap((h) => QUOTES.map((q) => `${h.asset}${q}`));
  const trades: MyTrade[] = [];
  for (let i = 0; i < symbols.length; i += 6) {
    const batch = symbols.slice(i, i + 6);
    const res = await Promise.all(
      batch.map((s) =>
        client
          .signed<Record<string, unknown>[]>("/api/v3/myTrades", { symbol: s, limit: 1000 })
          .catch((e) => {
            if (e instanceof BinanceError && e.code === "-1121") return []; // pair doesn't exist
            if (e instanceof BinanceError && e.code !== "-1121") warnings.push(`Operaciones ${s}: ${e.message}`);
            return [];
          }),
      ),
    );
    for (const list of res)
      for (const t of list)
        trades.push({
          symbol: String(t.symbol),
          id: n(t.id),
          orderId: n(t.orderId),
          price: n(t.price),
          qty: n(t.qty),
          quoteQty: n(t.quoteQty),
          commission: n(t.commission),
          commissionAsset: String(t.commissionAsset),
          time: n(t.time),
          isBuyer: Boolean(t.isBuyer),
        });
  }
  trades.sort((a, b) => b.time - a.time);
  const cost: Record<string, CostBasis> = {};
  for (const h of holdings) {
    if (USD_LIKE.has(h.asset)) continue;
    const own = trades.filter((t) => QUOTES.some((q) => t.symbol === `${h.asset}${q}`));
    if (own.length) cost[h.asset] = computeCostBasis(own, h.asset);
  }

  onProgress?.("Leyendo órdenes, depósitos e historial…");
  type Snap = { snapshotVos: { updateTime: number; data: { totalAssetOfBtc: string } }[] };
  const [openOrders, deposits, withdrawals, snap] = await Promise.all([
    safe("Órdenes abiertas", client.signed<Record<string, unknown>[]>("/api/v3/openOrders", {}), []),
    safe("Depósitos", client.signed<Record<string, unknown>[]>("/sapi/v1/capital/deposit/hisrec", { limit: 100 }), []),
    safe("Retiros", client.signed<Record<string, unknown>[]>("/sapi/v1/capital/withdraw/history", { limit: 100 }), []),
    safe("Historial diario", client.signed<Snap>("/sapi/v1/accountSnapshot", { type: "SPOT", limit: 30 }), { snapshotVos: [] }),
  ]);

  const DEP: Record<number, string> = { 0: "Pendiente", 6: "Acreditado", 1: "Completado", 7: "Rechazado", 8: "En espera" };
  const WD: Record<number, string> = { 0: "Enviado", 1: "Cancelado", 2: "Esperando", 3: "Rechazado", 4: "Procesando", 5: "Fallido", 6: "Completado" };
  const transfers: Transfer[] = [
    ...deposits.map((d) => ({
      type: "deposit" as const,
      asset: String(d.coin),
      amount: n(d.amount),
      network: String(d.network ?? ""),
      status: DEP[n(d.status)] ?? String(d.status),
      time: n(d.insertTime),
    })),
    ...withdrawals.map((w) => ({
      type: "withdraw" as const,
      asset: String(w.coin),
      amount: n(w.amount),
      network: String(w.network ?? ""),
      status: WD[n(w.status)] ?? String(w.status),
      time: Date.parse(String(w.applyTime).replace(" ", "T") + "Z") || 0,
    })),
  ].sort((a, b) => b.time - a.time);

  return {
    holdings,
    trades,
    cost,
    openOrders: openOrders.map((o) => ({
      symbol: String(o.symbol),
      side: String(o.side),
      type: String(o.type),
      price: n(o.price),
      origQty: n(o.origQty),
      executedQty: n(o.executedQty),
      time: n(o.time),
    })),
    transfers,
    snapshots: (snap.snapshotVos ?? []).map((s) => ({ t: s.updateTime, btc: n(s.data?.totalAssetOfBtc) })).sort((a, b) => a.t - b.t),
    canTrade: acc.canTrade,
    fetchedAt: Date.now(),
    warnings,
  };
}
