import { search } from "@/lib/server/yahoo";
import { fail, json } from "../_util";

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 60).trim();
  if (!q) return json({ results: [] });
  try {
    const { results } = await search(q);
    return json({ results }, 300);
  } catch (e) {
    return fail(e);
  }
}
