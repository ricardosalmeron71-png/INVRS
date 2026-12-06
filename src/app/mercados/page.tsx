"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { MARKETS } from "@/lib/markets";
import { fetchCryptoTickers } from "@/lib/binance";
import { usePrices, useLiveQuotes } from "@/store/prices";
import { displayName } from "@/components/MarketTable";
import { Card, Change, Disclaimer, PageHeader } from "@/components/ui";
import { fmtPct, fmtPrice, tone } from "@/lib/format";
import { assetHref, parseKey } from "@/lib/types";

const PREVIEW = 6;

export default function MarketsIndex() {
  const [cryptoKeys, setCryptoKeys] = useState<string[]>([]);
  useEffect(() => {
    fetchCryptoTickers()
      .then((qs) => {
        const top = qs.slice(0, PREVIEW);
        usePrices.getState().merge(top);
        setCryptoKeys(top.map((q) => q.key));
      })
      .catch(() => {});
  }, []);
  const groups = useMemo(
    () =>
      MARKETS.map((m) => ({
        m,
        keys: m.source === "crypto" ? cryptoKeys : m.symbols.slice(0, PREVIEW).map((s) => `yahoo:${s}`),
      })),
    [cryptoKeys],
  );
  const quotes = useLiveQuotes(groups.flatMap((g) => g.keys));

  return (
    <div>
      <PageHeader title="Mercados" subtitle="Todos los mercados del mundo, cada uno en su propia pantalla. Elige uno para ver la lista completa." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map(({ m, keys }) => {
          const qs = keys.map((k) => quotes[k]).filter(Boolean);
          const avg = qs.length ? qs.reduce((a, q) => a + (q!.changePct || 0), 0) / qs.length : null;
          return (
            <Card
              key={m.slug}
              pad={false}
              title={
                <Link href={`/mercados/${m.slug}`} className="hover:text-accent">
                  {m.name}
                </Link>
              }
              action={<span className={`num text-xs ${tone(avg)}`}>Prom. {fmtPct(avg)}</span>}
            >
              <ul>
                {keys.map((k) => {
                  const q = quotes[k];
                  const ref = parseKey(k);
                  return (
                    <li key={k}>
                      <Link href={assetHref(ref)} className="flex items-center gap-2 border-b border-line/40 px-4 py-2 text-sm hover:bg-panel-2">
                        <span className="min-w-0 flex-1 truncate">{q ? displayName(q) : ref.symbol}</span>
                        <span className="num text-zinc-300">{q ? fmtPrice(q.price) : "…"}</span>
                        <span className="w-20 text-right">
                          <Change pct={q?.changePct} />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Link href={`/mercados/${m.slug}`} className="flex items-center justify-center gap-1 py-2.5 text-xs text-accent hover:underline">
                Ver {m.source === "crypto" ? "top 100" : `los ${m.symbols.length}`} <ChevronRight className="h-3 w-3" />
              </Link>
            </Card>
          );
        })}
      </div>
      <Disclaimer />
    </div>
  );
}
