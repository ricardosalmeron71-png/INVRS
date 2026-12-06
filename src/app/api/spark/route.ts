import { getSparks } from "@/lib/server/yahoo";
import { fail, json, symbolsParam } from "../_util";

export async function GET(req: Request) {
  const symbols = symbolsParam(req);
  try {
    return json({ sparks: await getSparks(symbols) }, 60);
  } catch (e) {
    return fail(e);
  }
}
