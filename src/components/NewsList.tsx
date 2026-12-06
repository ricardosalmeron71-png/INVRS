"use client";
import type { NewsItem } from "@/lib/types";
import { timeAgo } from "@/lib/format";
import { Empty, Spinner } from "./ui";

export function NewsList({ news, limit, emptyText = "Sin noticias recientes." }: { news: NewsItem[] | null; limit?: number; emptyText?: string }) {
  if (news === null) return <Spinner label="Cargando noticias…" />;
  if (!news.length) return <Empty title={emptyText} />;
  return (
    <ul className="divide-y divide-line/60">
      {news.slice(0, limit).map((n) => (
        <li key={n.link}>
          <a href={n.link} target="_blank" rel="noreferrer" className="flex gap-3 py-2.5 hover:opacity-80">
            {n.thumbnail && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={n.thumbnail} alt="" className="h-14 w-20 shrink-0 rounded object-cover" loading="lazy" />
            )}
            <div className="min-w-0">
              <div className="line-clamp-2 text-sm">{n.title}</div>
              <div className="mt-1 text-xs text-muted">
                {n.publisher}
                {n.time ? ` · ${timeAgo(n.time)}` : ""}
              </div>
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}
