// INVRS piloto automático: corre cada 30 s (pg_cron). Para cada usuario con el bot encendido lee su
// configuración (botcfg:<perfil>), baja velas de 1 h y precio en vivo de cada activo, ejecuta un ciclo
// del motor (engine.js, generado desde src/lib/bot/engine.ts; combina velas de 1 h con el análisis
// técnico diario de la app) y guarda el estado (bot:<perfil>).
// Todo con dinero ficticio. Avisa por push cada compra/venta.
//   POST (cron: x-cron-secret)            → todos los bots encendidos
//   POST (usuario: Authorization Bearer)  → solo los bots de ese usuario, ahora mismo
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { ALL_CRYPTO_LIMIT, DEFAULT_CONFIG, newState, step, tradableCrypto } from "./engine.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
type DB = ReturnType<typeof admin>;

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

// deno-lint-ignore no-explicit-any
type Any = any;
interface Daily { time: number; open: number; high: number; low: number; close: number; volume: number }
interface MD { candles: { time: number; high: number; low: number; close: number }[]; price: number; currency: string; fx: number; open: boolean; daily?: Daily[] }

// Daily candles change slowly: keep them 15 min across invocations (the instance may stay warm).
const dailyCache = new Map<string, { exp: number; value: Promise<Daily[] | null> }>();
function cachedDaily(key: string, fn: () => Promise<Daily[] | null>) {
  const hit = dailyCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.value;
  const value = fn().catch(() => null);
  dailyCache.set(key, { exp: Date.now() + 15 * 60_000, value });
  return value;
}

async function cryptoDaily(symbol: string): Promise<Daily[] | null> {
  const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1d&limit=400`);
  if (!r.ok) return null;
  const k: Any[] = await r.json();
  return k.map((x) => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] }));
}

async function yahooDaily(symbol: string): Promise<Daily[] | null> {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1d`, { headers: { "User-Agent": UA } });
  if (!r.ok) return null;
  const res = (await r.json())?.chart?.result?.[0];
  const q = res?.indicators?.quote?.[0] ?? {};
  const ts: number[] = res?.timestamp ?? [];
  return ts
    .map((t, i) => ({ time: t, open: q.open?.[i], high: q.high?.[i], low: q.low?.[i], close: q.close?.[i], volume: q.volume?.[i] ?? 0 }))
    .filter((c) => c.close != null && c.high != null && c.low != null && c.open != null);
}

/** Make the last daily candle reflect the live price, like the app's asset page. */
function withLive(daily: Daily[] | null, price: number): Daily[] | undefined {
  if (!daily?.length) return undefined;
  const out = daily.slice();
  const l = out[out.length - 1];
  out[out.length - 1] = { ...l, close: price, high: Math.max(l.high, price), low: Math.min(l.low, price) };
  return out;
}

async function cryptoData(symbol: string): Promise<MD | null> {
  const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1h&limit=300`);
  if (!r.ok) return null;
  const k: Any[] = await r.json();
  const candles = k.map((x) => ({ time: x[0] / 1000, high: +x[2], low: +x[3], close: +x[4] }));
  if (!candles.length) return null;
  const price = candles[candles.length - 1].close;
  const daily = withLive(await cachedDaily(`crypto:${symbol}`, () => cryptoDaily(symbol)), price);
  return { candles, price, currency: "USD", fx: 1, open: true, daily };
}

const fxCache = new Map<string, number>();
async function fxToUsd(cur: string): Promise<number> {
  if (!cur || cur === "USD" || cur === "USDT") return 1;
  if (fxCache.has(cur)) return fxCache.get(cur)!;
  const base = cur === "GBp" || cur === "GBX" ? "GBP" : cur === "ILA" ? "ILS" : cur;
  const div = base !== cur ? 100 : 1;
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${base}USD=X?range=1d&interval=1d`, { headers: { "User-Agent": UA } });
  const p = r.ok ? (await r.json())?.chart?.result?.[0]?.meta?.regularMarketPrice : null;
  const v = typeof p === "number" ? p / div : 0;
  fxCache.set(cur, v);
  return v;
}

async function yahooData(symbol: string): Promise<MD | null> {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=60d&interval=1h`, { headers: { "User-Agent": UA } });
  if (!r.ok) return null;
  const res = (await r.json())?.chart?.result?.[0];
  if (!res) return null;
  const q = res.indicators?.quote?.[0] ?? {};
  const ts: number[] = res.timestamp ?? [];
  const candles = ts
    .map((t, i) => ({ time: t, high: q.high?.[i], low: q.low?.[i], close: q.close?.[i] }))
    .filter((c) => c.close != null && c.high != null && c.low != null);
  const meta = res.meta ?? {};
  const price = typeof meta.regularMarketPrice === "number" ? meta.regularMarketPrice : candles[candles.length - 1]?.close;
  if (!candles.length || !price) return null;
  candles[candles.length - 1] = { ...candles[candles.length - 1], close: price };
  const reg = meta.currentTradingPeriod?.regular;
  const now = Date.now() / 1000;
  const open = !!reg && now >= reg.start && now <= reg.end;
  const fx = await fxToUsd(meta.currency ?? "USD");
  if (!fx) return null;
  const daily = withLive(await cachedDaily(`yahoo:${symbol}`, () => yahooDaily(symbol)), price);
  return { candles, price, currency: meta.currency ?? "USD", fx, open, daily };
}

// "Todas las cripto": the most traded USDT pairs on Binance, refreshed every 10 min.
let topCache: { exp: number; value: Promise<Any[]> } | null = null;
function topCrypto(): Promise<Any[]> {
  if (topCache && topCache.exp > Date.now()) return topCache.value;
  const value = fetch("https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI")
    .then((r) => (r.ok ? r.json() : []))
    .then((rows: Any[]) =>
      rows
        // price barely moves in 24 h = a stablecoin we don't know by name
        .filter((t) => tradableCrypto(t.symbol) && +t.quoteVolume > 0 && (+t.highPrice - +t.lowPrice) / +t.lastPrice > 0.004)
        .sort((a, b) => +b.quoteVolume - +a.quoteVolume)
        .slice(0, ALL_CRYPTO_LIMIT)
        .map((t) => ({ key: `crypto:${t.symbol}`, source: "crypto", symbol: t.symbol, name: t.symbol.replace(/USDT$/, "") })),
    )
    .catch(() => []);
  value.then((list) => {
    if (!list.length) topCache = null; // retry next run instead of waiting 10 min
  });
  topCache = { exp: Date.now() + 10 * 60_000, value };
  return value;
}

const dataCache = new Map<string, Promise<MD | null>>();
function marketData(key: string): Promise<MD | null> {
  if (!dataCache.has(key)) {
    const [source, symbol] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    dataCache.set(key, (source === "crypto" ? cryptoData(symbol) : yahooData(symbol)).catch(() => null));
  }
  return dataCache.get(key)!;
}

async function vapid(d: DB) {
  const { data } = await d.from("app_secrets").select("name, value").in("name", ["invrs_vapid_public", "invrs_vapid_private"]);
  const m = new Map((data ?? []).map((r) => [r.name as string, r.value as string]));
  return m.get("invrs_vapid_public") && m.get("invrs_vapid_private") ? { publicKey: m.get("invrs_vapid_public")!, privateKey: m.get("invrs_vapid_private")! } : null;
}

const money = (v: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(v);
const short = (s: string, source: string) => (source === "crypto" ? s.replace(/USDT$/, "") : s);

async function notify(d: DB, userId: string, trades: Any[]) {
  if (!trades.length) return;
  const { data: subs } = await d.from("invrs_push_subscriptions").select("endpoint, subscription").eq("user_id", userId);
  if (!subs?.length) return;
  const keys = await vapid(d);
  if (!keys) return;
  const gone: string[] = [];
  for (const t of trades) {
    const sym = short(t.symbol, t.source);
    const title =
      t.side === "buy"
        ? `🤖 El bot compró ${sym} por ${money(t.valueUsd)}`
        : `🤖 El bot vendió ${sym}: ${t.realizedUsd >= 0 ? "ganó" : "perdió"} ${money(Math.abs(t.realizedUsd))}`;
    const payload = JSON.stringify({ title, body: t.reason, tag: `bot:${t.id}`, url: "/bot" });
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(s.subscription, payload, {
            vapidDetails: { subject: "https://invrs.vercel.app", publicKey: keys.publicKey, privateKey: keys.privateKey },
            TTL: 3600,
            urgency: "high",
          });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) gone.push(s.endpoint);
        }
      }),
    );
  }
  if (gone.length) await d.from("invrs_push_subscriptions").delete().in("endpoint", gone);
}

async function runBots(d: DB, onlyUser?: string) {
  let q = d.from("invrs_user_state").select("user_id, key, value").like("key", "botcfg:%");
  if (onlyUser) q = q.eq("user_id", onlyUser);
  const { data: cfgs, error } = await q;
  if (error) throw error;
  const active = (cfgs ?? []).filter((c) => c.value?.enabled);
  if (!active.length) return { bots: 0, trades: 0 };

  const stateKeys = active.map((c) => `bot:${String(c.key).slice("botcfg:".length)}`);
  const { data: states } = await d.from("invrs_user_state").select("user_id, key, value").in("user_id", [...new Set(active.map((c) => c.user_id))]).in("key", stateKeys);
  const stateOf = new Map((states ?? []).map((s) => [`${s.user_id}|${s.key}`, s.value]));

  let trades = 0;
  const errors: string[] = [];
  for (const c of active) {
    try {
      const profile = String(c.key).slice("botcfg:".length);
      const cfg = { ...DEFAULT_CONFIG, ...c.value, universe: (c.value.universe ?? DEFAULT_CONFIG.universe).slice(0, 30) };
      if (cfg.allCrypto) {
        const seen = new Set(cfg.universe.map((a: Any) => a.key));
        cfg.universe = [...cfg.universe, ...(await topCrypto()).filter((a) => !seen.has(a.key))];
      }
      const prev = stateOf.get(`${c.user_id}|bot:${profile}`) ?? newState(cfg.startCash);
      if (onlyUser && Date.now() - (prev.lastRun ?? 0) < 10_000) continue; // avoid double runs
      const keys = [...new Set([...cfg.universe.map((a: Any) => a.key), ...Object.keys(prev.positions ?? {})])];
      const data: Record<string, MD> = {};
      await Promise.all(keys.map(async (k) => {
        const m = await marketData(k);
        if (m) data[k] = m;
      }));
      const { state, trades: made } = step(cfg, prev, data);
      const { error: we } = await d.from("invrs_user_state").upsert({ user_id: c.user_id, key: `bot:${profile}`, value: state, updated_at: new Date().toISOString() });
      if (we) throw we;
      trades += made.length;
      if (cfg.notify !== false) await notify(d, c.user_id, made);
    } catch (e) {
      console.error("bot", c.user_id, e);
      errors.push(String(e));
    }
  }
  return { bots: active.length, trades, errors: errors.length ? errors : undefined };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  dataCache.clear();
  fxCache.clear();
  const d = admin();
  try {
    const secret = Deno.env.get("CRON_SECRET");
    if (secret && req.headers.get("x-cron-secret") === secret) return json({ ok: true, ...(await runBots(d)) });
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = token ? await d.auth.getUser(token) : { data: { user: null } };
    if (!u?.user) return json({ error: "unauthorized" }, 401);
    return json({ ok: true, ...(await runBots(d, u.user.id)) });
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String(e) }, 500);
  }
});
