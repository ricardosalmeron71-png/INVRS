"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { searchAssets } from "@/lib/data";
import { assetHref, type SearchResult } from "@/lib/types";
import { AssetBadge, cx } from "./ui";

export function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 10);
    else {
      setQ("");
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    if (!q.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    const id = setTimeout(() => {
      searchAssets(q)
        .then((r) => {
          setResults(r);
          setActive(0);
        })
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(id);
  }, [q]);

  const go = (r: SearchResult) => {
    onClose();
    router.push(assetHref(r));
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-3 pt-[10vh] backdrop-blur-sm" onClick={onClose}>
      <div className="card w-full max-w-xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="h-4 w-4 text-muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, results.length - 1));
              if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
              if (e.key === "Enter" && results[active]) go(results[active]);
            }}
            placeholder="Busca: bitcoin, AAPL, Walmex, oro, EURUSD…"
            className="w-full bg-transparent py-4 text-sm outline-none placeholder:text-zinc-600"
          />
          <button onClick={onClose} className="text-muted hover:text-white" aria-label="Cerrar">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="scrollbar-thin max-h-[60vh] overflow-y-auto">
          {loading && <div className="px-4 py-3 text-sm text-muted">Buscando…</div>}
          {!loading && q && !results.length && <div className="px-4 py-3 text-sm text-muted">Sin resultados</div>}
          {!q && (
            <div className="px-4 py-4 text-sm text-muted">
              Busca cualquier acción, cripto, ETF, índice, divisa o materia prima del mundo.
              <div className="mt-1 text-xs text-zinc-600">Atajo: Ctrl/⌘ + K</div>
            </div>
          )}
          {results.map((r, i) => (
            <button
              key={`${r.source}:${r.symbol}`}
              onClick={() => go(r)}
              onMouseEnter={() => setActive(i)}
              className={cx("flex w-full items-center gap-3 px-4 py-2.5 text-left", i === active && "bg-panel-2")}
            >
              <AssetBadge symbol={r.symbol} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{r.name}</div>
                <div className="truncate text-xs text-muted">
                  {r.symbol} · {r.exchange}
                </div>
              </div>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">{r.type}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
