import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ExecutiveSummary } from "./types";
import { money, pct } from "./format";

type Row = ExecutiveSummary["spendByCategory"][number];

// Custom tick so long names such as "Passive Components" stay on one line
function CategoryTick({ x, y, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  return (
    <text x={(x ?? 0) - 8} y={y} dy={4} textAnchor="end" fill="var(--ink)" fontSize={13}>
      {payload?.value}
    </text>
  );
}

function SpendTooltip({ active, payload }: { active?: boolean; payload?: { payload: Row }[] }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="tooltip">
      <strong>{r.categoryName}</strong>
      <div>{money(r.totalSpend)}, {pct(r.share)} of spend</div>
      <div>{r.poCount} purchase orders</div>
    </div>
  );
}

export default function SpendByCategoryChart({ rows }: { rows: Row[] }) {
  const sorted = [...rows].sort((a, b) => b.totalSpend - a.totalSpend);
  const top = sorted[0];
  const summary = `${top.categoryName} accounts for ${pct(top.share, 0)} of purchase order spend.`;

  return (
    <section className="panel" aria-labelledby="spend-title">
      <header className="panel-head">
        <h2 id="spend-title">Spend by category</h2>
        <p className="sub">{summary}</p>
      </header>
      <div className="chart" role="img"
           aria-label={`${summary} ${sorted.map((r) => `${r.categoryName} ${money(r.totalSpend)}`).join(", ")}.`}>
        <ResponsiveContainer width="100%" height={sorted.length * 42 + 12}>
          <BarChart data={sorted} layout="vertical" margin={{ top: 0, right: 64, bottom: 0, left: 0 }} barCategoryGap={8}>
            <XAxis type="number" hide domain={[0, "dataMax"]} />
            <YAxis type="category" dataKey="categoryName" width={158} tickLine={false} axisLine={false}
                   tick={<CategoryTick />} />
            <Tooltip cursor={{ fill: "var(--wash)" }} content={<SpendTooltip />} />
            <Bar dataKey="totalSpend" fill="var(--navy)" radius={[0, 3, 3, 0]} isAnimationActive={false}>
              <LabelList dataKey="totalSpend" position="right" fill="var(--ink)" fontSize={12}
                         formatter={(v: unknown) => money(Number(v))} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
