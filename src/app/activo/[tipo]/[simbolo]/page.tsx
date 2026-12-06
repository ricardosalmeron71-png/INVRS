"use client";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BellPlus, ExternalLink, Trash2 } from "lucide-react";
import { loadCandles, loadDaily, loadNews, loadSummary, RANGE_SPAN, RANGES, type ChartData, type RangeKey } from "@/lib/data";
import { technicalSummary, type TechSummary } from "@/lib/analytics";
import { cryptoBase, cryptoName, ALL_LABELS } from "@/lib/markets";
import { fmtCompact, fmtDate, fmtMoney, fmtNum, fmtPct, fmtPrice, fmtQty, timeAgo, tone } from "@/lib/format";
import { isTradable, type NewsItem, type Source } from "@/lib/types";
import type { AssetMeta } from "@/lib/trading";
import { positionValue } from "@/lib/trading";
import { fxSymbol, fxToUsd, useLiveQuotes } from "@/store/prices";
import { usePortfolio } from "@/store/portfolio";
import { DEFAULT_CHART_OPTIONS, PriceChart, type ChartOptions } from "@/components/PriceChart";
import { TradePanel } from "@/components/TradePanel";
import { WatchButton } from "@/components/MarketTable";
import { AssetBadge, Button, Card, Disclaimer, ErrorNote, FlashNumber, Input, Segmented, Spinner, cx } from "@/components/ui";

type Summary = Awaited<ReturnType<typeof loadSummary>>;

const OPT_LABELS: [keyof ChartOptions, string][] = [
  ["sma20", "SMA 20"],
  ["sma50", "SMA 50"],
  ["sma200", "SMA 200"],
  ["ema21", "EMA 21"],
  ["bb", "Bollinger"],
  ["volume", "Volumen"],
  ["rsi", "RSI"],
  ["macd", "MACD"],
];

export default function AssetPage() {
  const params = useParams<{ tipo: string; simbolo: string }>();
  const source: Source = params.tipo === "cripto" ? "crypto" : "yahoo";
  const symbol = decodeURIComponent(params.simbolo).toUpperCase();
  const key = `${source}:${symbol}`;

  const [range, setRange] = useState<RangeKey>(source === "crypto" ? "1D" : "6M");
  const [opts, setOpts] = useState<ChartOptions>(DEFAULT_CHART_OPTIONS);
  const [chart, setChart] = useState<ChartData | null>(null);
  const [chartErr, setChartErr] = useState<string | null>(null);
  const [daily, setDaily] = useState<ChartData["candles"] | null>(null);
  const [summary, setSummary] = useState<Summary>(null);
  const [news, setNews] = useState<NewsItem[] | null>(null);

  // Live quote (+ FX to USD when the asset trades in another currency)
  const baseQuotes = useLiveQuotes([key]);
  const quote = baseQuotes[key];
  const currency = quote?.currency ?? chart?.currency ?? "USD";
  const fxKey = fxSymbol(currency);
  const fxQuotes = useLiveQuotes(fxKey && source !== "crypto" ? [fxKey] : []);
  const fx = source === "crypto" ? 1 : fxToUsd(currency, fxQuotes);

  useEffect(() => {
    let alive = true;
    setChartErr(null);
    loadCandles({ source, symbol }, range)
      .then((d) => alive && setChart(d))
      .catch((e) => alive && setChartErr(e.message));
    return () => {
      alive = false;
    };
  }, [source, symbol, range]);

  useEffect(() => {
    let alive = true;
    setDaily(null);
    setSummary(null);
    setNews(null);
    loadDaily({ source, symbol }, Date.now() - 2 * 366 * 86400_000)
      .then((d) => alive && setDaily(d.candles))
      .catch(() => alive && setDaily([]));
    if (source === "yahoo") loadSummary(symbol).then((s) => alive && setSummary(s)).catch(() => {});
    const q = source === "crypto" ? `${cryptoName(symbol)} crypto` : symbol;
    loadNews(q).then((n) => alive && setNews(n)).catch(() => alive && setNews([]));
    return () => {
      alive = false;
    };
  }, [source, symbol]);

  const ppy = source === "crypto" ? 365 : 252;
  const tech = useMemo(() => (daily ? technicalSummary(daily, ppy) : null), [daily, ppy]);

  const name = source === "crypto" ? cryptoName(symbol) : ALL_LABELS[symbol] ?? quote?.name ?? chart?.name ?? symbol;
  const meta: AssetMeta = { key, source, symbol, name, currency };
  const tradable = isTradable(symbol, quote?.type ?? chart?.type);
  const trades = usePortfolio((s) => s.trades);
  const myTrades = useMemo(() => trades.filter((t) => t.key === key).map((t) => ({ time: t.time, side: t.side, price: t.price })), [trades, key]);
  const intraday = range === "1D" || range === "5D" || range === "1M";

  return (
    <div>
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <AssetBadge symbol={symbol} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-xl font-semibold sm:text-2xl">{name}</h1>
            <WatchButton meta={meta} />
          </div>
          <div className="text-sm text-muted">
            {source === "crypto" ? `${cryptoBase(symbol)} / USDT · Binance` : `${symbol} · ${quote?.exchange ?? chart?.exchange ?? ""}`}
            {quote?.marketState && source !== "crypto" && (
              <span className={cx("ml-2 rounded px-1.5 py-0.5 text-[10px]", quote.marketState === "REGULAR" ? "bg-emerald-500/15 text-emerald-400" : "bg-zinc-800 text-zinc-400")}>
                {quote.marketState === "REGULAR" ? "Mercado abierto" : quote.marketState === "PRE" ? "Pre-mercado" : quote.marketState === "POST" || quote.marketState === "POSTPOST" ? "Post-mercado" : "Mercado cerrado"}
              </span>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-semibold sm:text-3xl">
            {quote ? <FlashNumber value={quote.price}>{fmtPrice(quote.price, currency)}</FlashNumber> : "…"}
          </div>
          <div className={cx("num text-sm", tone(quote?.changePct))}>
            {quote && `${quote.change >= 0 ? "+" : ""}${fmtPrice(quote.change)} (${fmtPct(quote.changePct)})`}
            <span className="ml-1 text-xs text-muted">{source === "crypto" ? "24 h" : "hoy"}</span>
          </div>
          {currency !== "USD" && fx && quote && <div className="num text-xs text-muted">≈ {fmtMoney(quote.price * fx)} USD</div>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-4">
          <Card pad={false}>
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
              <Segmented size="xs" value={range} onChange={setRange} options={RANGES} />
              <Segmented size="xs" value={opts.style} onChange={(v) => setOpts((o) => ({ ...o, style: v }))} options={[{ value: "candles", label: "Velas" }, { value: "line", label: "Línea" }]} />
              <div className="flex flex-wrap gap-1">
                {OPT_LABELS.map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setOpts((o) => ({ ...o, [k]: !o[k] }))}
                    className={cx("rounded-md border px-2 py-1 text-[11px]", opts[k] ? "border-accent bg-accent/15 text-white" : "border-line text-muted")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-2">
              {chartErr ? (
                <div className="p-4">
                  <ErrorNote>No se pudo cargar el gráfico: {chartErr}</ErrorNote>
                </div>
              ) : !chart ? (
                <Spinner />
              ) : !chart.candles.length ? (
                <div className="py-16 text-center text-sm text-muted">Sin datos para este periodo.</div>
              ) : (
                <PriceChart candles={chart.candles} options={opts} intraday={intraday} visibleSpan={RANGE_SPAN[range]} livePrice={quote?.price} trades={myTrades} />
              )}
            </div>
          </Card>

          <TechnicalCard tech={tech} loading={daily === null} />
          <StatsCard quote={quote} summary={summary} tech={tech} currency={currency} daily={daily} />
          {summary?.description && (
            <Card title="Perfil">
              <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                {summary.sector && <span className="text-muted">Sector: <span className="text-zinc-200">{summary.sector}</span></span>}
                {summary.industry && <span className="text-muted">Industria: <span className="text-zinc-200">{summary.industry}</span></span>}
                {summary.country && <span className="text-muted">País: <span className="text-zinc-200">{summary.country}</span></span>}
                {summary.employees && <span className="text-muted">Empleados: <span className="text-zinc-200">{fmtNum(summary.employees, 0)}</span></span>}
              </div>
              <p className="line-clamp-6 text-sm leading-relaxed text-zinc-400">{summary.description}</p>
              {summary.website && (
                <a href={summary.website} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-accent">
                  Sitio web <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </Card>
          )}
          <NewsCard news={news} />
        </div>

        <div className="space-y-4">
          {tradable ? (
            <Card title="Operar (demo)">
              <TradePanel meta={meta} quote={quote} fx={fx} />
            </Card>
          ) : (
            <Card title="Operar (demo)">
              <p className="text-sm text-muted">
                Los índices y tasas no se pueden comprar directamente. Para invertir en ellos usa un ETF que los replica (por ejemplo SPY o VOO para el S&amp;P 500, QQQ para el Nasdaq, EWW para México).
              </p>
            </Card>
          )}
          <PositionCard assetKey={key} price={quote?.price} fx={fx} currency={currency} />
          <AlertsCard meta={meta} price={quote?.price} />
        </div>
      </div>
      <Disclaimer />
    </div>
  );
}

function TechnicalCard({ tech, loading }: { tech: TechSummary | null; loading: boolean }) {
  if (loading) return <Card title="Análisis técnico"><Spinner /></Card>;
  if (!tech) return null;
  const color = tech.score > 12 ? "text-emerald-400" : tech.score < -12 ? "text-rose-400" : "text-zinc-300";
  return (
    <Card title="Análisis técnico (diario)" action={<span className="text-xs text-muted">Informativo, no es recomendación</span>}>
      <div className="grid gap-5 md:grid-cols-[220px_1fr]">
        <div className="flex flex-col items-center justify-center">
          <Gauge score={tech.score} />
          <div className={cx("mt-1 text-lg font-semibold", color)}>{tech.verdict}</div>
          <div className="text-xs text-muted">Puntaje {tech.score.toFixed(0)} de ±100</div>
        </div>
        <ul className="divide-y divide-line/60">
          {tech.signals.map((s) => (
            <li key={s.name} className="flex items-start gap-3 py-2">
              <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", s.tone === "bull" ? "bg-emerald-400" : s.tone === "bear" ? "bg-rose-400" : "bg-zinc-500")} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap justify-between gap-x-3 text-sm">
                  <span>{s.name}</span>
                  <span className={cx("num font-medium", s.tone === "bull" ? "text-emerald-400" : s.tone === "bear" ? "text-rose-400" : "text-zinc-300")}>{s.value}</span>
                </div>
                <div className="text-xs text-muted">{s.detail}</div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {tech.perf.map((p) => (
          <div key={p.label} className="rounded-lg bg-panel-2 px-3 py-2 text-center">
            <div className="text-[11px] text-muted">{p.label}</div>
            <div className={cx("num text-sm font-semibold", tone(p.value))}>{fmtPct(p.value, 1)}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Gauge({ score }: { score: number }) {
  const angle = (score / 100) * 90; // -90..90
  return (
    <svg viewBox="0 0 200 110" className="w-44">
      <defs>
        <linearGradient id="gauge" x1="0" x2="1">
          <stop offset="0%" stopColor="#f43f5e" />
          <stop offset="50%" stopColor="#71717a" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>
      <path d="M 15 100 A 85 85 0 0 1 185 100" fill="none" stroke="url(#gauge)" strokeWidth="14" strokeLinecap="round" />
      <g transform={`rotate(${angle} 100 100)`}>
        <line x1="100" y1="100" x2="100" y2="30" stroke="#e4e4e7" strokeWidth="3" strokeLinecap="round" />
      </g>
      <circle cx="100" cy="100" r="6" fill="#e4e4e7" />
      <text x="14" y="108" fontSize="9" fill="#8b95a5">Venta</text>
      <text x="160" y="108" fontSize="9" fill="#8b95a5">Compra</text>
    </svg>
  );
}

function StatsCard({
  quote,
  summary,
  tech,
  currency,
  daily,
}: {
  quote?: import("@/lib/types").Quote;
  summary: Summary;
  tech: TechSummary | null;
  currency: string;
  daily: ChartData["candles"] | null;
}) {
  const y = daily?.slice(-(quote?.source === "crypto" ? 365 : 252)) ?? [];
  const hi52 = summary?.fiftyTwoWeekHigh ?? quote?.fiftyTwoWeekHigh ?? (y.length ? Math.max(...y.map((c) => c.high)) : undefined);
  const lo52 = summary?.fiftyTwoWeekLow ?? quote?.fiftyTwoWeekLow ?? (y.length ? Math.min(...y.map((c) => c.low)) : undefined);
  const items: [string, string, string?][] = [
    ["Apertura", fmtPrice(quote?.open)],
    ["Cierre anterior", fmtPrice(quote?.prevClose)],
    ["Máx. / mín. del día", quote?.high ? `${fmtPrice(quote.high)} / ${fmtPrice(quote.low)}` : "—"],
    ["Rango 52 semanas", hi52 ? `${fmtPrice(lo52)} / ${fmtPrice(hi52)}` : "—"],
    ["Volumen", fmtCompact(quote?.quoteVolume ?? quote?.volume, quote?.quoteVolume ? "USD" : undefined)],
    ["Distancia del máximo 1A", tech ? fmtPct(tech.fromHigh, 1) : "—"],
    ["Volatilidad anual", tech ? fmtPct(tech.volatility, 1, false) : "—", "Desviación estándar anualizada de los rendimientos diarios"],
    ["Máx. caída 1A", tech ? fmtPct(tech.maxDrawdown1y, 1) : "—", "Mayor caída desde un máximo en el último año"],
  ];
  if (summary) {
    items.push(
      ["Capitalización", fmtCompact(summary.marketCap, currency)],
      ["P/E (TTM)", fmtNum(summary.trailingPE)],
      ["P/E futuro", fmtNum(summary.forwardPE)],
      ["Precio / valor libro", fmtNum(summary.priceToBook)],
      ["UPA (EPS)", fmtNum(summary.eps)],
      ["Beta", fmtNum(summary.beta), "Sensibilidad frente al mercado (1 = igual al mercado)"],
      ["Dividendo (rend.)", summary.dividendYield != null ? fmtPct(summary.dividendYield * 100, 2, false) : "—"],
      ["Margen neto", summary.profitMargins != null ? fmtPct(summary.profitMargins * 100, 1, false) : "—"],
      ["Crec. ingresos", summary.revenueGrowth != null ? fmtPct(summary.revenueGrowth * 100, 1) : "—"],
      ["ROE", summary.returnOnEquity != null ? fmtPct(summary.returnOnEquity * 100, 1, false) : "—"],
      ["Deuda / capital", fmtNum(summary.debtToEquity)],
      ["Próximos resultados", summary.nextEarnings ? fmtDate(summary.nextEarnings) : "—"],
    );
    if (summary.expenseRatio != null) items.push(["Comisión anual (ETF)", fmtPct(summary.expenseRatio * 100, 2, false)]);
    if (summary.totalAssets) items.push(["Activos del fondo", fmtCompact(summary.totalAssets, currency)]);
  }
  const target = summary?.targetMeanPrice;
  const rec: Record<string, string> = { strong_buy: "Compra fuerte", buy: "Compra", hold: "Mantener", underperform: "Bajo rendimiento", sell: "Venta" };
  return (
    <Card title="Estadísticas clave">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm md:grid-cols-3">
        {items.map(([k, v, hint]) => (
          <div key={k} title={hint} className="flex flex-col border-b border-line/40 pb-2">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
      </dl>
      {target && quote && (
        <div className="mt-4 rounded-lg bg-panel-2 p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-muted">
              Consenso de {summary?.analystCount ?? "?"} analistas: <span className="font-medium text-zinc-100">{rec[summary?.recommendationKey ?? ""] ?? summary?.recommendationKey ?? "—"}</span>
            </span>
            <span className="num">
              Precio objetivo {fmtPrice(target)} <span className={tone(target - quote.price)}>({fmtPct((target / quote.price - 1) * 100, 1)})</span>
            </span>
          </div>
          {summary?.targetLowPrice && summary.targetHighPrice && (
            <div className="num mt-1 text-xs text-muted">
              Rango de objetivos: {fmtPrice(summary.targetLowPrice)} – {fmtPrice(summary.targetHighPrice)}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function NewsCard({ news }: { news: NewsItem[] | null }) {
  return (
    <Card title="Noticias">
      {news === null ? (
        <Spinner />
      ) : !news.length ? (
        <div className="text-sm text-muted">Sin noticias recientes.</div>
      ) : (
        <ul className="divide-y divide-line/60">
          {news.map((n) => (
            <li key={n.link}>
              <a href={n.link} target="_blank" rel="noreferrer" className="flex gap-3 py-2.5 hover:opacity-80">
                {n.thumbnail && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={n.thumbnail} alt="" className="h-14 w-20 shrink-0 rounded object-cover" loading="lazy" />
                )}
                <div className="min-w-0">
                  <div className="line-clamp-2 text-sm">{n.title}</div>
                  <div className="mt-1 text-xs text-muted">
                    {n.publisher} · {timeAgo(n.time)}
                  </div>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PositionCard({ assetKey, price, fx, currency }: { assetKey: string; price?: number; fx: number | null; currency: string }) {
  const pos = usePortfolio((s) => s.positions[assetKey]);
  const allOrders = usePortfolio((s) => s.orders);
  const orders = useMemo(() => allOrders.filter((o) => o.key === assetKey), [allOrders, assetKey]);
  const cancel = usePortfolio((s) => s.cancelOrder);
  if (!pos && !orders.length) return null;
  const v = pos && price && fx ? positionValue(pos, price, fx) : null;
  return (
    <Card title="Tu posición demo">
      {pos && (
        <dl className="num space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Unidades</dt><dd>{fmtQty(pos.qty)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Precio promedio</dt><dd>{fmtPrice(pos.avgPrice, currency)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Costo total</dt><dd>{fmtMoney(pos.costUsd)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Valor actual</dt><dd>{fmtMoney(v?.value)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Ganancia / pérdida</dt><dd className={tone(v?.pnl)}>{v ? `${fmtMoney(v.pnl)} (${fmtPct(v.pnlPct)})` : "—"}</dd></div>
        </dl>
      )}
      {orders.length > 0 && (
        <div className={cx(pos && "mt-3 border-t border-line pt-3")}>
          <div className="mb-1 text-xs text-muted">Órdenes pendientes</div>
          {orders.map((o) => (
            <div key={o.id} className="flex items-center justify-between py-1 text-sm">
              <span className={o.side === "buy" ? "text-emerald-400" : "text-rose-400"}>
                {o.label ?? `${o.side === "buy" ? "Compra" : "Venta"} ${o.type === "limit" ? "límite" : "stop"}`}
              </span>
              <span className="num">{fmtQty(o.qty)} @ {fmtPrice(o.price)}</span>
              <button onClick={() => cancel(o.id)} className="text-muted hover:text-rose-400" aria-label="Cancelar orden">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function AlertsCard({ meta, price }: { meta: AssetMeta; price?: number }) {
  const allAlerts = usePortfolio((s) => s.alerts);
  const alerts = useMemo(() => allAlerts.filter((a) => a.key === meta.key), [allAlerts, meta.key]);
  const add = usePortfolio((s) => s.addAlert);
  const remove = usePortfolio((s) => s.removeAlert);
  const [val, setVal] = useState("");
  const create = () => {
    const p = +val;
    if (!(p > 0) || !price) return;
    add(meta, p >= price ? "above" : "below", p);
    setVal("");
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
  };
  return (
    <Card title="Alertas de precio">
      <div className="flex gap-2">
        <Input className="flex-1" type="number" placeholder={price ? `Ej. ${fmtPrice(price * 1.05)}` : "Precio"} value={val} onChange={(e) => setVal(e.target.value)} />
        <Button variant="ghost" onClick={create} disabled={!price}>
          <BellPlus className="h-4 w-4" />
        </Button>
      </div>
      <p className="mt-1 text-[11px] text-zinc-600">Te avisamos cuando el precio cruce ese nivel (con la app abierta).</p>
      {alerts.length > 0 && (
        <ul className="mt-2 space-y-1">
          {alerts.map((a) => (
            <li key={a.id} className="flex items-center justify-between text-sm">
              <span className={cx("num", a.triggeredAt ? "text-zinc-500 line-through" : "")}>
                {a.condition === "above" ? "≥" : "≤"} {fmtPrice(a.price)}
              </span>
              {a.triggeredAt && <span className="text-xs text-amber-400">Disparada</span>}
              <button onClick={() => remove(a.id)} className="text-muted hover:text-rose-400" aria-label="Eliminar alerta">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Link href="/seguimiento" className="mt-2 block text-xs text-accent">Ver todas las alertas</Link>
    </Card>
  );
}
