import { useEffect, useState } from "react";
import {
  getSupplierOverview,
  executeFlagSupplierAction,
  executeCreateCorrectiveAction,
} from "../supplierDetail";
import type {
  SupplierOverviewData,
  OverviewTab,
  RiskEventRecord,
  MonthlyMetricPoint,
} from "./types";
import "../executive/executive.css";
import "../suppliers/suppliers.css";
import "./supplierOverview.css";

interface Props {
  supplierId: string;
  onBackToList?: () => void;
}

function formatCurrency(val: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(val);
}

export default function SupplierOverview({ supplierId, onBackToList }: Props) {
  const [data, setData] = useState<SupplierOverviewData | null>(null);
  const [activeTab, setActiveTab] = useState<OverviewTab>("overview");
  const [activeModal, setActiveModal] = useState<"flag" | "capa" | null>(null);

  // FR-03.6 Flag Supplier Form State
  const [flagCategory, setFlagCategory] = useState<RiskEventRecord["category"]>("Delivery");
  const [flagSeverity, setFlagSeverity] = useState<RiskEventRecord["severity"]>("High");
  const [flagDesc, setFlagDesc] = useState("");

  // FR-03.7 Corrective Action Form State
  const [capaTitle, setCapaTitle] = useState("");
  const [capaSteps, setCapaSteps] = useState("");
  const [capaOwner, setCapaOwner] = useState("Category Manager");
  const [capaDueDate, setCapaDueDate] = useState("2026-12-15");

  const reload = () => {
    getSupplierOverview(supplierId).then(setData);
  };

  useEffect(() => {
    reload();
  }, [supplierId]);

  if (!data) {
    return (
      <main className="dash">
        <p className="state" role="status">Loading supplier object…</p>
      </main>
    );
  }

  const { supplier, monthlyTrend, riskEvents, correctiveActions, aipSummary } = data;

  const handleFlagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagDesc.trim()) return;
    await executeFlagSupplierAction({
      supplierId: supplier.supplierId,
      category: flagCategory,
      severity: flagSeverity,
      description: flagDesc.trim(),
    });
    setFlagDesc("");
    setActiveModal(null);
    reload();
  };

  const handleCapaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capaTitle.trim() || !capaSteps.trim()) return;
    await executeCreateCorrectiveAction({
      supplierId: supplier.supplierId,
      title: capaTitle.trim(),
      remediationSteps: capaSteps.trim(),
      owner: capaOwner.trim(),
      dueDate: capaDueDate,
    });
    setCapaTitle("");
    setCapaSteps("");
    setActiveModal(null);
    reload();
  };

  return (
    <main className="dash">
      {/* Top breadcrumb & Governed Ontology Actions (FR-03.6 & FR-03.7) */}
      <div className="ov-topbar">
        {onBackToList ? (
          <button type="button" className="linklike" onClick={onBackToList}>
            ← Back to suppliers directory
          </button>
        ) : (
          <span className="asof">Ontology Object: {supplier.supplierId}</span>
        )}

        <div className="action-bar">
          <button
            type="button"
            className="btn-action danger"
            onClick={() => setActiveModal("flag")}
          >
            Flag supplier
          </button>
          <button
            type="button"
            className="btn-action primary"
            onClick={() => setActiveModal("capa")}
          >
            Create corrective action
          </button>
        </div>
      </div>

      {/* FR-03.9: Prominent Supplier Name + Risk Flag Indicator */}
      <header className="dash-head">
        <div>
          <div className="ov-title-row">
            <h1>{supplier.name}</h1>
            <span className={`risk-pill lvl-${supplier.riskLevel}`}>
              ● {supplier.riskLevel.toUpperCase()} RISK ({supplier.latestRiskScore}/100)
            </span>
          </div>
          <p className="sub">
            {supplier.supplierId} · {supplier.category} · {supplier.region}
          </p>
        </div>
        <p className="asof">Data as of Nov 2026</p>
      </header>

      {/* FR-03.8: Multi-Tab Supplier Navigation */}
      <nav className="ov-tabs" aria-label="Supplier sections">
        {(
          [
            ["overview", "Overview"],
            ["purchase-orders", `Purchase Orders (${supplier.openPoCount})`],
            ["shipments", `Shipments (${supplier.delivered90d})`],
            ["gantt", "Gantt"],
          ] as [OverviewTab, string][]
        ).map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            className={`ov-tab ${activeTab === tabKey ? "active" : ""}`}
            onClick={() => setActiveTab(tabKey)}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeTab === "overview" ? (
        <>
          {/* FR-03.1: Authoritative Supplier Properties List */}
          <section className="panel" aria-label="Supplier properties">
            <dl className="prop-grid">
              <div className="prop-item">
                <dt>Supplier name</dt>
                <dd>{supplier.name}</dd>
              </div>
              <div className="prop-item">
                <dt>Category</dt>
                <dd>{supplier.category}</dd>
              </div>
              <div className="prop-item">
                <dt>Region</dt>
                <dd>{supplier.region}</dd>
              </div>
              <div className="prop-item">
                <dt>Primary contact</dt>
                <dd>{supplier.contact}</dd>
              </div>
              <div className="prop-item">
                <dt>Contract status</dt>
                <dd>{supplier.contractStatus}</dd>
              </div>
            </dl>
          </section>

          {/* FR-03.5: AIP Logic Supplier Health Summary */}
          <section className="panel aip-card" aria-label="AI supplier health summary">
            <span className="aip-badge">AIP Logic · Supplier Health Synthesis</span>
            <h2 className="aip-headline">{aipSummary.headline}</h2>
            <p className="aip-body">{aipSummary.narrative}</p>
            <p className="aip-rec">
              <strong>Recommended action:</strong> {aipSummary.recommendation}
            </p>
          </section>

          {/* FR-03.2 & FR-03.3: Monthly OTD & Spend Trend Charts */}
          <div className="charts-grid">
            <section className="panel">
              <div className="panel-head">
                <h2>Monthly on-time delivery trend</h2>
                <p className="sub">12-month OTD rate vs. 85.0% SLA threshold</p>
              </div>
              <OtdSparkChart points={monthlyTrend} />
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Monthly spend trend</h2>
                <p className="sub">12-month purchase order allocation (USD)</p>
              </div>
              <SpendBarChart points={monthlyTrend} />
            </section>
          </div>

          {/* FR-03.4: Risk Factors & Risk Events Table */}
          <section className="panel sup-panel" aria-label="Risk factors and events">
            <div className="panel-head">
              <h2>Risk factors &amp; open risk events ({riskEvents.length})</h2>
              <p className="sub">
                Underlying alerts and audit flags contributing to composite risk score ({supplier.latestRiskScore})
              </p>
            </div>

            {riskEvents.length === 0 ? (
              <p className="empty">No active risk events recorded for {supplier.name}.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Event ID</th>
                      <th>Category</th>
                      <th>Severity</th>
                      <th>Risk factor / description</th>
                      <th>Detected</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riskEvents.map((ev) => (
                      <tr key={ev.eventId}>
                        <td>{ev.eventId}</td>
                        <td>{ev.category}</td>
                        <td>
                          <span className={`risk-label lvl-${ev.severity.toLowerCase()}`}>
                            <strong>{ev.severity}</strong>
                          </span>
                        </td>
                        <td style={{ whiteSpace: "normal" }}>{ev.description}</td>
                        <td>{ev.detectedDate}</td>
                        <td>{ev.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Corrective Actions Log (shows entries created via FR-03.7) */}
          <section className="panel sup-panel" aria-label="Corrective actions">
            <div className="panel-head">
              <h2>Corrective actions ({correctiveActions.length})</h2>
              <p className="sub">Governed remediation plans tracked against this supplier object</p>
            </div>

            {correctiveActions.length === 0 ? (
              <p className="empty">No corrective actions logged. Click "Create corrective action" above to assign one.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Action ID</th>
                      <th>Title</th>
                      <th>Remediation steps</th>
                      <th>Owner</th>
                      <th>Due date</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {correctiveActions.map((ca) => (
                      <tr key={ca.actionId}>
                        <td>{ca.actionId}</td>
                        <td><strong>{ca.title}</strong></td>
                        <td style={{ whiteSpace: "pre-line" }}>{ca.remediationSteps}</td>
                        <td>{ca.owner}</td>
                        <td>{ca.dueDate}</td>
                        <td>{ca.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        /* Placeholder for Purchase Orders, Shipments, and Gantt tabs (FR-03.8) */
        <section className="panel">
          <h2>{activeTab.replace("-", " ").toUpperCase()} — {supplier.name}</h2>
          <p className="sub" style={{ marginTop: 8 }}>
            Linked Ontology objects ready for module expansion ({supplier.openPoCount} open POs · {supplier.delivered90d} 90-day shipments).
          </p>
        </section>
      )}

      {/* FR-03.6: Flag Supplier Ontology Action Modal */}
      {activeModal === "flag" && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="flag-title">
          <div className="modal-card">
            <h2 id="flag-title">Ontology Action: Flag Supplier</h2>
            <p className="sub">Creates an auditable risk event visible on the Executive Dashboard</p>
            <form className="modal-form" onSubmit={handleFlagSubmit}>
              <div className="field">
                <label htmlFor="flag-cat">Risk category</label>
                <select
                  id="flag-cat"
                  className="control"
                  value={flagCategory}
                  onChange={(e) => setFlagCategory(e.target.value as RiskEventRecord["category"])}
                >
                  <option value="Delivery">Delivery</option>
                  <option value="Quality">Quality</option>
                  <option value="Financial">Financial</option>
                  <option value="Geopolitical">Geopolitical</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="flag-sev">Severity</label>
                <select
                  id="flag-sev"
                  className="control"
                  value={flagSeverity}
                  onChange={(e) => setFlagSeverity(e.target.value as RiskEventRecord["severity"])}
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="flag-desc">Issue description</label>
                <textarea
                  id="flag-desc"
                  required
                  placeholder="Describe the quality, delivery, or financial risk..."
                  value={flagDesc}
                  onChange={(e) => setFlagDesc(e.target.value)}
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-reset" onClick={() => setActiveModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-action danger">
                  Submit flag
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FR-03.7: Create Corrective Action Modal */}
      {activeModal === "capa" && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="capa-title">
          <div className="modal-card">
            <h2 id="capa-title">Ontology Action: Create Corrective Action</h2>
            <p className="sub">Assign remediation steps and an owner directly to {supplier.name}</p>
            <form className="modal-form" onSubmit={handleCapaSubmit}>
              <div className="field">
                <label htmlFor="capa-name">Action title</label>
                <input
                  id="capa-name"
                  className="control"
                  required
                  placeholder="e.g. Expedite air freight recovery plan"
                  value={capaTitle}
                  onChange={(e) => setCapaTitle(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="capa-steps">Required remediation steps</label>
                <textarea
                  id="capa-steps"
                  required
                  placeholder="1. Root cause report within 48h..."
                  value={capaSteps}
                  onChange={(e) => setCapaSteps(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="capa-owner">Action owner</label>
                <input
                  id="capa-owner"
                  className="control"
                  required
                  value={capaOwner}
                  onChange={(e) => setCapaOwner(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="capa-due">Target due date</label>
                <input
                  id="capa-due"
                  type="date"
                  className="control"
                  required
                  value={capaDueDate}
                  onChange={(e) => setCapaDueDate(e.target.value)}
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-reset" onClick={() => setActiveModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-action primary">
                  Create action
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

/* ---------- Lightweight SVG Charts (Zero Extra Dependencies) ---------- */

function OtdSparkChart({ points }: { points: MonthlyMetricPoint[] }) {
  const w = 520;
  const h = 180;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const minY = 0.65;
  const maxY = 1.0;

  const toX = (i: number) => padL + (i / (points.length - 1)) * (w - padL - padR);
  const toY = (v: number) => padT + ((maxY - v) / (maxY - minY)) * (h - padT - padB);

  const polyline = points.map((p, i) => `${toX(i)},${toY(p.otdRate)}`).join(" ");
  const targetY = toY(0.85);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="svg-chart" role="img" aria-label="Monthly on-time delivery trend">
      <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} className="chart-axis" />
      <line x1={padL} y1={targetY} x2={w - padR} y2={targetY} className="chart-target" />
      <text x={4} y={targetY + 4} className="chart-label">85%</text>
      <text x={4} y={padT + 8} className="chart-label">100%</text>
      <polyline points={polyline} className="chart-line" />
      {points.map((p, i) => (
        <g key={p.month}>
          <circle cx={toX(i)} cy={toY(p.otdRate)} r={3.5} className="chart-dot">
            <title>{`${p.month}: ${(p.otdRate * 100).toFixed(1)}%`}</title>
          </circle>
          {i % 2 === 0 && (
            <text x={toX(i)} y={h - 8} textAnchor="middle" className="chart-label">
              {p.month.slice(5)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function SpendBarChart({ points }: { points: MonthlyMetricPoint[] }) {
  const w = 520;
  const h = 180;
  const padL = 48;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const maxSpend = Math.max(...points.map((p) => p.spend), 1);
  const slotW = (w - padL - padR) / points.length;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="svg-chart" role="img" aria-label="Monthly spend trend">
      <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} className="chart-axis" />
      <text x={4} y={padT + 8} className="chart-label">
        ${Math.round(maxSpend / 1000)}k
      </text>
      <text x={4} y={h - padB} className="chart-label">$0</text>
      {points.map((p, i) => {
        const barH = (p.spend / maxSpend) * (h - padT - padB);
        const x = padL + i * slotW + 4;
        const y = h - padB - barH;
        return (
          <g key={p.month}>
            <rect x={x} y={y} width={Math.max(6, slotW - 8)} height={barH} rx={2} className="chart-bar">
              <title>{`${p.month}: ${formatCurrency(p.spend)}`}</title>
            </rect>
            {i % 2 === 0 && (
              <text x={x + (slotW - 8) / 2} y={h - 8} textAnchor="middle" className="chart-label">
                {p.month.slice(5)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}