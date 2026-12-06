"use client";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getMarket, MARKETS } from "@/lib/markets";
import { fetchCryptoTickers, fetchKlines } from "@/lib/binance";
import { loadSparks } from "@/lib/data";
import { usePrices, useLiveQuotes } from "@/store/prices";
import { Heatmap, MarketTable, MoversList, displayName } from "@/components/MarketTable";
import { Card, Disclaimer, ErrorNote, PageHeader, Segmented, Spinner, Stat, cx } from "@/components/ui";
import { fmtPct, tone } from "@/lib/format";
import type { Quote } from "@/lib/types";

export default function MarketPage() {
  const { slug } = useParams<{ slug: string }>();
  const market = getMarket(slug);
  const [view, setView] = useState<"tabla" | "mapa">("tabla");
  const [filter, setFilter] = useState("");
  const [cryptoKeys, setCryptoKeys] = useState<string[]>([]);
  const [topN, setTopN] = useState("50");
  const [sparks, setSparks] = useState<Record<string, number[]>>({});
  const [error, setError] = useState<string | null>(null);
  const isCrypto = market?.source === "crypto";

  // Crypto: rank by 24h volume from Binance, then stream live.
  useEffect(() => {
    if (!isCrypto) return;
    let alive = true;
    fetchCryptoTickers()
      .then((qs) => {
        if (!alive) return;
        const top = qs.slice(0, +topN);
        usePrices.getState().merge(top);
        setCryptoKeys(top.map((q) => q.key));
        // 7-day sparklines for the first 30
        Promise.all(
          top.slice(0, 30).map((q) =>
            fetchKlines(q.symbol, "4h", 42)
              .then((c) => [q.symbol, c.map((x) => x.close)] as const)
              .catch(() => [q.symbol, []] as const),
          ),
        ).then((pairs) => alive && setSparks(Object.fromEntries(pairs)));
      })
      .catch((e) => setError(e.message));
    return () => {
      alive = false;
    };
  }, [isCrypto, topN]);

  const keys = useMemo(
    () => (isCrypto ? cryptoKeys : (market?.symbols ?? []).map((s) => `yahoo:${s}`)),
    [isCrypto, cryptoKeys, market],
  );

  useEffect(() => {
    if (!market || isCrypto) return;
    setSparks({});
    loadSparks(market.symbols).then(setSparks).catch(() => {});
  }, [market, isCrypto]);

  const quotes = useLiveQuotes(keys);

  const filtered = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!f) return keys;
    return keys.filter((k) => {
      const q = quotes[k];
      return k.toLowerCase().includes(f) || (q && displayName(q).toLowerCase().includes(f));
    });
  }, [keys, quotes, filter]);

  if (!market)
    return (
      <div>
        <PageHeader title="Mercado no encontrado" />
        <Link href="/mercados" className="text-accent">
          Ver todos los mercados
        </Link>
      </div>
    );

  const loaded = keys.map((k) => quotes[k]).filter((q): q is Quote => !!q);
  const ups = loaded.filter((q) => q.changePct > 0).length;
  const avg = loaded.length ? loaded.reduce((a, q) => a + (q.changePct || 0), 0) / loaded.length : null;
  const best = loaded.reduce<Quote | null>((a, q) => (!a || q.changePct > a.changePct ? q : a), null);
  const worst = loaded.reduce<Quote | null>((a, q) => (!a || q.changePct < a.changePct ? q : a), null);

  return (
    <div>
      <div className="scrollbar-thin -mx-3 mb-4 flex gap-1.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
        {MARKETS.map((m) => (
          <Link
            key={m.slug}
            href={`/mercados/${m.slug}`}
            className={cx(
              "whitespace-nowrap rounded-full border px-3 py-1 text-xs",
              m.slug === slug ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-zinc-200",
            )}
          >
            {m.short}
          </Link>
        ))}
      </div>
      <PageHeader
        title={market.name}
        subtitle={market.description}
        actions={
          <div className="flex flex-wrap gap-2">
            {isCrypto && (
              <Segmented value={topN} onChange={setTopN} options={[{ value: "25", label: "Top 25" }, { value: "50", label: "Top 50" }, { value: "100", label: "Top 100" }]} />
            )}
            <Segmented value={view} onChange={setView} options={[{ value: "tabla", label: "Tabla" }, { value: "mapa", label: "Mapa de calor" }]} />
          </div>
        }
      />
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Suben / bajan" value={`${ups} / ${loaded.length - ups}`} sub={`${loaded.length} activos`} />
        <Stat label="Cambio promedio" value={fmtPct(avg)} valueClass={tone(avg)} />
        <Stat label="Mejor" value={best ? best.symbol.replace(/USDT$/, "") : "—"} sub={best ? fmtPct(best.changePct) : ""} valueClass="text-emerald-400" />
        <Stat label="Peor" value={worst ? worst.symbol.replace(/USDT$/, "") : "—"} sub={worst ? fmtPct(worst.changePct) : ""} valueClass="text-rose-400" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card
          pad={false}
          className="min-w-0"
          title={`${filtered.length} activos`}
          action={
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar…"
              className="w-36 rounded-lg border border-line bg-panel-2 px-2.5 py-1 text-sm outline-none focus:border-accent"
            />
          }
        >
          {!keys.length ? (
            <Spinner />
          ) : view === "tabla" ? (
            <MarketTable keys={filtered} quotes={quotes} sparks={sparks} showCap={!isCrypto && market.slug !== "forex"} />
          ) : (
            <div className="p-3">
              <Heatmap keys={filtered} quotes={quotes} />
            </div>
          )}
        </Card>
        <Card title="Movimientos del día">
          <div className="space-y-5">
            <MoversList quotes={loaded} title="Más suben" dir="up" />
            <MoversList quotes={loaded} title="Más bajan" dir="down" />
          </div>
          <p className="mt-4 text-xs text-zinc-600">
            {isCrypto ? "Cambio en las últimas 24 h. Precios en vivo vía Binance." : "Cambio vs. cierre anterior. Se actualiza cada 5 s."}
          </p>
        </Card>
      </div>
      <Disclaimer />
    </div>
  );
}
