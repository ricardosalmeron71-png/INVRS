"use client";
import Link from "next/link";
import { PushCard } from "@/components/PushCard";
import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { usePortfolio } from "@/store/portfolio";
import { useLiveQuotes } from "@/store/prices";
import { loadSparks } from "@/lib/data";
import { fmtDate, fmtPct, fmtPrice } from "@/lib/format";
import { assetHref } from "@/lib/types";
import { MarketTable } from "@/components/MarketTable";
import { Card, Disclaimer, Empty, PageHeader, cx } from "@/components/ui";

export default function WatchPage() {
  const watch = usePortfolio((s) => s.watchlist);
  const alerts = usePortfolio((s) => s.alerts);
  const removeAlert = usePortfolio((s) => s.removeAlert);
  const keys = useMemo(() => watch.map((w) => w.key), [watch]);
  const alertKeys = useMemo(() => [...new Set(alerts.map((a) => a.key))].sort(), [alerts]);
  const quotes = useLiveQuotes([...new Set([...keys, ...alertKeys])]);
  const [sparks, setSparks] = useState<Record<string, number[]>>({});

  useEffect(() => {
    const ys = watch.filter((w) => w.source === "yahoo").map((w) => w.symbol);
    if (ys.length) loadSparks(ys).then(setSparks).catch(() => {});
  }, [watch]);

  return (
    <div>
      <PageHeader title="Watchlist y alertas" subtitle="Los activos que sigues y tus alertas de precio." />
      <Card className="mb-4" pad={false} title={`Watchlist (${watch.length})`}>
        {!watch.length ? (
          <Empty title="Tu watchlist está vacía">Toca la estrella ☆ junto a cualquier activo para seguirlo aquí.</Empty>
        ) : (
          <MarketTable keys={keys} quotes={quotes} sparks={sparks} />
        )}
      </Card>

      <Card
        pad={false}
        title={`Alertas de precio (${alerts.length})`}
      >
        {!alerts.length ? (
          <Empty title="No tienes alertas">Créalas desde la pantalla de cualquier activo.</Empty>
        ) : (
          <ul className="divide-y divide-line/60">
            {alerts.map((a) => {
              const p = quotes[a.key]?.price;
              const dist = p ? (a.price / p - 1) * 100 : null;
              return (
                <li key={a.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <Link href={assetHref(a)} className="w-28 truncate font-medium hover:text-accent">
                    {a.symbol.replace(/USDT$/, "")}
                  </Link>
                  <span className={cx("num", !!a.triggeredAt && "text-zinc-500 line-through")}>
                    {a.condition === "above" ? "Sube a ≥" : "Baja a ≤"} {fmtPrice(a.price)}
                  </span>
                  <span className="num hidden text-muted sm:inline">Actual {fmtPrice(p)}</span>
                  <span className="num ml-auto text-xs text-muted">
                    {a.triggeredAt ? <span className="text-amber-400">Disparada {fmtDate(a.triggeredAt, true)}</span> : dist != null ? `a ${fmtPct(dist)}` : ""}
                  </span>
                  <button onClick={() => removeAlert(a.id)} className="text-muted hover:text-rose-400" aria-label="Eliminar">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <div className="mt-4">
        <PushCard />
      </div>
      <Disclaimer />
    </div>
  );
}
