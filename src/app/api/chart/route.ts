import { getChart } from "@/lib/server/yahoo";
import { fail, json } from "../_util";

const RANGES = new Set(["1d", "5d", "1mo", "3mo", "6mo", "ytd", "1y", "2y", "5y", "10y", "max"]);
const INTERVALS = new Set(["1m", "2m", "5m", "15m", "30m", "60m", "90m", "1h", "1d", "5d", "1wk", "1mo", "3mo"]);

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const symbol = p.get("symbol") ?? "";
  const range = p.get("range") ?? "1y";
  const interval = p.get("interval") ?? "1d";
  if (!symbol || !RANGES.has(range) || !INTERVALS.has(interval)) return fail(new Error("Parámetros inválidos"), 400);
  try {
    return json(await getChart(symbol, range, interval));
  } catch (e) {
    return fail(e);
  }
}
