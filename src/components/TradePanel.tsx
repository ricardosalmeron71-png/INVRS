"use client";
import { useEffect, useState } from "react";
import type { Quote } from "@/lib/types";
import type { AssetMeta, OrderType, Side } from "@/lib/trading";
import { usePortfolio } from "@/store/portfolio";
import { fmtMoney, fmtPrice, fmtQty, priceDecimals } from "@/lib/format";
import { Button, Input, Segmented, Select, cx } from "./ui";

export function TradePanel({ meta, quote, fx }: { meta: AssetMeta; quote?: Quote; fx: number | null }) {
  const cash = usePortfolio((s) => s.cash);
  const commission = usePortfolio((s) => s.settings.commissionPct);
  const position = usePortfolio((s) => s.positions[meta.key]);
  const placeOrder = usePortfolio((s) => s.placeOrder);

  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<OrderType>("market");
  const [mode, setMode] = useState<"usd" | "qty">("usd");
  const [amount, setAmount] = useState("");
  const [price, setPrice] = useState("");
  const [tp, setTp] = useState("");
  const [sl, setSl] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const last = quote?.price ?? 0;
  const dec = priceDecimals(last || 1);
  useEffect(() => {
    if (type !== "market" && !price && last) setPrice(last.toFixed(dec));
  }, [type, last, price, dec]);
  useEffect(() => setMsg(null), [side, type]);

  const execPrice = type === "market" ? last : +price || 0;
  const rate = fx ?? 0;
  const amt = +amount || 0;
  const qty = mode === "qty" ? amt : execPrice && rate ? amt / (execPrice * rate) : 0;
  const value = qty * execPrice * rate;
  const fee = value * (commission / 100);
  const maxBuyUsd = cash / (1 + commission / 100);
  const ready = !!last && rate > 0;
  const curNote = meta.currency !== "USD" && meta.currency !== "USDT" ? meta.currency : null;

  const setPct = (pct: number) => {
    if (side === "buy") {
      const usd = maxBuyUsd * pct;
      if (mode === "usd") setAmount(usd.toFixed(2));
      else setAmount(execPrice && rate ? String(+(usd / (execPrice * rate)).toPrecision(8)) : "");
    } else if (position) {
      const q = position.qty * pct;
      if (mode === "qty") setAmount(String(+q.toPrecision(10)));
      else setAmount((q * execPrice * rate).toFixed(2));
    }
  };

  const submit = () => {
    if (!ready) return;
    // Selling 100% in USD mode: use exact qty to avoid rounding leftovers.
    let q = qty;
    if (side === "sell" && position && Math.abs(q - position.qty) / position.qty < 1e-6) q = position.qty;
    const res = placeOrder(
      {
        meta,
        side,
        type,
        qty: q,
        price: type === "market" ? undefined : +price,
        takeProfit: side === "buy" && +tp > 0 ? +tp : undefined,
        stopLoss: side === "buy" && +sl > 0 ? +sl : undefined,
      },
      last,
      rate,
    );
    setMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setAmount("");
      setTp("");
      setSl("");
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-panel-2 p-1">
        {(["buy", "sell"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setSide(s)}
            className={cx(
              "rounded-md py-2 text-sm font-semibold",
              side === s ? (s === "buy" ? "bg-emerald-600 text-white" : "bg-rose-600 text-white") : "text-muted",
            )}
          >
            {s === "buy" ? "Comprar" : "Vender"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Select label="Tipo de orden" value={type} onChange={(e) => setType(e.target.value as OrderType)}>
          <option value="market">A mercado</option>
          <option value="limit">Límite</option>
          <option value="stop">Stop</option>
        </Select>
        <div>
          <span className="mb-1 block text-xs text-muted">Monto en</span>
          <Segmented size="xs" value={mode} onChange={(v) => { setMode(v); setAmount(""); }} options={[{ value: "usd", label: "USD" }, { value: "qty", label: "Unidades" }]} />
        </div>
      </div>

      {type !== "market" && (
        <Input
          label={type === "limit" ? (side === "buy" ? "Comprar si baja a" : "Vender si sube a") : side === "buy" ? "Comprar si sube a" : "Vender si baja a (stop loss)"}
          type="number"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          suffix={meta.currency}
        />
      )}

      <Input
        label={mode === "usd" ? "Monto (USD)" : "Cantidad (unidades)"}
        type="number"
        inputMode="decimal"
        min="0"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="0"
        suffix={mode === "usd" ? "USD" : meta.symbol.replace(/USDT$/, "")}
      />
      <div className="grid grid-cols-4 gap-1">
        {[0.25, 0.5, 0.75, 1].map((p) => (
          <button key={p} onClick={() => setPct(p)} className="rounded-md border border-line py-1 text-xs text-muted hover:text-white">
            {p * 100}%
          </button>
        ))}
      </div>

      {side === "buy" && (
        <details className="rounded-lg border border-line px-3 py-2 text-sm">
          <summary className="cursor-pointer text-xs text-muted">Take profit / Stop loss (opcional)</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Input label="Take profit" type="number" value={tp} onChange={(e) => setTp(e.target.value)} placeholder={last ? (last * 1.1).toFixed(dec) : ""} />
            <Input label="Stop loss" type="number" value={sl} onChange={(e) => setSl(e.target.value)} placeholder={last ? (last * 0.95).toFixed(dec) : ""} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {[5, 10, 20].map((p) => (
              <button key={p} onClick={() => setTp((execPrice * (1 + p / 100)).toFixed(dec))} className="rounded border border-emerald-900 px-1.5 py-0.5 text-[11px] text-emerald-400">
                TP +{p}%
              </button>
            ))}
            {[3, 5, 10].map((p) => (
              <button key={p} onClick={() => setSl((execPrice * (1 - p / 100)).toFixed(dec))} className="rounded border border-rose-900 px-1.5 py-0.5 text-[11px] text-rose-400">
                SL −{p}%
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-zinc-600">Solo aplica a compras a mercado. Si se ejecuta uno, el otro se cancela.</p>
        </details>
      )}

      <dl className="num space-y-1 rounded-lg bg-panel-2 px-3 py-2 text-xs">
        <Row k="Precio" v={`${fmtPrice(execPrice, meta.currency)}${curNote && rate ? ` (≈ ${fmtMoney(execPrice * rate)})` : ""}`} />
        <Row k="Unidades" v={qty ? fmtQty(qty) : "—"} />
        <Row k="Valor" v={fmtMoney(value)} />
        <Row k={`Comisión (${commission}%)`} v={fmtMoney(fee)} />
        <Row k={side === "buy" ? "Total a pagar" : "Recibirás"} v={fmtMoney(side === "buy" ? value + fee : value - fee)} strong />
        <div className="border-t border-line pt-1" />
        <Row k="Efectivo disponible" v={fmtMoney(cash)} />
        {position && <Row k="Tienes" v={`${fmtQty(position.qty)} unidades`} />}
      </dl>

      <Button variant={side === "buy" ? "buy" : "sell"} className="w-full py-2.5" disabled={!ready || !(qty > 0)} onClick={submit}>
        {!ready ? "Esperando precio…" : `${side === "buy" ? "Comprar" : "Vender"} ${meta.symbol.replace(/USDT$/, "")}${type !== "market" ? ` (orden ${type === "limit" ? "límite" : "stop"})` : ""}`}
      </Button>
      {msg && <div className={cx("rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-emerald-950/50 text-emerald-300" : "bg-rose-950/50 text-rose-300")}>{msg.text}</div>}
      <p className="text-[11px] leading-relaxed text-zinc-600">
        Dinero ficticio. Las órdenes a mercado se ejecutan al último precio real. Las órdenes límite/stop se vigilan mientras la app esté abierta.
        {quote?.marketState && quote.marketState !== "REGULAR" && quote.source !== "crypto" && " El mercado está cerrado: se usará el último precio disponible."}
      </p>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted">{k}</dt>
      <dd className={strong ? "font-semibold text-zinc-100" : "text-zinc-300"}>{v}</dd>
    </div>
  );
}
