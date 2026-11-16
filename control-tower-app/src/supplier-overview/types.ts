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
  category: "Delivery" | "Quality" | "Financial" | "Geopolitical";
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

export interface SupplierOverviewData {
  supplier: SupplierObject;
  monthlyTrend: MonthlyMetricPoint[];
  riskEvents: RiskEventRecord[];
  correctiveActions: CorrectiveActionRecord[];
  aipSummary: {
    headline: string;
    narrative: string;
    recommendation: string;
  };
}