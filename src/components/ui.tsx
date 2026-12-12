"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { fmtPct, tone } from "@/lib/format";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ title, action, children, className, pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx("card", className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-200">{title}</h2>
          {action}
        </header>
      )}
      <div className={pad ? "p-4" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, valueClass, hint }: { label: ReactNode; value: ReactNode; sub?: ReactNode; valueClass?: string; hint?: string }) {
  return (
    <div className="card px-4 py-3" title={hint}>
      <div className="text-xs text-muted">{label}</div>
      <div className={cx("num mt-1 text-lg font-semibold sm:text-xl", valueClass)}>{value}</div>
      {sub != null && <div className="num mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function Change({ pct, className }: { pct: number | undefined | null; className?: string }) {
  const bg = pct == null || pct === 0 ? "bg-zinc-800/60" : pct > 0 ? "bg-emerald-500/10" : "bg-rose-500/10";
  return <span className={cx("num inline-block rounded-md px-1.5 py-0.5 text-xs font-medium", bg, tone(pct), className)}>{fmtPct(pct)}</span>;
}

/** Text that briefly flashes green/red when the numeric value changes. */
export function FlashNumber({ value, children, className }: { value: number | undefined; children: ReactNode; className?: string }) {
  const prev = useRef(value);
  const [cls, setCls] = useState("");
  useEffect(() => {
    if (value != null && prev.current != null && value !== prev.current) {
      const c = value > prev.current ? "flash-up" : "flash-down";
      setCls("");
      const r = requestAnimationFrame(() => setCls(c));
      prev.current = value;
      return () => cancelAnimationFrame(r);
    }
    prev.current = value;
  }, [value]);
  return <span className={cx("num rounded px-0.5", cls, className)}>{children}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, size = "sm" }: { value: T; options: { value: T; label: ReactNode }[] | T[]; onChange: (v: T) => void; size?: "sm" | "xs" }) {
  const opts = (options as (T | { value: T; label: ReactNode })[]).map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  return (
    <div className="scrollbar-thin inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-panel-2 p-0.5">
      {opts.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            "whitespace-nowrap rounded-md font-medium transition",
            size === "xs" ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-xs sm:text-sm",
            value === o.value ? "bg-accent text-white" : "text-muted hover:text-zinc-200",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Button({ children, variant = "primary", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "buy" | "sell" | "danger" }) {
  const v = {
    primary: "bg-accent hover:bg-blue-500 text-white",
    ghost: "border border-line bg-panel-2 hover:bg-zinc-800 text-zinc-200",
    buy: "bg-emerald-600 hover:bg-emerald-500 text-white",
    sell: "bg-rose-600 hover:bg-rose-500 text-white",
    danger: "border border-rose-900 bg-rose-950/40 text-rose-300 hover:bg-rose-900/40",
  }[variant];
  return (
    <button {...p} className={cx("inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40", v, className)}>
      {children}
    </button>
  );
}

export function Input({ label, suffix, className, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode; suffix?: ReactNode }) {
  return (
    <label className={cx("block", className)}>
      {label && <span className="mb-1 block text-xs text-muted">{label}</span>}
      <span className="flex items-center rounded-lg border border-line bg-panel-2 focus-within:border-accent">
        <input {...p} className="num w-full min-w-0 bg-transparent px-3 py-2 text-sm outline-none placeholder:text-zinc-600" />
        {suffix && <span className="pr-3 text-xs text-muted">{suffix}</span>}
      </span>
    </label>
  );
}

export function Select({ label, children, className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: ReactNode }) {
  return (
    <label className={cx("block", className)}>
      {label && <span className="mb-1 block text-xs text-muted">{label}</span>}
      <select {...p} className="w-full rounded-lg border border-line bg-panel-2 px-3 py-2 text-sm outline-none focus:border-accent">
        {children}
      </select>
    </label>
  );
}

export function Spinner({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-600 border-t-accent" />
      {label}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <div className="text-sm font-medium text-zinc-300">{title}</div>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-300">{children}</div>;
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function AssetBadge({ symbol }: { symbol: string }) {
  const base = symbol.replace(/USDT$/, "").replace(/[=^].*$|\..*$/, "").replace("^", "");
  const label = (base || symbol).slice(0, 4);
  let h = 0;
  for (const ch of symbol) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
      style={{ background: `hsl(${h} 55% 35%)` }}
    >
      {label}
    </span>
  );
}

export function Disclaimer() {
  return (
    <p className="mt-8 text-center text-xs text-zinc-600">
      Simulador educativo con dinero ficticio. Los datos provienen de fuentes públicas gratuitas (Binance y Yahoo Finance) y pueden
      tener retrasos o errores. Nada en esta app es asesoría financiera.
    </p>
  );
}
