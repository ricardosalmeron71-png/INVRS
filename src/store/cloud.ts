"use client";
import { create } from "zustand";
import type { User } from "@supabase/supabase-js";
import { STATE_TABLE, supabase } from "@/lib/supabase";
import { getActiveProfile, listProfiles, onLocalWrite, saveProfiles } from "@/lib/storage";
import { usePortfolio } from "./portfolio";
import { registerSW } from "@/lib/push";

/**
 * Cloud sync: when signed in, the demo account of each profile (localStorage key
 * `${profile}::invrs-portfolio`) is mirrored to the `invrs_user_state` table as `portfolio:${profile}`.
 * Last write wins; other devices pull changes on focus and every 30 s.
 * Binance API keys are never synced: they stay on each device.
 */

const SUFFIX = "::invrs-portfolio";
const SEEN = "invrs:sync-seen"; // remote key -> updated_at last applied/pushed on this device

type Status = "off" | "syncing" | "ok" | "error";
interface CloudState {
  user: User | null;
  ready: boolean;
  status: Status;
  lastSync: number | null;
  error: string | null;
}
export const useCloud = create<CloudState>(() => ({ user: null, ready: false, status: "off", lastSync: null, error: null }));

const remoteKey = (profile: string) => `portfolio:${profile}`;
const localKey = (profile: string) => `${profile}${SUFFIX}`;

function seen(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SEEN) || "{}");
  } catch {
    return {};
  }
}
function markSeen(k: string, t: string) {
  localStorage.setItem(SEEN, JSON.stringify({ ...seen(), [k]: t }));
}

let applyingRemote = false;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const pending = new Set<string>();

function setStatus(status: Status, error: string | null = null) {
  useCloud.setState({ status, error, ...(status === "ok" ? { lastSync: Date.now() } : {}) });
}

function hasActivity(raw: string | null) {
  if (!raw) return false;
  try {
    const s = JSON.parse(raw).state;
    return !!(s?.trades?.length || s?.orders?.length || s?.watchlist?.length || s?.alerts?.length);
  } catch {
    return false;
  }
}

async function push(profile: string) {
  const user = useCloud.getState().user;
  if (!user) return;
  const raw = localStorage.getItem(localKey(profile));
  if (!raw) return;
  pending.delete(profile);
  setStatus("syncing");
  const { data, error } = await supabase()
    .from(STATE_TABLE)
    .upsert({ user_id: user.id, key: remoteKey(profile), value: JSON.parse(raw), updated_at: new Date().toISOString() })
    .select("updated_at")
    .single();
  if (error) return setStatus("error", error.message);
  markSeen(remoteKey(profile), data.updated_at);
  setStatus("ok");
}

function applyRemote(profile: string, value: unknown, updatedAt: string) {
  applyingRemote = true;
  try {
    localStorage.setItem(localKey(profile), JSON.stringify(value));
  } finally {
    applyingRemote = false;
  }
  markSeen(remoteKey(profile), updatedAt);
  if (profile === getActiveProfile()) void usePortfolio.persist.rehydrate();
}

/** Pull every remote profile that changed since this device last saw it. */
export async function pull({ initial = false } = {}) {
  const user = useCloud.getState().user;
  if (!user) return;
  setStatus("syncing");
  const { data, error } = await supabase().from(STATE_TABLE).select("key, value, updated_at").like("key", "portfolio:%");
  if (error) return setStatus("error", error.message);
  const s = seen();
  const remoteProfiles = new Set<string>();
  for (const row of data) {
    const profile = row.key.slice("portfolio:".length);
    remoteProfiles.add(profile);
    if (s[row.key] === row.updated_at || pending.has(profile)) continue;
    const local = localStorage.getItem(localKey(profile));
    // First link of this device: if both sides have their own activity, let the user choose.
    if (initial && !s[row.key] && hasActivity(local) && JSON.stringify(row.value) !== local) {
      const useCloudData = confirm(
        `El perfil "${profile}" tiene datos distintos en este dispositivo y en tu cuenta.\n\n` +
          `Aceptar = usar los datos de tu cuenta (en la nube).\nCancelar = subir los de este dispositivo y reemplazar los de la nube.`,
      );
      if (!useCloudData) {
        await push(profile);
        continue;
      }
    }
    applyRemote(profile, row.value, row.updated_at);
  }
  if (remoteProfiles.size) saveProfiles([...listProfiles(), ...remoteProfiles]);
  // Upload local profiles the cloud doesn't have yet.
  for (const p of listProfiles()) if (!remoteProfiles.has(p) && localStorage.getItem(localKey(p))) await push(p);
  if (useCloud.getState().status === "syncing") setStatus("ok");
}

let started = false;
/** Start auth listener + sync loop. Safe to call more than once. */
export function startCloud() {
  if (started || typeof window === "undefined") return;
  started = true;
  void registerSW().catch(() => {});
  const sb = supabase();

  let linkedFor: string | null = null;
  const onSession = (user: User | null) => {
    useCloud.setState({ user, ready: true });
    if (!user) {
      linkedFor = null;
      return setStatus("off");
    }
    if (linkedFor !== user.id) {
      linkedFor = user.id;
      void pull({ initial: true });
    }
  };
  sb.auth.getSession().then(({ data }) => onSession(data.session?.user ?? null));
  sb.auth.onAuthStateChange((_event, session) => onSession(session?.user ?? null));

  onLocalWrite((key) => {
    if (applyingRemote || !key.endsWith(SUFFIX) || !useCloud.getState().user) return;
    const profile = key.slice(0, -SUFFIX.length);
    pending.add(profile);
    clearTimeout(timers.get(profile));
    timers.set(profile, setTimeout(() => void push(profile), 2500));
  });

  const refresh = () => {
    if (document.visibilityState === "visible") void pull();
  };
  document.addEventListener("visibilitychange", refresh);
  setInterval(refresh, 30_000);
  // Flush pending changes when leaving the page.
  window.addEventListener("pagehide", () => pending.forEach((p) => void push(p)));
}

/** Remove a deleted profile from the cloud too (otherwise it would come back on the next pull). */
export async function deleteRemoteProfile(profile: string) {
  if (!useCloud.getState().user) return;
  await supabase().from(STATE_TABLE).delete().eq("key", remoteKey(profile));
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase().auth.signInWithPassword({ email, password });
  if (error) throw new Error(translate(error.message));
}

export async function signUp(email: string, password: string) {
  const { data, error } = await supabase().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}/cuenta` },
  });
  if (error) throw new Error(translate(error.message));
  return { needsConfirmation: !data.session };
}

export async function signOut() {
  await supabase().auth.signOut();
  localStorage.removeItem(SEEN);
}

function translate(m: string) {
  if (/invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
  if (/email not confirmed/i.test(m)) return "Primero confirma tu correo con el enlace que te enviamos.";
  if (/already registered|already exists/i.test(m)) return "Ese correo ya tiene cuenta. Usa \"Iniciar sesión\".";
  if (/password should be at least/i.test(m)) return "La contraseña debe tener al menos 6 caracteres.";
  if (/rate limit/i.test(m)) return "Demasiados intentos. Espera unos minutos.";
  return m;
}
