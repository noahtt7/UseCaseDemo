import type { ExecutiveSummary } from "./types";
import { pct, riskLabel, riskLevel } from "./format";

interface Props {
  rows: ExecutiveSummary["topRiskSuppliers"];
  onSelectSupplier?: (supplierId: string) => void;
}

export default function TopRiskTable({ rows, onSelectSupplier }: Props) {
  return (
    <section className="panel" aria-labelledby="risk-title">
      <header className="panel-head">
        <h2 id="risk-title">Top risk suppliers</h2>
        <p className="sub">The {rows.length} suppliers with the highest risk score this month.</p>
      </header>
      <div className="table-wrap" tabIndex={0} aria-label="Top risk suppliers table, scrollable">
        <table>
          <thead>
            <tr>
              <th scope="col">Supplier</th>
              <th scope="col">Risk score</th>
              <th scope="col">Region</th>
              <th scope="col">Category</th>
              <th scope="col" className="num">On-time delivery</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const level = riskLevel(r.riskScore);
              return (
                <tr key={r.supplierId}>
                  <th scope="row">
                    {onSelectSupplier ? (
                      <button type="button" className="linklike" onClick={() => onSelectSupplier(r.supplierId)}>
                        {r.supplierName}
                      </button>
                    ) : (
                      r.supplierName
                    )}
                  </th>
                  <td>
                    <div className="risk-cell">
                      <span className="risk-num">{r.riskScore}</span>
                      <span className="meter" aria-hidden="true">
                        <span className={`meter-fill lvl-${level}`} style={{ width: `${r.riskScore}%` }} />
                      </span>
                      <span className={`risk-label lvl-${level}`}>{riskLabel[level]}</span>
                    </div>
                  </td>
                  <td>{r.regionName}</td>
                  <td>{r.categoryName}</td>
                  <td className="num">{r.onTimeDeliveryRate == null ? "No data" : pct(r.onTimeDeliveryRate)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
