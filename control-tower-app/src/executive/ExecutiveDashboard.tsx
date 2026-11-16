import { useEffect, useState } from "react";
import { getExecutiveSummary } from "../data/executive";
import type { ExecutiveSummary } from "./types";
import { shortDate } from "./format";
import KpiStrip from "./KpiStrip";
import OtdTrendChart from "./OtdTrendChart";
import AlertsList from "./AlertsList";
import TopRiskTable from "./TopRiskTable";
import SpendByCategoryChart from "./SpendByCategoryChart";
import "./executive.css";

interface Props {
  /** Called when someone clicks a supplier name. Wire it to your router: (id) => navigate(`/suppliers/${id}`) */
  onSelectSupplier?: (supplierId: string) => void;
}

export default function ExecutiveDashboard({ onSelectSupplier }: Props) {
  const [data, setData] = useState<ExecutiveSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getExecutiveSummary()
      .then((d) => !cancelled && setData(d))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <main className="dash">
        <p className="state error" role="alert">
          The dashboard data could not be loaded: {error}. Check that src/data/executiveSummary.json exists, then reload.
        </p>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="dash">
        <p className="state" role="status">Loading the dashboard…</p>
      </main>
    );
  }

  return (
    <main className="dash">
      <header className="dash-head">
        <div>
          <h1>Supply chain control tower</h1>
          <p className="sub">Executive overview of supplier delivery, spend, and risk</p>
        </div>
        <p className="asof">Data as of {shortDate(data.asOfDate)}</p>
      </header>

      <KpiStrip kpis={data.kpis} />

      <div className="grid">
        <OtdTrendChart trend={data.onTimeTrend} target={data.kpis.onTimeDelivery.target} />
        <AlertsList alerts={data.alerts} onSelectSupplier={onSelectSupplier} />
        <TopRiskTable rows={data.topRiskSuppliers} onSelectSupplier={onSelectSupplier} />
        <SpendByCategoryChart rows={data.spendByCategory} />
      </div>
    </main>
  );
}
