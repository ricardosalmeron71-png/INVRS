"use client";
import { useRef, useState } from "react";
import { Download, Upload, UserPlus } from "lucide-react";
import { usePortfolio } from "@/store/portfolio";
import { deleteProfile, getActiveProfile, listProfiles, setActiveProfile } from "@/lib/storage";
import { fmtMoney } from "@/lib/format";
import { deleteRemoteProfile } from "@/store/cloud";
import { Button, Card, Disclaimer, ErrorNote, Input, PageHeader, cx } from "@/components/ui";

export default function SettingsPage() {
  const settings = usePortfolio((s) => s.settings);
  const update = usePortfolio((s) => s.updateSettings);
  const reset = usePortfolio((s) => s.reset);
  const importData = usePortfolio((s) => s.importData);
  const [cash, setCash] = useState(String(settings.initialCash));
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [profiles, setProfiles] = useState(listProfiles());
  const active = getActiveProfile();
  const [newProfile, setNewProfile] = useState("");

  // Full reload so the store re-hydrates from the new profile's namespace.
  const switchTo = (name: string) => {
    setActiveProfile(name);
    window.location.href = "/";
  };

  const exportJson = () => {
    const s = usePortfolio.getState();
    const data = {
      app: "INVRS",
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: active,
      settings: s.settings,
      cash: s.cash,
      positions: s.positions,
      orders: s.orders,
      trades: s.trades,
      equity: s.equity,
      watchlist: s.watchlist,
      alerts: s.alerts,
      createdAt: s.createdAt,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `invrs-respaldo-${active}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const onImport = async (f: File) => {
    setErr(null);
    try {
      const data = JSON.parse(await f.text());
      if (!confirm("Esto reemplazará los datos del perfil actual. ¿Continuar?")) return;
      if (!importData(data)) throw new Error("Archivo inválido");
      setMsg("Datos importados correctamente.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo importar");
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="Configuración" subtitle="Ajusta tu cuenta demo, perfiles y respaldos." />
      <div className="space-y-4">
        <Card title="Cuenta demo">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Comisión por operación"
              type="number"
              step="0.01"
              min="0"
              value={settings.commissionPct}
              onChange={(e) => update({ commissionPct: Math.max(0, +e.target.value) })}
              suffix="%"
            />
            <Input
              label="Tasa libre de riesgo (para Sharpe)"
              type="number"
              step="0.1"
              value={settings.riskFree}
              onChange={(e) => update({ riskFree: +e.target.value })}
              suffix="% anual"
            />
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" checked={settings.notifications} onChange={(e) => update({ notifications: e.target.checked })} className="h-4 w-4 accent-blue-500" />
              Notificaciones del navegador
            </label>
          </div>
          <div className="mt-5 border-t border-line pt-4">
            <div className="mb-2 text-sm font-medium">Reiniciar cuenta</div>
            <p className="mb-3 text-sm text-muted">Borra posiciones, órdenes e historial y empieza de nuevo con el capital que elijas. Tu watchlist y alertas se conservan.</p>
            <div className="flex flex-wrap items-end gap-2">
              <Input label="Capital inicial (USD)" type="number" min="100" value={cash} onChange={(e) => setCash(e.target.value)} className="w-48" />
              {[1000, 10000, 100000].map((v) => (
                <Button key={v} variant="ghost" onClick={() => setCash(String(v))}>
                  {fmtMoney(v, "USD", 0)}
                </Button>
              ))}
              <Button
                variant="danger"
                onClick={() => {
                  const v = +cash;
                  if (!(v >= 100)) return setErr("El capital mínimo es $100");
                  if (confirm(`¿Reiniciar la cuenta demo con ${fmtMoney(v)}? Se perderá el historial actual.`)) {
                    reset(v);
                    setMsg("Cuenta reiniciada.");
                  }
                }}
              >
                Reiniciar
              </Button>
            </div>
          </div>
        </Card>

        <Card title="Perfiles">
          <p className="mb-3 text-sm text-muted">
            Cada perfil tiene su propia cuenta demo, watchlist y alertas. Útil para probar estrategias distintas o para que otra persona use la app en este dispositivo.
          </p>
          <ul className="mb-3 space-y-1">
            {profiles.map((p) => (
              <li key={p} className={cx("flex items-center justify-between rounded-lg border px-3 py-2 text-sm", p === active ? "border-accent bg-accent/10" : "border-line")}>
                <span>
                  {p} {p === active && <span className="ml-1 text-xs text-accent">(activo)</span>}
                </span>
                <span className="flex gap-2">
                  {p !== active && (
                    <button className="text-xs text-accent hover:underline" onClick={() => switchTo(p)}>
                      Usar
                    </button>
                  )}
                  {profiles.length > 1 && (
                    <button
                      className="text-xs text-rose-400 hover:underline"
                      onClick={() => {
                        if (!confirm(`¿Eliminar el perfil "${p}" y todos sus datos?`)) return;
                        deleteProfile(p);
                        void deleteRemoteProfile(p);
                        if (p === active) window.location.href = "/";
                        else setProfiles(listProfiles());
                      }}
                    >
                      Eliminar
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Input placeholder="Nombre del nuevo perfil" value={newProfile} onChange={(e) => setNewProfile(e.target.value)} className="flex-1" />
            <Button
              variant="ghost"
              disabled={!newProfile.trim() || profiles.includes(newProfile.trim())}
              onClick={() => switchTo(newProfile.trim().slice(0, 30))}
            >
              <UserPlus className="inline h-4 w-4" /> Crear y usar
            </Button>
          </div>
        </Card>

        <Card title="Respaldo de datos">
          <p className="mb-3 text-sm text-muted">
            Tus datos se guardan en este navegador. Exporta un respaldo para no perderlos o para pasarlos a otro dispositivo (computadora ↔ celular).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={exportJson}>
              <Download className="inline h-4 w-4" /> Exportar respaldo
            </Button>
            <Button variant="ghost" onClick={() => fileRef.current?.click()}>
              <Upload className="inline h-4 w-4" /> Importar respaldo
            </Button>
            <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
          </div>
        </Card>

        {msg && <div className="rounded-lg bg-emerald-950/50 px-3 py-2 text-sm text-emerald-300">{msg}</div>}
        {err && <ErrorNote>{err}</ErrorNote>}

        <Card title="Fuentes de datos">
          <ul className="space-y-2 text-sm text-muted">
            <li>
              <span className="text-zinc-200">Criptomonedas:</span> Binance (API pública). Precios en tiempo real por WebSocket, pares contra USDT (≈ USD).
            </li>
            <li>
              <span className="text-zinc-200">Acciones, ETFs, índices, divisas, materias primas y bonos:</span> Yahoo Finance (público). Se actualiza cada 5 segundos; la mayoría de bolsas de EE. UU. son en tiempo real, algunas bolsas internacionales pueden tener 15 min de retraso.
            </li>
            <li>
              <span className="text-zinc-200">Conversión de moneda:</span> los activos en MXN, EUR, etc. se convierten a USD con el tipo de cambio en vivo.
            </li>
            <li>Gratis y sin cuentas. No se necesita ninguna clave.</li>
          </ul>
        </Card>

        <Card title="Instalar en tu celular">
          <p className="text-sm text-muted">
            Abre la app en el navegador del celular y elige <span className="text-zinc-200">“Agregar a pantalla de inicio”</span> (Safari: botón Compartir; Chrome: menú ⋮). Se abrirá como una app normal.
          </p>
        </Card>
      </div>
      <Disclaimer />
    </div>
  );
}
