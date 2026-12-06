import type { Source } from "./types";

/** Pure paper-trading engine: every function takes an account and returns a new one. */

export type Side = "buy" | "sell";
export type OrderType = "market" | "limit" | "stop";

export interface AssetMeta {
  key: string;
  source: Source;
  symbol: string;
  name: string;
  currency: string;
}

export interface Position extends AssetMeta {
  qty: number;
  /** Average entry price in the asset's own currency. */
  avgPrice: number;
  /** Total cost basis in USD (includes commissions). */
  costUsd: number;
  openedAt: number;
}

export interface Order extends AssetMeta {
  id: string;
  side: Side;
  type: Exclude<OrderType, "market">;
  qty: number;
  /** Trigger price (limit price for limit orders, stop price for stop orders). */
  price: number;
  createdAt: number;
  /** Orders sharing a group are one-cancels-other (take-profit / stop-loss brackets). */
  group?: string;
  label?: string;
}

export interface Trade extends AssetMeta {
  id: string;
  side: Side;
  qty: number;
  price: number;
  fx: number;
  valueUsd: number;
  commissionUsd: number;
  realizedUsd?: number;
  orderType: OrderType;
  label?: string;
  time: number;
}

export interface Account {
  cash: number;
  positions: Record<string, Position>;
  orders: Order[];
  trades: Trade[];
}

export interface ExecResult {
  account: Account;
  trade?: Trade;
  error?: string;
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const EPS = 1e-9;

export function execute(
  acc: Account,
  meta: AssetMeta,
  side: Side,
  qty: number,
  price: number,
  fx: number,
  commissionPct: number,
  orderType: OrderType = "market",
  label?: string,
  now = Date.now(),
): ExecResult {
  if (!(qty > 0) || !(price > 0) || !(fx > 0)) return { account: acc, error: "Cantidad o precio inválido" };
  const valueUsd = qty * price * fx;
  const commissionUsd = valueUsd * (commissionPct / 100);
  const pos = acc.positions[meta.key];

  if (side === "buy") {
    const total = valueUsd + commissionUsd;
    if (total > acc.cash + 1e-6) return { account: acc, error: "Saldo insuficiente" };
    const newQty = (pos?.qty ?? 0) + qty;
    const position: Position = {
      ...meta,
      qty: newQty,
      avgPrice: ((pos?.avgPrice ?? 0) * (pos?.qty ?? 0) + price * qty) / newQty,
      costUsd: (pos?.costUsd ?? 0) + total,
      openedAt: pos?.openedAt ?? now,
    };
    const trade: Trade = { ...meta, id: uid(), side, qty, price, fx, valueUsd, commissionUsd, orderType, label, time: now };
    return {
      account: {
        ...acc,
        cash: acc.cash - total,
        positions: { ...acc.positions, [meta.key]: position },
        trades: [trade, ...acc.trades],
      },
      trade,
    };
  }

  // sell
  if (!pos || pos.qty <= EPS) return { account: acc, error: "No tienes esta posición" };
  const sellQty = Math.min(qty, pos.qty);
  if (qty > pos.qty + EPS) return { account: acc, error: `Solo tienes ${pos.qty} unidades` };
  const value = sellQty * price * fx;
  const comm = value * (commissionPct / 100);
  const costPart = pos.costUsd * (sellQty / pos.qty);
  const realizedUsd = value - comm - costPart;
  const remaining = pos.qty - sellQty;
  const positions = { ...acc.positions };
  let orders = acc.orders;
  if (remaining <= EPS) {
    delete positions[meta.key];
    // Closing a position cancels its pending sell orders (brackets).
    orders = orders.filter((o) => !(o.key === meta.key && o.side === "sell"));
  } else {
    positions[meta.key] = { ...pos, qty: remaining, costUsd: pos.costUsd - costPart };
  }
  const trade: Trade = {
    ...meta,
    id: uid(),
    side,
    qty: sellQty,
    price,
    fx,
    valueUsd: value,
    commissionUsd: comm,
    realizedUsd,
    orderType,
    label,
    time: now,
  };
  return {
    account: { ...acc, cash: acc.cash + value - comm, positions, orders, trades: [trade, ...acc.trades] },
    trade,
  };
}

/** Does a pending order trigger at this price? */
export function triggers(o: Order, price: number) {
  if (o.type === "limit") return o.side === "buy" ? price <= o.price : price >= o.price;
  return o.side === "buy" ? price >= o.price : price <= o.price;
}

export interface FillEvent {
  order: Order;
  trade?: Trade;
  error?: string;
}

/** Check pending orders for one asset against a new price; fill what triggers. */
export function processOrders(
  acc: Account,
  key: string,
  price: number,
  fx: number,
  commissionPct: number,
  now = Date.now(),
): { account: Account; events: FillEvent[] } {
  const events: FillEvent[] = [];
  let account = acc;
  const due = acc.orders.filter((o) => o.key === key && triggers(o, price));
  for (const o of due) {
    if (!account.orders.some((x) => x.id === o.id)) continue; // cancelled by an OCO sibling
    account = { ...account, orders: account.orders.filter((x) => x.id !== o.id) };
    let qty = o.qty;
    if (o.side === "sell") qty = Math.min(qty, account.positions[key]?.qty ?? 0);
    if (qty <= EPS) {
      events.push({ order: o, error: "Sin posición para vender" });
      continue;
    }
    const res = execute(account, o, o.side, qty, price, fx, commissionPct, o.type, o.label, now);
    if (res.error) {
      events.push({ order: o, error: res.error });
      continue;
    }
    account = res.account;
    if (o.group) account = { ...account, orders: account.orders.filter((x) => x.group !== o.group) };
    events.push({ order: o, trade: res.trade });
  }
  return { account, events };
}

/** Market value and P&L of a position in USD. */
export function positionValue(p: Position, price: number, fx: number) {
  const value = p.qty * price * fx;
  const pnl = value - p.costUsd;
  return { value, pnl, pnlPct: p.costUsd > 0 ? (pnl / p.costUsd) * 100 : 0 };
}
