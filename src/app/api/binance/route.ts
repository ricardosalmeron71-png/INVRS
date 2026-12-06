import { fail } from "../_util";

/**
 * Read-only relay for the user's own Binance account.
 *
 * Browsers can't call Binance's private API directly (CORS rejects the X-MBX-APIKEY header),
 * so the page signs each request locally with the user's secret (WebCrypto HMAC) and this
 * route only forwards the already-signed query plus the public API key. The secret never
 * reaches the server, nothing is stored or logged, and only the read-only endpoints below
 * can be reached — no orders, transfers or withdrawals are possible through this route.
 *
 * Binance blocks requests from some countries (e.g. the US, HTTP 451), so this route must run
 * in an allowed region: locally from Mexico, or on Vercel with `vercel.json` regions = gru1.
 */

const ALLOWED: Record<string, "GET" | "POST"> = {
  "/api/v3/time": "GET",
  "/api/v3/account": "GET",
  "/api/v3/myTrades": "GET",
  "/api/v3/openOrders": "GET",
  "/sapi/v1/account/apiRestrictions": "GET",
  "/sapi/v1/accountSnapshot": "GET",
  "/sapi/v1/asset/get-funding-asset": "POST", // read-only despite the POST verb
  "/sapi/v1/simple-earn/flexible/position": "GET",
  "/sapi/v1/simple-earn/locked/position": "GET",
  "/sapi/v1/capital/deposit/hisrec": "GET",
  "/sapi/v1/capital/withdraw/history": "GET",
  "/sapi/v1/fiat/orders": "GET",
  "/sapi/v1/fiat/payments": "GET",
};

const HOSTS = ["https://api.binance.com", "https://api1.binance.com", "https://api2.binance.com", "https://api3.binance.com"];

export async function POST(req: Request) {
  let body: { path?: string; query?: string; apiKey?: string };
  try {
    body = await req.json();
  } catch {
    return fail(new Error("Solicitud inválida"), 400);
  }
  const { path = "", query = "", apiKey = "" } = body;
  const method = ALLOWED[path];
  if (!method) return fail(new Error("Endpoint no permitido (solo lectura)"), 403);
  if (path !== "/api/v3/time" && !/^[A-Za-z0-9]{20,128}$/.test(apiKey)) return fail(new Error("API key inválida"), 400);
  if (query.length > 2000 || /[\s#]/.test(query)) return fail(new Error("Consulta inválida"), 400);

  let last: Response | null = null;
  for (const host of HOSTS) {
    try {
      const r = await fetch(`${host}${path}${query ? `?${query}` : ""}`, {
        method,
        headers: apiKey ? { "X-MBX-APIKEY": apiKey } : {},
        cache: "no-store",
      });
      // Only retry on network-level/5xx problems; auth or restriction errors are final.
      if (r.status >= 500 && r.status !== 503) {
        last = r;
        continue;
      }
      const text = await r.text();
      if (r.status === 451)
        return Response.json(
          { error: "REGION_BLOQUEADA", message: "Binance no permite conexiones desde la región del servidor de esta app (por ejemplo EE. UU.)." },
          { status: 451 },
        );
      return new Response(text, { status: r.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    } catch (e) {
      last = null;
      if (host === HOSTS[HOSTS.length - 1]) return fail(e);
    }
  }
  return fail(new Error(`Binance no disponible${last ? ` (${last.status})` : ""}`));
}
