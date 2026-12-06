// INVRS: vigila precios cada minuto (pg_cron) y manda Web Push cuando se cumple una alerta
// o el precio llega a una orden pendiente del portafolio demo, aunque la app esté cerrada.
//   GET  → { publicKey } (llave pública VAPID para suscribirse)
//   POST → revisión (solo cron: header x-cron-secret o service role)
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const db = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
type DB = ReturnType<typeof db>;

function authorized(req: Request) {
  const secret = Deno.env.get("CRON_SECRET");
  if (secret && req.headers.get("x-cron-secret") === secret) return true;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return !!service && req.headers.get("authorization") === `Bearer ${service}`;
}

// ---------- VAPID (generadas una vez y guardadas en app_secrets, solo service role) ----------
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function getVapid(d: DB) {
  const read = async () => {
    const { data, error } = await d.from("app_secrets").select("name, value").in("name", ["invrs_vapid_public", "invrs_vapid_private"]);
    if (error) throw new Error(error.message);
    const m = new Map((data ?? []).map((r) => [r.name as string, r.value as string]));
    return m.get("invrs_vapid_public") && m.get("invrs_vapid_private")
      ? { publicKey: m.get("invrs_vapid_public")!, privateKey: m.get("invrs_vapid_private")! }
      : null;
  };
  const have = await read();
  if (have) return have;
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  await d.from("app_secrets").upsert(
    [{ name: "invrs_vapid_public", value: b64url(pub) }, { name: "invrs_vapid_private", value: jwk.d! }],
    { onConflict: "name", ignoreDuplicates: true },
  );
  const stored = await read();
  if (!stored) throw new Error("No se pudieron guardar las llaves VAPID");
  return stored;
}

// ---------- Precios ----------
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
async function cryptoPrices(symbols: string[]) {
  const out = new Map<string, number>();
  if (!symbols.length) return out;
  const r = await fetch(`https://data-api.binance.vision/api/v3/ticker/price?symbols=${encodeURIComponent(JSON.stringify(symbols))}`);
  if (r.ok) for (const t of await r.json()) out.set(t.symbol, Number(t.price));
  return out;
}
async function yahooPrices(symbols: string[]) {
  const out = new Map<string, number>();
  await Promise.all(
    symbols.map(async (s) => {
      try {
        const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=1d&interval=1d`, { headers: { "User-Agent": UA } });
        if (!r.ok) return;
        const p = (await r.json())?.chart?.result?.[0]?.meta?.regularMarketPrice;
        if (typeof p === "number") out.set(s, p);
      } catch { /* ignore */ }
    }),
  );
  return out;
}

// ---------- Revisión ----------
interface Meta { key: string; source: "crypto" | "yahoo"; symbol: string; name: string; currency: string }
interface Alert extends Meta { id: string; condition: "above" | "below"; price: number; triggeredAt?: number }
interface Order extends Meta { id: string; side: "buy" | "sell"; type: "limit" | "stop"; price: number; qty: number; label?: string }
interface Item { user: string; id: string; meta: Meta; hit: (p: number) => boolean; msg: (p: number) => { title: string; body: string } }

const fmt = (n: number, cur: string) => {
  const d = n >= 1000 ? 2 : n >= 1 ? 2 : 6;
  return `${new Intl.NumberFormat("es-MX", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n)} ${cur === "USDT" ? "USD" : cur}`;
};
const short = (m: Meta) => (m.source === "crypto" ? m.symbol.replace(/USDT$/, "") : m.symbol);
const href = (m: Meta) => `/activo/${m.source === "crypto" ? "cripto" : "bolsa"}/${encodeURIComponent(m.symbol)}`;

async function check(d: DB) {
  const { data: subs, error: se } = await d.from("invrs_push_subscriptions").select("endpoint, user_id, subscription");
  if (se) throw se;
  if (!subs?.length) return { users: 0, items: 0, sent: 0 };
  const users = [...new Set(subs.map((s) => s.user_id as string))];

  const { data: rows, error } = await d.from("invrs_user_state").select("user_id, key, value").in("user_id", users).like("key", "portfolio:%");
  if (error) throw error;

  const items: Item[] = [];
  for (const r of rows ?? []) {
    const st = (r.value as { state?: { alerts?: Alert[]; orders?: Order[] } })?.state ?? {};
    const profile = String(r.key).slice("portfolio:".length);
    const tag = profile === "Principal" ? "" : ` (${profile})`;
    for (const a of st.alerts ?? []) {
      if (a.triggeredAt) continue;
      items.push({
        user: r.user_id, id: `alert:${a.id}`, meta: a,
        hit: (p) => (a.condition === "above" ? p >= a.price : p <= a.price),
        msg: (p) => ({
          title: `🔔 ${short(a)} ${a.condition === "above" ? "subió a" : "bajó a"} ${fmt(p, a.currency)}`,
          body: `Tu alerta: ${a.condition === "above" ? "≥" : "≤"} ${fmt(a.price, a.currency)}${tag}`,
        }),
      });
    }
    for (const o of st.orders ?? []) {
      const hit = (p: number) => (o.type === "limit" ? (o.side === "buy" ? p <= o.price : p >= o.price) : o.side === "buy" ? p >= o.price : p <= o.price);
      const kind = o.label ?? `${o.type === "limit" ? "Límite" : "Stop"} de ${o.side === "buy" ? "compra" : "venta"}`;
      items.push({
        user: r.user_id, id: `order:${o.id}`, meta: o, hit,
        msg: (p) => ({
          title: `📈 ${short(o)}: tu orden ${kind} llegó a su precio`,
          body: `Precio ${fmt(p, o.currency)} (objetivo ${fmt(o.price, o.currency)}). Se ejecuta en el demo al abrir INVRS${tag}.`,
        }),
      });
    }
  }
  if (!items.length) return { users: users.length, items: 0, sent: 0 };

  const { data: sentRows } = await d.from("invrs_push_sent").select("user_id, item_id").in("user_id", users);
  const already = new Set((sentRows ?? []).map((s) => `${s.user_id}|${s.item_id}`));
  const todo = items.filter((i) => !already.has(`${i.user}|${i.id}`));
  if (!todo.length) return { users: users.length, items: items.length, sent: 0 };

  const cs = [...new Set(todo.filter((i) => i.meta.source === "crypto").map((i) => i.meta.symbol))];
  const ys = [...new Set(todo.filter((i) => i.meta.source !== "crypto").map((i) => i.meta.symbol))];
  const [cp, yp] = await Promise.all([cryptoPrices(cs), yahooPrices(ys)]);

  const hits = todo.flatMap((i) => {
    const p = (i.meta.source === "crypto" ? cp : yp).get(i.meta.symbol);
    return p !== undefined && i.hit(p) ? [{ ...i, price: p }] : [];
  });
  if (!hits.length) return { users: users.length, items: items.length, sent: 0 };

  const vapid = await getVapid(d);
  const subsByUser = new Map<string, typeof subs>();
  for (const s of subs) subsByUser.set(s.user_id, [...(subsByUser.get(s.user_id) ?? []), s]);
  const gone: string[] = [];
  let sent = 0;
  for (const h of hits) {
    const m = h.msg(h.price);
    await Promise.all(
      (subsByUser.get(h.user) ?? []).map(async (s) => {
        try {
          await webpush.sendNotification(s.subscription, JSON.stringify({ ...m, tag: h.id, url: href(h.meta) }), {
            vapidDetails: { subject: "https://invrs.vercel.app", publicKey: vapid.publicKey, privateKey: vapid.privateKey },
            TTL: 3600,
            urgency: "high",
          });
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) gone.push(s.endpoint);
          else console.error("webpush", code, (e as Error).message);
        }
      }),
    );
  }
  await d.from("invrs_push_sent").upsert(hits.map((h) => ({ user_id: h.user, item_id: h.id })), { onConflict: "user_id,item_id", ignoreDuplicates: true });
  if (gone.length) await d.from("invrs_push_subscriptions").delete().in("endpoint", gone);
  // Limpieza: marcas de más de 30 días.
  await d.from("invrs_push_sent").delete().lt("sent_at", new Date(Date.now() - 30 * 86400_000).toISOString());
  return { users: users.length, items: items.length, hits: hits.length, sent, removed: gone.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method === "GET") return json({ publicKey: (await getVapid(db())).publicKey });
    if (!authorized(req)) return json({ error: "unauthorized" }, 401);
    return json({ ok: true, ...(await check(db())) });
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String(e) }, 500);
  }
});
