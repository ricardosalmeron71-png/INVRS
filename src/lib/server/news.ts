import "server-only";
import type { NewsItem } from "../types";
import { search } from "./yahoo";

/** Free, keyless news: Yahoo Finance search + Yahoo per-ticker RSS + public crypto RSS feeds. */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const cache = new Map<string, { exp: number; value: NewsItem[] }>();
async function cached(key: string, ttl: number, fn: () => Promise<NewsItem[]>) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.value;
  const value = await fn().catch(() => [] as NewsItem[]);
  cache.set(key, { exp: Date.now() + (value.length ? ttl : 60_000), value });
  return value;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, e) => ENTITIES[e.toLowerCase()] ?? m)
    .trim();
}

function tag(item: string, name: string) {
  const m = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]) : "";
}

export async function fetchRss(url: string, publisher?: string): Promise<NewsItem[]> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml" }, cache: "no-store" });
  if (!r.ok) return [];
  const xml = await r.text();
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  return items
    .map((it) => {
      const thumb = it.match(/<media:(?:content|thumbnail)[^>]*url="([^"]+)"/i)?.[1] ?? it.match(/<enclosure[^>]*url="([^"]+)"/i)?.[1];
      return {
        title: tag(it, "title"),
        link: tag(it, "link") || tag(it, "guid"),
        publisher: publisher ?? (tag(it, "source") || "Yahoo Finance"),
        time: Date.parse(tag(it, "pubDate")) || 0,
        thumbnail: thumb,
      };
    })
    .filter((n) => n.title && /^https?:\/\//.test(n.link));
}

export function yahooRss(symbols: string[]) {
  const s = symbols.slice(0, 10).join(",");
  return cached(`yrss:${s}`, 10 * 60_000, () =>
    fetchRss(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(s)}&region=US&lang=en-US`),
  );
}

const CRYPTO_FEEDS: [string, string][] = [
  ["https://cointelegraph.com/rss", "Cointelegraph"],
  ["https://decrypt.co/feed", "Decrypt"],
  ["https://www.theblock.co/rss.xml", "The Block"],
];

export function cryptoFeeds() {
  return cached("crypto-feeds", 10 * 60_000, async () => {
    const all = await Promise.all(CRYPTO_FEEDS.map(([u, p]) => fetchRss(u, p).catch(() => [])));
    return all.flat();
  });
}

function merge(...lists: NewsItem[][]): NewsItem[] {
  const seen = new Set<string>();
  const out: NewsItem[] = [];
  for (const n of lists.flat()) {
    const k = n.title.toLowerCase().replace(/\W+/g, "").slice(0, 60);
    if (seen.has(k) || seen.has(n.link)) continue;
    seen.add(k);
    seen.add(n.link);
    out.push(n);
  }
  return out.sort((a, b) => b.time - a.time);
}

/** News for one asset. For crypto, `symbol` is the base asset (e.g. BTC) and `name` its full name. */
export async function assetNews(opts: { symbol: string; crypto: boolean; name?: string }): Promise<NewsItem[]> {
  const { symbol, crypto, name } = opts;
  if (crypto) {
    const ysym = `${symbol}-USD`;
    const [rss, s, feeds] = await Promise.all([
      yahooRss([ysym]),
      search(ysym, 10).then((r) => r.news).catch(() => []),
      cryptoFeeds(),
    ]);
    const words = [symbol, name].filter((w): w is string => !!w && w.length >= 3).map((w) => w.toLowerCase());
    const re = words.length ? new RegExp(`\\b(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i") : null;
    const related = re ? feeds.filter((n) => re.test(n.title)) : [];
    return merge(rss, s, related).slice(0, 20);
  }
  const [s, rss] = await Promise.all([search(symbol, 10).then((r) => r.news).catch(() => []), yahooRss([symbol])]);
  return merge(s, rss).slice(0, 20);
}

export const NEWS_SECTIONS: Record<string, { label: string; symbols?: string[]; crypto?: boolean }> = {
  mercados: { label: "Mercados EE. UU.", symbols: ["^GSPC", "^DJI", "^IXIC", "SPY", "QQQ"] },
  cripto: { label: "Cripto", crypto: true },
  mexico: { label: "México", symbols: ["^MXX", "WALMEX.MX", "AMXB.MX", "GFNORTEO.MX", "FEMSAUBD.MX", "GMEXICOB.MX", "CEMEXCPO.MX", "MXN=X"] },
  tecnologia: { label: "Tecnología", symbols: ["AAPL", "MSFT", "NVDA", "GOOGL", "META", "AMZN", "TSLA"] },
  materias: { label: "Materias primas", symbols: ["GC=F", "CL=F", "SI=F", "NG=F"] },
  divisas: { label: "Divisas", symbols: ["EURUSD=X", "MXN=X", "JPY=X", "DX-Y.NYB"] },
};

export async function sectionNews(section: string): Promise<NewsItem[]> {
  const def = NEWS_SECTIONS[section];
  if (!def) return [];
  if (def.crypto) {
    const [feeds, rss] = await Promise.all([cryptoFeeds(), yahooRss(["BTC-USD", "ETH-USD", "SOL-USD"])]);
    return merge(feeds, rss).slice(0, 40);
  }
  const syms = def.symbols!;
  const [rss, ...searches] = await Promise.all([
    yahooRss(syms),
    ...syms.slice(0, 3).map((s) => search(s, 10).then((r) => r.news).catch(() => [])),
  ]);
  return merge(rss, ...searches).slice(0, 40);
}

export async function symbolsNews(symbols: string[]): Promise<NewsItem[]> {
  const ys = symbols.filter((s) => !s.endsWith("USDT"));
  const cs = symbols.filter((s) => s.endsWith("USDT")).map((s) => `${s.replace(/USDT$/, "")}-USD`);
  const all = [...ys, ...cs].slice(0, 20);
  const chunks: string[][] = [];
  for (let i = 0; i < all.length; i += 8) chunks.push(all.slice(i, i + 8));
  const lists = await Promise.all(chunks.map((c) => yahooRss(c)));
  return merge(...lists).slice(0, 40);
}
