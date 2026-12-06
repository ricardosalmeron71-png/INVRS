"use client";
import { useEffect, useRef, useState } from "react";
import { searchAssets } from "@/lib/data";
import type { SearchResult, Source } from "@/lib/types";
import { AssetBadge, cx } from "./ui";

export interface PickedAsset {
  source: Source;
  symbol: string;
  name: string;
}

export const QUICK_ASSETS: PickedAsset[] = [
  { source: "crypto", symbol: "BTCUSDT", name: "Bitcoin" },
  { source: "crypto", symbol: "ETHUSDT", name: "Ethereum" },
  { source: "yahoo", symbol: "SPY", name: "S&P 500 (SPY)" },
  { source: "yahoo", symbol: "QQQ", name: "Nasdaq 100 (QQQ)" },
  { source: "yahoo", symbol: "AAPL", name: "Apple" },
  { source: "yahoo", symbol: "NVDA", name: "NVIDIA" },
  { source: "yahoo", symbol: "GLD", name: "Oro (GLD)" },
  { source: "yahoo", symbol: "WALMEX.MX", name: "Walmex" },
];

export function AssetPicker({ value, onChange, label = "Activo" }: { value: PickedAsset; onChange: (a: PickedAsset) => void; label?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q.trim()) return setResults([]);
    const id = setTimeout(() => searchAssets(q).then(setResults).catch(() => {}), 250);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    const h = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  return (
    <div ref={box} className="relative">
      <span className="mb-1 block text-xs text-muted">{label}</span>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2 rounded-lg border border-line bg-panel-2 px-3 py-1.5 text-left text-sm hover:border-zinc-600">
        <AssetBadge symbol={value.symbol} />
        <span className="min-w-0">
          <span className="block truncate">{value.name}</span>
          <span className="block text-xs text-muted">{value.symbol}</span>
        </span>
      </button>
      {open && (
        <div className="card absolute z-40 mt-1 w-full min-w-[280px] overflow-hidden shadow-2xl">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" className="w-full border-b border-line bg-transparent px-3 py-2.5 text-sm outline-none" />
          <div className="scrollbar-thin max-h-72 overflow-y-auto">
            {(q ? results : QUICK_ASSETS.map((a) => ({ ...a, type: a.source === "crypto" ? "Cripto" : "", exchange: "" }))).map((r) => (
              <button
                key={`${r.source}:${r.symbol}`}
                className={cx("flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-panel-2")}
                onClick={() => {
                  onChange({ source: r.source, symbol: r.symbol, name: r.name });
                  setOpen(false);
                  setQ("");
                }}
              >
                <AssetBadge symbol={r.symbol} />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span className="text-xs text-muted">{r.symbol}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
