import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ExecutiveSummary } from "./types";
import { axisMonth, monthYear, pct } from "./format";

type Point = ExecutiveSummary["onTimeTrend"][number];

function TrendTooltip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tooltip">
      <strong>{monthYear(p.month)}</strong>
      <div>All suppliers (average): {pct(p.onTimeDeliveryRate)}</div>
      <div>
        Lowest, {p.lowestSupplierName}: {pct(p.lowestRate)}
      </div>
    </div>
  );
}

export default function OtdTrendChart({ trend, target }: { trend: Point[]; target: number }) {
  const first = trend[0];
  const last = trend[trend.length - 1];
  const change = (last.onTimeDeliveryRate - first.onTimeDeliveryRate) * 100;
  const direction = Math.abs(change) < 0.5 ? "has held steady" : change < 0 ? "has drifted down" : "has improved";

  const summary =
    `Average on-time delivery ${direction}, from ${pct(first.onTimeDeliveryRate)} in ${axisMonth(first.month)} ` +
    `to ${pct(last.onTimeDeliveryRate)} in ${axisMonth(last.month)}. ` +
    `${last.lowestSupplierName} is the lowest this month at ${pct(last.lowestRate)}.`;

  const floor = Math.floor((Math.min(...trend.map((t) => t.lowestRate)) - 0.03) * 20) / 20;
  const ticks: number[] = [];
  for (let t = Math.round(floor * 100); t <= 100; t += 5) ticks.push(t / 100);

  return (
    <section className="panel" aria-labelledby="otd-title">
      <header className="panel-head">
        <h2 id="otd-title">On-time delivery by month</h2>
        <p className="sub">{summary}</p>
      </header>
      <div className="chart" role="img" aria-label={summary}>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={trend} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="month" tickFormatter={axisMonth} tickLine={false} axisLine={{ stroke: "var(--line)" }}
                   tick={{ fill: "var(--muted)", fontSize: 12 }} interval="preserveStartEnd" minTickGap={16} />
            <YAxis domain={[floor, 1]} ticks={ticks} tickFormatter={(v: number) => pct(v, 0)} width={44} tickLine={false}
                   axisLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} />
            <Tooltip content={<TrendTooltip />} />
            <ReferenceLine y={target} stroke="var(--high)" strokeDasharray="4 4"
                           label={{ value: `Target ${pct(target, 0)}`, position: "insideTopRight", fill: "var(--high)", fontSize: 12 }} />
            <Line type="monotone" dataKey="onTimeDeliveryRate" name="All suppliers (average)" stroke="var(--navy)"
                  strokeWidth={2.5} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="lowestRate" name="Lowest supplier" stroke="var(--high)" strokeWidth={2}
                  dot={{ r: 2.5 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="legend" aria-hidden="true">
        <li><span className="swatch navy" />All suppliers (average)</li>
        <li><span className="swatch red" />Lowest-performing supplier each month</li>
      </ul>
    </section>
  );
}
