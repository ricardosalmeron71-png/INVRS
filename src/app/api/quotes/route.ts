import { getQuotes } from "@/lib/server/yahoo";
import { fail, json, symbolsParam } from "../_util";

export async function GET(req: Request) {
  const symbols = symbolsParam(req);
  if (!symbols.length) return json({ quotes: [] });
  try {
    return json({ quotes: await getQuotes(symbols) });
  } catch (e) {
    return fail(e);
  }
}
