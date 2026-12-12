"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  BriefcaseBusiness,
  ChartCandlestick,
  FlaskConical,
  Globe2,
  LayoutDashboard,
  Newspaper,
  Wallet,
  ListOrdered,
  Search,
  Settings,
  Star,
  Menu,
  Bot,
  Cloud,
  CloudOff,
  X,
} from "lucide-react";
import { MARKETS } from "@/lib/markets";
import { fmtMoney, timeAgo } from "@/lib/format";
import { usePortfolio } from "@/store/portfolio";
import { usePrices } from "@/store/prices";
import { usePortfolioValue } from "@/hooks/usePortfolioValue";
import { LiveEngine } from "./LiveEngine";
import { SearchPalette } from "./SearchPalette";
import { Toaster } from "./Toaster";
import { startCloud, useCloud } from "@/store/cloud";
import { cx, Spinner } from "./ui";

const NAV = [
  { href: "/", label: "Inicio", icon: LayoutDashboard },
  { href: "/mercados", label: "Mercados", icon: Globe2 },
  { href: "/portafolio", label: "Portafolio demo", short: "Portafolio", icon: BriefcaseBusiness },
  { href: "/ordenes", label: "Órdenes e historial", short: "Órdenes", icon: ListOrdered },
  { href: "/bot", label: "Piloto automático (IA)", short: "Bot IA", icon: Bot },
  { href: "/binance", label: "Mi Binance (real)", short: "Binance", icon: Wallet },
  { href: "/noticias", label: "Noticias", icon: Newspaper },
  { href: "/backtest", label: "Backtest / ¿Qué pasaría si…?", short: "Backtest", icon: FlaskConical },
  { href: "/seguimiento", label: "Watchlist y alertas", short: "Watchlist", icon: Star },
  { href: "/cuenta", label: "Cuenta y sincronización", short: "Cuenta", icon: Cloud },
  { href: "/configuracion", label: "Configuración", icon: Settings },
];

const MOBILE = ["/", "/mercados", "/portafolio", "/noticias"];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [searchOpen, setSearchOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", h);
    startCloud();
    setHydrated(true);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => setBellOpen(false), [path]);

  return (
    <div className="flex min-h-dvh">
      {/* Sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-panel md:flex">
        <Link href="/" className="flex items-center gap-2 px-5 py-5">
          <ChartCandlestick className="h-6 w-6 text-accent" />
          <span className="text-lg font-bold tracking-tight">INVRS</span>
          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">DEMO</span>
        </Link>
        <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4">
          {NAV.map((n) => (
            <div key={n.href}>
              <Link
                href={n.href}
                className={cx(
                  "mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm",
                  isActive(path, n.href) ? "bg-accent/15 text-white" : "text-muted hover:bg-panel-2 hover:text-zinc-200",
                )}
              >
                <n.icon className="h-4 w-4" />
                {n.label}
              </Link>
              {n.href === "/mercados" && (
                <div className="mb-1 ml-5 border-l border-line pl-3">
                  {MARKETS.map((m) => (
                    <Link
                      key={m.slug}
                      href={`/mercados/${m.slug}`}
                      className={cx(
                        "block rounded px-2 py-1 text-xs",
                        path === `/mercados/${m.slug}` ? "text-white" : "text-zinc-500 hover:text-zinc-300",
                      )}
                    >
                      {m.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
        {hydrated && <SidebarAccount />}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-bg/85 px-3 py-2.5 backdrop-blur sm:px-5">
          <Link href="/" className="flex items-center gap-1.5 md:hidden">
            <ChartCandlestick className="h-5 w-5 text-accent" />
            <span className="font-bold">INVRS</span>
          </Link>
          <button
            onClick={() => setSearchOpen(true)}
            className="ml-auto flex w-full max-w-md items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-left text-sm text-muted hover:border-zinc-600 md:ml-0"
          >
            <Search className="h-4 w-4" />
            <span className="truncate">Buscar activo…</span>
            <kbd className="ml-auto hidden rounded border border-line px-1.5 text-[10px] sm:inline">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <LiveDot />
            {hydrated && <CloudButton />}
            {hydrated && <Bellbutton open={bellOpen} setOpen={setBellOpen} />}
            <Link href="/configuracion" className="rounded-lg p-2 text-muted hover:bg-panel md:hidden" aria-label="Configuración">
              <Settings className="h-5 w-5" />
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-3 pb-24 pt-5 sm:px-5 md:pb-10">
          {/* Data lives in the browser (localStorage), so pages render after mount to avoid hydration mismatches. */}
          {hydrated ? children : <Spinner />}
        </main>
      </div>

      {/* Bottom nav (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.filter((n) => MOBILE.includes(n.href)).map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={cx("flex flex-col items-center gap-0.5 py-2 text-[10px]", isActive(path, n.href) ? "text-accent" : "text-muted")}
          >
            <n.icon className="h-5 w-5" />
            {n.short ?? n.label}
          </Link>
        ))}
        <button
          onClick={() => setMoreOpen(true)}
          className={cx(
            "flex flex-col items-center gap-0.5 py-2 text-[10px]",
            NAV.some((n) => !MOBILE.includes(n.href) && isActive(path, n.href)) ? "text-accent" : "text-muted",
          )}
        >
          <Menu className="h-5 w-5" />
          Más
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <div
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-panel p-3 pb-[calc(env(safe-area-inset-bottom)+12px)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-sm font-semibold">Más secciones</span>
              <button onClick={() => setMoreOpen(false)} className="rounded p-1 text-muted" aria-label="Cerrar">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {NAV.filter((n) => !MOBILE.includes(n.href)).map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  onClick={() => setMoreOpen(false)}
                  className={cx(
                    "flex items-center gap-2 rounded-lg border border-line px-3 py-3 text-sm",
                    isActive(path, n.href) ? "border-accent/60 text-accent" : "text-zinc-200",
                  )}
                >
                  <n.icon className="h-5 w-5 shrink-0" />
                  {n.short ?? n.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      {hydrated && <LiveEngine />}
      <Toaster />
    </div>
  );
}

function SidebarAccount() {
  const { equity } = usePortfolioValue();
  const cash = usePortfolio((s) => s.cash);
  const initial = usePortfolio((s) => s.settings.initialCash);
  const ret = initial > 0 ? (equity / initial - 1) * 100 : 0;
  return (
    <Link href="/portafolio" className="m-3 rounded-xl border border-line bg-panel-2 p-3 hover:border-zinc-600">
      <div className="text-xs text-muted">Valor de la cuenta demo</div>
      <div className="num text-lg font-semibold">{fmtMoney(equity)}</div>
      <div className="num flex justify-between text-xs">
        <span className="text-muted">Efectivo {fmtMoney(cash, "USD", 0)}</span>
        <span className={ret >= 0 ? "text-emerald-400" : "text-rose-400"}>
          {ret >= 0 ? "+" : ""}
          {ret.toFixed(2)}%
        </span>
      </div>
    </Link>
  );
}

function LiveDot() {
  const connected = usePrices((s) => s.connected);
  const last = usePrices((s) => s.lastUpdate);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 5000);
    return () => clearInterval(id);
  }, []);
  const fresh = last && Date.now() - last < 20_000;
  return (
    <span
      className="hidden items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs text-muted sm:flex"
      title={last ? `Última actualización ${timeAgo(last)}` : "Esperando datos"}
    >
      <span className={cx("h-2 w-2 rounded-full", connected || fresh ? "animate-pulse bg-emerald-400" : "bg-zinc-600")} />
      {connected || fresh ? "En vivo" : "En espera"}
    </span>
  );
}

function Bellbutton({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const notices = usePortfolio((s) => s.notices);
  const markAllRead = usePortfolio((s) => s.markAllRead);
  const clear = usePortfolio((s) => s.clearNotices);
  const unread = notices.filter((n) => !n.read).length;
  return (
    <div className="relative">
      <button
        onClick={() => {
          setOpen(!open);
          if (!open) setTimeout(markAllRead, 1500);
        }}
        className="relative rounded-lg p-2 text-muted hover:bg-panel hover:text-white"
        aria-label="Notificaciones"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="card absolute right-0 top-11 z-50 w-80 max-w-[90vw] overflow-hidden shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-3 py-2 text-sm">
            <span className="font-medium">Notificaciones</span>
            {notices.length > 0 && (
              <button onClick={clear} className="text-xs text-muted hover:text-white">
                Limpiar
              </button>
            )}
          </div>
          <div className="scrollbar-thin max-h-96 overflow-y-auto">
            {!notices.length && <div className="px-3 py-6 text-center text-sm text-muted">Sin notificaciones</div>}
            {notices.map((n) => (
              <div key={n.id} className={cx("border-b border-line/60 px-3 py-2", !n.read && "bg-accent/5")}>
                <div className="text-sm">{n.title}</div>
                <div className="num text-xs text-muted">{n.body}</div>
                <div className="text-[10px] text-zinc-600">{timeAgo(n.time)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CloudButton() {
  const { user, status } = useCloud();
  const Icon = user ? Cloud : CloudOff;
  return (
    <Link
      href="/cuenta"
      className={cx(
        "rounded-lg p-2 hover:bg-panel",
        !user ? "text-muted" : status === "error" ? "text-rose-400" : status === "syncing" ? "animate-pulse text-accent" : "text-accent",
      )}
      aria-label={user ? "Cuenta sincronizada" : "Iniciar sesión para sincronizar"}
      title={user ? `Sincronizado (${user.email})` : "Inicia sesión para ver tus datos en cualquier dispositivo"}
    >
      <Icon className="h-5 w-5" />
    </Link>
  );
}
