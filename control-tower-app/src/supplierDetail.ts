import openAlertsCsv from "./data/open_alerts.csv?raw";
import purchaseOrdersCsv from "./data/purchase_orders.csv?raw";
import shipmentsCsv from "./data/shipments.csv?raw";
import { querySuppliers } from "./data/suppliers";
import type {
  SupplierOverviewData,
  RiskEventRecord,
  CorrectiveActionRecord,
  PurchaseOrderRecord,
  ShipmentRecord,
  MonthlyMetricPoint,
} from "./supplier-overview/types";
import type { SupplierObject } from "./suppliers/types";

function parseCsvRows(csvText: string): Record<string, string>[] {
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (const ch of line) {
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = splitLine(line);
    return Object.fromEntries(headers.map((h, i) => [h, cols[i] ?? ""]));
  });
}

function inferRiskCategory(message: string): RiskEventRecord["category"] {
  const m = message.toLowerCase();
  if (m.startsWith("quality")) return "Quality";
  if (m.startsWith("financial")) return "Financial";
  if (m.startsWith("geopolitical")) return "Geopolitical";
  if (m.startsWith("capacity")) return "Capacity";
  return "Delivery";
}

// 1. Hydrate RiskEvents directly from Gold open_alerts.csv
let riskEventsStore: RiskEventRecord[] = parseCsvRows(openAlertsCsv).map((r) => ({
  eventId: r.alert_id,
  supplierId: r.supplier_id,
  category: inferRiskCategory(r.message),
  severity: (r.severity as RiskEventRecord["severity"]) || "Medium",
  description: r.message,
  detectedDate: r.created_date,
  status: "Open",
}));

// 2. Hydrate PurchaseOrders directly from Silver purchase_orders.csv
const ALL_PURCHASE_ORDERS: PurchaseOrderRecord[] = parseCsvRows(purchaseOrdersCsv).map((r) => ({
  poNumber: r.po_number,
  supplierId: r.supplier_id,
  value: Number(r.value) || 0,
  status: (r.status as PurchaseOrderRecord["status"]) || "Open",
  orderDate: r.order_date,
  expectedDeliveryDate: r.expected_delivery_date,
  actualDeliveryDate: r.actual_delivery_date || null,
}));

// 3. Hydrate Shipments directly from Silver shipments.csv
const ALL_SHIPMENTS: ShipmentRecord[] = parseCsvRows(shipmentsCsv).map((r) => ({
  id: r.id,
  poNumber: r.po_number,
  supplierId: r.supplier_id,
  origin: r.origin,
  destination: r.destination,
  carrier: r.carrier,
  status: (r.status as ShipmentRecord["status"]) || "Planned",
  plannedShipDate: r.planned_ship_date,
  plannedArrivalDate: r.planned_arrival_date,
  actualShipDate: r.actual_ship_date || null,
  actualArrivalDate: r.actual_arrival_date || null,
}));

let correctiveActionsStore: CorrectiveActionRecord[] = [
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

const MONTHS = [
  "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
];

function buildMonthlySeries(
  supplier: SupplierObject,
  supplierPos: PurchaseOrderRecord[]
): MonthlyMetricPoint[] {
  // Aggregate real monthly spend from purchase_orders.csv by order_date month
  const spendByMonth = new Map<string, number>();
  for (const po of supplierPos) {
    const ym = po.orderDate.slice(0, 7);
    spendByMonth.set(ym, (spendByMonth.get(ym) ?? 0) + po.value);
  }

  const endOtd = supplier.latestOnTimeRate;
  const seed = parseInt(supplier.supplierId.replace(/\D/g, ""), 10) || 1;

  return MONTHS.map((month, idx) => {
    const progress = idx / (MONTHS.length - 1);
    const startOtd = supplier.riskLevel === "High" ? 0.91 : Math.min(0.98, endOtd + 0.02);
    const wave = Math.sin(idx + seed) * 0.012;
    const otdRate =
      idx === MONTHS.length - 1
        ? endOtd
        : Number(Math.max(0.65, Math.min(0.995, startOtd + (endOtd - startOtd) * progress + wave)).toFixed(3));

    return {
      month,
      otdRate,
      spend: spendByMonth.get(month) ?? 0,
    };
  });
}

function buildAipSummary(supplier: SupplierObject, events: RiskEventRecord[]) {
  const otdPct = (supplier.latestOnTimeRate * 100).toFixed(1);
  const openCount = events.filter((e) => e.status === "Open").length;

  if (supplier.riskLevel === "High") {
    return {
      headline: `Escalation Recommended — Elevated Risk (${supplier.latestRiskScore}/100)`,
      narrative: `${supplier.name} holds $${supplier.openPoValue.toLocaleString()} across ${supplier.openPoCount} open POs with on-time delivery at ${otdPct}% (below the 85.0% SLA threshold). ${openCount} active risk events are logged, including quality and capacity alerts.`,
      recommendation: `Enforce pre-shipment inspection gates and evaluate secondary allocation within ${supplier.category}.`,
    };
  }
  if (supplier.riskLevel === "Medium") {
    return {
      headline: `Active Watch — Moderate Exposure (${supplier.latestRiskScore}/100)`,
      narrative: `${supplier.name} is operating at ${otdPct}% OTD with $${supplier.openPoValue.toLocaleString()} in open commitments. Composite risk score (${supplier.latestRiskScore}) warrants routine milestone tracking.`,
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

  const purchaseOrders = ALL_PURCHASE_ORDERS
    .filter((po) => po.supplierId === supplier.supplierId)
    .sort((a, b) => b.orderDate.localeCompare(a.orderDate));

  const shipments = ALL_SHIPMENTS
    .filter((s) => s.supplierId === supplier.supplierId)
    .sort((a, b) => b.plannedShipDate.localeCompare(a.plannedShipDate));

  const riskEvents = riskEventsStore.filter((e) => e.supplierId === supplier.supplierId);
  const correctiveActions = correctiveActionsStore.filter((a) => a.supplierId === supplier.supplierId);

  return {
    supplier,
    monthlyTrend: buildMonthlySeries(supplier, purchaseOrders),
    riskEvents,
    correctiveActions,
    purchaseOrders,
    shipments,
    aipSummary: buildAipSummary(supplier, riskEvents),
  };
}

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