import type { ExecutiveSummary } from "./types";
import { shortDate } from "./format";

interface Props {
  alerts: ExecutiveSummary["alerts"];
  onSelectSupplier?: (supplierId: string) => void;
}

export default function AlertsList({ alerts, onSelectSupplier }: Props) {
  return (
    <section className="panel" aria-labelledby="alerts-title">
      <header className="panel-head">
        <h2 id="alerts-title">Alerts needing attention</h2>
        <p className="sub">Most severe first. Open a supplier to see what is behind each alert.</p>
      </header>
      {alerts.length === 0 ? (
        <p className="empty">No open alerts. Nothing needs attention right now.</p>
      ) : (
        <ul className="alerts" tabIndex={0} aria-label="Open alerts">
          {alerts.map((a) => (
            <li key={a.id} className={`alert sev-${a.severity.toLowerCase()}`}>
              <div className="alert-top">
                <span className="sev">{a.severity}</span>
                {onSelectSupplier ? (
                  <button type="button" className="linklike" onClick={() => onSelectSupplier(a.supplierId)}>
                    {a.supplierName}
                  </button>
                ) : (
                  <span className="supplier">{a.supplierName}</span>
                )}
                <time dateTime={a.createdDate}>{shortDate(a.createdDate)}</time>
              </div>
              <p>{a.message}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
