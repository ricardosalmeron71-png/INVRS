"use client";
import { useEffect, useState } from "react";
import { Bell, CheckCircle2, XCircle } from "lucide-react";
import type { Notice } from "@/store/portfolio";
import { cx } from "./ui";

export function Toaster() {
  const [items, setItems] = useState<Notice[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const n = (e as CustomEvent<Notice>).detail;
      setItems((l) => [...l, n].slice(-4));
      setTimeout(() => setItems((l) => l.filter((x) => x.id !== n.id)), 5000);
    };
    window.addEventListener("invrs:notice", on);
    return () => window.removeEventListener("invrs:notice", on);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-3 md:bottom-6 md:items-end md:pr-6">
      {items.map((n) => (
        <div
          key={n.id}
          role="status"
          className={cx(
            "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-panel-2 p-3 shadow-2xl",
            n.kind === "error" ? "border-rose-800" : n.kind === "alert" ? "border-amber-700" : "border-emerald-800",
          )}
        >
          {n.kind === "error" ? (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          ) : n.kind === "alert" ? (
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <div className="min-w-0">
            <div className="text-sm font-medium">{n.title}</div>
            <div className="num text-xs text-muted">{n.body}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
