// GENERATED from src/lib/bot/engine.ts by npm run bundle:bot. Do not edit.

// src/lib/indicators.ts
function ema(values, period) {
  const out = new Array(values.length).fill(NaN);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}
function rsi(values, period = 14) {
  const out = new Array(values.length).fill(NaN);
  if (values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}
function macd(values, fast = 12, slow = 26, signal = 9) {
  const ef = ema(values, fast);
  const es = ema(values, slow);
  const line = values.map((_, i) => ef[i] - es[i]);
  const start = line.findIndex((v) => !Number.isNaN(v));
  const sig = new Array(values.length).fill(NaN);
  if (start >= 0) {
    const s = ema(line.slice(start), signal);
    for (let i = 0; i < s.length; i++) sig[start + i] = s[i];
  }
  const hist = line.map((v, i) => v - sig[i]);
  return { line, signal: sig, hist };
}
function atr(high, low, close, period = 14) {
  const tr = close.map(
    (c, i) => i === 0 ? high[i] - low[i] : Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]))
  );
  const out = new Array(close.length).fill(NaN);
  if (close.length < period) return out;
  let prev = tr.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < tr.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

// src/lib/bot/engine.ts
var PROFILES = {
  conservador: {
    label: "Conservador",
    buyAt: 50,
    sellAt: -10,
    stopAtr: 2,
    takeAtr: 4,
    riskPct: 0.5,
    maxWeight: 15,
    reserve: 20,
    desc: "Solo compra con se\xF1ales muy claras, posiciones peque\xF1as y stops cercanos. Deja 20 % en efectivo."
  },
  moderado: {
    label: "Moderado",
    buyAt: 40,
    sellAt: -20,
    stopAtr: 2.5,
    takeAtr: 5,
    riskPct: 1,
    maxWeight: 20,
    reserve: 10,
    desc: "Equilibrio entre oportunidades y riesgo. Arriesga ~1 % del capital por operaci\xF3n."
  },
  agresivo: {
    label: "Agresivo",
    buyAt: 30,
    sellAt: -30,
    stopAtr: 3,
    takeAtr: 7,
    riskPct: 2,
    maxWeight: 30,
    reserve: 5,
    desc: "Entra antes, aguanta m\xE1s volatilidad y busca ganancias m\xE1s grandes. M\xE1s operaciones y m\xE1s riesgo."
  }
};
var DEFAULT_UNIVERSE = [
  ["crypto", "BTCUSDT", "Bitcoin"],
  ["crypto", "ETHUSDT", "Ethereum"],
  ["crypto", "SOLUSDT", "Solana"],
  ["crypto", "BNBUSDT", "BNB"],
  ["crypto", "XRPUSDT", "XRP"],
  ["crypto", "ADAUSDT", "Cardano"],
  ["crypto", "DOGEUSDT", "Dogecoin"],
  ["crypto", "LINKUSDT", "Chainlink"],
  ["yahoo", "AAPL", "Apple"],
  ["yahoo", "MSFT", "Microsoft"],
  ["yahoo", "NVDA", "NVIDIA"],
  ["yahoo", "GOOGL", "Alphabet"],
  ["yahoo", "AMZN", "Amazon"],
  ["yahoo", "META", "Meta"],
  ["yahoo", "TSLA", "Tesla"],
  ["yahoo", "SPY", "S&P 500 ETF"],
  ["yahoo", "QQQ", "Nasdaq 100 ETF"]
].map(([source, symbol, name]) => ({ key: `${source}:${symbol}`, source, symbol, name }));
var DEFAULT_CONFIG = {
  enabled: false,
  risk: "moderado",
  startCash: 1e4,
  maxPositions: 6,
  commissionPct: 0.1,
  universe: DEFAULT_UNIVERSE,
  notify: true
};
function newState(startCash, now = Date.now()) {
  return { version: 1, createdAt: now, startCash, cash: startCash, positions: {}, trades: [], equity: [{ t: now, v: startCash }], analysis: [], lastRun: 0, runs: 0 };
}
var lastOf = (a) => a[a.length - 1];
var pct = (a, b) => (a / b - 1) * 100;
var id = () => Math.random().toString(36).slice(2, 10);
function analyze(candles) {
  if (candles.length < 210) return null;
  const c = candles.map((k) => k.close);
  const price = lastOf(c);
  const e50 = lastOf(ema(c, 50));
  const e200 = lastOf(ema(c, 200));
  const r = rsi(c, 14);
  const rNow = lastOf(r);
  const rPrev = r[r.length - 4];
  const m = macd(c);
  const h = m.hist;
  const hNow = lastOf(h);
  const hPrev = h[h.length - 2];
  const a = lastOf(atr(candles.map((k) => k.high), candles.map((k) => k.low), c, 14));
  const ch24 = pct(price, c[c.length - 25]);
  const ch7d = c.length > 169 ? pct(price, c[c.length - 169]) : 0;
  let s = 0;
  const why = [];
  const add = (w, text) => {
    s += w;
    why.push([w, text]);
  };
  const up = e50 > e200;
  add(up ? 25 : -25, up ? "Tendencia alcista: EMA 50 sobre EMA 200" : "Tendencia bajista: EMA 50 bajo EMA 200");
  add(price > e50 ? 15 : -15, price > e50 ? `Precio ${pct(price, e50).toFixed(1)}% sobre su media de 50 h` : `Precio ${pct(price, e50).toFixed(1)}% bajo su media de 50 h`);
  if (hPrev <= 0 && hNow > 0) add(20, "MACD acaba de cruzar al alza (impulso nuevo)");
  else if (hPrev >= 0 && hNow < 0) add(-20, "MACD acaba de cruzar a la baja (pierde impulso)");
  else add(hNow > 0 ? 10 : -10, hNow > 0 ? "MACD positivo: impulso alcista" : "MACD negativo: impulso bajista");
  if (rNow > 75) add(-20, `RSI ${rNow.toFixed(0)}: sobrecomprado, riesgo de correcci\xF3n`);
  else if (rNow >= 50 && rNow <= 68 && rNow > rPrev) add(10, `RSI ${rNow.toFixed(0)} subiendo en zona sana`);
  else if (rNow < 30 && up) add(15, `RSI ${rNow.toFixed(0)}: sobreventa dentro de tendencia alcista (posible rebote)`);
  else if (rNow < 30) add(-10, `RSI ${rNow.toFixed(0)}: sobreventa en tendencia bajista (puede seguir cayendo)`);
  else if (rNow < 45) add(-5, `RSI ${rNow.toFixed(0)}: fuerza d\xE9bil`);
  if (ch24 > 1) add(Math.min(10, ch24 * 2), `+${ch24.toFixed(1)}% en 24 h`);
  else if (ch24 < -1) add(Math.max(-10, ch24 * 2), `${ch24.toFixed(1)}% en 24 h`);
  if (ch7d > 3) add(Math.min(10, ch7d), `+${ch7d.toFixed(1)}% en 7 d\xEDas`);
  else if (ch7d < -3) add(Math.max(-10, ch7d), `${ch7d.toFixed(1)}% en 7 d\xEDas`);
  const score = Math.max(-100, Math.min(100, Math.round(s)));
  const verdict = score >= 50 ? "Compra fuerte" : score >= 25 ? "Compra" : score <= -50 ? "Venta fuerte" : score <= -25 ? "Venta" : "Neutral";
  const reasons = why.sort((x, y) => Math.abs(y[0]) - Math.abs(x[0])).map(([, t]) => t);
  return { score, verdict, reasons, atr: a };
}
function equityOf(st, data) {
  let v = st.cash;
  for (const p of Object.values(st.positions)) {
    const d = data[p.key];
    v += p.qty * (d?.price ?? p.avgPrice) * (d?.fx ?? 1);
  }
  return v;
}
function compress(points, now) {
  const cut = now - 864e5;
  const buckets = /* @__PURE__ */ new Map();
  for (const p of points) buckets.set(p.t >= cut ? `m${Math.floor(p.t / 3e5)}` : new Date(p.t).toISOString().slice(0, 10), p);
  return [...buckets.values()].sort((x, y) => x.t - y.t).slice(-2e3);
}
function step(cfg, prev, data, now = Date.now()) {
  const P = PROFILES[cfg.risk] ?? PROFILES.moderado;
  const st = { ...prev, positions: { ...prev.positions }, trades: [...prev.trades] };
  const made = [];
  const analysis = [];
  const scored = /* @__PURE__ */ new Map();
  for (const a of cfg.universe) {
    const d = data[a.key];
    if (!d) continue;
    const r = analyze(d.candles);
    scored.set(a.key, r);
    if (r) analysis.push({ ...a, price: d.price, currency: d.currency, score: r.score, verdict: r.verdict, reasons: r.reasons.slice(0, 4), open: d.open });
  }
  for (const p of Object.values(st.positions)) {
    if (!scored.has(p.key) && data[p.key]) scored.set(p.key, analyze(data[p.key].candles));
  }
  const sell = (p, d, reason, score) => {
    const value = p.qty * d.price * d.fx;
    const comm = value * (cfg.commissionPct / 100);
    const realized = value - comm - p.costUsd;
    st.cash += value - comm;
    delete st.positions[p.key];
    made.push({ id: id(), key: p.key, source: p.source, symbol: p.symbol, name: p.name, side: "sell", qty: p.qty, price: d.price, currency: d.currency, fx: d.fx, valueUsd: value, commissionUsd: comm, realizedUsd: realized, reason, score, time: now });
  };
  for (const p of Object.values(st.positions)) {
    const d = data[p.key];
    if (!d || !d.open || !(d.price > 0)) continue;
    const r = scored.get(p.key);
    const peak = Math.max(p.peak, d.price);
    let stop = p.stop;
    if (r && r.atr > 0) stop = Math.max(stop, peak - P.stopAtr * r.atr);
    const pos = { ...p, peak, stop };
    st.positions[p.key] = pos;
    const pl = pct(d.price, p.avgPrice);
    if (d.price <= stop)
      sell(pos, d, stop > p.avgPrice ? `Stop de seguimiento: asegur\xF3 ganancia (${pl >= 0 ? "+" : ""}${pl.toFixed(1)}%)` : `Stop loss: el precio cay\xF3 a ${d.price.toPrecision(6)} (${pl.toFixed(1)}%), se corta la p\xE9rdida`, r?.score ?? 0);
    else if (d.price >= p.take) sell(pos, d, `Objetivo alcanzado: toma de ganancia (+${pl.toFixed(1)}%)`, r?.score ?? 0);
    else if (r && r.score <= P.sellAt) sell(pos, d, `Se\xF1ales bajistas (puntaje ${r.score}): ${r.reasons.slice(0, 2).join("; ")}`, r.score);
  }
  const equity = equityOf(st, data);
  const slots = cfg.maxPositions - Object.keys(st.positions).length;
  const candidates = cfg.universe.filter((a) => !st.positions[a.key] && data[a.key]?.open && (scored.get(a.key)?.score ?? -999) >= P.buyAt).sort((x, y) => scored.get(y.key).score - scored.get(x.key).score).slice(0, Math.max(0, slots));
  for (const a of candidates) {
    const d = data[a.key];
    const r = scored.get(a.key);
    if (!(r.atr > 0) || !(d.price > 0)) continue;
    const stopDist = P.stopAtr * r.atr;
    const riskUsd = equity * (P.riskPct / 100);
    const free = st.cash - equity * (P.reserve / 100);
    let valueUsd = Math.min(riskUsd / stopDist * d.price * d.fx, equity * (P.maxWeight / 100), free / (1 + cfg.commissionPct / 100));
    if (valueUsd < 25) continue;
    const qty = valueUsd / (d.price * d.fx);
    valueUsd = qty * d.price * d.fx;
    const comm = valueUsd * (cfg.commissionPct / 100);
    st.cash -= valueUsd + comm;
    st.positions[a.key] = {
      ...a,
      currency: d.currency,
      qty,
      avgPrice: d.price,
      costUsd: valueUsd + comm,
      openedAt: now,
      stop: d.price - stopDist,
      take: d.price + P.takeAtr * r.atr,
      peak: d.price
    };
    made.push({
      id: id(),
      ...a,
      side: "buy",
      qty,
      price: d.price,
      currency: d.currency,
      fx: d.fx,
      valueUsd,
      commissionUsd: comm,
      reason: `Puntaje ${r.score} (${r.verdict}): ${r.reasons.slice(0, 3).join("; ")}`,
      score: r.score,
      time: now
    });
  }
  st.trades = [...made.reverse(), ...st.trades].slice(0, 500);
  st.analysis = analysis.sort((x, y) => y.score - x.score);
  st.equity = compress([...st.equity, { t: now, v: equityOf(st, data) }], now);
  st.lastRun = now;
  st.runs = (st.runs ?? 0) + 1;
  return { state: st, trades: made };
}
export {
  DEFAULT_CONFIG,
  DEFAULT_UNIVERSE,
  PROFILES,
  analyze,
  equityOf,
  newState,
  step
};
