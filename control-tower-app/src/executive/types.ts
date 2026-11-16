export type Severity = "Low" | "Medium" | "High";

export interface ExecutiveSummary {
  asOfDate: string; // "2026-11-13"
  kpis: {
    openPurchaseOrders: { count: number; value: number };
    onTimeDelivery: {
      month: string; // "2026-11"
      rate: number; // 0..1
      previousMonth: string | null;
      previousRate: number | null;
      target: number; // 0..1
    };
    activeSuppliers: { active: number; total: number };
    alerts: { open: number; high: number };
  };
  spendByCategory: {
    categoryId: string;
    categoryName: string;
    totalSpend: number;
    poCount: number;
    share: number; // 0..1
  }[];
  onTimeTrend: {
    month: string;
    onTimeDeliveryRate: number; // average across suppliers
    lowestRate: number; // the worst supplier that month
    lowestSupplierName: string;
  }[];
  alerts: {
    id: string;
    supplierId: string;
    supplierName: string;
    severity: Severity;
    message: string;
    createdDate: string;
  }[];
  topRiskSuppliers: {
    supplierId: string;
    supplierName: string;
    riskScore: number; // 0..100, higher = riskier
    regionName: string;
    categoryName: string;
    onTimeDeliveryRate: number | null;
    openHighRisks: number;
  }[];
}
