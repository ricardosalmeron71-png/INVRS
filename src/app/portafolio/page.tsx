"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePortfolio } from "@/store/portfolio";
import { usePortfolioValue } from "@/hooks/usePortfolioValue";
import { useLiveQuote } from "@/store/prices";
import { drawdownSeries, perfMetrics, toDaily, type Point } from "@/lib/analytics";
import { loadDaily } from "@/lib/data";
import { assetClass } from "@/lib/markets";
import { fmtDate, fmtMoney, fmtNum, fmtPct, fmtPrice, fmtQty, fmtSigned, tone } from "@/lib/format";
import { assetHref } from "@/lib/types";
import { Donut, TimeChart } from "@/components/Charts";
import { AssetBadge, Card, Disclaimer, Empty, FlashNumber, PageHeader, Segmented, Stat, cx } from "@/components/ui";

type Span = "1D" | "1S" | "1M" | "TODO";
const SPAN_MS: Record<Span, number> = { "1D": 86400_000, "1S": 7 * 86400_000, "1M": 31 * 86400_000, TODO: Infinity };

export default function PortfolioPage() {
  const pv = usePortfolioValue();
  const settings = usePortfolio((s) => s.settings);
  const equityPts = usePortfolio((s) => s.equity);
  const trades = usePortfolio((s) => s.trades);
  const createdAt = usePortfolio((s) => s.createdAt);
  const usdMxn = useLiveQuote("yahoo:MXN=X");
  const [span, setSpan] = useState<Span>("TODO");
  const [view, setView] = useState<"valor" | "comparar" | "caida">("valor");
  const [bench, setBench] = useState<{ spy: Point[]; btc: Point[] } | null>(null);

  const initial = settings.initialCash;
  const totalPnl = pv.equity - initial;
  const realized = trades.reduce((a, t) => a + (t.realizedUsd ?? 0), 0);
  const commissions = trades.reduce((a, t) => a + t.commissionUsd, 0);

  // Equity series = stored snapshots + current live value.
  const series = useMemo(() => {
    const pts = [...equityPts];
    if (pv.ready) pts.push({ t: Date.now(), v: pv.equity });
    const from = Date.now() - SPAN_MS[span];
    return pts.filter((p) => p.t >= from);
  }, [equityPts, pv.equity, pv.ready, span]);

  useEffect(() => {
    if (view !== "comparar" || bench) return;
    const from = createdAt - 86400_000;
    Promise.all([
      loadDaily({ source: "yahoo", symbol: "SPY" }, from).catch(() => ({ candles: [] })),
      loadDaily({ source: "crypto", symbol: "BTCUSDT" }, from).catch(() => ({ candles: [] })),
    ]).then(([s, b]) => setBench({ spy: s.candles.map((c) => ({ t: c.time * 1000, v: c.close })), btc: b.candles.map((c) => ({ t: c.time * 1000, v: c.close })) }));
  }, [view, bench, createdAt]);

  const pctSeries = (pts: Point[], base?: number) => {
    const b = base ?? pts[0]?.v;
    return b ? pts.map((p) => ({ t: p.t, v: (p.v / b - 1) * 100 })) : [];
  };

  const daily = useMemo(() => toDaily([...equityPts, ...(pv.ready ? [{ t: Date.now(), v: pv.equity }] : [])]), [equityPts, pv.equity, pv.ready]);
  const metrics = useMemo(() => perfMetrics(daily, 365, settings.riskFree), [daily, settings.riskFree]);

  const closed = trades.filter((t) => t.realizedUsd != null);
  const wins = closed.filter((t) => (t.realizedUsd ?? 0) > 0);
  const losses = closed.filter((t) => (t.realizedUsd ?? 0) <= 0);
  const grossWin = wins.reduce((a, t) => a + t.realizedUsd!, 0);
  const grossLoss = -losses.reduce((a, t) => a + t.realizedUsd!, 0);

  const byAsset = [
    ...pv.rows.map((r) => ({ name: r.position.symbol.replace(/USDT$/, ""), value: r.value })),
    ...(pv.cash > 0.01 ? [{ name: "Efectivo", value: pv.cash }] : []),
  ];
  const classMap = new Map<string, number>();
  pv.rows.forEach((r) => {
    const c = assetClass(r.position.source, r.position.symbol);
    classMap.set(c, (classMap.get(c) ?? 0) + r.value);
  });
  if (pv.cash > 0.01) classMap.set("Efectivo", pv.cash);
  const byClass = [...classMap.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const top = pv.rows[0];
  const hhi = pv.rows.reduce((a, r) => a + (r.value / (pv.invested || 1)) ** 2, 0);
  const effective = hhi > 0 ? 1 / hhi : 0;

  return (
    <div>
      <PageHeader
        title="Portafolio demo"
        subtitle={`Cuenta iniciada el ${fmtDate(createdAt)} con ${fmtMoney(initial)} ficticios.`}
        actions={
          <Link href="/mercados" className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-blue-500">
            + Invertir en algo
          </Link>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Valor total"
          value={<FlashNumber value={pv.equity}>{fmtMoney(pv.equity)}</FlashNumber>}
          sub={usdMxn?.price ? `≈ ${fmtMoney(pv.equity * usdMxn.price, "MXN")} MXN` : undefined}
        />
        <Stat label="Ganancia total" value={fmtSigned(totalPnl)} valueClass={tone(totalPnl)} sub={fmtPct((totalPnl / initial) * 100)} />
        <Stat label="Hoy" value={fmtSigned(pv.dayPnl)} valueClass={tone(pv.dayPnl)} sub={pv.invested ? fmtPct((pv.dayPnl / (pv.equity - pv.dayPnl)) * 100) : "—"} hint="Cambio de tus posiciones vs. el cierre anterior" />
        <Stat label="Efectivo" value={fmtMoney(pv.cash)} sub={`${fmtPct((pv.cash / (pv.equity || 1)) * 100, 1, false)} de la cuenta`} />
        <Stat label="Invertido (valor actual)" value={fmtMoney(pv.invested)} sub={`Costo ${fmtMoney(pv.cost)}`} />
        <Stat label="P/L no realizado" value={fmtSigned(pv.unrealized)} valueClass={tone(pv.unrealized)} sub={pv.cost ? fmtPct((pv.unrealized / pv.cost) * 100) : "—"} />
        <Stat label="P/L realizado" value={fmtSigned(realized)} valueClass={tone(realized)} sub={`${closed.length} ventas`} />
        <Stat label="Comisiones pagadas" value={fmtMoney(commissions)} sub={`${trades.length} operaciones`} />
      </div>

      <Card
        className="mb-4"
        title="Rendimiento"
        action={
          <div className="flex flex-wrap gap-2">
            <Segmented size="xs" value={view} onChange={setView} options={[{ value: "valor", label: "Valor" }, { value: "comparar", label: "vs. S&P 500 y BTC" }, { value: "caida", label: "Caídas" }]} />
            {view !== "comparar" && <Segmented size="xs" value={span} onChange={setSpan} options={["1D", "1S", "1M", "TODO"] as Span[]} />}
          </div>
        }
      >
        {series.length < 2 && view !== "comparar" ? (
          <Empty title="Aún no hay historial suficiente">La app guarda el valor de tu cuenta cada minuto mientras está abierta.</Empty>
        ) : view === "valor" ? (
          <TimeChart area series={[{ name: "Valor", color: totalPnl >= 0 ? "#10b981" : "#f43f5e", data: series }]} format={(v) => fmtMoney(v, "USD", 0)} />
        ) : view === "caida" ? (
          <TimeChart area series={[{ name: "Caída desde máximo", color: "#f43f5e", data: drawdownSeries(series) }]} format={(v) => `${v.toFixed(1)}%`} />
        ) : !bench ? (
          <div className="py-16 text-center text-sm text-muted">Cargando comparativos…</div>
        ) : (
          <TimeChart
            zeroLine
            series={[
              { name: "Tu portafolio", color: "#3b82f6", data: pctSeries(equityPts.concat(pv.ready ? [{ t: Date.now(), v: pv.equity }] : []), initial) },
              { name: "S&P 500 (SPY)", color: "#a855f7", data: pctSeries(bench.spy), dashed: true },
              { name: "Bitcoin", color: "#f59e0b", data: pctSeries(bench.btc), dashed: true },
            ]}
            format={(v) => `${v.toFixed(1)}%`}
          />
        )}
      </Card>

      <Card className="mb-4" pad={false} title={`Posiciones (${pv.rows.length})`}>
        {!pv.rows.length ? (
          <Empty title="No tienes posiciones abiertas">
            Ve a <Link href="/mercados" className="text-accent">Mercados</Link>, elige un activo y simula una compra.
          </Empty>
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">Activo</th>
                  <th className="px-3 py-2 text-right font-medium">Unidades</th>
                  <th className="px-3 py-2 text-right font-medium">Precio prom.</th>
                  <th className="px-3 py-2 text-right font-medium">Precio actual</th>
                  <th className="px-3 py-2 text-right font-medium">Valor (USD)</th>
                  <th className="px-3 py-2 text-right font-medium">P/L</th>
                  <th className="px-3 py-2 text-right font-medium">Hoy</th>
                  <th className="px-3 py-2 text-right font-medium">Peso</th>
                </tr>
              </thead>
              <tbody>
                {pv.rows.map((r) => (
                  <tr key={r.position.key} className="border-b border-line/50 hover:bg-panel-2">
                    <td className="px-4 py-2.5">
                      <Link href={assetHref(r.position)} className="flex items-center gap-3">
                        <AssetBadge symbol={r.position.symbol} />
                        <span className="min-w-0">
                          <span className="block max-w-[200px] truncate font-medium">{r.position.name}</span>
                          <span className="block text-xs text-muted">{r.position.symbol}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="num px-3 text-right">{fmtQty(r.position.qty)}</td>
                    <td className="num px-3 text-right text-muted">{fmtPrice(r.position.avgPrice, r.position.currency)}</td>
                    <td className="px-3 text-right">
                      <FlashNumber value={r.price}>{fmtPrice(r.price, r.position.currency)}</FlashNumber>
                    </td>
                    <td className="num px-3 text-right">{fmtMoney(r.value)}</td>
                    <td className={cx("num px-3 text-right", tone(r.pnl))}>
                      {fmtSigned(r.pnl)}
                      <div className="text-xs">{fmtPct(r.pnlPct)}</div>
                    </td>
                    <td className={cx("num px-3 text-right", tone(r.dayPnl))}>{fmtSigned(r.dayPnl)}</td>
                    <td className="px-3 text-right">
                      <div className="num">{r.weight.toFixed(1)}%</div>
                      <div className="ml-auto mt-1 h-1 w-14 rounded bg-zinc-800">
                        <div className="h-1 rounded bg-accent" style={{ width: `${Math.min(100, r.weight)}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card title="Distribución por activo">{byAsset.length ? <Donut data={byAsset} format={(v) => fmtMoney(v)} /> : <Empty title="Sin datos" />}</Card>
        <Card title="Distribución por mercado">{byClass.length ? <Donut data={byClass} format={(v) => fmtMoney(v)} /> : <Empty title="Sin datos" />}</Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Métricas de riesgo">
          <MetricList
            items={[
              ["Rendimiento anualizado (CAGR)", metrics.cagr != null ? fmtPct(metrics.cagr) : "Necesita 3+ meses", tone(metrics.cagr)],
              ["Volatilidad anual", metrics.volatility != null ? fmtPct(metrics.volatility, 1, false) : "Necesita 5+ días"],
              ["Ratio de Sharpe", metrics.sharpe != null ? fmtNum(metrics.sharpe) : "—", undefined, `Rendimiento por unidad de riesgo (tasa libre ${settings.riskFree}%). >1 es bueno.`],
              ["Ratio de Sortino", metrics.sortino != null ? fmtNum(metrics.sortino) : "—", undefined, "Como Sharpe pero solo penaliza la volatilidad a la baja."],
              ["Máxima caída", fmtPct(metrics.maxDrawdown, 1), "text-rose-400"],
              ["Mejor día", metrics.bestDay != null ? fmtPct(metrics.bestDay) : "—", "text-emerald-400"],
              ["Peor día", metrics.worstDay != null ? fmtPct(metrics.worstDay) : "—", "text-rose-400"],
              ["Días positivos", metrics.positiveDays != null ? fmtPct(metrics.positiveDays, 0, false) : "—"],
            ]}
          />
        </Card>
        <Card title="Estadísticas de operaciones">
          <MetricList
            items={[
              ["Operaciones totales", String(trades.length)],
              ["Ventas cerradas", String(closed.length)],
              ["Tasa de acierto", closed.length ? fmtPct((wins.length / closed.length) * 100, 0, false) : "—", undefined, "% de ventas con ganancia"],
              ["Ganancia promedio", wins.length ? fmtMoney(grossWin / wins.length) : "—", "text-emerald-400"],
              ["Pérdida promedio", losses.length ? fmtMoney(-grossLoss / losses.length) : "—", "text-rose-400"],
              ["Factor de beneficio", grossLoss > 0 ? fmtNum(grossWin / grossLoss) : grossWin > 0 ? "∞" : "—", undefined, "Ganancias brutas / pérdidas brutas. >1.5 es sólido."],
              ["Mejor venta", closed.length ? fmtMoney(Math.max(...closed.map((t) => t.realizedUsd!))) : "—"],
              ["Peor venta", closed.length ? fmtMoney(Math.min(...closed.map((t) => t.realizedUsd!))) : "—"],
            ]}
          />
        </Card>
        <Card title="Diversificación">
          <MetricList
            items={[
              ["Posiciones abiertas", String(pv.rows.length)],
              ["Posición más grande", top ? `${top.position.symbol.replace(/USDT$/, "")} · ${top.weight.toFixed(1)}%` : "—"],
              ["Diversificación efectiva", effective ? `${effective.toFixed(1)} activos` : "—", undefined, "Inverso del índice Herfindahl: cuántos activos 'iguales' equivale tu cartera"],
              ["Mercados distintos", String(byClass.filter((c) => c.name !== "Efectivo").length)],
              ["% en cripto", fmtPct(((classMap.get("Cripto") ?? 0) / (pv.equity || 1)) * 100, 1, false)],
            ]}
          />
          {top && top.weight > 30 && (
            <p className="mt-3 rounded-lg bg-amber-950/40 px-3 py-2 text-xs text-amber-300">
              Tienes más del 30% en un solo activo. Una caída fuerte en {top.position.symbol} afectaría mucho tu cartera.
            </p>
          )}
        </Card>
      </div>
      <Disclaimer />
    </div>
  );
}

function MetricList({ items }: { items: [string, string, string?, string?][] }) {
  return (
    <dl className="space-y-2 text-sm">
      {items.map(([k, v, cls, hint]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-line/40 pb-2" title={hint}>
          <dt className="text-muted">{k}</dt>
          <dd className={cx("num text-right", cls)}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
