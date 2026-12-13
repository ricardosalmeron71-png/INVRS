"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bot, Pause, Play, RefreshCw, RotateCcw, Settings2 } from "lucide-react";
import { ACTIVE, ALL_CRYPTO_LIMIT, DEFAULT_CONFIG, DEFAULT_UNIVERSE, PROFILES, rulesOf, type BotAsset, type BotConfig, type BotState, type RiskProfile } from "@/lib/bot/engine";
import { STATE_TABLE, supabase, SUPABASE_URL } from "@/lib/supabase";
import { getActiveProfile } from "@/lib/storage";
import { useCloud } from "@/store/cloud";
import { usePortfolio } from "@/store/portfolio";
import { useLiveQuotes } from "@/store/prices";
import { fmtDate, fmtMoney, fmtPct, fmtPrice, fmtQty, timeAgo } from "@/lib/format";
import { perfMetrics, toDaily } from "@/lib/analytics";
import { assetHref } from "@/lib/types";
import { TimeChart } from "@/components/Charts";
import { AssetBadge, Button, Card, Disclaimer, ErrorNote, PageHeader, Segmented, Spinner, Stat, cx } from "@/components/ui";

const cfgKey = () => `botcfg:${getActiveProfile()}`;
const stateKey = () => `bot:${getActiveProfile()}`;

async function readRow<T>(key: string): Promise<T | null> {
  const { data, error } = await supabase().from(STATE_TABLE).select("value").eq("key", key).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.value as T) ?? null;
}

async function runNow() {
  const { data } = await supabase().auth.getSession();
  if (!data.session) return;
  await fetch(`${SUPABASE_URL}/functions/v1/invrs-bot`, { method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}` } }).catch(() => {});
}

export default function BotPage() {
  const { user, ready } = useCloud();
  if (!ready) return <Spinner />;
  return (
    <div>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Bot className="h-6 w-6 text-accent" /> Piloto automático
          </span>
        }
        subtitle="Un bot analiza el mercado cada 30 segundos (velas de 1 h + el análisis técnico diario de la app) y compra y vende solo, con su propia cuenta demo de dinero ficticio. Funciona aunque cierres la app."
      />
      {user ? (
        <BotDashboard userId={user.id} />
      ) : (
        <Card>
          <p className="text-sm">
            El bot corre en el servidor, así que necesita tu cuenta.{" "}
            <Link href="/cuenta" className="text-accent underline">
              Inicia sesión
            </Link>{" "}
            para activarlo.
          </p>
        </Card>
      )}
      <Disclaimer />
    </div>
  );
}

function BotDashboard({ userId }: { userId: string }) {
  const [cfg, setCfg] = useState<BotConfig | null>(null);
  const [state, setState] = useState<BotState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [c, s] = await Promise.all([readRow<BotConfig>(cfgKey()), readRow<BotState>(stateKey())]);
      setCfg(c ? { ...DEFAULT_CONFIG, ...c } : { ...DEFAULT_CONFIG });
      setState(s);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo leer el bot");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => document.visibilityState === "visible" && void refresh(), 10_000);
    return () => clearInterval(id);
  }, [refresh]);

  const saveCfg = async (next: BotConfig, run = false) => {
    setBusy(true);
    setErr(null);
    const { error } = await supabase()
      .from(STATE_TABLE)
      .upsert({ user_id: userId, key: cfgKey(), value: next, updated_at: new Date().toISOString() });
    if (error) setErr(error.message);
    else {
      setCfg(next);
      if (run) {
        await runNow();
        await refresh();
      }
    }
    setBusy(false);
  };

  const reset = async (startCash: number) => {
    if (!confirm(`¿Reiniciar el bot? Se borran sus posiciones e historial y empieza de nuevo con ${fmtMoney(startCash)} ficticios.`)) return;
    setBusy(true);
    await supabase().from(STATE_TABLE).delete().eq("key", stateKey());
    setState(null);
    if (cfg?.enabled) await runNow();
    await refresh();
    setBusy(false);
  };

  if (!cfg) return err ? <ErrorNote>{err}</ErrorNote> : <Spinner />;

  return (
    <div className="space-y-4">
      {err && <ErrorNote>{err}</ErrorNote>}
      <StatusBar cfg={cfg} state={state} busy={busy} onToggle={() => saveCfg({ ...cfg, enabled: !cfg.enabled }, !cfg.enabled)} onEdit={() => setEditing((v) => !v)} onRefresh={refresh} />
      {(editing || !state) && (
        <ConfigCard
          cfg={cfg}
          busy={busy}
          onSave={async (c, restart) => {
            await saveCfg(c, c.enabled);
            if (restart && state) await reset(c.startCash);
            setEditing(false);
          }}
        />
      )}
      {state && <Dashboard cfg={cfg} state={state} onReset={() => reset(cfg.startCash)} />}
    </div>
  );
}

function StatusBar({ cfg, state, busy, onToggle, onEdit, onRefresh }: { cfg: BotConfig; state: BotState | null; busy: boolean; onToggle: () => void; onEdit: () => void; onRefresh: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, []);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cx("relative flex h-3 w-3", cfg.enabled ? "" : "opacity-50")}>
          {cfg.enabled && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
          <span className={cx("relative inline-flex h-3 w-3 rounded-full", cfg.enabled ? "bg-emerald-500" : "bg-zinc-500")} />
        </span>
        <div className="min-w-[12rem] flex-1">
          <div className="font-semibold">{cfg.enabled ? "Operando solo" : "En pausa"}</div>
          <div className="text-xs text-muted">
            Perfil {PROFILES[cfg.risk].label}
            {cfg.active ? " · modo más activo" : ""} · {cfg.allCrypto ? `todas las cripto (top ${ALL_CRYPTO_LIMIT}) + ${cfg.universe.filter((a) => a.source !== "crypto").length} acciones` : `${cfg.universe.length} activos`} · máx. {cfg.maxPositions} posiciones
            {state?.lastRun ? ` · última revisión ${timeAgo(state.lastRun)}` : ""}
          </div>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
        <Button variant="ghost" onClick={onRefresh} aria-label="Actualizar">
          <RefreshCw className="h-4 w-4" />
        </Button>
        <Button variant="ghost" onClick={onEdit}>
          <Settings2 className="h-4 w-4" /> Ajustes
        </Button>
        <Button className="flex-1 sm:flex-none" variant={cfg.enabled ? "danger" : "buy"} disabled={busy} onClick={onToggle}>
          {cfg.enabled ? (
            <>
              <Pause className="h-4 w-4" /> Pausar
            </>
          ) : (
            <>
              <Play className="h-4 w-4" /> {state ? "Reanudar" : "Activar bot"}
            </>
          )}
        </Button>
        </div>
      </div>
    </Card>
  );
}

const PRESETS: { value: string; label: string; pick: (watch: BotAsset[]) => BotAsset[] }[] = [
  { value: "mixto", label: "Cripto + EE. UU.", pick: () => DEFAULT_UNIVERSE },
  { value: "cripto", label: "Solo cripto (24/7)", pick: () => DEFAULT_UNIVERSE.filter((a) => a.source === "crypto") },
  { value: "acciones", label: "Solo acciones", pick: () => DEFAULT_UNIVERSE.filter((a) => a.source === "yahoo") },
  { value: "watchlist", label: "Mi watchlist", pick: (w) => w },
];

function ConfigCard({ cfg, busy, onSave }: { cfg: BotConfig; busy: boolean; onSave: (c: BotConfig, restart: boolean) => void }) {
  const watch = usePortfolio((s) => s.watchlist);
  const watchAssets = useMemo<BotAsset[]>(() => watch.filter((w) => !w.symbol.startsWith("^")).map((w) => ({ key: w.key, source: w.source, symbol: w.symbol, name: w.name })), [watch]);
  const [risk, setRisk] = useState<RiskProfile>(cfg.risk);
  const [cash, setCash] = useState(String(cfg.startCash));
  const [maxPos, setMaxPos] = useState(String(cfg.maxPositions));
  const [universe, setUniverse] = useState<BotAsset[]>(cfg.universe);
  const [allCrypto, setAllCrypto] = useState(!!cfg.allCrypto);
  const [notify, setNotify] = useState(cfg.notify !== false);
  const [active, setActive] = useState(!!cfg.active);
  const startCash = Math.max(100, Number(cash) || 10_000);

  return (
    <Card title="Ajustes del bot">
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div>
            <div className="mb-1 text-xs text-muted">Perfil de riesgo</div>
            <Segmented value={risk} onChange={(v) => setRisk(v as RiskProfile)} options={(Object.keys(PROFILES) as RiskProfile[]).map((k) => ({ value: k, label: PROFILES[k].label }))} />
            <p className="mt-2 text-xs text-muted">{PROFILES[risk].desc}</p>
          </div>
          <div>
            <div className="mb-1 text-xs text-muted">Ritmo</div>
            <Segmented
              value={active ? "activo" : "normal"}
              onChange={(v) => setActive(v === "activo")}
              options={[
                { value: "normal", label: "Normal (prudente)" },
                { value: "activo", label: "Más activo" },
              ]}
            />
            <p className="mt-2 text-xs text-muted">
              {active ? (
                <>
                  Compra desde <b>+{rulesOf({ risk, active: true }).buyAt}</b> (en vez de +{PROFILES[risk].buyAt}), pesa más el corto plazo ({ACTIVE.hourlyWeight * 100} % velas de 1 h,{" "}
                  {Math.round((1 - ACTIVE.hourlyWeight) * 100)} % diario) y puede comprar aunque el análisis diario diga Venta. Para compensar, arriesga la mitad por operación.{" "}
                  <span className="text-amber-400">Opera más seguido, también contra la tendencia: espera más pérdidas pequeñas.</span>
                </>
              ) : (
                <>Solo compra cuando el corto plazo y el análisis diario coinciden (50 % / 50 %) y nunca si el diario dice Venta. Opera poco, pero con más convicción.</>
              )}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-muted">
              Capital ficticio inicial (USD)
              <input className="mt-1 w-full rounded-lg border border-line bg-panel-2 px-3 py-2 text-sm text-white" inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} />
            </label>
            <label className="text-xs text-muted">
              Máximo de posiciones a la vez
              <input className="mt-1 w-full rounded-lg border border-line bg-panel-2 px-3 py-2 text-sm text-white" inputMode="numeric" value={maxPos} onChange={(e) => setMaxPos(e.target.value)} />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Avisarme al celular cada compra y venta
          </label>
        </div>
        <div>
          <div className="mb-1 text-xs text-muted">¿En qué puede invertir?</div>
          <label className="mb-3 flex items-start gap-2 rounded-lg border border-line bg-panel-2 p-3 text-sm">
            <input type="checkbox" className="mt-0.5" checked={allCrypto} onChange={(e) => setAllCrypto(e.target.checked)} />
            <span>
              Revisar <b>todas las cripto</b>
              <span className="block text-xs text-muted">
                Las {ALL_CRYPTO_LIMIT} con más volumen en Binance (sin stablecoins). La lista se actualiza sola cada 10 minutos, así que entran las que se empiezan a mover.
                Se suman a lo que elijas abajo.
              </span>
            </span>
          </label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.value}
                className="rounded-full border border-line px-3 py-1 text-xs hover:border-accent disabled:opacity-40"
                disabled={p.value === "watchlist" && !watchAssets.length}
                onClick={() => setUniverse(p.pick(watchAssets).slice(0, 30))}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
            {universe.map((a) => (
              <span key={a.key} className="flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-1 text-xs">
                {a.source === "crypto" ? a.symbol.replace(/USDT$/, "") : a.symbol}
                <button className="text-muted hover:text-rose-400" onClick={() => setUniverse(universe.filter((u) => u.key !== a.key))} aria-label={`Quitar ${a.symbol}`}>
                  ×
                </button>
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Las acciones solo se operan con el mercado abierto (EE. UU.: 8:30–15:00 hora de México). La cripto, 24/7.</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          disabled={busy || (!universe.length && !allCrypto)}
          onClick={() =>
            onSave(
              { ...cfg, enabled: true, risk, startCash, maxPositions: Math.min(15, Math.max(1, Math.round(Number(maxPos) || 6))), universe, notify, active, allCrypto },
              startCash !== cfg.startCash,
            )
          }
        >
          <Play className="h-4 w-4" /> Guardar y activar
        </Button>
        {startCash !== cfg.startCash && <span className="text-xs text-amber-400">Cambiar el capital reinicia la cuenta del bot.</span>}
      </div>
    </Card>
  );
}

function Dashboard({ cfg, state, onReset }: { cfg: BotConfig; state: BotState; onReset: () => void }) {
  const positions = Object.values(state.positions);
  const quotes = useLiveQuotes(positions.map((p) => p.key));
  const [tab, setTab] = useState("decisiones");

  const live = positions.map((p) => {
    const q = quotes[p.key];
    const price = q?.price ?? p.avgPrice;
    const fx = p.costUsd / (1 + cfg.commissionPct / 100) / (p.qty * p.avgPrice) || 1; // USD per unit of currency at entry
    const value = p.qty * price * fx;
    return { p, price, value, pnl: value - p.costUsd, pnlPct: (price / p.avgPrice - 1) * 100 };
  });
  const invested = live.reduce((a, x) => a + x.value, 0);
  const total = state.cash + invested;
  const totalPnl = total - state.startCash;
  const sells = state.trades.filter((t) => t.side === "sell");
  const realized = sells.reduce((a, t) => a + (t.realizedUsd ?? 0), 0);
  const wins = sells.filter((t) => (t.realizedUsd ?? 0) > 0).length;
  const metrics = useMemo(() => {
    const daily = toDaily(state.equity);
    return daily.length >= 5 ? perfMetrics(daily, 365) : null;
  }, [state.equity]);
  const series = useMemo(() => [...state.equity, { t: Date.now(), v: total }], [state.equity, total]);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Valor de la cuenta del bot" value={fmtMoney(total)} sub={<span className={totalPnl >= 0 ? "text-emerald-400" : "text-rose-400"}>{fmtPct((total / state.startCash - 1) * 100)} desde el inicio</span>} />
        <Stat label="Ganancia / pérdida" value={<span className={totalPnl >= 0 ? "text-emerald-400" : "text-rose-400"}>{fmtMoney(totalPnl)}</span>} sub={`Realizado ${fmtMoney(realized)}`} />
        <Stat label="Operaciones cerradas" value={String(sells.length)} sub={sells.length ? `${((wins / sells.length) * 100).toFixed(0)} % ganadoras` : "Aún ninguna"} />
        <Stat label="Efectivo" value={fmtMoney(state.cash)} sub={`${positions.length} posiciones abiertas`} />
      </div>

      <Card title="Valor de la cuenta del bot" action={<span className="text-xs text-muted">Desde {fmtDate(state.createdAt)}</span>}>
        {series.length < 3 ? (
          <p className="py-10 text-center text-sm text-muted">La gráfica aparece después de las primeras revisiones.</p>
        ) : (
          <TimeChart area series={[{ name: "Valor", color: totalPnl >= 0 ? "#10b981" : "#f43f5e", data: series }]} format={(v) => fmtMoney(v, "USD", 0)} />
        )}
        {metrics && (
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted sm:grid-cols-4">
            <span>Máxima caída: {fmtPct(-Math.abs(metrics.maxDrawdown))}</span>
            <span>Volatilidad anual: {metrics.volatility != null ? fmtPct(metrics.volatility, 1, false) : "—"}</span>
            <span>Sharpe: {metrics.sharpe != null ? metrics.sharpe.toFixed(2) : "—"}</span>
            <span>Revisiones: {state.runs.toLocaleString("es-MX")}</span>
          </div>
        )}
      </Card>

      <Card pad={false} title={`Posiciones del bot (${positions.length})`}>
        {!positions.length ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            {cfg.enabled ? "Sin posiciones: el bot espera una señal clara para comprar." : "Sin posiciones."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 text-left font-normal">Activo</th>
                  <th className="px-2 py-2 text-right font-normal">Compra</th>
                  <th className="px-2 py-2 text-right font-normal">Actual</th>
                  <th className="px-2 py-2 text-right font-normal">Valor</th>
                  <th className="px-2 py-2 text-right font-normal">G/P</th>
                  <th className="px-2 py-2 text-right font-normal">Stop</th>
                  <th className="px-4 py-2 text-right font-normal">Objetivo</th>
                </tr>
              </thead>
              <tbody>
                {live.map(({ p, price, value, pnl, pnlPct }) => (
                  <tr key={p.key} className="border-b border-line/50">
                    <td className="px-4 py-2">
                      <Link href={assetHref(p)} className="flex items-center gap-2 hover:text-accent">
                        <AssetBadge symbol={p.source === "crypto" ? p.symbol.replace(/USDT$/, "") : p.symbol} />
                        <span>
                          <span className="block font-medium">{p.source === "crypto" ? p.symbol.replace(/USDT$/, "") : p.symbol}</span>
                          <span className="block text-xs text-muted">
                            {fmtQty(p.qty)} · {timeAgo(p.openedAt)}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtPrice(p.avgPrice, p.currency)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtPrice(price, p.currency)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtMoney(value)}</td>
                    <td className={cx("px-2 py-2 text-right tabular-nums", pnl >= 0 ? "text-emerald-400" : "text-rose-400")}>
                      {fmtMoney(pnl)}
                      <span className="block text-xs">{fmtPct(pnlPct)}</span>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-rose-300">{fmtPrice(p.stop, p.currency)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-emerald-300">{fmtPrice(p.take, p.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        pad={false}
        title={
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "decisiones", label: "Qué piensa ahora" },
              { value: "bitacora", label: `Bitácora (${state.trades.length})` },
            ]}
          />
        }
      >
        {tab === "decisiones" ? <Thinking state={state} cfg={cfg} /> : <Log state={state} />}
      </Card>

      <div className="flex justify-end">
        <Button variant="ghost" onClick={onReset}>
          <RotateCcw className="h-4 w-4" /> Reiniciar cuenta del bot
        </Button>
      </div>
    </>
  );
}

function ScoreBar({ score }: { score: number }) {
  return (
    <div className="relative h-1.5 w-24 rounded-full bg-zinc-800">
      <div className="absolute top-0 h-1.5 w-px bg-zinc-500" style={{ left: "50%" }} />
      <div
        className={cx("absolute top-0 h-1.5 rounded-full", score >= 0 ? "bg-emerald-500" : "bg-rose-500")}
        style={score >= 0 ? { left: "50%", width: `${score / 2}%` } : { right: "50%", width: `${-score / 2}%` }}
      />
    </div>
  );
}

const sign = (n: number) => `${n > 0 ? "+" : ""}${n}`;

function Thinking({ state, cfg }: { state: BotState; cfg: BotConfig }) {
  const P = rulesOf(cfg);
  if (!state.analysis.length) return <p className="px-4 py-8 text-center text-sm text-muted">Esperando la primera revisión…</p>;
  return (
    <div>
      <p className="px-4 pt-3 text-xs text-muted">
        {cfg.active
          ? `Modo más activo · puntaje de −100 a +100: ${ACTIVE.hourlyWeight * 100} % corto plazo (velas de 1 h) y ${Math.round((1 - ACTIVE.hourlyWeight) * 100)} % el análisis técnico diario de la app. `
          : "Puntaje de −100 a +100: mitad corto plazo (velas de 1 h) y mitad el análisis técnico diario de la app (el mismo de cada activo). "}
        Compra arriba de <b>+{P.buyAt}</b>
        {P.dailyVeto ? " (nunca si el diario dice Venta)" : ""}, vende abajo de <b>{P.sellAt}</b> o al tocar el stop / objetivo.
      </p>
      <ul className="divide-y divide-line/60">
        {state.analysis.map((a) => (
          <li key={a.key} className="flex flex-wrap items-start gap-3 px-4 py-3 text-sm">
            <div className="w-28">
              <Link href={assetHref(a)} className="font-medium hover:text-accent">
                {a.source === "crypto" ? a.symbol.replace(/USDT$/, "") : a.symbol}
              </Link>
              <div className="text-xs text-muted">{fmtPrice(a.price, a.currency)}</div>
            </div>
            <div className="w-40">
              <div className={cx("text-sm font-semibold", a.score >= P.buyAt ? "text-emerald-400" : a.score <= P.sellAt ? "text-rose-400" : "text-zinc-300")}>
                {a.score > 0 ? "+" : ""}
                {a.score} · {a.verdict}
              </div>
              <ScoreBar score={a.score} />
              <div className="mt-1 text-[11px] text-muted">
                1 h: {sign(a.hourly ?? a.score)}
                {a.daily != null && (
                  <>
                    {" · "}Diario:{" "}
                    <span className={a.daily > 12 ? "text-emerald-400" : a.daily < -12 ? "text-rose-400" : ""}>
                      {sign(a.daily)} {a.dailyVerdict}
                    </span>
                  </>
                )}
              </div>
              {P.dailyVeto && a.daily != null && a.daily <= -12 && !state.positions[a.key] && (
                <div className="mt-1 text-[11px] text-rose-400">No compra: el diario es bajista</div>
              )}
              {!a.open && <div className="mt-1 text-[11px] text-amber-400">Mercado cerrado</div>}
              {state.positions[a.key] && <div className="mt-1 text-[11px] text-accent">En cartera</div>}
            </div>
            <div className="min-w-0 flex-1 text-xs text-muted">{a.reasons.join(" · ")}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Log({ state }: { state: BotState }) {
  if (!state.trades.length) return <p className="px-4 py-8 text-center text-sm text-muted">El bot todavía no ha operado.</p>;
  return (
    <ul className="divide-y divide-line/60">
      {state.trades.map((t) => (
        <li key={t.id} className="px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cx("rounded px-1.5 py-0.5 text-xs font-semibold", t.side === "buy" ? "bg-emerald-950 text-emerald-400" : "bg-rose-950 text-rose-400")}>
              {t.side === "buy" ? "COMPRA" : "VENTA"}
            </span>
            <span className="font-medium">{t.source === "crypto" ? t.symbol.replace(/USDT$/, "") : t.symbol}</span>
            <span className="text-muted">
              {fmtQty(t.qty)} @ {fmtPrice(t.price, t.currency)} · {fmtMoney(t.valueUsd)}
            </span>
            {t.realizedUsd != null && <span className={t.realizedUsd >= 0 ? "text-emerald-400" : "text-rose-400"}>{fmtMoney(t.realizedUsd)}</span>}
            <span className="ml-auto text-xs text-muted">{fmtDate(t.time, true)}</span>
          </div>
          <div className="mt-1 text-xs text-muted">{t.reason}</div>
        </li>
      ))}
    </ul>
  );
}
