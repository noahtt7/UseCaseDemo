import { querySuppliers } from "./data/suppliers";
import type {
  SupplierOverviewData,
  RiskEventRecord,
  CorrectiveActionRecord,
  MonthlyMetricPoint,
} from "./supplier-overview/types";
import type { SupplierObject } from "./suppliers/types";

// Seeded from your real open_alerts.csv
const INITIAL_RISK_EVENTS: RiskEventRecord[] = [
  { eventId: "ALT-002", supplierId: "SUP-001", category: "Quality", severity: "High", description: "Quality defect: Solder joint defects found in incoming inspection of lot 4471", detectedDate: "2026-10-21", status: "Open" },
  { eventId: "ALT-001", supplierId: "SUP-001", category: "Delivery", severity: "High", description: "Delivery delay: Port congestion at Shenzhen is delaying outbound shipments", detectedDate: "2026-10-02", status: "Open" },
  { eventId: "ALT-008", supplierId: "SUP-001", category: "Delivery", severity: "High", description: "On-time delivery fell below the 85% threshold", detectedDate: "2026-09-30", status: "Open" },
  { eventId: "ALT-006", supplierId: "SUP-014", category: "Quality", severity: "Medium", description: "Quality defect: Routine supplier review finding", detectedDate: "2026-10-18", status: "Open" },
  { eventId: "ALT-004", supplierId: "SUP-002", category: "Financial", severity: "Medium", description: "Financial: Credit rating downgraded by one notch", detectedDate: "2026-10-11", status: "Open" },
  { eventId: "ALT-003", supplierId: "SUP-002", category: "Delivery", severity: "Medium", description: "Delivery delay: Customs clearance backlog in Rotterdam", detectedDate: "2026-09-24", status: "Open" },
  { eventId: "ALT-005", supplierId: "SUP-015", category: "Geopolitical", severity: "Low", description: "Export license renewal pending regulatory review", detectedDate: "2026-10-14", status: "Open" },
  { eventId: "ALT-007", supplierId: "SUP-013", category: "Quality", severity: "Low", description: "Minor packaging labeling variance noted at receiving dock", detectedDate: "2026-10-05", status: "Open" },
];

const INITIAL_CORRECTIVE_ACTIONS: CorrectiveActionRecord[] = [
  {
    actionId: "CAPA-104",
    supplierId: "SUP-001",
    title: "Lot 4471 X-Ray Solder Inspection & Rework",
    remediationSteps: "1. Quarantine remaining Lot 4471 stock.\n2. Require 100% AOI/X-ray certification prior to Shenzhen dispatch.",
    owner: "Elena Rostova (Supplier Quality)",
    dueDate: "2026-11-30",
    status: "In Progress",
    createdAt: "2026-10-23",
  },
];

// In-memory store so Ontology Actions persist across tab switches during your live demo
let riskEventsStore = [...INITIAL_RISK_EVENTS];
let correctiveActionsStore = [...INITIAL_CORRECTIVE_ACTIONS];

const MONTHS = [
  "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05",
  "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
];

function buildMonthlySeries(supplier: SupplierObject): MonthlyMetricPoint[] {
  // Deterministic trajectory anchored to each supplier's real Nov 2026 Gold metrics
  const endOtd = supplier.latestOnTimeRate;
  const baseMonthlySpend = supplier.openPoValue > 0 ? supplier.openPoValue / 2.2 : 45000;
  const seed = parseInt(supplier.supplierId.replace(/\D/g, ""), 10) || 1;

  return MONTHS.map((month, idx) => {
    const progress = idx / (MONTHS.length - 1); // 0 -> 1
    const startOtd = supplier.riskLevel === "high" ? 0.91 : Math.min(0.98, endOtd + 0.02);
    const wave = Math.sin(idx + seed) * 0.012;
    const otdRate =
      idx === MONTHS.length - 1
        ? endOtd
        : Number(Math.max(0.65, Math.min(0.995, startOtd + (endOtd - startOtd) * progress + wave)).toFixed(3));

    const spendWave = 1 + Math.cos(idx * 0.8 + seed) * 0.22;
    const spend = Math.round(baseMonthlySpend * spendWave);

    return { month, otdRate, spend };
  });
}

function buildAipSummary(supplier: SupplierObject, events: RiskEventRecord[]) {
  const otdPct = (supplier.latestOnTimeRate * 100).toFixed(1);
  const openCount = events.filter((e) => e.status === "Open").length;

  if (supplier.riskLevel === "high") {
    return {
      headline: `Escalation Recommended — Elevated Risk (${supplier.latestRiskScore}/100)`,
      narrative: `${supplier.name} holds $${supplier.openPoValue.toLocaleString()} across ${supplier.openPoCount} open POs with on-time delivery deteriorating to ${otdPct}% (below the 85.0% SLA threshold). ${openCount} active risk events are logged, led by quality and logistics disruptions.`,
      recommendation: "Enforce pre-shipment inspection gates and evaluate secondary allocation within " + supplier.category + ".",
    };
  }
  if (supplier.riskLevel === "medium") {
    return {
      headline: `Active Watch — Moderate Exposure (${supplier.latestRiskScore}/100)`,
      narrative: `${supplier.name} is operating at ${otdPct}% OTD with $${supplier.openPoValue.toLocaleString()} in open commitments. Risk score (${supplier.latestRiskScore}) warrants routine milestone tracking.`,
      recommendation: "Maintain bi-weekly cadence review and monitor open risk items through next delivery cycle.",
    };
  }
  return {
    headline: `Healthy Standing — Nominal Risk (${supplier.latestRiskScore}/100)`,
    narrative: `${supplier.name} maintains strong delivery reliability (${otdPct}% OTD) with low composite risk (${supplier.latestRiskScore}/100) across ${supplier.openPoCount} active purchase orders.`,
    recommendation: "Eligible for preferred volume allocation and standard quarterly business reviews.",
  };
}

export async function getSupplierOverview(supplierId: string): Promise<SupplierOverviewData> {
  const all = await querySuppliers();
  const supplier = all.find((s) => s.supplierId === supplierId) ?? all[0];
  const riskEvents = riskEventsStore.filter((e) => e.supplierId === supplier.supplierId);
  const correctiveActions = correctiveActionsStore.filter((a) => a.supplierId === supplier.supplierId);

  return {
    supplier,
    monthlyTrend: buildMonthlySeries(supplier),
    riskEvents,
    correctiveActions,
    aipSummary: buildAipSummary(supplier, riskEvents),
  };
}

/**
 * FR-03.6: Governed Ontology Action — Flag Supplier (creates auditable Alert/RiskEvent)
 */
export async function executeFlagSupplierAction(input: {
  supplierId: string;
  category: RiskEventRecord["category"];
  severity: RiskEventRecord["severity"];
  description: string;
}): Promise<RiskEventRecord> {
  const newEvent: RiskEventRecord = {
    eventId: `ALT-${String(riskEventsStore.length + 1).padStart(3, "0")}`,
    supplierId: input.supplierId,
    category: input.category,
    severity: input.severity,
    description: input.description,
    detectedDate: "2026-11-16",
    status: "Open",
  };
  riskEventsStore = [newEvent, ...riskEventsStore];
  return newEvent;
}

/**
 * FR-03.7: Governed Ontology Action — Create Corrective Action (CAPA)
 */
export async function executeCreateCorrectiveAction(input: {
  supplierId: string;
  title: string;
  remediationSteps: string;
  owner: string;
  dueDate: string;
}): Promise<CorrectiveActionRecord> {
  const newAction: CorrectiveActionRecord = {
    actionId: `CAPA-${105 + correctiveActionsStore.length}`,
    supplierId: input.supplierId,
    title: input.title,
    remediationSteps: input.remediationSteps,
    owner: input.owner,
    dueDate: input.dueDate,
    status: "Open",
    createdAt: "2026-11-16",
  };
  correctiveActionsStore = [newAction, ...correctiveActionsStore];
  return newAction;
}