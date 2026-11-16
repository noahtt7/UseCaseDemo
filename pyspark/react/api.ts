// Drop-in replacement for the mock data service: same function names, but backed by the FastAPI + Neo4j layer.
// Put this at src/data/api.ts in the React app. Pages do not change.
import type { KpiPoint, PurchaseOrder, RiskEvent, Shipment } from "../types";

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

async function get<T>(path: string, params: Record<string, string | undefined> = {}): Promise<T> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  const res = await fetch(`${BASE}${path}${qs.size ? `?${qs}` : ""}`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

// What the API returns for a supplier: the Supplier interface plus scorecard fields from the gold layer.
export interface SupplierRow {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  regionName: string;
  contact: string | null;
  contractStatus: "Active" | "Under Review" | "Suspended" | "Expired";
  riskScore: number | null;
  onTimeDeliveryRate: number | null;
  onTimeRate90d: number | null;
  openPoCount: number;
  openPoValue: number;
  delayedShipments: number;
  openRisks: number;
  openHighRisks: number;
}

export interface SupplierFilters {
  search?: string;
  categoryId?: string;
  regionName?: string;
  contractStatus?: string;
}

export interface ExecutiveSummary {
  tiles: { supplierCount: number; openPoCount: number; openPoValue: number; delayedShipments: number; openHighRisks: number };
  onTimeTrend: { month: string; onTimeDeliveryRate: number; avgRiskScore: number }[];
  suppliersAtRisk: { id: string; name: string; categoryName: string; riskScore: number; openHighRisks: number; onTimeDeliveryRate: number }[];
  openRisks: { severity: "Low" | "Medium" | "High"; count: number }[];
  alerts: { id: string; severity: "Low" | "Medium" | "High"; message: string; createdDate: string; supplierId: string; supplierName: string }[];
}

export const getSuppliers = (f: SupplierFilters = {}) => get<SupplierRow[]>("/suppliers", { ...f });
export const getSupplier = (id: string) => get<SupplierRow>(`/suppliers/${id}`);
export const getKpiHistory = (id: string) => get<Omit<KpiPoint, "supplierId">[]>(`/suppliers/${id}/kpis`);
export const getRiskEvents = (id: string) => get<Omit<RiskEvent, "supplierId">[]>(`/suppliers/${id}/risks`);
export const getPurchaseOrders = (id: string) => get<Omit<PurchaseOrder, "supplierId" | "lineItems">[]>(`/suppliers/${id}/purchase-orders`);
export const getShipments = (id: string) => get<Omit<Shipment, "supplierId">[]>(`/suppliers/${id}/shipments`);
export const getCategories = () => get<{ id: string; name: string }[]>("/categories");
export const getRegions = () => get<{ regionName: string }[]>("/regions");
export const getExecutiveSummary = () => get<ExecutiveSummary>("/summary/executive");
