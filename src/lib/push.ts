"use client";
import { supabase, SUPABASE_URL } from "./supabase";
const FN = () => `${SUPABASE_URL}/functions/v1/invrs-push`;

export type PushState = "unsupported" | "ios-needs-install" | "denied" | "off" | "on";

export const isIOS = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

export async function registerSW() {
  if (!("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker.register("/sw.js");
}

export async function pushState(): Promise<PushState> {
  if (typeof window === "undefined") return "unsupported";
  if (isIOS() && !isStandalone()) return "ios-needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

function keyToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function deviceName() {
  const ua = navigator.userAgent;
  const os = /iphone|ipad/i.test(ua) ? "iPhone/iPad" : /android/i.test(ua) ? "Android" : /mac/i.test(ua) ? "Mac" : /windows/i.test(ua) ? "Windows" : "Otro";
  const br = /edg\//i.test(ua) ? "Edge" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "Navegador";
  return `${os} · ${br}`;
}

/** Ask permission, subscribe this device and save it to the user's account. */
export async function enablePush() {
  const { data } = await supabase().auth.getUser();
  if (!data.user) throw new Error("Inicia sesión primero.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("No diste permiso de notificaciones. Actívalo en los ajustes del navegador.");
  const reg = (await registerSW())!;
  await navigator.serviceWorker.ready;
  const { publicKey } = await fetch(FN()).then((r) => r.json());
  let sub = await reg.pushManager.getSubscription();
  if (!sub)
    sub = await Promise.race([
      reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }),
      new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error("El navegador no respondió. Intenta de nuevo o usa Chrome (Android) / Safari desde la app instalada (iPhone).")), 25_000),
      ),
    ]);
  const { error } = await supabase()
    .from("invrs_push_subscriptions")
    .upsert({ endpoint: sub.endpoint, user_id: data.user.id, subscription: sub.toJSON(), device: deviceName() });
  if (error) throw new Error(error.message);
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await supabase().from("invrs_push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

/** Show a local notification (works on Android too, where `new Notification()` is not allowed). */
export async function showLocal(title: string, body: string, tag?: string, url = "/") {
  try {
    const reg = await navigator.serviceWorker?.getRegistration("/");
    if (reg) return void (await reg.showNotification(title, { body, tag, icon: "/icon.svg", data: { url } }));
    new Notification(title, { body, tag, icon: "/icon.svg" });
  } catch {
    /* ignore */
  }
}
