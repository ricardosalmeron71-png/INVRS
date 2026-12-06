"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BellOff, BellRing, Share, SquarePlus } from "lucide-react";
import { disablePush, enablePush, pushState, showLocal, type PushState } from "@/lib/push";
import { useCloud } from "@/store/cloud";
import { Button, Card, ErrorNote } from "./ui";

/** Turn on push notifications (price alerts and orders) for this device, even with the app closed. */
export function PushCard() {
  const user = useCloud((s) => s.user);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    pushState().then(setState);
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo completar");
    } finally {
      setState(await pushState());
      setBusy(false);
    }
  };

  return (
    <Card title="Notificaciones en este dispositivo">
      <p className="mb-3 text-sm text-muted">
        Te avisamos cuando se cumple una <b>alerta de precio</b> o cuando el precio llega a una de tus <b>órdenes pendientes</b> del demo,
        aunque tengas la app cerrada. Se revisa cada minuto.
      </p>
      {state === null ? null : !user ? (
        <p className="text-sm">
          Primero <Link href="/cuenta" className="text-accent underline">inicia sesión</Link>: el servidor necesita saber cuáles son tus alertas.
        </p>
      ) : state === "ios-needs-install" ? (
        <div className="space-y-2 text-sm">
          <p>En iPhone las notificaciones solo funcionan si instalas la app en tu pantalla de inicio (iOS 16.4 o más nuevo):</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              Abre esta página en <b>Safari</b> y toca <Share className="inline h-4 w-4" /> <b>Compartir</b>.
            </li>
            <li>
              Elige <SquarePlus className="inline h-4 w-4" /> <b>Agregar a inicio</b>.
            </li>
            <li>Abre INVRS desde el ícono nuevo, inicia sesión y regresa aquí para activarlas.</li>
          </ol>
        </div>
      ) : state === "unsupported" ? (
        <p className="text-sm">Este navegador no permite notificaciones push. En Android usa Chrome; en computadora, Chrome, Edge o Firefox.</p>
      ) : state === "denied" ? (
        <p className="text-sm">
          Bloqueaste las notificaciones para este sitio. Actívalas en los ajustes del navegador (ícono del candado junto a la dirección → Notificaciones →
          Permitir) y recarga.
        </p>
      ) : state === "on" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm text-emerald-400">
            <BellRing className="h-4 w-4" /> Activadas en este dispositivo
          </span>
          <Button variant="ghost" disabled={busy} onClick={() => void showLocal("🔔 Prueba de INVRS", "Así se verán tus alertas de precio.", "test")}>
            Probar
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => run(disablePush)}>
            <BellOff className="h-4 w-4" /> Desactivar
          </Button>
        </div>
      ) : (
        <Button disabled={busy} onClick={() => run(enablePush)}>
          <BellRing className="h-4 w-4" /> {busy ? "Activando…" : "Activar notificaciones"}
        </Button>
      )}
      {err && (
        <div className="mt-3">
          <ErrorNote>{err}</ErrorNote>
        </div>
      )}
    </Card>
  );
}
