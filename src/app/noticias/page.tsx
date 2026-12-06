"use client";
import { useEffect, useMemo, useState } from "react";
import { loadNews } from "@/lib/data";
import type { NewsItem } from "@/lib/types";
import { usePortfolio } from "@/store/portfolio";
import { NewsList } from "@/components/NewsList";
import { Card, Disclaimer, PageHeader, Segmented } from "@/components/ui";

const SECTIONS = [
  { value: "mio", label: "Mis activos" },
  { value: "mercados", label: "Mercados EE. UU." },
  { value: "cripto", label: "Cripto" },
  { value: "mexico", label: "México" },
  { value: "tecnologia", label: "Tecnología" },
  { value: "materias", label: "Materias primas" },
  { value: "divisas", label: "Divisas" },
];

export default function NewsPage() {
  const positions = usePortfolio((s) => s.positions);
  const watch = usePortfolio((s) => s.watchlist);
  const mine = useMemo(
    () => [...new Set([...Object.values(positions).map((p) => p.symbol), ...watch.map((w) => w.symbol)])].filter((s) => !s.startsWith("^")),
    [positions, watch],
  );
  const [section, setSection] = useState(mine.length ? "mio" : "mercados");
  const [news, setNews] = useState<NewsItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    setNews(null);
    const req = section === "mio" ? (mine.length ? loadNews({ symbols: mine }) : Promise.resolve([])) : loadNews({ section });
    req.then((n) => alive && setNews(n)).catch(() => alive && setNews([]));
    return () => {
      alive = false;
    };
  }, [section, mine]);

  return (
    <div className="max-w-4xl">
      <PageHeader title="Noticias" subtitle="Lo último de los mercados, de fuentes financieras públicas (Yahoo Finance, Cointelegraph, Decrypt, The Block). La mayoría están en inglés." />
      <div className="mb-4">
        <Segmented value={section} onChange={setSection} options={SECTIONS} />
      </div>
      <Card>
        <NewsList
          news={news}
          emptyText={section === "mio" && !mine.length ? "Agrega activos a tu watchlist o compra en el demo para ver sus noticias aquí." : "Sin noticias recientes en esta sección."}
        />
      </Card>
      <Disclaimer />
    </div>
  );
}
