import type { SupplierObject, SupplierQueryFilters, } from "../suppliers/types";

const ONTOLOGY_API = "http://localhost:8000/ontology";

export async function querySuppliers(
  filters?: Partial<SupplierQueryFilters>
): Promise<SupplierObject[]> {
  const params = new URLSearchParams();
  if (filters?.search) params.set("search", filters.search);
  if (filters?.region) params.set("region", filters.region);
  if (filters?.category) params.set("category", filters.category);
  if (filters?.riskLevel) params.set("riskLevel", filters.riskLevel);
  if (filters?.performance) params.set("performance", filters.performance);

  const res = await fetch(`${ONTOLOGY_API}/suppliers?${params.toString()}`);
  if (!res.ok) throw new Error(`Ontology query failed: ${res.statusText}`);
  return res.json();
}

// function getRiskLevel(score: number): RiskLevel {
//   if (score >= 70) return "High";
//   if (score >= 45) return "Medium";
//   return "Low";
// }

// function getPerformanceTier(otdRate: number): PerformanceTier {
//   if (otdRate >= 0.9) return "optimal";   // >= 90%
//   if (otdRate >= 0.85) return "watch";    // 85% - 89.9%
//   return "at-risk";                       // < 85% (matches open_alerts threshold)
// }

// const GOLD_SCORECARD_ROWS = [
//   { supplier_id: "SUP-001", name: "Meridian Components", category: "Semiconductors", region: "Asia-Pacific", contractStatus: "Under Review", openPoCount: 7, openPoValue: 3292323.0, delayedShipments: 0, delivered90d: 39, openRisks: 3, openHighRisks: 2, latestMonth: "2026-11", latestRiskScore: 85, latestOnTimeRate: 0.734, onTimeRate90d: 0.821 },
//   { supplier_id: "SUP-002", name: "Halden Circuits", category: "PCBs", region: "Europe", contractStatus: "Active", openPoCount: 1, openPoValue: 177288.0, delayedShipments: 0, delivered90d: 10, openRisks: 1, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 77, latestOnTimeRate: 0.805, onTimeRate90d: 0.700 },
//   { supplier_id: "SUP-003", name: "Orion Semiconductor", category: "Semiconductors", region: "North America", contractStatus: "Active", openPoCount: 3, openPoValue: 294142.0, delayedShipments: 0, delivered90d: 6, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 26, latestOnTimeRate: 0.893, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-004", name: "Kestrel Microsystems", category: "Semiconductors", region: "Asia-Pacific", contractStatus: "Active", openPoCount: 0, openPoValue: 0.0, delayedShipments: 0, delivered90d: 6, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 32, latestOnTimeRate: 0.960, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-005", name: "Polaris Passives", category: "Passive Components", region: "Asia-Pacific", contractStatus: "Active", openPoCount: 3, openPoValue: 3408.5, delayedShipments: 0, delivered90d: 10, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 56, latestOnTimeRate: 0.874, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-006", name: "Brightline Capacitors", category: "Passive Components", region: "Europe", contractStatus: "Active", openPoCount: 1, openPoValue: 35.0, delayedShipments: 0, delivered90d: 6, openRisks: 1, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 22, latestOnTimeRate: 0.961, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-007", name: "Atlas Board Works", category: "PCBs", region: "North America", contractStatus: "Active", openPoCount: 2, openPoValue: 314752.5, delayedShipments: 0, delivered90d: 7, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 29, latestOnTimeRate: 0.856, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-008", name: "Sakura Flex Circuits", category: "PCBs", region: "Asia-Pacific", contractStatus: "Active", openPoCount: 0, openPoValue: 0.0, delayedShipments: 0, delivered90d: 11, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 22, latestOnTimeRate: 0.924, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-009", name: "Nordic Connect", category: "Connectors", region: "Europe", contractStatus: "Active", openPoCount: 2, openPoValue: 138820.0, delayedShipments: 0, delivered90d: 8, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 35, latestOnTimeRate: 0.885, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-010", name: "Pinnacle Connectors", category: "Connectors", region: "North America", contractStatus: "Active", openPoCount: 1, openPoValue: 2734.0, delayedShipments: 0, delivered90d: 8, openRisks: 1, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 28, latestOnTimeRate: 0.953, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-011", name: "Lumen Display Co", category: "Displays", region: "Asia-Pacific", contractStatus: "Active", openPoCount: 0, openPoValue: 0.0, delayedShipments: 0, delivered90d: 8, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 32, latestOnTimeRate: 0.894, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-012", name: "Vivid Optics", category: "Displays", region: "Asia-Pacific", contractStatus: "Active", openPoCount: 1, openPoValue: 34090.0, delayedShipments: 0, delivered90d: 8, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 43, latestOnTimeRate: 0.934, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-013", name: "Voltaic Energy", category: "Batteries", region: "Asia-Pacific", contractStatus: "Active", openPoCount: 2, openPoValue: 365720.0, delayedShipments: 0, delivered90d: 11, openRisks: 1, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 9, latestOnTimeRate: 0.974, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-014", name: "Ironwood Power Cells", category: "Batteries", region: "North America", contractStatus: "Active", openPoCount: 1, openPoValue: 25983.0, delayedShipments: 0, delivered90d: 5, openRisks: 1, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 53, latestOnTimeRate: 0.914, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-015", name: "Zenith Semiconductor", category: "Semiconductors", region: "Europe", contractStatus: "Active", openPoCount: 3, openPoValue: 494839.0, delayedShipments: 0, delivered90d: 8, openRisks: 1, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 21, latestOnTimeRate: 0.884, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-016", name: "Cobalt Resistors", category: "Passive Components", region: "North America", contractStatus: "Active", openPoCount: 1, openPoValue: 12200.5, delayedShipments: 0, delivered90d: 8, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 42, latestOnTimeRate: 0.901, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-017", name: "Aurora PCB Group", category: "PCBs", region: "Asia-Pacific", contractStatus: "Active", openPoCount: 3, openPoValue: 952748.5, delayedShipments: 0, delivered90d: 8, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 48, latestOnTimeRate: 0.860, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-018", name: "Falcon Interconnect", category: "Connectors", region: "Asia-Pacific", contractStatus: "Active", openPoCount: 2, openPoValue: 64320.0, delayedShipments: 0, delivered90d: 8, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 48, latestOnTimeRate: 0.881, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-019", name: "Summit Display Tech", category: "Displays", region: "North America", contractStatus: "Active", openPoCount: 2, openPoValue: 434383.0, delayedShipments: 0, delivered90d: 7, openRisks: 0, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 45, latestOnTimeRate: 0.908, onTimeRate90d: 1.000 },
//   { supplier_id: "SUP-020", name: "Ember Battery Systems", category: "Batteries", region: "Europe", contractStatus: "Active", openPoCount: 2, openPoValue: 346081.5, delayedShipments: 0, delivered90d: 8, openRisks: 1, openHighRisks: 0, latestMonth: "2026-11", latestRiskScore: 31, latestOnTimeRate: 0.960, onTimeRate90d: 1.000 },
// ];

// const SUPPLIER_OBJECTS: SupplierObject[] = GOLD_SCORECARD_ROWS.map((row) => ({
//   $apiName: "Supplier",
//   $primaryKey: row.supplier_id,
//   supplierId: row.supplier_id,
//   name: row.name,
//   category: row.category,
//   region: row.region,
//   contact: `procurement@${row.name.toLowerCase().replace(/[^a-z0-9]/g, "")}.com`,
//   contractStatus: row.contractStatus,
//   openPoCount: row.openPoCount,
//   openPoValue: row.openPoValue,
//   delayedShipments: row.delayedShipments,
//   delivered90d: row.delivered90d,
//   openRisks: row.openRisks,
//   openHighRisks: row.openHighRisks,
//   latestMonth: row.latestMonth,
//   latestRiskScore: row.latestRiskScore,
//   latestOnTimeRate: row.latestOnTimeRate,
//   onTimeRate90d: row.onTimeRate90d,
//   riskLevel: getRiskLevel(row.latestRiskScore),
//   performanceTier: getPerformanceTier(row.latestOnTimeRate),
// }));

/**
 * Simulates an OSDK ObjectSet query: client(Supplier).where(...)
 */
// export async function querySuppliers(filters?: Partial<SupplierQueryFilters>): Promise<SupplierObject[]> {
//   if (!filters) return SUPPLIER_OBJECTS;

//   const q = (filters.search ?? "").trim().toLowerCase();

//   return SUPPLIER_OBJECTS.filter((s) => {
//     const matchesSearch =
//       !q ||
//       s.name.toLowerCase().includes(q) ||
//       s.supplierId.toLowerCase().includes(q);

//     const matchesRegion =
//       !filters.region || filters.region === "all" || s.region === filters.region;

//     const matchesCategory =
//       !filters.category || filters.category === "all" || s.category === filters.category;

//     const matchesRisk =
//       !filters.riskLevel || filters.riskLevel === "all" || s.riskLevel === filters.riskLevel;

//     const matchesPerformance =
//       !filters.performance || filters.performance === "all" || s.performanceTier === filters.performance;

//     return matchesSearch && matchesRegion && matchesCategory && matchesRisk && matchesPerformance;
//   });
//}