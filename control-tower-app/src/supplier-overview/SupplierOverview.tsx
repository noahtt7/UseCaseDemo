import { useEffect, useMemo, useState } from "react";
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
  PurchaseOrderRecord,
  ShipmentRecord,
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

function statusClass(status: string): string {
  return `status-pill st-${status.toLowerCase().replace(/\s+/g, "-")}`;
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

  const {
    supplier,
    monthlyTrend,
    riskEvents,
    correctiveActions,
    purchaseOrders,
    shipments,
    aipSummary,
  } = data;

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
        <p className="asof">Data as of Nov 16, 2026</p>
      </header>

      {/* FR-03.8: Multi-Tab Supplier Navigation */}
      <nav className="ov-tabs" aria-label="Supplier sections">
        {(
          [
            ["overview", "Overview"],
            ["purchase-orders", `Purchase Orders (${purchaseOrders.length})`],
            ["shipments", `Shipments (${shipments.length})`],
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

      {activeTab === "overview" && (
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
                <p className="sub">OTD rate vs. 85.0% SLA threshold</p>
              </div>
              <OtdSparkChart points={monthlyTrend} />
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Monthly spend trend</h2>
                <p className="sub">Purchase order value by order month (USD)</p>
              </div>
              <SpendBarChart points={monthlyTrend} />
            </section>
          </div>

          {/* FR-03.4: Risk Factors & Risk Events Table */}
          <section className="panel sup-panel" aria-label="Risk factors and events">
            <div className="panel-head">
              <h2>Risk factors &amp; open risk events ({riskEvents.length})</h2>
              <p className="sub">
                Underlying alerts and audit flags from Gold open_alerts contributing to risk score ({supplier.latestRiskScore})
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

          {/* Corrective Actions Log */}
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
      )}

      {activeTab === "purchase-orders" && (
        <PurchaseOrdersTab orders={purchaseOrders} supplierName={supplier.name} />
      )}

      {activeTab === "shipments" && (
        <ShipmentsTab shipments={shipments} supplierName={supplier.name} />
      )}

      {activeTab === "gantt" && (
        <GanttTab shipments={shipments} supplierName={supplier.name} />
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
                  <option value="Capacity">Capacity</option>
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

/* ---------- Purchase Orders Tab ---------- */

function PurchaseOrdersTab({
  orders,
  supplierName,
}: {
  orders: PurchaseOrderRecord[];
  supplierName: string;
}) {
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const filtered = useMemo(
    () =>
      statusFilter === "all"
        ? orders
        : orders.filter((o) => o.status.toLowerCase() === statusFilter),
    [orders, statusFilter]
  );

  const totalValue = useMemo(
    () => filtered.reduce((acc, o) => acc + o.value, 0),
    [filtered]
  );

  return (
    <section className="panel" aria-label="Purchase orders">
      <div className="tab-toolbar">
        <div>
          <h2>Purchase orders — {supplierName}</h2>
          <p className="sub">
            Showing {filtered.length} of {orders.length} POs · Total value: {formatCurrency(totalValue)}
          </p>
        </div>
        <div className="filter-pills">
          {["all", "open", "shipped", "delayed", "delivered"].map((st) => (
            <button
              key={st}
              type="button"
              className={`filter-chip ${statusFilter === st ? "active" : ""}`}
              onClick={() => setStatusFilter(st)}
            >
              {st === "all" ? "All statuses" : st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="empty">No purchase orders match the selected status.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>PO number</th>
                <th>Status</th>
                <th>Order date</th>
                <th>Expected delivery</th>
                <th>Actual delivery</th>
                <th>Delivery SLA</th>
                <th className="num">PO value</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((po) => {
                const isLate =
                  po.actualDeliveryDate
                    ? po.actualDeliveryDate > po.expectedDeliveryDate
                    : po.status === "Delayed";
                return (
                  <tr key={po.poNumber}>
                    <th scope="row">{po.poNumber}</th>
                    <td>
                      <span className={statusClass(po.status)}>{po.status}</span>
                    </td>
                    <td>{po.orderDate}</td>
                    <td>{po.expectedDeliveryDate}</td>
                    <td>{po.actualDeliveryDate ?? "—"}</td>
                    <td>
                      {po.actualDeliveryDate ? (
                        <span className={isLate ? "otd-bad" : "otd-good"}>
                          {isLate ? "Late" : "On time"}
                        </span>
                      ) : (
                        <span className="sup-id">{isLate ? "Overdue" : "Pending"}</span>
                      )}
                    </td>
                    <td className="num">{formatCurrency(po.value)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------- Shipments Tab ---------- */

function ShipmentsTab({
  shipments,
  supplierName,
}: {
  shipments: ShipmentRecord[];
  supplierName: string;
}) {
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const filtered = useMemo(
    () =>
      statusFilter === "all"
        ? shipments
        : shipments.filter((s) => s.status.toLowerCase() === statusFilter),
    [shipments, statusFilter]
  );

  return (
    <section className="panel" aria-label="Shipments">
      <div className="tab-toolbar">
        <div>
          <h2>Shipments — {supplierName}</h2>
          <p className="sub">
            Showing {filtered.length} of {shipments.length} linked logistics legs
          </p>
        </div>
        <div className="filter-pills">
          {["all", "in transit", "planned", "delayed", "delivered"].map((st) => (
            <button
              key={st}
              type="button"
              className={`filter-chip ${statusFilter === st ? "active" : ""}`}
              onClick={() => setStatusFilter(st)}
            >
              {st === "all"
                ? "All statuses"
                : st.replace(/\b\w/g, (c) => c.toUpperCase())}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="empty">No shipments match the selected status.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Shipment ID</th>
                <th>PO</th>
                <th>Lane (Origin → Destination)</th>
                <th>Carrier</th>
                <th>Status</th>
                <th>Planned arrival</th>
                <th>Actual arrival</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((shp) => (
                <tr key={shp.id}>
                  <th scope="row">{shp.id}</th>
                  <td>{shp.poNumber}</td>
                  <td>
                    {shp.origin} → {shp.destination}
                  </td>
                  <td>{shp.carrier}</td>
                  <td>
                    <span className={statusClass(shp.status)}>{shp.status}</span>
                  </td>
                  <td>{shp.plannedArrivalDate}</td>
                  <td>{shp.actualArrivalDate ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------- Gantt Timeline Tab ---------- */

function GanttTab({
  shipments,
  supplierName,
}: {
  shipments: ShipmentRecord[];
  supplierName: string;
}) {
  const [scope, setScope] = useState<"active" | "all">("active");

  const visibleShipments = useMemo(() => {
    const base =
      scope === "active"
        ? shipments.filter((s) => s.status !== "Delivered")
        : shipments;
    // If a supplier has 0 active shipments, automatically show all so the Gantt is never blank
    const list = base.length > 0 ? base : shipments;
    return [...list]
      .sort((a, b) => a.plannedShipDate.localeCompare(b.plannedShipDate))
      .slice(0, 20);
  }, [shipments, scope]);

  const { minMs, maxMs, monthTicks, todayPct } = useMemo(() => {
    const dates: number[] = [];
    for (const s of visibleShipments) {
      dates.push(Date.parse(s.plannedShipDate), Date.parse(s.plannedArrivalDate));
      if (s.actualShipDate) dates.push(Date.parse(s.actualShipDate));
      if (s.actualArrivalDate) dates.push(Date.parse(s.actualArrivalDate));
    }
    const today = Date.parse("2026-11-16");
    dates.push(today);

    const min = Math.min(...dates) - 3 * 86400000;
    const max = Math.max(...dates) + 3 * 86400000;
    const span = Math.max(max - min, 86400000);

    // Generate month tick markers
    const ticks: { label: string; pct: number }[] = [];
    const cursor = new Date(min);
    cursor.setDate(1);
    while (cursor.getTime() <= max) {
      const t = cursor.getTime();
      if (t >= min) {
        ticks.push({
          label: cursor.toLocaleDateString("en-US", { month: "short", year: "2-digit" }),
          pct: ((t - min) / span) * 100,
        });
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }

    return {
      minMs: min,
      maxMs: max,
      monthTicks: ticks,
      todayPct: ((today - min) / span) * 100,
    };
  }, [visibleShipments]);

  const spanMs = Math.max(maxMs - minMs, 86400000);
  const pctOf = (iso: string) =>
    Math.max(0, Math.min(100, ((Date.parse(iso) - minMs) / spanMs) * 100));

  return (
    <section className="panel" aria-label="Shipment schedule Gantt">
      <div className="tab-toolbar">
        <div>
          <h2>Shipment schedule Gantt — {supplierName}</h2>
          <p className="sub">
            Comparing planned transit windows against actual execution (red line = Nov 16, 2026)
          </p>
        </div>
        <div className="filter-pills">
          <button
            type="button"
            className={`filter-chip ${scope === "active" ? "active" : ""}`}
            onClick={() => setScope("active")}
          >
            Active &amp; upcoming
          </button>
          <button
            type="button"
            className={`filter-chip ${scope === "all" ? "active" : ""}`}
            onClick={() => setScope("all")}
          >
            All recent (up to 20)
          </button>
        </div>
      </div>

      <div className="gantt-legend">
        <span><i className="gantt-swatch planned" /> Planned transit</span>
        <span><i className="gantt-swatch actual-ok" /> Actual (Delivered)</span>
        <span><i className="gantt-swatch actual-transit" /> Actual (In Transit)</span>
        <span><i className="gantt-swatch actual-delayed" /> Actual (Delayed)</span>
      </div>

      {visibleShipments.length === 0 ? (
        <p className="empty">No shipment schedule records found for {supplierName}.</p>
      ) : (
        <div className="gantt-wrap">
          <div className="gantt-header">
            <div>Shipment / PO · Route</div>
            <div className="gantt-axis-months">
              {monthTicks.map((t) => (
                <span key={t.label} className="gantt-month-tick" style={{ left: `${t.pct}%` }}>
                  {t.label}
                </span>
              ))}
            </div>
          </div>

          {visibleShipments.map((s) => {
            const pLeft = pctOf(s.plannedShipDate);
            const pWidth = Math.max(1.2, pctOf(s.plannedArrivalDate) - pLeft);

            const actualStart = s.actualShipDate;
            const actualEnd = s.actualArrivalDate ?? "2026-11-16";
            const aLeft = actualStart ? pctOf(actualStart) : 0;
            const aWidth = actualStart
              ? Math.max(1.2, pctOf(actualEnd) - aLeft)
              : 0;

            return (
              <div key={s.id} className="gantt-row">
                <div className="gantt-meta">
                  <strong>
                    {s.id} · {s.poNumber}
                  </strong>
                  <span>
                    {s.origin} → {s.destination} ({s.status})
                  </span>
                </div>
                <div className="gantt-track">
                  <div className="gantt-today" style={{ left: `${todayPct}%` }} title="Today: 2026-11-16" />
                  <div
                    className="gantt-bar-planned"
                    style={{ left: `${pLeft}%`, width: `${pWidth}%` }}
                    title={`Planned: ${s.plannedShipDate} → ${s.plannedArrivalDate}`}
                  />
                  {actualStart && (
                    <div
                      className={`gantt-bar-actual st-${s.status.toLowerCase().replace(/\s+/g, "-")}`}
                      style={{ left: `${aLeft}%`, width: `${aWidth}%` }}
                      title={`Actual: ${actualStart} → ${s.actualArrivalDate ?? "In progress"}`}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ---------- Lightweight SVG Charts ---------- */

function OtdSparkChart({ points }: { points: MonthlyMetricPoint[] }) {
  const w = 520;
  const h = 180;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const minY = 0.65;
  const maxY = 1.0;

  const toX = (i: number) => padL + (i / Math.max(points.length - 1, 1)) * (w - padL - padR);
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
          <text x={toX(i)} y={h - 8} textAnchor="middle" className="chart-label">
            {p.month.slice(5)}
          </text>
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
  const slotW = (w - padL - padR) / Math.max(points.length, 1);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="svg-chart" role="img" aria-label="Monthly spend trend">
      <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} className="chart-axis" />
      <text x={4} y={padT + 8} className="chart-label">
        ${Math.round(maxSpend / 1000)}k
      </text>
      <text x={4} y={h - padB} className="chart-label">$0</text>
      {points.map((p, i) => {
        const barH = (p.spend / maxSpend) * (h - padT - padB);
        const x = padL + i * slotW + 6;
        const y = h - padB - barH;
        return (
          <g key={p.month}>
            <rect x={x} y={y} width={Math.max(8, slotW - 12)} height={barH} rx={2} className="chart-bar">
              <title>{`${p.month}: ${formatCurrency(p.spend)}`}</title>
            </rect>
            <text x={x + (slotW - 12) / 2} y={h - 8} textAnchor="middle" className="chart-label">
              {p.month.slice(5)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}