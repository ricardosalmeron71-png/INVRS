// GENERATED from src/lib/bot/engine.ts by npm run bundle:bot. Do not edit.

// src/lib/indicators.ts
function sma(values, period) {
  const out = new Array(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}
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
function stdev(values, period) {
  const m = sma(values, period);
  return values.map((_, i) => {
    if (Number.isNaN(m[i])) return NaN;
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += (values[j] - m[i]) ** 2;
    return Math.sqrt(s / period);
  });
}
function bollinger(values, period = 20, mult = 2) {
  const mid = sma(values, period);
  const sd = stdev(values, period);
  return {
    mid,
    upper: mid.map((m, i) => m + mult * sd[i]),
    lower: mid.map((m, i) => m - mult * sd[i])
  };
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
var last = (a) => {
  for (let i = a.length - 1; i >= 0; i--) if (!Number.isNaN(a[i])) return a[i];
  return NaN;
};

// src/lib/analytics.ts
function returnsOf(values) {
  const r = [];
  for (let i = 1; i < values.length; i++) if (values[i - 1] > 0) r.push(values[i] / values[i - 1] - 1);
  return r;
}
function maxDrawdown(values) {
  let peak = -Infinity;
  let mdd = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    if (peak > 0) mdd = Math.min(mdd, v / peak - 1);
  }
  return mdd * 100;
}
function technicalSummary(daily, periodsPerYear = 252) {
  if (daily.length < 30) return null;
  const c = daily.map((d) => d.close);
  const price = c[c.length - 1];
  const s20 = last(sma(c, 20));
  const s50 = last(sma(c, 50));
  const s200 = last(sma(c, 200));
  const r = last(rsi(c, 14));
  const m = macd(c);
  const mLine = last(m.line);
  const mSig = last(m.signal);
  const prevHist = m.hist[m.hist.length - 2];
  const hist = m.hist[m.hist.length - 1];
  const bb = bollinger(c, 20, 2);
  const bbU = last(bb.upper);
  const bbL = last(bb.lower);
  const s50a = sma(c, 50);
  const s200a = sma(c, 200);
  const signals = [];
  let score = 0;
  const add = (s, w) => {
    signals.push(s);
    score += s.tone === "bull" ? w : s.tone === "bear" ? -w : 0;
  };
  if (!Number.isNaN(s200)) {
    add(
      {
        name: "Tendencia largo plazo",
        value: price > s200 ? "Sobre SMA 200" : "Bajo SMA 200",
        tone: price > s200 ? "bull" : "bear",
        detail: `Precio ${((price / s200 - 1) * 100).toFixed(1)}% vs. media de 200 d\xEDas.`
      },
      2
    );
    let cross = null;
    for (let i = c.length - 20; i < c.length; i++) {
      if (i < 1 || Number.isNaN(s200a[i - 1])) continue;
      if (s50a[i - 1] <= s200a[i - 1] && s50a[i] > s200a[i]) cross = "golden";
      if (s50a[i - 1] >= s200a[i - 1] && s50a[i] < s200a[i]) cross = "death";
    }
    add(
      {
        name: "Cruce de medias 50/200",
        value: cross === "golden" ? "Cruce dorado reciente" : cross === "death" ? "Cruce de la muerte reciente" : s50 > s200 ? "SMA 50 > SMA 200" : "SMA 50 < SMA 200",
        tone: cross === "golden" || !cross && s50 > s200 ? "bull" : "bear",
        detail: "Cuando la media de 50 d\xEDas supera la de 200 se considera tendencia alcista."
      },
      cross ? 2 : 1
    );
  }
  if (!Number.isNaN(s50)) {
    add(
      {
        name: "Tendencia mediano plazo",
        value: price > s50 ? "Sobre SMA 50" : "Bajo SMA 50",
        tone: price > s50 ? "bull" : "bear",
        detail: `Precio ${((price / s50 - 1) * 100).toFixed(1)}% vs. media de 50 d\xEDas.`
      },
      1
    );
  }
  add(
    {
      name: "Corto plazo",
      value: price > s20 ? "Sobre SMA 20" : "Bajo SMA 20",
      tone: price > s20 ? "bull" : "bear",
      detail: "Posici\xF3n del precio frente a la media de 20 d\xEDas."
    },
    1
  );
  add(
    {
      name: "RSI (14)",
      value: r.toFixed(1),
      tone: r < 30 ? "bull" : r > 70 ? "bear" : "neutral",
      detail: r < 30 ? "Sobreventa: posible rebote." : r > 70 ? "Sobrecompra: posible correcci\xF3n." : "Zona neutral (30\u201370)."
    },
    2
  );
  add(
    {
      name: "MACD (12,26,9)",
      value: prevHist < 0 && hist > 0 ? "Cruce alcista" : prevHist > 0 && hist < 0 ? "Cruce bajista" : mLine > mSig ? "Sobre se\xF1al" : "Bajo se\xF1al",
      tone: mLine > mSig ? "bull" : "bear",
      detail: "Momento: MACD por encima de su l\xEDnea de se\xF1al es alcista."
    },
    prevHist * hist < 0 ? 2 : 1
  );
  add(
    {
      name: "Bandas de Bollinger",
      value: price > bbU ? "Sobre banda superior" : price < bbL ? "Bajo banda inferior" : "Dentro de bandas",
      tone: price < bbL ? "bull" : price > bbU ? "bear" : "neutral",
      detail: "Fuera de bandas indica extensi\xF3n del precio y posible reversi\xF3n a la media."
    },
    1
  );
  const ret = (n) => c.length > n ? (price / c[c.length - 1 - n] - 1) * 100 : null;
  const daysPerMonth = periodsPerYear / 12;
  const perf = [
    { label: "1 semana", value: ret(Math.round(daysPerMonth / 4)) },
    { label: "1 mes", value: ret(Math.round(daysPerMonth)) },
    { label: "3 meses", value: ret(Math.round(daysPerMonth * 3)) },
    { label: "6 meses", value: ret(Math.round(daysPerMonth * 6)) },
    { label: "1 a\xF1o", value: ret(periodsPerYear) }
  ];
  const m3 = perf[2].value;
  if (m3 != null)
    add(
      {
        name: "Momento 3 meses",
        value: `${m3 > 0 ? "+" : ""}${m3.toFixed(1)}%`,
        tone: m3 > 3 ? "bull" : m3 < -3 ? "bear" : "neutral",
        detail: "Rendimiento de los \xFAltimos 3 meses."
      },
      1
    );
  const rets = returnsOf(c.slice(-periodsPerYear));
  const vol = (last(stdev(rets, Math.min(rets.length, periodsPerYear))) || 0) * Math.sqrt(periodsPerYear) * 100;
  const yearC = c.slice(-periodsPerYear);
  const high = Math.max(...daily.slice(-periodsPerYear).map((d) => d.high));
  const maxW = signals.reduce((a, s) => a + (s.name === "RSI (14)" ? 2 : 1.5), 0);
  const norm = Math.max(-100, Math.min(100, score / maxW * 100));
  const verdict = norm > 40 ? "Compra fuerte" : norm > 12 ? "Compra" : norm < -40 ? "Venta fuerte" : norm < -12 ? "Venta" : "Neutral";
  return {
    signals,
    score: norm,
    verdict,
    rsi: r,
    sma50: s50,
    sma200: s200,
    volatility: vol,
    maxDrawdown1y: maxDrawdown(yearC),
    fromHigh: (price / high - 1) * 100,
    perf
  };
}

// src/lib/bot/engine.ts
var ALL_CRYPTO_LIMIT = 100;
function tradableCrypto(symbol) {
  if (!/^[A-Z0-9]+USDT$/.test(symbol)) return false;
  const base = symbol.slice(0, -4);
  if (/(UP|DOWN|BULL|BEAR)$/.test(base) && base.length > 4) return false;
  return !["USDC", "FDUSD", "TUSD", "DAI", "USDP", "BUSD", "USDE", "PYUSD", "RLUSD", "USD1", "XUSD", "EUR", "EURI", "AEUR", "GBP", "TRY", "BRL", "PAXG", "WBTC", "WBETH", "BFUSD", "USDS", "RWUSD", "U"].includes(base);
}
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
var verdictOf = (score) => score >= 50 ? "Compra fuerte" : score >= 25 ? "Compra" : score <= -50 ? "Venta fuerte" : score <= -25 ? "Venta" : "Neutral";
var ACTIVE = { hourlyWeight: 0.7, buyAtDelta: 25, minBuyAt: 5, riskFactor: 0.5 };
function rulesOf(cfg) {
  const P = PROFILES[cfg.risk] ?? PROFILES.moderado;
  return cfg.active ? { ...P, buyAt: Math.max(ACTIVE.minBuyAt, P.buyAt - ACTIVE.buyAtDelta), riskPct: P.riskPct * ACTIVE.riskFactor, dailyVeto: false } : { ...P, dailyVeto: true };
}
function evaluate(d, source, active = false) {
  const h = analyze(d.candles);
  if (!h) return null;
  const tech = d.daily && d.daily.length >= 30 ? technicalSummary(d.daily, source === "crypto" ? 365 : 252) : null;
  if (!tech) return { ...h, hourly: h.score, blockBuy: false };
  const daily = Math.round(tech.score);
  const score = Math.max(-100, Math.min(100, Math.round((active ? ACTIVE.hourlyWeight : 0.5) * h.score + (active ? 1 - ACTIVE.hourlyWeight : 0.5) * daily)));
  const dailySignals = tech.signals.filter((x) => x.tone !== "neutral").sort((a, b) => (b.tone === (daily >= 0 ? "bull" : "bear") ? 1 : 0) - (a.tone === (daily >= 0 ? "bull" : "bear") ? 1 : 0)).slice(0, 2).map((x) => `Diario \xB7 ${x.name}: ${x.value}`);
  return {
    score,
    verdict: verdictOf(score),
    reasons: [`An\xE1lisis t\xE9cnico diario: ${tech.verdict} (${daily > 0 ? "+" : ""}${daily})`, ...dailySignals, ...h.reasons.map((r) => `1 h \xB7 ${r}`)],
    atr: h.atr,
    hourly: h.score,
    daily,
    dailyVerdict: tech.verdict,
    blockBuy: !active && daily <= -12
  };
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
  const P = rulesOf(cfg);
  const st = { ...prev, positions: { ...prev.positions }, trades: [...prev.trades] };
  const made = [];
  const analysis = [];
  const scored = /* @__PURE__ */ new Map();
  for (const a of cfg.universe) {
    const d = data[a.key];
    if (!d) continue;
    const r = evaluate(d, a.source, !!cfg.active);
    scored.set(a.key, r);
    if (r)
      analysis.push({
        ...a,
        price: d.price,
        currency: d.currency,
        score: r.score,
        verdict: r.verdict,
        reasons: r.reasons.slice(0, 5),
        open: d.open,
        hourly: r.hourly,
        daily: r.daily,
        dailyVerdict: r.dailyVerdict
      });
  }
  for (const p of Object.values(st.positions)) {
    if (!scored.has(p.key) && data[p.key]) scored.set(p.key, evaluate(data[p.key], p.source, !!cfg.active));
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
  const candidates = cfg.universe.filter((a) => !st.positions[a.key] && data[a.key]?.open && (scored.get(a.key)?.score ?? -999) >= P.buyAt && !scored.get(a.key).blockBuy).sort((x, y) => scored.get(y.key).score - scored.get(x.key).score).slice(0, Math.max(0, slots));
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
  ACTIVE,
  ALL_CRYPTO_LIMIT,
  DEFAULT_CONFIG,
  DEFAULT_UNIVERSE,
  PROFILES,
  analyze,
  equityOf,
  evaluate,
  newState,
  rulesOf,
  step,
  tradableCrypto
};
