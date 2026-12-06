"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { loadDaily } from "@/lib/data";
import { runBacktest, STRATEGY_INFO, type BacktestResult, type Strategy } from "@/lib/backtest";
import { perfMetrics, type Point } from "@/lib/analytics";
import { fmtDate, fmtMoney, fmtNum, fmtPct, fmtPrice, fmtQty, tone } from "@/lib/format";
import type { Candle } from "@/lib/types";
import { usePortfolio } from "@/store/portfolio";
import { AssetPicker, QUICK_ASSETS, type PickedAsset } from "@/components/AssetPicker";
import { PALETTE, TimeChart } from "@/components/Charts";
import { Button, Card, Disclaimer, ErrorNote, Input, PageHeader, Segmented, Select, Spinner, Stat, cx } from "@/components/ui";

const PERIODS = [
  { value: "1", label: "1 año" },
  { value: "3", label: "3 años" },
  { value: "5", label: "5 años" },
  { value: "10", label: "10 años" },
  { value: "custom", label: "Fecha…" },
];

export default function BacktestPage() {
  const [tab, setTab] = useState<"sim" | "comparar">("sim");
  return (
    <div>
      <PageHeader
        title="Backtest · ¿Qué pasaría si…?"
        subtitle="Prueba con datos históricos reales cuánto habrías ganado o perdido, compara estrategias y activos."
        actions={<Segmented value={tab} onChange={setTab} options={[{ value: "sim", label: "Simular inversión" }, { value: "comparar", label: "Comparar activos" }]} />}
      />
      {tab === "sim" ? <Simulator /> : <Comparator />}
      <Disclaimer />
    </div>
  );
}

function startFrom(period: string, custom: string) {
  if (period === "custom") return custom ? new Date(custom + "T00:00:00Z").getTime() : Date.now() - 365 * 86400_000;
  return Date.now() - +period * 365.25 * 86400_000;
}

function Simulator() {
  const commission = usePortfolio((s) => s.settings.commissionPct);
  const [asset, setAsset] = useState<PickedAsset>(QUICK_ASSETS[0]);
  const [period, setPeriod] = useState("3");
  const [custom, setCustom] = useState("");
  const [amount, setAmount] = useState("1000");
  const [kind, setKind] = useState<Strategy["kind"]>("buyhold");
  const [monthly, setMonthly] = useState("100");
  const [fast, setFast] = useState("50");
  const [slow, setSlow] = useState("200");
  const [rsiLo, setRsiLo] = useState("30");
  const [rsiHi, setRsiHi] = useState("70");
  const [data, setData] = useState<{ candles: Candle[]; currency: string; name: string } | null>(null);
  const [bench, setBench] = useState<Candle[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const from = useMemo(() => startFrom(period, custom), [period, custom]);
  const run = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      // Extra 300 days of lookback so moving averages are ready on day one.
      const lookback = from - 300 * 86400_000;
      const [d, b] = await Promise.all([
        loadDaily(asset, lookback),
        asset.symbol === "SPY" ? Promise.resolve(null) : loadDaily({ source: "yahoo", symbol: "SPY" }, from).catch(() => null),
      ]);
      if (!d.candles.length) throw new Error("No hay historial para este activo");
      setData(d);
      setBench(b?.candles ?? null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [asset, from]);

  useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.symbol, period, custom]);

  const strategy: Strategy =
    kind === "dca" ? { kind, monthly: +monthly || 0 } : kind === "sma" ? { kind, fast: +fast || 50, slow: +slow || 200 } : kind === "rsi" ? { kind, period: 14, low: +rsiLo || 30, high: +rsiHi || 70 } : { kind };

  const ppy = asset.source === "crypto" ? 365 : 252;
  const results = useMemo(() => {
    if (!data) return null;
    const all = data.candles;
    const startIdx = Math.max(0, all.findIndex((c) => c.time * 1000 >= from));
    const inRange = all.slice(startIdx);
    if (inRange.length < 2) return null;
    // Indicator strategies get the lookback for warm-up; trading starts at `from`.
    const needsWarmup = kind === "sma" || kind === "rsi";
    const base = needsWarmup ? all.slice(Math.max(0, startIdx - 300)) : inRange;
    const raw = runBacktest(base, strategy, +amount || 0, commission, ppy);
    const res: BacktestResult = needsWarmup ? trimWarmup(raw, from, +amount || 0, ppy) : raw;
    const hold = runBacktest(inRange, { kind: "buyhold" }, +amount || 0, commission, ppy);
    return { res, hold, inRange };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, from, kind, monthly, fast, slow, rsiLo, rsiHi, amount, commission, ppy]);

  const cur = data?.currency ?? "USD";
  const r = results?.res;

  const chartSeries = useMemo(() => {
    if (!results) return [];
    const s = [
      { name: STRATEGY_INFO[kind].name, color: "#3b82f6", data: results.res.equity },
      { name: "Aportado", color: "#64748b", data: results.res.invested, dashed: true },
    ];
    if (kind !== "buyhold") s.push({ name: "Comprar y mantener", color: "#f59e0b", data: results.hold.equity, dashed: true });
    if (bench?.length && kind !== "dca") {
      const b0 = bench[0].close;
      s.push({ name: "S&P 500 (SPY)", color: "#a855f7", data: bench.map((c) => ({ t: c.time * 1000, v: ((+amount || 0) * c.close) / b0 })), dashed: true });
    }
    return s;
  }, [results, bench, kind, amount]);

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <Card title="Parámetros">
        <div className="space-y-3">
          <AssetPicker value={asset} onChange={setAsset} />
          <div>
            <span className="mb-1 block text-xs text-muted">Desde hace</span>
            <Segmented size="xs" value={period} onChange={setPeriod} options={PERIODS} />
            {period === "custom" && <Input className="mt-2" type="date" value={custom} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setCustom(e.target.value)} />}
          </div>
          <Input label={`Inversión inicial (${cur})`} type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Select label="Estrategia" value={kind} onChange={(e) => setKind(e.target.value as Strategy["kind"])}>
            {Object.entries(STRATEGY_INFO).map(([k, v]) => (
              <option key={k} value={k}>
                {v.name}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted">{STRATEGY_INFO[kind].help}</p>
          {kind === "dca" && <Input label={`Aportación mensual (${cur})`} type="number" value={monthly} onChange={(e) => setMonthly(e.target.value)} />}
          {kind === "sma" && (
            <div className="grid grid-cols-2 gap-2">
              <Input label="Media rápida (días)" type="number" value={fast} onChange={(e) => setFast(e.target.value)} />
              <Input label="Media lenta (días)" type="number" value={slow} onChange={(e) => setSlow(e.target.value)} />
            </div>
          )}
          {kind === "rsi" && (
            <div className="grid grid-cols-2 gap-2">
              <Input label="Comprar si RSI <" type="number" value={rsiLo} onChange={(e) => setRsiLo(e.target.value)} />
              <Input label="Vender si RSI >" type="number" value={rsiHi} onChange={(e) => setRsiHi(e.target.value)} />
            </div>
          )}
          <p className="text-xs text-zinc-600">Comisión {commission}% por operación (cámbiala en Configuración). Precios ajustados por dividendos y splits.</p>
        </div>
      </Card>

      <div className="min-w-0 space-y-4">
        {err && <ErrorNote>{err}</ErrorNote>}
        {loading && <Card><Spinner label="Descargando historial…" /></Card>}
        {!loading && r && results && (
          <>
            <div className="card bg-gradient-to-br from-panel to-panel-2 p-5">
              <div className="text-sm text-muted">
                Si hubieras invertido <span className="text-zinc-100">{fmtMoney(+amount, cur, 0)}</span>
                {kind === "dca" && <> + <span className="text-zinc-100">{fmtMoney(+monthly, cur, 0)}/mes</span></>} en{" "}
                <span className="text-zinc-100">{data?.name ?? asset.name}</span> el {fmtDate(results.inRange[0].time * 1000)} con «{STRATEGY_INFO[kind].name}», hoy tendrías:
              </div>
              <div className={cx("num mt-2 text-3xl font-bold sm:text-4xl", tone(r.profit))}>{fmtMoney(r.finalValue, cur)}</div>
              <div className={cx("num mt-1 text-sm", tone(r.profit))}>
                {r.profit >= 0 ? "Ganancia" : "Pérdida"} de {fmtMoney(Math.abs(r.profit), cur)} ({fmtPct((r.finalValue / r.totalInvested - 1) * 100)}) sobre {fmtMoney(r.totalInvested, cur)} aportados
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Rend. anualizado (CAGR)" value={fmtPct(r.metrics.cagr)} valueClass={tone(r.metrics.cagr)} hint="Tasa de crecimiento anual compuesta (ponderada en el tiempo)" />
              <Stat label="Máxima caída" value={fmtPct(r.metrics.maxDrawdown, 1)} valueClass="text-rose-400" hint="Peor caída desde un máximo hasta un mínimo" />
              <Stat label="Volatilidad anual" value={fmtPct(r.metrics.volatility, 1, false)} />
              <Stat label="Sharpe" value={fmtNum(r.metrics.sharpe)} hint="Rendimiento ajustado al riesgo. >1 es bueno" />
              <Stat label="Operaciones" value={String(r.trades.length)} sub={`${r.exposure.toFixed(0)}% del tiempo invertido`} />
              <Stat label="Mejor día" value={fmtPct(r.metrics.bestDay)} valueClass="text-emerald-400" />
              <Stat label="Peor día" value={fmtPct(r.metrics.worstDay)} valueClass="text-rose-400" />
              <Stat
                label="vs. comprar y mantener"
                value={fmtMoney(r.finalValue - results.hold.finalValue - (r.totalInvested - results.hold.totalInvested), cur, 0)}
                valueClass={tone(r.finalValue - results.hold.finalValue - (r.totalInvested - results.hold.totalInvested))}
                sub={kind === "buyhold" ? "misma estrategia" : `B&H: ${fmtMoney(results.hold.finalValue, cur, 0)}`}
              />
            </div>

            <Card title="Evolución del valor">
              <TimeChart series={chartSeries} format={(v) => fmtMoney(v, cur, 0)} height={320} />
            </Card>

            {r.trades.length > 0 && kind !== "buyhold" && (
              <Card pad={false} title={`Operaciones de la estrategia (${r.trades.length})`}>
                <div className="scrollbar-thin max-h-80 overflow-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-panel text-left text-xs text-muted">
                      <tr className="border-b border-line">
                        <th className="px-4 py-2 font-medium">Fecha</th>
                        <th className="px-3 py-2 font-medium">Operación</th>
                        <th className="px-3 py-2 text-right font-medium">Precio</th>
                        <th className="px-3 py-2 text-right font-medium">Unidades</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.trades
                        .slice()
                        .reverse()
                        .map((t, i) => (
                          <tr key={i} className="border-b border-line/50">
                            <td className="px-4 py-2 text-muted">{fmtDate(t.t)}</td>
                            <td className={t.side === "buy" ? "px-3 text-emerald-400" : "px-3 text-rose-400"}>{t.side === "buy" ? "Compra" : "Venta"}</td>
                            <td className="num px-3 text-right">{fmtPrice(t.price, cur)}</td>
                            <td className="num px-3 text-right">{fmtQty(t.qty)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Drop the indicator warm-up period from a backtest so results start at `from`. */
function trimWarmup(r: BacktestResult, from: number, initial: number, ppy: number): BacktestResult {
  const i = Math.max(0, r.equity.findIndex((p) => p.t >= from));
  const equity = r.equity.slice(i);
  const invested = r.invested.slice(i);
  // During warm-up the strategy can't trade before `from`, but it may already be in a position.
  // Re-base so the period starts with the initial amount.
  const base = equity[0]?.v || initial;
  const scale = initial / base;
  const eq = equity.map((p) => ({ t: p.t, v: p.v * scale }));
  const trades = r.trades.filter((t) => t.t >= from);
  const finalValue = eq.length ? eq[eq.length - 1].v : initial;
  return {
    ...r,
    equity: eq,
    invested: invested.map((p) => ({ t: p.t, v: initial })),
    trades,
    finalValue,
    totalInvested: initial,
    profit: finalValue - initial,
    metrics: perfMetrics(eq, ppy),
  };
}

function Comparator() {
  const [assets, setAssets] = useState<PickedAsset[]>([QUICK_ASSETS[0], QUICK_ASSETS[2], QUICK_ASSETS[6]]);
  const [period, setPeriod] = useState("3");
  const [custom, setCustom] = useState("");
  const [series, setSeries] = useState<Record<string, Point[]>>({});
  const [loading, setLoading] = useState(false);
  const from = useMemo(() => startFrom(period, custom), [period, custom]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all(
      assets.map((a) =>
        loadDaily(a, from)
          .then((d) => [a.symbol, d.candles.filter((c) => c.time * 1000 >= from).map((c) => ({ t: c.time * 1000, v: c.close }))] as const)
          .catch(() => [a.symbol, [] as Point[]] as const),
      ),
    ).then((pairs) => {
      if (!alive) return;
      setSeries(Object.fromEntries(pairs));
      setLoading(false);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets.map((a) => a.symbol).join(), period, custom]);

  const rows = assets.map((a, i) => {
    const pts = series[a.symbol] ?? [];
    const m = pts.length > 1 ? perfMetrics(pts, a.source === "crypto" ? 365 : 252) : null;
    return { a, pts, m, color: PALETTE[i % PALETTE.length] };
  });

  return (
    <div className="space-y-4">
      <Card title="Activos a comparar (hasta 6)">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {assets.map((a, i) => (
            <div key={i} className="flex items-end gap-1">
              <div className="flex-1">
                <AssetPicker label={`Activo ${i + 1}`} value={a} onChange={(n) => setAssets((l) => l.map((x, j) => (j === i ? n : x)))} />
              </div>
              {assets.length > 1 && (
                <button onClick={() => setAssets((l) => l.filter((_, j) => j !== i))} className="mb-3 text-muted hover:text-rose-400" aria-label="Quitar">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {assets.length < 6 && (
            <Button variant="ghost" onClick={() => setAssets((l) => [...l, QUICK_ASSETS[(l.length + 1) % QUICK_ASSETS.length]])}>
              + Agregar activo
            </Button>
          )}
          <Segmented size="xs" value={period} onChange={setPeriod} options={PERIODS} />
          {period === "custom" && <Input type="date" value={custom} onChange={(e) => setCustom(e.target.value)} />}
        </div>
      </Card>
      <Card title="Rendimiento acumulado (%)">
        {loading ? (
          <Spinner />
        ) : (
          <TimeChart
            zeroLine
            height={340}
            series={rows.filter((r) => r.pts.length).map((r) => ({ name: r.a.name, color: r.color, data: r.pts.map((p) => ({ t: p.t, v: (p.v / r.pts[0].v - 1) * 100 })) }))}
            format={(v) => `${v.toFixed(1)}%`}
          />
        )}
      </Card>
      <Card pad={false} title="Métricas">
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-2 font-medium">Activo</th>
                <th className="px-3 py-2 text-right font-medium">Rend. total</th>
                <th className="px-3 py-2 text-right font-medium">CAGR</th>
                <th className="px-3 py-2 text-right font-medium">Volatilidad</th>
                <th className="px-3 py-2 text-right font-medium">Máx. caída</th>
                <th className="px-3 py-2 text-right font-medium">Sharpe</th>
                <th className="px-3 py-2 text-right font-medium">$1,000 →</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ a, m, color }) => (
                <tr key={a.symbol} className="border-b border-line/50">
                  <td className="px-4 py-2.5">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
                    {a.name} <span className="text-xs text-muted">{a.symbol}</span>
                  </td>
                  <td className={cx("num px-3 text-right", tone(m?.totalReturn))}>{fmtPct(m?.totalReturn)}</td>
                  <td className={cx("num px-3 text-right", tone(m?.cagr))}>{fmtPct(m?.cagr)}</td>
                  <td className="num px-3 text-right">{fmtPct(m?.volatility, 1, false)}</td>
                  <td className="num px-3 text-right text-rose-400">{fmtPct(m?.maxDrawdown, 1)}</td>
                  <td className="num px-3 text-right">{fmtNum(m?.sharpe)}</td>
                  <td className="num px-3 text-right">{m ? fmtMoney(1000 * (1 + m.totalReturn / 100), "USD", 0) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2 text-xs text-zinc-600">Rendimientos en la moneda de cada activo, con dividendos reinvertidos cuando aplica.</p>
      </Card>
    </div>
  );
}
