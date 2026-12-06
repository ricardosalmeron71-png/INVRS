"use client";
import { useState } from "react";
import { Cloud, CloudOff, LogOut, RefreshCw } from "lucide-react";
import { pull, signIn, signOut, signUp, useCloud } from "@/store/cloud";
import { timeAgo } from "@/lib/format";
import { PushCard } from "@/components/PushCard";
import { Button, Card, ErrorNote, Input, PageHeader, Segmented, Spinner } from "@/components/ui";

export default function AccountPage() {
  const { user, ready, status, lastSync, error } = useCloud();
  if (!ready) return <Spinner />;
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Cuenta y sincronización"
        subtitle="Inicia sesión para ver tu portafolio demo, watchlist, alertas y configuración en cualquier dispositivo."
      />
      {user ? (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <Cloud className="h-8 w-8 text-accent" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{user.email}</div>
              <div className="text-sm text-muted">
                {status === "syncing"
                  ? "Sincronizando…"
                  : status === "error"
                    ? "Error al sincronizar"
                    : lastSync
                      ? `Sincronizado ${timeAgo(lastSync)}`
                      : "Conectado"}
              </div>
            </div>
            <Button variant="ghost" onClick={() => void pull()}>
              <RefreshCw className="h-4 w-4" /> Sincronizar ahora
            </Button>
            <Button variant="ghost" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" /> Cerrar sesión
            </Button>
          </div>
          {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Los cambios se guardan en tu cuenta a los pocos segundos y los demás dispositivos los reciben al abrir la app (o cada 30 s).</li>
            <li>Tus perfiles también se sincronizan.</li>
            <li>
              Las claves de <b>Binance</b> no se suben a la nube por seguridad: pégalas en cada dispositivo donde quieras ver tu cuenta real.
            </li>
            <li>Si cierras sesión, este dispositivo conserva una copia local de tus datos.</li>
          </ul>
        </Card>
      ) : (
        <AuthForm />
      )}
      <div className="mt-4">
        <PushCard />
      </div>
    </div>
  );
}

function AuthForm() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === "login") await signIn(email.trim(), password);
      else {
        const r = await signUp(email.trim(), password);
        if (r.needsConfirmation)
          setInfo("Te enviamos un correo para confirmar tu cuenta. Abre el enlace y después inicia sesión aquí con tu correo y contraseña.");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo completar");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="mb-4 flex items-center gap-2 text-sm text-muted">
        <CloudOff className="h-5 w-5" /> Sin sesión: tus datos solo están en este dispositivo.
      </div>
      <div className="mb-4">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "login", label: "Iniciar sesión" },
            { value: "signup", label: "Crear cuenta" },
          ]}
        />
      </div>
      <form onSubmit={submit} className="grid max-w-sm gap-3">
        <Input label="Correo" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
            label="Contraseña"
            type="password"
            required
            minLength={6}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        <Button type="submit" disabled={busy}>
          {busy ? "Un momento…" : mode === "login" ? "Iniciar sesión" : "Crear cuenta"}
        </Button>
        {err && <ErrorNote>{err}</ErrorNote>}
        {info && <p className="text-sm text-emerald-400">{info}</p>}
      </form>
      <p className="mt-4 text-xs text-muted">
        Al iniciar sesión, lo que ya tengas en este dispositivo se sube a tu cuenta. Si tu cuenta ya tiene datos distintos, te preguntaremos cuáles conservar.
      </p>
    </Card>
  );
}
