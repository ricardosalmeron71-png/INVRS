import { describe, expect, it } from "vitest";
import { execute, processOrders, type Account, type AssetMeta } from "@/lib/trading";

const meta: AssetMeta = { key: "yahoo:AAPL", source: "yahoo", symbol: "AAPL", name: "Apple", currency: "USD" };
const mx: AssetMeta = { key: "yahoo:WALMEX.MX", source: "yahoo", symbol: "WALMEX.MX", name: "Walmex", currency: "MXN" };
const empty = (cash = 10_000): Account => ({ cash, positions: {}, orders: [], trades: [] });

describe("execute", () => {
  it("buys with commission and tracks cost", () => {
    const r = execute(empty(), meta, "buy", 10, 100, 1, 0.1);
    expect(r.error).toBeUndefined();
    expect(r.account.cash).toBeCloseTo(10_000 - 1001);
    expect(r.account.positions[meta.key].qty).toBe(10);
    expect(r.account.positions[meta.key].costUsd).toBeCloseTo(1001);
  });
  it("rejects buys beyond cash", () => {
    expect(execute(empty(100), meta, "buy", 10, 100, 1, 0).error).toBe("Saldo insuficiente");
  });
  it("averages price on second buy and realizes P&L on sell", () => {
    let a = execute(empty(), meta, "buy", 10, 100, 1, 0).account;
    a = execute(a, meta, "buy", 10, 200, 1, 0).account;
    expect(a.positions[meta.key].avgPrice).toBe(150);
    const r = execute(a, meta, "sell", 10, 300, 1, 0);
    expect(r.trade!.realizedUsd).toBeCloseTo(1500);
    expect(r.account.positions[meta.key].qty).toBe(10);
    expect(r.account.positions[meta.key].costUsd).toBeCloseTo(1500);
  });
  it("converts foreign currency through fx", () => {
    const r = execute(empty(), mx, "buy", 100, 50, 0.05, 0); // 5000 MXN = 250 USD
    expect(r.account.cash).toBeCloseTo(9750);
  });
  it("closing a position removes it and cancels its sell orders", () => {
    let a = execute(empty(), meta, "buy", 1, 100, 1, 0).account;
    a = { ...a, orders: [{ ...meta, id: "x", side: "sell", type: "stop", qty: 1, price: 90, createdAt: 0 }] };
    a = execute(a, meta, "sell", 1, 110, 1, 0).account;
    expect(a.positions[meta.key]).toBeUndefined();
    expect(a.orders).toHaveLength(0);
    expect(a.cash).toBeCloseTo(10_010);
  });
});

describe("pending orders", () => {
  it("fills a buy limit when price drops to it", () => {
    const a: Account = { ...empty(), orders: [{ ...meta, id: "1", side: "buy", type: "limit", qty: 1, price: 95, createdAt: 0 }] };
    expect(processOrders(a, meta.key, 96, 1, 0).events).toHaveLength(0);
    const r = processOrders(a, meta.key, 94, 1, 0);
    expect(r.events[0].trade?.price).toBe(94);
    expect(r.account.orders).toHaveLength(0);
  });
  it("OCO bracket: stop-loss fill cancels take-profit", () => {
    let a = execute(empty(), meta, "buy", 2, 100, 1, 0).account;
    a = {
      ...a,
      orders: [
        { ...meta, id: "tp", side: "sell", type: "limit", qty: 2, price: 120, createdAt: 0, group: "g" },
        { ...meta, id: "sl", side: "sell", type: "stop", qty: 2, price: 90, createdAt: 0, group: "g" },
      ],
    };
    const r = processOrders(a, meta.key, 89, 1, 0);
    expect(r.events).toHaveLength(1);
    expect(r.events[0].order.id).toBe("sl");
    expect(r.account.orders).toHaveLength(0);
    expect(r.account.positions[meta.key]).toBeUndefined();
  });
});
