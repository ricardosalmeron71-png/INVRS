"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { usePortfolio } from "@/store/portfolio";
import { useLiveQuotes } from "@/store/prices";
import { fmtDate, fmtMoney, fmtPct, fmtPrice, fmtQty, fmtSigned, tone } from "@/lib/format";
import { assetHref } from "@/lib/types";
import { Button, Card, Disclaimer, Empty, PageHeader, Segmented, cx } from "@/components/ui";

const TYPE: Record<string, string> = { market: "Mercado", limit: "Límite", stop: "Stop" };

export default function OrdersPage() {
  const orders = usePortfolio((s) => s.orders);
  const trades = usePortfolio((s) => s.trades);
  const cancel = usePortfolio((s) => s.cancelOrder);
  const [filter, setFilter] = useState<"todas" | "compras" | "ventas">("todas");
  const quotes = useLiveQuotes(useMemo(() => [...new Set(orders.map((o) => o.key))].sort(), [orders]));

  const list = trades.filter((t) => filter === "todas" || (filter === "compras" ? t.side === "buy" : t.side === "sell"));

  const exportCsv = () => {
    const head = "fecha,activo,simbolo,lado,tipo,unidades,precio,moneda,tipo_cambio,valor_usd,comision_usd,resultado_usd";
    const rows = trades.map((t) =>
      [new Date(t.time).toISOString(), `"${t.name}"`, t.symbol, t.side, t.orderType, t.qty, t.price, t.currency, t.fx, t.valueUsd.toFixed(2), t.commissionUsd.toFixed(2), t.realizedUsd?.toFixed(2) ?? ""].join(","),
    );
    const blob = new Blob([[head, ...rows].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `invrs-operaciones-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <div>
      <PageHeader title="Órdenes e historial" subtitle="Órdenes pendientes (límite, stop, take profit / stop loss) y todas tus operaciones demo." />

      <Card className="mb-4" pad={false} title={`Órdenes pendientes (${orders.length})`}>
        {!orders.length ? (
          <Empty title="No hay órdenes pendientes">Crea órdenes límite o stop desde la pantalla de cualquier activo.</Empty>
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">Activo</th>
                  <th className="px-3 py-2 font-medium">Orden</th>
                  <th className="px-3 py-2 text-right font-medium">Unidades</th>
                  <th className="px-3 py-2 text-right font-medium">Precio orden</th>
                  <th className="px-3 py-2 text-right font-medium">Precio actual</th>
                  <th className="px-3 py-2 text-right font-medium">Distancia</th>
                  <th className="px-3 py-2 font-medium">Creada</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const p = quotes[o.key]?.price;
                  return (
                    <tr key={o.id} className="border-b border-line/50">
                      <td className="px-4 py-2.5">
                        <Link href={assetHref(o)} className="font-medium hover:text-accent">{o.symbol}</Link>
                      </td>
                      <td className={cx("px-3", o.side === "buy" ? "text-emerald-400" : "text-rose-400")}>
                        {o.side === "buy" ? "Compra" : "Venta"} {TYPE[o.type].toLowerCase()}
                        {o.label && <span className="ml-1 text-xs text-muted">({o.label})</span>}
                      </td>
                      <td className="num px-3 text-right">{fmtQty(o.qty)}</td>
                      <td className="num px-3 text-right">{fmtPrice(o.price, o.currency)}</td>
                      <td className="num px-3 text-right">{fmtPrice(p, o.currency)}</td>
                      <td className="num px-3 text-right text-muted">{p ? fmtPct((o.price / p - 1) * 100) : "—"}</td>
                      <td className="px-3 text-xs text-muted">{fmtDate(o.createdAt, true)}</td>
                      <td className="px-3">
                        <button onClick={() => cancel(o.id)} className="text-muted hover:text-rose-400" aria-label="Cancelar">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        pad={false}
        title={`Historial de operaciones (${trades.length})`}
        action={
          <div className="flex gap-2">
            <Segmented size="xs" value={filter} onChange={setFilter} options={[{ value: "todas", label: "Todas" }, { value: "compras", label: "Compras" }, { value: "ventas", label: "Ventas" }]} />
            <Button variant="ghost" className="px-2 py-1 text-xs" onClick={exportCsv} disabled={!trades.length}>
              <Download className="inline h-3.5 w-3.5" /> CSV
            </Button>
          </div>
        }
      >
        {!list.length ? (
          <Empty title="Aún no hay operaciones" />
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">Fecha</th>
                  <th className="px-3 py-2 font-medium">Activo</th>
                  <th className="px-3 py-2 font-medium">Operación</th>
                  <th className="px-3 py-2 text-right font-medium">Unidades</th>
                  <th className="px-3 py-2 text-right font-medium">Precio</th>
                  <th className="px-3 py-2 text-right font-medium">Valor USD</th>
                  <th className="px-3 py-2 text-right font-medium">Comisión</th>
                  <th className="px-3 py-2 text-right font-medium">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} className="border-b border-line/50">
                    <td className="px-4 py-2.5 text-xs text-muted">{fmtDate(t.time, true)}</td>
                    <td className="px-3">
                      <Link href={assetHref(t)} className="font-medium hover:text-accent">{t.symbol}</Link>
                    </td>
                    <td className={cx("px-3", t.side === "buy" ? "text-emerald-400" : "text-rose-400")}>
                      {t.side === "buy" ? "Compra" : "Venta"} <span className="text-xs text-muted">{t.label ?? TYPE[t.orderType]}</span>
                    </td>
                    <td className="num px-3 text-right">{fmtQty(t.qty)}</td>
                    <td className="num px-3 text-right">{fmtPrice(t.price, t.currency)}</td>
                    <td className="num px-3 text-right">{fmtMoney(t.valueUsd)}</td>
                    <td className="num px-3 text-right text-muted">{fmtMoney(t.commissionUsd)}</td>
                    <td className={cx("num px-3 text-right", tone(t.realizedUsd))}>{t.realizedUsd != null ? fmtSigned(t.realizedUsd) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Disclaimer />
    </div>
  );
}
