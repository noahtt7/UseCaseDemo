// Import your existing Supplier interface (adjust path if needed, e.g., "../ontology/Supplier")
export interface Supplier {
  name: string;
  category: string;
  region: string;
  contact: string;
  contractStatus: string;
}

export type RiskLevel = "Low" | "Medium" | "High";
export type PerformanceTier = "optimal" | "watch" | "at-risk";

/**
 * Ontology Object representation combining core Supplier properties
 * with Gold `supplier_scorecard` metrics.
 */
export interface SupplierObject extends Supplier {
  $apiName: "Supplier";
  $primaryKey: string; // supplier_id
  supplierId: string;
  openPoCount: number;
  openPoValue: number;
  delayedShipments: number;
  delivered90d: number;
  openRisks: number;
  openHighRisks: number;
  latestMonth: string;
  latestRiskScore: number;
  latestOnTimeRate: number;
  onTimeRate90d: number;
  // Derived properties for FR-02.2 filtering
  riskLevel: RiskLevel;
  performanceTier: PerformanceTier;
}

export interface SupplierQueryFilters {
  search: string;
  region: string;
  category: string;
  riskLevel: RiskLevel | "all";
  performance: PerformanceTier | "all";
}