"use client";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Point } from "@/lib/analytics";
import {
  execute,
  processOrders,
  uid,
  type Account,
  type AssetMeta,
  type FillEvent,
  type Order,
  type OrderType,
  type Side,
} from "@/lib/trading";
import { profileStorage } from "@/lib/storage";
import { showLocal } from "@/lib/push";

export interface Settings {
  initialCash: number;
  commissionPct: number;
  riskFree: number;
  notifications: boolean;
}

export interface WatchItem extends AssetMeta {
  addedAt: number;
}

export interface PriceAlert extends AssetMeta {
  id: string;
  condition: "above" | "below";
  price: number;
  createdAt: number;
  triggeredAt?: number;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  kind: "fill" | "alert" | "error" | "info";
  time: number;
  read: boolean;
  /** Same tag as the server push, so the phone shows one notification, not two. */
  tag?: string;
}

export interface PlaceOrderInput {
  meta: AssetMeta;
  side: Side;
  type: OrderType;
  qty: number;
  /** Limit/stop trigger price (ignored for market). */
  price?: number;
  /** Optional bracket for buys: take-profit and stop-loss prices. */
  takeProfit?: number;
  stopLoss?: number;
}

interface PortfolioState extends Account {
  settings: Settings;
  createdAt: number;
  equity: Point[];
  watchlist: WatchItem[];
  alerts: PriceAlert[];
  notices: Notice[];
  placeOrder: (input: PlaceOrderInput, lastPrice: number, fx: number) => { ok: boolean; message: string };
  cancelOrder: (id: string) => void;
  onPrice: (key: string, price: number, fx: number) => void;
  recordEquity: (value: number) => void;
  toggleWatch: (meta: AssetMeta) => void;
  addAlert: (meta: AssetMeta, condition: "above" | "below", price: number) => void;
  removeAlert: (id: string) => void;
  notify: (n: Omit<Notice, "id" | "time" | "read">) => void;
  markAllRead: () => void;
  clearNotices: () => void;
  updateSettings: (s: Partial<Settings>) => void;
  reset: (initialCash?: number) => void;
  importData: (data: unknown) => boolean;
}

export const DEFAULT_SETTINGS: Settings = { initialCash: 10_000, commissionPct: 0.1, riskFree: 4, notifications: true };

const fresh = (initialCash: number) => ({
  cash: initialCash,
  positions: {},
  orders: [] as Order[],
  trades: [],
  equity: [{ t: Date.now(), v: initialCash }],
  createdAt: Date.now(),
});

/** Keep full resolution for the last 7 days, one point per day before that. */
function compressEquity(points: Point[]): Point[] {
  if (points.length < 3000) return points;
  const cutoff = Date.now() - 7 * 86400_000;
  const byDay = new Map<string, Point>();
  const recent: Point[] = [];
  for (const p of points) {
    if (p.t >= cutoff) recent.push(p);
    else byDay.set(new Date(p.t).toISOString().slice(0, 10), p);
  }
  const out = [...byDay.values(), ...recent];
  return out.length > 3000 ? out.filter((_, i) => i % 2 === 0 || i === out.length - 1) : out;
}

function fillNotice(e: FillEvent): Omit<Notice, "id" | "time" | "read"> {
  const o = e.order;
  const what = `${o.side === "buy" ? "Compra" : "Venta"} ${o.label ? `(${o.label}) ` : ""}${o.symbol}`;
  if (e.error) return { kind: "error", title: `Orden cancelada: ${what}`, body: e.error };
  const t = e.trade!;
  const pnl = t.realizedUsd != null ? ` · Resultado ${t.realizedUsd >= 0 ? "+" : ""}$${t.realizedUsd.toFixed(2)}` : "";
  return { kind: "fill", tag: `order:${o.id}`, title: `Orden ejecutada: ${what}`, body: `${t.qty.toPrecision(6)} @ ${t.price}${pnl}` };
}

export const usePortfolio = create<PortfolioState>()(
  persist(
    (set, get) => ({
      settings: DEFAULT_SETTINGS,
      ...fresh(DEFAULT_SETTINGS.initialCash),
      watchlist: [],
      alerts: [],
      notices: [],

      placeOrder: (input, lastPrice, fx) => {
        const { meta, side, type, qty } = input;
        const s = get();
        if (!(qty > 0)) return { ok: false, message: "Ingresa una cantidad válida" };
        if (type === "market") {
          const res = execute(s, meta, side, qty, lastPrice, fx, s.settings.commissionPct, "market");
          if (res.error) return { ok: false, message: res.error };
          let account = res.account;
          if (side === "buy" && (input.takeProfit || input.stopLoss)) {
            const group = uid();
            const bracket: Order[] = [];
            const now = Date.now();
            if (input.takeProfit)
              bracket.push({ ...meta, id: uid(), side: "sell", type: "limit", qty, price: input.takeProfit, createdAt: now, group, label: "Take profit" });
            if (input.stopLoss)
              bracket.push({ ...meta, id: uid(), side: "sell", type: "stop", qty, price: input.stopLoss, createdAt: now, group, label: "Stop loss" });
            account = { ...account, orders: [...account.orders, ...bracket] };
          }
          set(account);
          const t = res.trade!;
          get().notify({
            kind: "fill",
            title: `${side === "buy" ? "Compraste" : "Vendiste"} ${meta.symbol}`,
            body: `${t.qty.toPrecision(6)} @ ${t.price}${t.realizedUsd != null ? ` · Resultado ${t.realizedUsd >= 0 ? "+" : ""}$${t.realizedUsd.toFixed(2)}` : ""}`,
          });
          return { ok: true, message: "Orden ejecutada" };
        }
        if (!input.price || input.price <= 0) return { ok: false, message: "Ingresa el precio de la orden" };
        if (side === "sell" && (s.positions[meta.key]?.qty ?? 0) < qty - 1e-9)
          return { ok: false, message: "No tienes suficientes unidades para esta orden" };
        if (side === "buy" && qty * input.price * fx > s.cash)
          return { ok: false, message: "Saldo insuficiente para esta orden" };
        const order: Order = { ...meta, id: uid(), side, type, qty, price: input.price, createdAt: Date.now() };
        set({ orders: [...s.orders, order] });
        // It may already be triggerable at the current price.
        get().onPrice(meta.key, lastPrice, fx);
        return { ok: true, message: "Orden pendiente creada" };
      },

      cancelOrder: (id) => set((s) => ({ orders: s.orders.filter((o) => o.id !== id) })),

      onPrice: (key, price, fx) => {
        const s = get();
        if (s.orders.some((o) => o.key === key)) {
          const { account, events } = processOrders(s, key, price, fx, s.settings.commissionPct);
          if (events.length) {
            set(account);
            events.forEach((e) => get().notify(fillNotice(e)));
          }
        }
        const hits = s.alerts.filter(
          (a) => a.key === key && !a.triggeredAt && (a.condition === "above" ? price >= a.price : price <= a.price),
        );
        if (hits.length) {
          const now = Date.now();
          set((st) => ({ alerts: st.alerts.map((a) => (hits.some((h) => h.id === a.id) ? { ...a, triggeredAt: now } : a)) }));
          hits.forEach((a) =>
            get().notify({
              kind: "alert",
              tag: `alert:${a.id}`,
              title: `Alerta: ${a.symbol} ${a.condition === "above" ? "subió a" : "bajó a"} ${price}`,
              body: `Tu alerta era ${a.condition === "above" ? "≥" : "≤"} ${a.price}`,
            }),
          );
        }
      },

      recordEquity: (value) =>
        set((s) => {
          const lastP = s.equity[s.equity.length - 1];
          if (lastP && Date.now() - lastP.t < 60_000) return s;
          return { equity: compressEquity([...s.equity, { t: Date.now(), v: value }]) };
        }),

      toggleWatch: (meta) =>
        set((s) =>
          s.watchlist.some((w) => w.key === meta.key)
            ? { watchlist: s.watchlist.filter((w) => w.key !== meta.key) }
            : { watchlist: [...s.watchlist, { ...meta, addedAt: Date.now() }] },
        ),

      addAlert: (meta, condition, price) =>
        set((s) => ({ alerts: [...s.alerts, { ...meta, id: uid(), condition, price, createdAt: Date.now() }] })),
      removeAlert: (id) => set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) })),

      notify: (n) => {
        const notice: Notice = { ...n, id: uid(), time: Date.now(), read: false };
        set((s) => ({ notices: [notice, ...s.notices].slice(0, 100) }));
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("invrs:notice", { detail: notice }));
          if (
            get().settings.notifications &&
            n.kind !== "info" &&
            "Notification" in window &&
            Notification.permission === "granted" &&
            document.hidden
          ) {
            void showLocal(n.title, n.body, n.tag);
          }
        }
      },
      markAllRead: () => set((s) => ({ notices: s.notices.map((n) => ({ ...n, read: true })) })),
      clearNotices: () => set({ notices: [] }),

      updateSettings: (st) => set((s) => ({ settings: { ...s.settings, ...st } })),

      reset: (initialCash) => {
        const cash = initialCash ?? get().settings.initialCash;
        set((s) => ({ ...fresh(cash), settings: { ...s.settings, initialCash: cash }, notices: [] }));
      },

      importData: (data) => {
        const d = data as Partial<PortfolioState>;
        if (!d || typeof d !== "object" || typeof d.cash !== "number" || typeof d.positions !== "object") return false;
        set({
          cash: d.cash,
          positions: d.positions ?? {},
          orders: d.orders ?? [],
          trades: d.trades ?? [],
          equity: d.equity ?? [],
          watchlist: d.watchlist ?? [],
          alerts: d.alerts ?? [],
          settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
          createdAt: d.createdAt ?? Date.now(),
        });
        return true;
      },
    }),
    {
      name: "invrs-portfolio",
      version: 1,
      storage: createJSONStorage(() => profileStorage),
      partialize: (s) => ({
        settings: s.settings,
        cash: s.cash,
        positions: s.positions,
        orders: s.orders,
        trades: s.trades,
        equity: s.equity,
        watchlist: s.watchlist,
        alerts: s.alerts,
        notices: s.notices,
        createdAt: s.createdAt,
      }),
    },
  ),
);
