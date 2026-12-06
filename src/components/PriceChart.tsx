"use client";
import { useEffect, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "@/lib/types";
import { bollinger, ema, macd, rsi, sma } from "@/lib/indicators";
import { priceDecimals } from "@/lib/format";

export interface ChartOptions {
  style: "candles" | "line";
  sma20: boolean;
  sma50: boolean;
  sma200: boolean;
  ema21: boolean;
  bb: boolean;
  volume: boolean;
  rsi: boolean;
  macd: boolean;
}

export const DEFAULT_CHART_OPTIONS: ChartOptions = {
  style: "candles",
  sma20: false,
  sma50: true,
  sma200: true,
  ema21: false,
  bb: false,
  volume: true,
  rsi: true,
  macd: false,
};

export interface TradeMark {
  time: number; // ms
  side: "buy" | "sell";
  price: number;
}

const UP = "#10b981";
const DOWN = "#f43f5e";

export function PriceChart({
  candles,
  options,
  intraday,
  visibleSpan,
  livePrice,
  trades = [],
  height = 460,
}: {
  candles: Candle[];
  options: ChartOptions;
  intraday: boolean;
  /** Seconds of history to show initially (data may include extra lookback for indicators). */
  visibleSpan: number;
  livePrice?: number;
  trades?: TradeMark[];
  height?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);
  const lastRef = useRef<Candle | null>(null);
  const shiftRef = useRef(0);

  useEffect(() => {
    if (!el.current || !candles.length) return;
    // Show intraday bars in the viewer's local time (the library renders UTC).
    const shift = intraday ? -new Date().getTimezoneOffset() * 60 : 0;
    shiftRef.current = shift;
    const t = (s: number) => (s + shift) as UTCTimestamp;
    const decimals = priceDecimals(candles[candles.length - 1].close);

    const chart = createChart(el.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8b95a5",
        fontSize: 11,
        panes: { separatorColor: "#1f2732", enableResize: true },
        attributionLogo: false,
      },
      grid: { vertLines: { color: "#141a22" }, horzLines: { color: "#141a22" } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#1f2732" },
      timeScale: { borderColor: "#1f2732", timeVisible: intraday, secondsVisible: false, rightOffset: 4 },
      localization: { locale: "es-MX", priceFormatter: (p: number) => p.toFixed(decimals) },
    });
    chartRef.current = chart;
    const closes = candles.map((c) => c.close);
    const line = (vals: number[]) =>
      candles.map((c, i) => (Number.isNaN(vals[i]) ? { time: t(c.time) } : { time: t(c.time), value: vals[i] }));

    let main: ISeriesApi<"Candlestick"> | ISeriesApi<"Area">;
    if (options.style === "candles") {
      const s = chart.addSeries(CandlestickSeries, {
        upColor: UP,
        downColor: DOWN,
        wickUpColor: UP,
        wickDownColor: DOWN,
        borderVisible: false,
        priceFormat: { type: "price", precision: decimals, minMove: 10 ** -decimals },
      });
      s.setData(candles.map((c) => ({ time: t(c.time), open: c.open, high: c.high, low: c.low, close: c.close })));
      main = s;
    } else {
      const up = closes[closes.length - 1] >= closes[0];
      const s = chart.addSeries(AreaSeries, {
        lineColor: up ? UP : DOWN,
        topColor: up ? "rgba(16,185,129,0.25)" : "rgba(244,63,94,0.25)",
        bottomColor: "rgba(0,0,0,0)",
        lineWidth: 2,
        priceFormat: { type: "price", precision: decimals, minMove: 10 ** -decimals },
      });
      s.setData(candles.map((c) => ({ time: t(c.time), value: c.close })));
      main = s;
    }
    mainRef.current = main;
    lastRef.current = { ...candles[candles.length - 1] };

    const overlay = (vals: number[], color: string, title: string, style = LineStyle.Solid) => {
      const s = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1,
        lineStyle: style,
        title,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      s.setData(line(vals));
    };
    if (options.sma20) overlay(sma(closes, 20), "#facc15", "SMA 20");
    if (options.sma50) overlay(sma(closes, 50), "#60a5fa", "SMA 50");
    if (options.sma200) overlay(sma(closes, 200), "#c084fc", "SMA 200");
    if (options.ema21) overlay(ema(closes, 21), "#fb923c", "EMA 21");
    if (options.bb) {
      const b = bollinger(closes);
      overlay(b.upper, "#64748b", "BB+", LineStyle.Dashed);
      overlay(b.mid, "#64748b", "", LineStyle.Dotted);
      overlay(b.lower, "#64748b", "BB-", LineStyle.Dashed);
    }
    if (options.volume) {
      const v = chart.addSeries(HistogramSeries, {
        priceScaleId: "vol",
        priceFormat: { type: "volume" },
        lastValueVisible: false,
        priceLineVisible: false,
      });
      v.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      v.setData(
        candles.map((c) => ({ time: t(c.time), value: c.volume, color: c.close >= c.open ? "rgba(16,185,129,0.35)" : "rgba(244,63,94,0.35)" })),
      );
    }
    let pane = 0;
    if (options.rsi) {
      pane++;
      const s = chart.addSeries(LineSeries, { color: "#a78bfa", lineWidth: 1, title: "RSI 14", priceLineVisible: false }, pane);
      s.setData(line(rsi(closes)));
      s.createPriceLine({ price: 70, color: "#f43f5e88", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: "" });
      s.createPriceLine({ price: 30, color: "#10b98188", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: "" });
    }
    if (options.macd) {
      pane++;
      const m = macd(closes);
      const h = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
      h.setData(
        candles.map((c, i) =>
          Number.isNaN(m.hist[i]) ? { time: t(c.time) } : { time: t(c.time), value: m.hist[i], color: m.hist[i] >= 0 ? "#10b98199" : "#f43f5e99" },
        ),
      );
      chart.addSeries(LineSeries, { color: "#60a5fa", lineWidth: 1, title: "MACD", priceLineVisible: false }, pane).setData(line(m.line));
      chart.addSeries(LineSeries, { color: "#fb923c", lineWidth: 1, title: "Señal", priceLineVisible: false }, pane).setData(line(m.signal));
    }
    const panes = chart.panes();
    panes.forEach((p, i) => p.setStretchFactor(i === 0 ? 3 : 1));

    // User trades as markers.
    if (trades.length) {
      const first = candles[0].time;
      const markers: SeriesMarker<Time>[] = [];
      for (const tr of trades) {
        const ts = Math.floor(tr.time / 1000);
        if (ts < first) continue;
        let idx = candles.findIndex((c) => c.time > ts) - 1;
        if (idx < 0) idx = candles.length - 1;
        markers.push({
          time: t(candles[idx].time),
          position: tr.side === "buy" ? "belowBar" : "aboveBar",
          shape: tr.side === "buy" ? "arrowUp" : "arrowDown",
          color: tr.side === "buy" ? UP : DOWN,
          text: tr.side === "buy" ? "C" : "V",
        });
      }
      markers.sort((a, b) => (a.time as number) - (b.time as number));
      createSeriesMarkers(main, markers);
    }

    const lastT = candles[candles.length - 1].time;
    const from = Number.isFinite(visibleSpan) ? Math.max(candles[0].time, lastT - visibleSpan) : candles[0].time;
    chart.timeScale().setVisibleRange({ from: t(from), to: t(lastT) });

    return () => {
      chart.remove();
      chartRef.current = null;
      mainRef.current = null;
    };
  }, [candles, options, intraday, visibleSpan, trades]);

  // Live tick: update the last bar without rebuilding the chart.
  useEffect(() => {
    const s = mainRef.current;
    const last = lastRef.current;
    if (!s || !last || !livePrice) return;
    last.close = livePrice;
    last.high = Math.max(last.high, livePrice);
    last.low = Math.min(last.low, livePrice);
    const time = (last.time + shiftRef.current) as UTCTimestamp;
    try {
      if (options.style === "candles") (s as ISeriesApi<"Candlestick">).update({ time, open: last.open, high: last.high, low: last.low, close: last.close });
      else (s as ISeriesApi<"Area">).update({ time, value: last.close });
    } catch {
      /* chart rebuilding */
    }
  }, [livePrice, options.style]);

  const extra = (options.rsi ? 1 : 0) + (options.macd ? 1 : 0);
  return <div ref={el} style={{ height: height + extra * 110 }} className="w-full" />;
}
