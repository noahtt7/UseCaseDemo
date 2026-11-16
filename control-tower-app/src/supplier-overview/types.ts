import type { SupplierObject } from "../suppliers/types";

export type OverviewTab = "overview" | "purchase-orders" | "shipments" | "gantt";

export interface MonthlyMetricPoint {
  month: string;      // e.g. "2026-11"
  otdRate: number;    // 0..1
  spend: number;      // USD
}

export interface RiskEventRecord {
  eventId: string;
  supplierId: string;
  category: "Delivery" | "Quality" | "Financial" | "Geopolitical" | "Capacity";
  severity: "High" | "Medium" | "Low";
  description: string;
  detectedDate: string;
  status: "Open" | "Mitigated";
}

export interface CorrectiveActionRecord {
  actionId: string;
  supplierId: string;
  title: string;
  remediationSteps: string;
  owner: string;
  dueDate: string;
  status: "Open" | "In Progress" | "Closed";
  createdAt: string;
}

export interface PurchaseOrderRecord {
  poNumber: string;
  supplierId: string;
  value: number;
  status: "Delivered" | "Shipped" | "Open" | "Delayed";
  orderDate: string;
  expectedDeliveryDate: string;
  actualDeliveryDate: string | null;
}

export interface ShipmentRecord {
  id: string;
  poNumber: string;
  supplierId: string;
  origin: string;
  destination: string;
  carrier: string;
  status: "Delivered" | "In Transit" | "Planned" | "Delayed";
  plannedShipDate: string;
  plannedArrivalDate: string;
  actualShipDate: string | null;
  actualArrivalDate: string | null;
}

export interface SupplierOverviewData {
  supplier: SupplierObject;
  monthlyTrend: MonthlyMetricPoint[];
  riskEvents: RiskEventRecord[];
  correctiveActions: CorrectiveActionRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  shipments: ShipmentRecord[];
  aipSummary: {
    headline: string;
    narrative: string;
    recommendation: string;
  };
}