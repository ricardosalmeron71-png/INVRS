import { assetNews, sectionNews, symbolsNews } from "@/lib/server/news";
import { fail, json, symbolsParam } from "../_util";

/**
 * GET /api/news?symbol=AAPL                 → news for one asset
 * GET /api/news?symbol=BTC&crypto=1&name=Bitcoin
 * GET /api/news?section=mexico              → curated market section
 * GET /api/news?symbols=AAPL,BTCUSDT        → news for a list (watchlist / portfolio)
 */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  try {
    const section = p.get("section");
    if (section) return json({ news: await sectionNews(section) }, 300);
    const list = symbolsParam(req);
    if (list.length) return json({ news: await symbolsNews(list) }, 300);
    const symbol = (p.get("symbol") ?? "").slice(0, 30).trim();
    if (!symbol) return json({ news: [] });
    const news = await assetNews({ symbol, crypto: p.get("crypto") === "1", name: p.get("name")?.slice(0, 40) ?? undefined });
    return json({ news }, 300);
  } catch (e) {
    return fail(e);
  }
}
