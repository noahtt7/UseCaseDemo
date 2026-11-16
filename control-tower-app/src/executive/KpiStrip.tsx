import type { ExecutiveSummary } from "./types";
import { longMonth, money, pct } from "./format";

export default function KpiStrip({ kpis }: { kpis: ExecutiveSummary["kpis"] }) {
  const { openPurchaseOrders: po, onTimeDelivery: otd, activeSuppliers: sup, alerts } = kpis;

  // change in on-time delivery vs the previous month, in percentage points
  const deltaPts = otd.previousRate == null ? null : (otd.rate - otd.previousRate) * 100;
  const otdTone = deltaPts == null || Math.abs(deltaPts) < 0.5 ? "steady" : deltaPts < 0 ? "bad" : "good";
  const otdNote =
    deltaPts == null || otd.previousMonth == null
      ? `Target ${pct(otd.target, 0)}`
      : Math.abs(deltaPts) < 0.5
        ? `Steady compared with ${longMonth(otd.previousMonth)}`
        : `${Math.abs(deltaPts).toFixed(1)} points ${deltaPts < 0 ? "below" : "above"} ${longMonth(otd.previousMonth)}`;

  return (
    <section className="panel kpis" aria-label="Key figures">
      <dl>
        <div className="kpi">
          <dt>Open purchase orders</dt>
          <dd className="kpi-value">{po.count}</dd>
          <dd className="kpi-note">{money(po.value)} still to be delivered</dd>
        </div>
        <div className="kpi">
          <dt>On-time delivery</dt>
          <dd className="kpi-value">{pct(otd.rate)}</dd>
          <dd className={`kpi-note tone-${otdTone}`}>{otdNote}</dd>
        </div>
        <div className="kpi">
          <dt>Active suppliers</dt>
          <dd className="kpi-value">{sup.active}</dd>
          <dd className="kpi-note">of {sup.total} suppliers in total</dd>
        </div>
        <div className="kpi">
          <dt>Open alerts</dt>
          <dd className="kpi-value">{alerts.open}</dd>
          <dd className={`kpi-note ${alerts.high > 0 ? "tone-bad" : ""}`}>
            {alerts.high > 0 ? `${alerts.high} high severity` : "None high severity"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
