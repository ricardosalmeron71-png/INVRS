"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, KeyRound, LogOut, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import {
  BinanceClient,
  BinanceError,
  USD_LIKE,
  clearCredentials,
  dangerousPermissions,
  fetchAccount,
  loadCredentials,
  saveCredentials,
  type AccountData,
  type Credentials,
  type Restrictions,
} from "@/lib/binanceAccount";
import { BINANCE_REST, fetchDailySince } from "@/lib/binance";
import { fmtDate, fmtMoney, fmtPct, fmtPrice, fmtQty, fmtSigned, timeAgo, tone } from "@/lib/format";
import { useLiveQuote, useLiveQuotes } from "@/store/prices";
import { Donut, TimeChart } from "@/components/Charts";
import { AssetBadge, Button, Card, Disclaimer, Empty, ErrorNote, FlashNumber, Input, PageHeader, Segmented, Spinner, Stat, cx } from "@/components/ui";

export default function BinancePage() {
  const [creds, setCreds] = useState<Credentials | null>(() => loadCredentials());
  return creds ? (
    <Dashboard
      creds={creds}
      onDisconnect={() => {
        clearCredentials();
        setCreds(null);
      }}
    />
  ) : (
    <Connect onConnected={setCreds} />
  );
}

// ---------------------------------------------------------------- connect

function Connect({ onConnected }: { onConnected: (c: Credentials) => void }) {
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const connect = async () => {
    setErr(null);
    const c = { apiKey: apiKey.trim(), apiSecret: apiSecret.trim() };
    if (!c.apiKey || !c.apiSecret) return setErr("Pega tu API Key y tu Secret Key.");
    setBusy(true);
    try {
      const r = await new BinanceClient(c).signed<Restrictions>("/sapi/v1/account/apiRestrictions");
      const danger = dangerousPermissions(r);
      if (danger.length)
        throw new Error(
          `Por tu seguridad solo aceptamos claves de SOLO LECTURA. Esta clave tiene activado: ${danger.join(", ")}. Desactívalo en Binance (Gestión de API → Editar restricciones) o crea una clave nueva solo con "Habilitar lectura".`,
        );
      if (!r.enableReading) throw new Error('La clave no tiene activado "Habilitar lectura".');
      saveCredentials(c, remember);
      onConnected(c);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo conectar");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl">
      <PageHeader title="Conectar mi cuenta de Binance" subtitle="Ve tus saldos, ganancias y movimientos reales junto con el análisis de la app." />
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card title="1. Crea una API key de solo lectura en Binance">
          <ol className="list-decimal space-y-2 pl-5 text-sm text-zinc-300">
            <li>
              Entra a <span className="text-zinc-100">binance.com</span> desde la computadora → ícono de perfil → <span className="text-zinc-100">Cuenta → Gestión de API</span>.
            </li>
            <li>
              <span className="text-zinc-100">Crear API</span> → tipo <span className="text-zinc-100">&quot;Generada por el sistema&quot;</span> → ponle un nombre (ej. <em>INVRS</em>) y completa la verificación.
            </li>
            <li>
              En <span className="text-zinc-100">Restricciones de API</span> deja marcado <span className="font-medium text-emerald-400">solo &quot;Habilitar lectura&quot;</span>. No actives trading, retiros ni transferencias.
            </li>
            <li>En restricción de IP deja &quot;Sin restricciones&quot; (es seguro porque la clave no puede mover dinero).</li>
            <li>
              Copia la <span className="text-zinc-100">API Key</span> y la <span className="text-zinc-100">Secret Key</span>. La Secret solo se muestra una vez.
            </li>
          </ol>
          <div className="mt-4 space-y-2 rounded-lg bg-panel-2 p-3 text-xs text-muted">
            <div className="flex gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                <span className="text-zinc-200">La app rechaza cualquier clave que pueda operar o retirar.</span> Aunque alguien la robara, no podría mover tu dinero.
              </span>
            </div>
            <div className="flex gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                Tu <span className="text-zinc-200">Secret Key nunca sale de tu dispositivo</span>: cada consulta se firma en tu navegador y el servidor solo la reenvía a Binance, sin guardar nada.
              </span>
            </div>
            <div className="flex gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Puedes borrar la clave cuando quieras en Binance, o desconectarla aquí.</span>
            </div>
          </div>
        </Card>

        <Card title="2. Pega tus claves">
          <div className="space-y-3">
            <Input label="API Key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" spellCheck={false} />
            <div>
              <Input
                label="Secret Key"
                type={show ? "text" : "password"}
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                suffix={
                  <button type="button" onClick={() => setShow(!show)} aria-label="Mostrar u ocultar">
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-0.5 h-4 w-4 accent-blue-500" />
              <span>
                Recordar en este dispositivo
                <span className="block text-xs text-muted">Si lo desmarcas, se borra al cerrar el navegador. No lo actives en computadoras compartidas.</span>
              </span>
            </label>
            <Button className="w-full" onClick={connect} disabled={busy}>
              <KeyRound className="mr-1 inline h-4 w-4" />
              {busy ? "Verificando…" : "Conectar (solo lectura)"}
            </Button>
            {err && <ErrorNote>{err}</ErrorNote>}
          </div>
        </Card>
      </div>
      <Disclaimer />
    </div>
  );
}

// ---------------------------------------------------------------- dashboard

type Prices = Record<string, number>;

function usdPrice(asset: string, prices: Prices, live: Record<string, { price: number } | undefined>) {
  if (USD_LIKE.has(asset)) return 1;
  const l = live[`crypto:${asset}USDT`]?.price;
  if (l) return l;
  if (prices[`${asset}USDT`]) return prices[`${asset}USDT`];
  if (prices[`${asset}FDUSD`]) return prices[`${asset}FDUSD`];
  if (prices[`${asset}USDC`]) return prices[`${asset}USDC`];
  if (prices[`${asset}BTC`] && prices.BTCUSDT) return prices[`${asset}BTC`] * prices.BTCUSDT;
  if (prices[`USDT${asset}`]) return 1 / prices[`USDT${asset}`]; // fiat like MXN, BRL, EUR…
  return 0;
}

function Dashboard({ creds, onDisconnect }: { creds: Credentials; onDisconnect: () => void }) {
  const [data, setData] = useState<AccountData | null>(null);
  const [prices, setPrices] = useState<Prices>({});
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState<{ msg: string; region?: boolean } | null>(null);
  const [tab, setTab] = useState<"operaciones" | "movimientos" | "ordenes">("operaciones");
  const [btcDaily, setBtcDaily] = useState<Record<string, number>>({});
  const usdMxn = useLiveQuote("yahoo:MXN=X");

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const client = new BinanceClient(creds);
      const [acc, px] = await Promise.all([
        fetchAccount(client, setProgress),
        fetch(`${BINANCE_REST}/ticker/price`)
          .then((r) => r.json() as Promise<{ symbol: string; price: string }[]>)
          .then((l) => Object.fromEntries(l.map((p) => [p.symbol, +p.price])))
          .catch(() => ({})),
      ]);
      setData(acc);
      setPrices(px);
      if (acc.snapshots.length)
        fetchDailySince("BTCUSDT", acc.snapshots[0].t - 86400_000)
          .then((c) => setBtcDaily(Object.fromEntries(c.map((x) => [new Date(x.time * 1000).toISOString().slice(0, 10), x.close]))))
          .catch(() => {});
    } catch (e) {
      setErr({ msg: e instanceof Error ? e.message : "Error", region: e instanceof BinanceError && e.code === "REGION" });
    } finally {
      setLoading(false);
    }
  }, [creds]);

  useEffect(() => {
    load();
  }, [load]);

  const liveKeys = useMemo(
    () => (data?.holdings ?? []).filter((h) => !USD_LIKE.has(h.asset) && prices[`${h.asset}USDT`]).map((h) => `crypto:${h.asset}USDT`),
    [data, prices],
  );
  const live = useLiveQuotes(liveKeys);

  const rows = useMemo(() => {
    if (!data) return [];
    return data.holdings
      .map((h) => {
        const price = usdPrice(h.asset, prices, live);
        const value = h.total * price;
        const q = live[`crypto:${h.asset}USDT`];
        const cb = data.cost[h.asset];
        // Unrealized P&L only for the quantity we can trace to trades.
        const trackedQty = cb ? Math.min(cb.qty, h.total) : 0;
        const unrealized = cb && trackedQty > 0 ? trackedQty * price - cb.avgPrice * trackedQty : null;
        return {
          h,
          price,
          value,
          changePct: q?.changePct ?? null,
          dayUsd: q?.changePct != null ? value - value / (1 + q.changePct / 100) : 0,
          cb,
          unrealized,
          unrealizedPct: unrealized != null && cb && cb.avgPrice > 0 ? (price / cb.avgPrice - 1) * 100 : null,
          coverage: cb ? Math.min(1, cb.qty / h.total) : 0,
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [data, prices, live]);

  const total = rows.reduce((a, r) => a + r.value, 0);
  const day = rows.reduce((a, r) => a + r.dayUsd, 0);
  const unrealized = rows.reduce((a, r) => a + (r.unrealized ?? 0), 0);
  const realized = Object.values(data?.cost ?? {}).reduce((a, c) => a + c.realized, 0);
  const wallets = rows.reduce(
    (a, r) => ({ spot: a.spot + r.h.spot * r.price, funding: a.funding + r.h.funding * r.price, earn: a.earn + r.h.earn * r.price }),
    { spot: 0, funding: 0, earn: 0 },
  );
  const stable = rows.filter((r) => USD_LIKE.has(r.h.asset)).reduce((a, r) => a + r.value, 0);

  const history = useMemo(() => {
    if (!data?.snapshots.length) return [];
    return data.snapshots
      .map((s) => {
        const px = btcDaily[new Date(s.t).toISOString().slice(0, 10)];
        return px ? { t: s.t, v: s.btc * px } : null;
      })
      .filter((p): p is { t: number; v: number } => !!p)
      .concat(total > 0 ? [{ t: Date.now(), v: total }] : []);
  }, [data, btcDaily, total]);

  if (loading && !data)
    return (
      <div>
        <PageHeader title="Mi Binance" />
        <Card>
          <Spinner label={progress || "Conectando con Binance…"} />
        </Card>
      </div>
    );

  if (err && !data)
    return (
      <div className="max-w-3xl">
        <PageHeader title="Mi Binance" />
        <ErrorNote>{err.msg}</ErrorNote>
        {err.region && <RegionHelp />}
        <div className="mt-4 flex gap-2">
          <Button variant="ghost" onClick={load}>
            Reintentar
          </Button>
          <Button variant="danger" onClick={onDisconnect}>
            Cambiar claves
          </Button>
        </div>
      </div>
    );

  if (!data) return null;

  return (
    <div>
      <PageHeader
        title="Mi Binance"
        subtitle={
          <>
            Cuenta real conectada en modo <span className="text-emerald-400">solo lectura</span> · actualizado {timeAgo(data.fetchedAt)}
          </>
        }
        actions={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={load} disabled={loading}>
              <RefreshCw className={cx("mr-1 inline h-4 w-4", loading && "animate-spin")} /> Actualizar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm("¿Desconectar tu cuenta de Binance de este dispositivo? (La API key seguirá existiendo en Binance; bórrala allá si ya no la usarás.)")) onDisconnect();
              }}
            >
              <LogOut className="mr-1 inline h-4 w-4" /> Desconectar
            </Button>
          </div>
        }
      />
      {err && <ErrorNote>{err.msg}</ErrorNote>}
      {data.warnings.length > 0 && (
        <details className="mb-4 rounded-lg border border-amber-900/60 bg-amber-950/20 px-3 py-2 text-xs text-amber-300">
          <summary className="cursor-pointer">Algunos datos no se pudieron leer ({data.warnings.length})</summary>
          <ul className="mt-1 list-disc pl-4">
            {data.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Valor total" value={<FlashNumber value={total}>{fmtMoney(total)}</FlashNumber>} sub={usdMxn?.price ? `≈ ${fmtMoney(total * usdMxn.price, "MXN")} MXN` : undefined} />
        <Stat label="Cambio 24 h" value={fmtSigned(day)} valueClass={tone(day)} sub={total ? fmtPct((day / (total - day)) * 100) : "—"} />
        <Stat label="Ganancia no realizada" value={fmtSigned(unrealized)} valueClass={tone(unrealized)} hint="Sobre las cantidades que se pueden rastrear a compras en pares USDT/USDC/FDUSD" />
        <Stat label="Ganancia realizada" value={fmtSigned(realized)} valueClass={tone(realized)} hint="De tus ventas registradas en pares USDT/USDC/FDUSD" />
        <Stat label="Spot" value={fmtMoney(wallets.spot)} />
        <Stat label="Funding" value={fmtMoney(wallets.funding)} />
        <Stat label="Earn (ahorro)" value={fmtMoney(wallets.earn)} />
        <Stat label="En stablecoins" value={fmtMoney(stable)} sub={total ? `${((stable / total) * 100).toFixed(1)}% del total` : ""} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card title="Valor de la cuenta (últimos 30 días)">
          {history.length > 1 ? (
            <TimeChart area series={[{ name: "Valor", color: "#f0b90b", data: history }]} format={(v) => fmtMoney(v, "USD", 0)} />
          ) : (
            <Empty title="Sin historial disponible">Binance guarda una foto diaria de tu cuenta Spot; aparece aquí cuando hay al menos 2 días.</Empty>
          )}
        </Card>
        <Card title="Distribución">
          {rows.length ? (
            <Donut
              data={[...rows.slice(0, 7).map((r) => ({ name: r.h.asset, value: r.value })), ...(rows.length > 7 ? [{ name: "Otros", value: rows.slice(7).reduce((a, r) => a + r.value, 0) }] : [])].filter((d) => d.value > 0)}
              format={(v) => fmtMoney(v)}
            />
          ) : (
            <Empty title="Sin saldos" />
          )}
        </Card>
      </div>

      <Card className="mb-4" pad={false} title={`Tus activos (${rows.length})`}>
        {!rows.length ? (
          <Empty title="Tu cuenta no tiene saldos" />
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">Activo</th>
                  <th className="px-3 py-2 text-right font-medium">Cantidad</th>
                  <th className="px-3 py-2 text-right font-medium">Precio</th>
                  <th className="px-3 py-2 text-right font-medium">24 h</th>
                  <th className="px-3 py-2 text-right font-medium">Valor USD</th>
                  <th className="px-3 py-2 text-right font-medium">Precio prom. compra</th>
                  <th className="px-3 py-2 text-right font-medium">Ganancia no realizada</th>
                  <th className="px-3 py-2 text-right font-medium">Realizada</th>
                  <th className="px-3 py-2 text-right font-medium">Peso</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const tradable = !USD_LIKE.has(r.h.asset) && prices[`${r.h.asset}USDT`];
                  const name = (
                    <span className="flex items-center gap-3">
                      <AssetBadge symbol={`${r.h.asset}USDT`} />
                      <span className="min-w-0">
                        <span className="block font-medium">{r.h.asset}</span>
                        <span className="block max-w-[180px] truncate text-xs text-muted">
                          {[r.h.spot && "Spot", r.h.funding && "Funding", r.h.earn && "Earn"].filter(Boolean).join(" · ")}
                          {r.h.locked > 0 && " · en órdenes"}
                        </span>
                      </span>
                    </span>
                  );
                  return (
                    <tr key={r.h.asset} className="border-b border-line/50 hover:bg-panel-2">
                      <td className="px-4 py-2.5">{tradable ? <Link href={`/activo/cripto/${r.h.asset}USDT`}>{name}</Link> : name}</td>
                      <td className="num px-3 text-right" title={`Spot ${r.h.spot} · Funding ${r.h.funding} · Earn ${r.h.earn}`}>
                        {fmtQty(r.h.total)}
                      </td>
                      <td className="px-3 text-right">{r.price ? <FlashNumber value={r.price}>{fmtPrice(r.price)}</FlashNumber> : <span className="text-muted">sin precio</span>}</td>
                      <td className={cx("num px-3 text-right", tone(r.changePct))}>{r.changePct != null ? fmtPct(r.changePct) : "—"}</td>
                      <td className="num px-3 text-right font-medium">{fmtMoney(r.value)}</td>
                      <td className="num px-3 text-right text-muted">
                        {r.cb?.avgPrice ? fmtPrice(r.cb.avgPrice) : "—"}
                        {r.cb && r.coverage < 0.98 && r.coverage > 0 && (
                          <div className="text-[10px] text-amber-400" title="Parte de tu saldo llegó por depósito, Convert, P2P o Earn y no tiene precio de compra registrado">
                            cubre {(r.coverage * 100).toFixed(0)}%
                          </div>
                        )}
                      </td>
                      <td className={cx("num px-3 text-right", tone(r.unrealized))}>
                        {r.unrealized != null ? (
                          <>
                            {fmtSigned(r.unrealized)}
                            <div className="text-xs">{fmtPct(r.unrealizedPct)}</div>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={cx("num px-3 text-right", tone(r.cb?.realized))}>{r.cb ? fmtSigned(r.cb.realized) : "—"}</td>
                      <td className="num px-3 text-right">{total ? ((r.value / total) * 100).toFixed(1) : 0}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="px-4 py-2 text-xs text-zinc-600">
          El precio promedio y las ganancias se calculan con tus operaciones en pares USDT, USDC y FDUSD. Lo que llegó por depósito, Convert, P2P o compra con tarjeta no tiene precio de compra registrado.
        </p>
      </Card>

      <Card
        pad={false}
        title="Historial"
        action={
          <Segmented
            size="xs"
            value={tab}
            onChange={setTab}
            options={[
              { value: "operaciones", label: `Operaciones (${data.trades.length})` },
              { value: "movimientos", label: `Depósitos y retiros (${data.transfers.length})` },
              { value: "ordenes", label: `Órdenes abiertas (${data.openOrders.length})` },
            ]}
          />
        }
      >
        <div className="scrollbar-thin max-h-[480px] overflow-auto">
          {tab === "operaciones" &&
            (!data.trades.length ? (
              <Empty title="Sin operaciones en pares USDT/USDC/FDUSD de tus activos actuales" />
            ) : (
              <table className="w-full min-w-[640px] text-sm">
                <thead className="sticky top-0 bg-panel text-left text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="px-4 py-2 font-medium">Fecha</th>
                    <th className="px-3 py-2 font-medium">Par</th>
                    <th className="px-3 py-2 font-medium">Lado</th>
                    <th className="px-3 py-2 text-right font-medium">Precio</th>
                    <th className="px-3 py-2 text-right font-medium">Cantidad</th>
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                    <th className="px-3 py-2 text-right font-medium">Comisión</th>
                  </tr>
                </thead>
                <tbody>
                  {data.trades.slice(0, 300).map((t) => (
                    <tr key={`${t.symbol}-${t.id}`} className="border-b border-line/50">
                      <td className="px-4 py-2 text-xs text-muted">{fmtDate(t.time, true)}</td>
                      <td className="px-3">{t.symbol}</td>
                      <td className={t.isBuyer ? "px-3 text-emerald-400" : "px-3 text-rose-400"}>{t.isBuyer ? "Compra" : "Venta"}</td>
                      <td className="num px-3 text-right">{fmtPrice(t.price)}</td>
                      <td className="num px-3 text-right">{fmtQty(t.qty)}</td>
                      <td className="num px-3 text-right">{fmtMoney(t.quoteQty)}</td>
                      <td className="num px-3 text-right text-muted">
                        {fmtQty(t.commission)} {t.commissionAsset}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          {tab === "movimientos" &&
            (!data.transfers.length ? (
              <Empty title="Sin depósitos ni retiros de cripto en los últimos 90 días" />
            ) : (
              <ul className="divide-y divide-line/60">
                {data.transfers.map((t, i) => (
                  <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className={cx("w-20", t.type === "deposit" ? "text-emerald-400" : "text-rose-400")}>{t.type === "deposit" ? "Depósito" : "Retiro"}</span>
                    <span className="num">
                      {fmtQty(t.amount)} {t.asset}
                    </span>
                    <span className="text-xs text-muted">{t.network}</span>
                    <span className="ml-auto text-xs text-muted">{t.status}</span>
                    <span className="w-36 text-right text-xs text-muted">{fmtDate(t.time, true)}</span>
                  </li>
                ))}
              </ul>
            ))}
          {tab === "ordenes" &&
            (!data.openOrders.length ? (
              <Empty title="No tienes órdenes abiertas" />
            ) : (
              <ul className="divide-y divide-line/60">
                {data.openOrders.map((o, i) => (
                  <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="w-28 font-medium">{o.symbol}</span>
                    <span className={o.side === "BUY" ? "text-emerald-400" : "text-rose-400"}>
                      {o.side === "BUY" ? "Compra" : "Venta"} {o.type.toLowerCase()}
                    </span>
                    <span className="num">
                      {fmtQty(o.origQty)} @ {fmtPrice(o.price)}
                    </span>
                    <span className="num text-xs text-muted">ejecutado {fmtQty(o.executedQty)}</span>
                    <span className="ml-auto text-xs text-muted">{fmtDate(o.time, true)}</span>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      </Card>
      <Disclaimer />
    </div>
  );
}

function RegionHelp() {
  return (
    <Card className="mt-4" title="Cómo solucionarlo">
      <div className="flex gap-3 text-sm text-zinc-300">
        <TriangleAlert className="h-5 w-5 shrink-0 text-amber-400" />
        <div className="space-y-2">
          <p>Binance bloquea las conexiones que vienen de servidores en EE. UU., y el plan gratis de Netlify solo tiene servidores ahí. Opciones:</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              <span className="text-zinc-100">Publicar en Vercel (gratis):</span> el proyecto ya incluye <code>vercel.json</code> con servidor en São Paulo, donde Binance sí funciona.
            </li>
            <li>
              <span className="text-zinc-100">Usarla en tu computadora:</span> <code>npm install</code> y <code>npm run dev</code>, y abre http://localhost:3000. Funciona desde México.
            </li>
          </ol>
        </div>
      </div>
    </Card>
  );
}
