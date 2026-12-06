import type { StateStorage } from "zustand/middleware";

/**
 * Storage layer for user data.
 *
 * Today everything lives in the browser (localStorage), namespaced by *profile*, so several
 * people can already share one device with separate demo accounts.
 *
 * To make the app multi-user with cloud sync later, replace `backend` with an adapter that
 * reads/writes the same JSON blobs to a database (e.g. Supabase/Postgres table
 * `user_state(user_id, key, value jsonb)`), keyed by the authenticated user id instead of
 * the local profile name. Nothing else in the app needs to change.
 */

const PROFILE_KEY = "invrs:active-profile";
const PROFILES_KEY = "invrs:profiles";
export const DEFAULT_PROFILE = "Principal";

type WriteListener = (key: string, value: string) => void;
const writeListeners = new Set<WriteListener>();
/** Notified after every app write (used by cloud sync). Returns an unsubscribe function. */
export function onLocalWrite(fn: WriteListener) {
  writeListeners.add(fn);
  return () => void writeListeners.delete(fn);
}

const backend: StateStorage = {
  getItem: (k) => (typeof window === "undefined" ? null : window.localStorage.getItem(k)),
  setItem: (k, v) => {
    if (typeof window === "undefined") return;
    const prev = window.localStorage.getItem(k);
    window.localStorage.setItem(k, v);
    if (prev !== v) writeListeners.forEach((fn) => fn(k, v));
  },
  removeItem: (k) => {
    if (typeof window !== "undefined") window.localStorage.removeItem(k);
  },
};

export function getActiveProfile(): string {
  if (typeof window === "undefined") return DEFAULT_PROFILE;
  return window.localStorage.getItem(PROFILE_KEY) || DEFAULT_PROFILE;
}

export function listProfiles(): string[] {
  if (typeof window === "undefined") return [DEFAULT_PROFILE];
  try {
    const l = JSON.parse(window.localStorage.getItem(PROFILES_KEY) || "[]") as string[];
    return l.length ? l : [DEFAULT_PROFILE];
  } catch {
    return [DEFAULT_PROFILE];
  }
}

export function saveProfiles(list: string[]) {
  window.localStorage.setItem(PROFILES_KEY, JSON.stringify([...new Set(list)]));
}

export function setActiveProfile(name: string) {
  const list = listProfiles();
  if (!list.includes(name)) saveProfiles([...list, name]);
  window.localStorage.setItem(PROFILE_KEY, name);
}

export function deleteProfile(name: string) {
  const list = listProfiles().filter((p) => p !== name);
  saveProfiles(list.length ? list : [DEFAULT_PROFILE]);
  for (const k of Object.keys(window.localStorage)) if (k.startsWith(`${name}::`)) window.localStorage.removeItem(k);
  if (getActiveProfile() === name) window.localStorage.setItem(PROFILE_KEY, list[0] ?? DEFAULT_PROFILE);
}

/** StateStorage that namespaces every key with the active profile. */
export const profileStorage: StateStorage = {
  getItem: (k) => backend.getItem(`${getActiveProfile()}::${k}`),
  setItem: (k, v) => backend.setItem(`${getActiveProfile()}::${k}`, v),
  removeItem: (k) => backend.removeItem(`${getActiveProfile()}::${k}`),
};
