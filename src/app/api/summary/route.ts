import { getSummary } from "@/lib/server/yahoo";
import { fail, json } from "../_util";

export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol") ?? "";
  if (!symbol) return fail(new Error("Falta symbol"), 400);
  try {
    return json({ summary: await getSummary(symbol) }, 600);
  } catch (e) {
    return fail(e);
  }
}
