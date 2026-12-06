"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, FlaskConical, Globe2 } from "lucide-react";
import { HOME_TICKERS, MARKETS } from "@/lib/markets";
import { fetchCryptoTickers } from "@/lib/binance";
import { usePrices, useLiveQuotes } from "@/store/prices";
import { usePortfolio } from "@/store/portfolio";
import { usePortfolioValue } from "@/hooks/usePortfolioValue";
import { fmtMoney, fmtPct, fmtPrice, fmtSigned, tone } from "@/lib/format";
import { assetHref, type Quote } from "@/lib/types";
import { MoversList, displayName } from "@/components/MarketTable";
import { TimeChart } from "@/components/Charts";
import { AssetBadge, Card, Change, Disclaimer, Empty, FlashNumber, Segmented, cx } from "@/components/ui";

const US = MARKETS.find((m) => m.slug === "eeuu")!.symbols.map((s) => `yahoo:${s}`);
const TICKER_KEYS = HOME_TICKERS.map((t) => `${t.source}:${t.symbol}`);
const MX = MARKETS.find((m) => m.slug === "mexico")!.symbols.map((s) => `yahoo:${s}`);

export default function Home() {
  const [cryptoTop, setCryptoTop] = useState<Quote[]>([]);
  const [moversTab, setMoversTab] = useState<"cripto" | "eeuu" | "mexico">("cripto");
  useEffect(() => {
    fetchCryptoTickers()
      .then((qs) => {
        usePrices.getState().merge(qs.slice(0, 100));
        setCryptoTop(qs.slice(0, 100));
      })
      .catch(() => {});
  }, []);

  const moverKeys = useMemo(
    () => (moversTab === "eeuu" ? US : moversTab === "mexico" ? MX : cryptoTop.slice(0, 30).map((q) => q.key)),
    [moversTab, cryptoTop],
  );
  const quotes = useLiveQuotes(useMemo(() => [...TICKER_KEYS, ...moverKeys], [moverKeys]));
  const moverQuotes = moversTab === "cripto" ? cryptoTop.map((q) => quotes[q.key] ?? q) : moverKeys.map((k) => quotes[k]).filter((q): q is Quote => !!q);

  return (
    <div className="space-y-4">
      {/* Ticker strip */}
      <div className="scrollbar-none -mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
        {HOME_TICKERS.map((t) => {
          const q = quotes[`${t.source}:${t.symbol}`];
          return (
            <Link key={t.symbol} href={assetHref(t)} className="card min-w-[140px] shrink-0 px-3 py-2 hover:border-zinc-600">
              <div className="text-xs text-muted">{t.label}</div>
              <div className="num text-sm font-semibold">{q ? <FlashNumber value={q.price}>{fmtPrice(q.price)}</FlashNumber> : "…"}</div>
              <div className={cx("num text-xs", tone(q?.changePct))}>{fmtPct(q?.changePct)}</div>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <PortfolioSummary />
        <Card title="Accesos rápidos">
          <div className="grid grid-cols-2 gap-2">
            {MARKETS.map((m) => (
              <Link key={m.slug} href={`/mercados/${m.slug}`} className="flex items-center truncate rounded-lg border border-line px-3 py-2 text-sm hover:border-accent hover:bg-accent/5">
                {m.short === "Commodities" ? "Materias primas" : m.short}
              </Link>
            ))}
          </div>
          <Link href="/backtest" className="mt-3 flex items-center gap-3 rounded-lg bg-gradient-to-r from-blue-600/20 to-purple-600/20 p-3 text-sm hover:from-blue-600/30">
            <FlaskConical className="h-5 w-5 text-accent" />
            <span>
              <span className="block font-medium">¿Qué pasaría si…?</span>
              <span className="text-xs text-muted">Calcula cuánto tendrías si hubieras invertido antes</span>
            </span>
          </Link>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Ganadores y perdedores del día" action={<Segmented size="xs" value={moversTab} onChange={setMoversTab} options={[{ value: "cripto", label: "Cripto" }, { value: "eeuu", label: "EE. UU." }, { value: "mexico", label: "México" }]} />}>
          {moverQuotes.length ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <MoversList quotes={moverQuotes} title="Suben" dir="up" />
              <MoversList quotes={moverQuotes} title="Bajan" dir="down" />
            </div>
          ) : (
            <Empty title="Cargando…" />
          )}
        </Card>
        <TopCrypto list={cryptoTop.slice(0, 8).map((q) => quotes[q.key] ?? q)} />
      </div>
      <WatchPreview />
      <Disclaimer />
    </div>
  );
}

function PortfolioSummary() {
  const pv = usePortfolioValue();
  const initial = usePortfolio((s) => s.settings.initialCash);
  const equity = usePortfolio((s) => s.equity);
  const hasTrades = usePortfolio((s) => s.trades.length > 0);
  const pnl = pv.equity - initial;
  const pts = useMemo(() => [...equity, ...(pv.ready ? [{ t: Date.now(), v: pv.equity }] : [])], [equity, pv.equity, pv.ready]);
  return (
    <Card title="Tu portafolio demo" action={<Link href="/portafolio" className="flex items-center gap-1 text-xs text-accent">Ver detalle <ArrowRight className="h-3 w-3" /></Link>}>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
        <div>
          <div className="text-xs text-muted">Valor total</div>
          <div className="num text-3xl font-bold">
            <FlashNumber value={pv.equity}>{fmtMoney(pv.equity)}</FlashNumber>
          </div>
          <div className={cx("num text-sm", tone(pnl))}>
            {fmtSigned(pnl)} ({fmtPct((pnl / initial) * 100)}) desde el inicio
          </div>
        </div>
        <div className="num text-sm">
          <div className="text-muted">Hoy</div>
          <div className={tone(pv.dayPnl)}>{fmtSigned(pv.dayPnl)}</div>
        </div>
        <div className="num text-sm">
          <div className="text-muted">Efectivo</div>
          <div>{fmtMoney(pv.cash)}</div>
        </div>
        <div className="num text-sm">
          <div className="text-muted">Posiciones</div>
          <div>{pv.rows.length}</div>
        </div>
      </div>
      {hasTrades && pts.length > 2 ? (
        <div className="mt-3">
          <TimeChart area height={160} series={[{ name: "Valor", color: pnl >= 0 ? "#10b981" : "#f43f5e", data: pts }]} format={(v) => fmtMoney(v, "USD", 0)} />
        </div>
      ) : (
        <div className="mt-4 rounded-lg border border-dashed border-line p-4 text-sm text-muted">
          Tienes <span className="text-zinc-200">{fmtMoney(pv.cash)}</span> de dinero ficticio para practicar.{" "}
          <Link href="/mercados" className="inline-flex items-center gap-1 text-accent">
            <Globe2 className="h-3.5 w-3.5" /> Explora los mercados
          </Link>{" "}
          y simula tu primera inversión con precios reales.
        </div>
      )}
      {pv.rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line/60">
          {pv.rows.slice(0, 5).map((r) => (
            <li key={r.position.key}>
              <Link href={assetHref(r.position)} className="flex items-center gap-3 py-2 text-sm">
                <AssetBadge symbol={r.position.symbol} />
                <span className="min-w-0 flex-1 truncate">{r.position.name}</span>
                <span className="num">{fmtMoney(r.value)}</span>
                <span className={cx("num w-20 text-right", tone(r.pnlPct))}>{fmtPct(r.pnlPct)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function TopCrypto({ list }: { list: Quote[] }) {
  return (
    <Card title="Cripto en tiempo real" action={<Link href="/mercados/cripto" className="text-xs text-accent">Ver top 100</Link>}>
      <ul className="divide-y divide-line/60">
        {list.map((q) => (
          <li key={q.key}>
            <Link href={assetHref(q)} className="flex items-center gap-3 py-2 text-sm">
              <AssetBadge symbol={q.symbol} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{displayName(q)}</span>
                <span className="text-xs text-muted">{q.symbol.replace(/USDT$/, "")}</span>
              </span>
              <FlashNumber value={q.price}>{fmtPrice(q.price)}</FlashNumber>
              <span className="w-20 text-right">
                <Change pct={q.changePct} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function WatchPreview() {
  const watch = usePortfolio((s) => s.watchlist);
  const keys = useMemo(() => watch.slice(0, 12).map((w) => w.key), [watch]);
  const quotes = useLiveQuotes(keys);
  if (!watch.length) return null;
  return (
    <Card title="Tu watchlist" action={<Link href="/seguimiento" className="text-xs text-accent">Ver todo</Link>}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {watch.slice(0, 12).map((w) => {
          const q = quotes[w.key];
          return (
            <Link key={w.key} href={assetHref(w)} className="rounded-lg border border-line p-3 hover:border-zinc-600">
              <div className="truncate text-sm font-medium">{w.symbol.replace(/USDT$/, "")}</div>
              <div className="truncate text-xs text-muted">{w.name}</div>
              <div className="num mt-1 text-sm">{q ? fmtPrice(q.price) : "…"}</div>
              <div className={cx("num text-xs", tone(q?.changePct))}>{fmtPct(q?.changePct)}</div>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

