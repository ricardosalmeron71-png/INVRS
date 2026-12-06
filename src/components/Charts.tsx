"use client";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Point } from "@/lib/analytics";

export const PALETTE = ["#3b82f6", "#10b981", "#f59e0b", "#a855f7", "#ec4899", "#06b6d4", "#84cc16", "#f97316", "#64748b", "#eab308", "#14b8a6", "#ef4444"];

export function Sparkline({ data, width = 100, height = 32, color }: { data: number[]; width?: number; height?: number; color?: string }) {
  if (data.length < 2) return <div style={{ width, height }} />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * width},${height - ((v - min) / span) * (height - 2) - 1}`).join(" ");
  const c = color ?? (data[data.length - 1] >= data[0] ? "#10b981" : "#f43f5e");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible" aria-hidden>
      <polyline points={pts} fill="none" stroke={c} strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

const axis = { stroke: "#4b5563", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: "#141a22", border: "1px solid #1f2732", borderRadius: 8, fontSize: 12 },
  labelStyle: { color: "#8b95a5" },
};

function dateTick(span: number) {
  return (t: number) =>
    span < 2 * 86400_000
      ? new Date(t).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })
      : new Date(t).toLocaleDateString("es-MX", span > 400 * 86400_000 ? { month: "short", year: "2-digit" } : { day: "2-digit", month: "short" });
}

export interface Series {
  name: string;
  color: string;
  data: Point[];
  dashed?: boolean;
}

/** Multi-series time chart. Series are merged on timestamps (nearest previous value). */
export function TimeChart({
  series,
  height = 280,
  format = (v: number) => v.toFixed(2),
  area = false,
  zeroLine = false,
}: {
  series: Series[];
  height?: number;
  format?: (v: number) => string;
  area?: boolean;
  zeroLine?: boolean;
}) {
  const times = [...new Set(series.flatMap((s) => s.data.map((p) => p.t)))].sort((a, b) => a - b);
  const idx = series.map(() => 0);
  const rows = times.map((t) => {
    const row: Record<string, number> = { t };
    series.forEach((s, i) => {
      while (idx[i] + 1 < s.data.length && s.data[idx[i] + 1].t <= t) idx[i]++;
      const p = s.data[idx[i]];
      if (p && p.t <= t) row[s.name] = p.v;
    });
    return row;
  });
  const span = times.length ? times[times.length - 1] - times[0] : 0;
  const Chart = area ? AreaChart : LineChart;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <Chart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={i} id={`g${i}${s.color.slice(1)}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.3} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid stroke="#141a22" vertical={false} />
        <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} scale="time" tickFormatter={dateTick(span)} {...axis} minTickGap={40} />
        <YAxis tickFormatter={format} {...axis} width={70} domain={["auto", "auto"]} />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(t) => new Date(Number(t)).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: span < 3 * 86400_000 ? "short" : undefined })}
          formatter={(v) => format(Number(v))}
        />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
        {zeroLine && <ReferenceLine y={0} stroke="#4b5563" />}
        {series.map((s, i) =>
          area ? (
            <Area
              key={s.name}
              type="monotone"
              dataKey={s.name}
              stroke={s.color}
              fill={`url(#g${i}${s.color.slice(1)})`}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "4 4" : undefined}
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          ) : (
            <Line
              key={s.name}
              type="monotone"
              dataKey={s.name}
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "4 4" : undefined}
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          ),
        )}
      </Chart>
    </ResponsiveContainer>
  );
}

export function Donut({ data, format, height = 220 }: { data: { name: string; value: number }[]; format: (v: number) => string; height?: number }) {
  const total = data.reduce((a, b) => a + b.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="w-full sm:w-1/2" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="60%" outerRadius="90%" paddingAngle={1} stroke="none" isAnimationActive={false}>
              {data.map((_, i) => (
                <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
              ))}
            </Pie>
            <Tooltip {...tooltipStyle} formatter={(v) => `${format(Number(v))} (${((Number(v) / total) * 100).toFixed(1)}%)`} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-1.5 text-sm sm:w-1/2">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="truncate">{d.name}</span>
            <span className="num ml-auto text-muted">{total ? ((d.value / total) * 100).toFixed(1) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
