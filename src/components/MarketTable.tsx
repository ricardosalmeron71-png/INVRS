"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Star } from "lucide-react";
import type { Quote } from "@/lib/types";
import { assetHref, parseKey } from "@/lib/types";
import { ALL_LABELS, cryptoName } from "@/lib/markets";
import { fmtCompact, fmtPrice, tone } from "@/lib/format";
import { usePortfolio } from "@/store/portfolio";
import type { AssetMeta } from "@/lib/trading";
import { Sparkline } from "./Charts";
import { AssetBadge, Change, cx, FlashNumber } from "./ui";

export function displayName(q: Pick<Quote, "symbol" | "name" | "source">) {
  if (q.source === "crypto") return cryptoName(q.symbol);
  return ALL_LABELS[q.symbol] ?? q.name ?? q.symbol;
}

export function metaFromQuote(q: Quote): AssetMeta {
  return { key: q.key, source: q.source, symbol: q.symbol, name: displayName(q), currency: q.currency || "USD" };
}

export function WatchButton({ meta, className }: { meta: AssetMeta; className?: string }) {
  const on = usePortfolio((s) => s.watchlist.some((w) => w.key === meta.key));
  const toggle = usePortfolio((s) => s.toggleWatch);
  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(meta);
      }}
      title={on ? "Quitar de watchlist" : "Agregar a watchlist"}
      aria-label={on ? "Quitar de watchlist" : "Agregar a watchlist"}
      className={cx("rounded p-1 transition hover:bg-zinc-800", className)}
    >
      <Star className={cx("h-4 w-4", on ? "fill-amber-400 text-amber-400" : "text-zinc-600")} />
    </button>
  );
}

type SortKey = "rank" | "name" | "price" | "changePct" | "volume" | "marketCap";

export function MarketTable({
  keys,
  quotes,
  sparks = {},
  showVolume = true,
  showCap = true,
  showRange = true,
  compact = false,
}: {
  keys: string[];
  quotes: Record<string, Quote | undefined>;
  sparks?: Record<string, number[]>;
  showVolume?: boolean;
  showCap?: boolean;
  showRange?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "rank", dir: 1 });
  const rows = useMemo(() => {
    const list = keys.map((k, i) => ({ k, i, q: quotes[k] }));
    if (sort.k === "rank") return sort.dir === 1 ? list : list.slice().reverse();
    const val = (r: (typeof list)[number]): number | string => {
      const q = r.q;
      if (!q) return -Infinity;
      if (sort.k === "name") return displayName(q).toLowerCase();
      if (sort.k === "volume") return (q.quoteVolume ?? (q.volume ?? 0) * q.price) || 0;
      return (q[sort.k as "price" | "changePct" | "marketCap"] as number | undefined) ?? -Infinity;
    };
    return list.slice().sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir;
    });
  }, [keys, quotes, sort]);

  const th = (k: SortKey, label: string, cls = "") => (
    <th className={cx("cursor-pointer select-none px-3 py-2 font-medium hover:text-zinc-200", cls)} onClick={() => setSort((s) => ({ k, dir: s.k === k ? (-s.dir as 1 | -1) : k === "name" ? 1 : -1 }))}>
      <span className="inline-flex items-center gap-1">
        {label}
        {sort.k === k && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </span>
    </th>
  );

  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="text-left text-xs text-muted">
          <tr className="border-b border-line">
            {!compact && th("rank", "#", "w-10")}
            {th("name", "Activo")}
            {th("price", "Precio", "text-right")}
            {th("changePct", "Cambio", "text-right")}
            {showRange && <th className="hidden px-3 py-2 text-right font-medium lg:table-cell">Rango día</th>}
            {showVolume && th("volume", "Volumen", "hidden text-right md:table-cell")}
            {showCap && th("marketCap", "Cap. mercado", "hidden text-right xl:table-cell")}
            {!compact && <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">5 días</th>}
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ k, i, q }) => {
            const ref = parseKey(k);
            const href = assetHref(ref);
            return (
              <tr key={k} onClick={() => router.push(href)} className="cursor-pointer border-b border-line/50 hover:bg-panel-2">
                {!compact && <td className="num px-3 py-2.5 text-xs text-muted">{i + 1}</td>}
                <td className="px-3 py-2.5">
                  <Link href={href} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                    <AssetBadge symbol={ref.symbol} />
                    <span className="min-w-0">
                      <span className="block max-w-[180px] truncate font-medium sm:max-w-[260px]">{q ? displayName(q) : ref.symbol}</span>
                      <span className="block text-xs text-muted">
                        {ref.symbol.replace(/USDT$/, "")}
                        {q?.currency && q.currency !== "USD" && ref.source !== "crypto" ? ` · ${q.currency}` : ""}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-2.5 text-right">{q ? <FlashNumber value={q.price}>{fmtPrice(q.price)}</FlashNumber> : <span className="text-zinc-700">…</span>}</td>
                <td className="px-3 py-2.5 text-right">
                  <Change pct={q?.changePct} />
                </td>
                {showRange && (
                  <td className="hidden px-3 py-2.5 lg:table-cell">
                    <DayRange q={q} />
                  </td>
                )}
                {showVolume && (
                  <td className="num hidden px-3 py-2.5 text-right text-muted md:table-cell">
                    {q ? fmtCompact(q.quoteVolume ?? (q.volume ? q.volume * q.price : undefined)) : ""}
                  </td>
                )}
                {showCap && <td className="num hidden px-3 py-2.5 text-right text-muted xl:table-cell">{fmtCompact(q?.marketCap)}</td>}
                {!compact && (
                  <td className="hidden px-3 py-2.5 sm:table-cell">
                    <div className="flex justify-end">
                      <Sparkline data={sparks[ref.symbol] ?? []} width={90} height={28} />
                    </div>
                  </td>
                )}
                <td className="px-1">{q && <WatchButton meta={metaFromQuote(q)} />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DayRange({ q }: { q?: Quote }) {
  if (!q?.high || !q.low || q.high === q.low) return null;
  const pos = ((q.price - q.low) / (q.high - q.low)) * 100;
  return (
    <div className="ml-auto w-28">
      <div className="relative h-1 rounded bg-zinc-800">
        <div className="absolute top-1/2 h-2.5 w-0.5 -translate-y-1/2 bg-zinc-200" style={{ left: `${Math.max(0, Math.min(100, pos))}%` }} />
      </div>
      <div className="num mt-1 flex justify-between text-[10px] text-zinc-500">
        <span>{fmtPrice(q.low)}</span>
        <span>{fmtPrice(q.high)}</span>
      </div>
    </div>
  );
}

export function Heatmap({ keys, quotes }: { keys: string[]; quotes: Record<string, Quote | undefined> }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
      {keys.map((k) => {
        const q = quotes[k];
        const ref = parseKey(k);
        const p = q?.changePct ?? 0;
        const a = Math.min(Math.abs(p) / 5, 1) * 0.75 + 0.1;
        const bg = !q ? "rgba(39,39,42,0.5)" : p >= 0 ? `rgba(16,185,129,${a})` : `rgba(244,63,94,${a})`;
        return (
          <Link key={k} href={assetHref(ref)} className="rounded-lg p-3 transition hover:brightness-125" style={{ background: bg }}>
            <div className="truncate text-sm font-semibold">{ref.symbol.replace(/USDT$/, "")}</div>
            <div className="truncate text-xs text-white/70">{q ? displayName(q) : ""}</div>
            <div className="num mt-2 text-sm font-semibold">{q ? `${p > 0 ? "+" : ""}${p.toFixed(2)}%` : "…"}</div>
            <div className="num text-xs text-white/70">{q ? fmtPrice(q.price) : ""}</div>
          </Link>
        );
      })}
    </div>
  );
}

export function MoversList({ quotes, title, dir }: { quotes: Quote[]; title: string; dir: "up" | "down" }) {
  const list = quotes
    .filter((q) => Number.isFinite(q.changePct))
    .sort((a, b) => (dir === "up" ? b.changePct - a.changePct : a.changePct - b.changePct))
    .slice(0, 5);
  return (
    <div>
      <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{title}</div>
      <ul className="space-y-1">
        {list.map((q) => (
          <li key={q.key}>
            <Link href={assetHref(q)} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-panel-2">
              <span className="w-16 truncate text-sm font-medium">{q.symbol.replace(/USDT$/, "")}</span>
              <span className="flex-1 truncate text-xs text-muted">{displayName(q)}</span>
              <span className="num text-sm">{fmtPrice(q.price)}</span>
              <span className={cx("num w-16 text-right text-sm", tone(q.changePct))}>
                {q.changePct > 0 ? "+" : ""}
                {q.changePct.toFixed(2)}%
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
