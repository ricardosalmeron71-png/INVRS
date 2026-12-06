const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat("es-MX", opts);

export function priceDecimals(v: number) {
  const a = Math.abs(v);
  if (a === 0) return 2;
  if (a >= 1000) return 2;
  if (a >= 1) return a >= 100 ? 2 : 3;
  if (a >= 0.01) return 4;
  if (a >= 0.0001) return 6;
  return 8;
}

export function fmtPrice(v: number | undefined | null, currency?: string) {
  if (v == null || !Number.isFinite(v)) return "—";
  const d = priceDecimals(v);
  const s = nf({ minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d }).format(v);
  return currency ? `${currencySymbol(currency)}${s}` : s;
}

export function currencySymbol(c: string) {
  switch (c) {
    case "USD":
    case "MXN":
    case "CAD":
    case "AUD":
    case "ARS":
    case "CLP":
    case "COP":
      return "$";
    case "EUR":
      return "€";
    case "GBP":
      return "£";
    case "GBp":
      return "p";
    case "JPY":
    case "CNY":
      return "¥";
    case "BRL":
      return "R$";
    case "INR":
      return "₹";
    case "KRW":
      return "₩";
    case "CHF":
      return "CHF ";
    case "HKD":
      return "HK$";
    default:
      return c ? `${c} ` : "";
  }
}

export function fmtMoney(v: number | undefined | null, currency = "USD", decimals = 2) {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v < 0 ? "-" : ""}${currencySymbol(currency)}${nf({ minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Math.abs(v))}`;
}

export function fmtSigned(v: number | undefined | null, currency = "USD") {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${fmtMoney(v, currency)}`;
}

export function fmtPct(v: number | undefined | null, decimals = 2, signed = true) {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${signed && v > 0 ? "+" : ""}${v.toFixed(decimals)}%`;
}

export function fmtNum(v: number | undefined | null, decimals = 2) {
  if (v == null || !Number.isFinite(v)) return "—";
  return nf({ maximumFractionDigits: decimals }).format(v);
}

export function fmtQty(v: number) {
  return nf({ maximumFractionDigits: Math.abs(v) < 1 ? 8 : 4 }).format(v);
}

export function fmtCompact(v: number | undefined | null, currency?: string) {
  if (v == null || !Number.isFinite(v)) return "—";
  const s = nf({ notation: "compact", maximumFractionDigits: 2 }).format(v);
  return currency ? `${currencySymbol(currency)}${s}` : s;
}

export function fmtDate(ms: number, withTime = false) {
  return new Date(ms).toLocaleString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function timeAgo(ms: number) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return "hace segundos";
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} d`;
}

export const tone = (v: number | undefined | null) =>
  v == null || v === 0 ? "text-zinc-400" : v > 0 ? "text-emerald-400" : "text-rose-400";
