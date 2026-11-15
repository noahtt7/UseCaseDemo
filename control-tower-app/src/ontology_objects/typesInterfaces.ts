// Object types for the Electronics Supply Chain Control Tower demo.
// Each interface plays the role of an Ontology object type.
// Fields ending in "Id" (or supplierId, poNumber...) are the foreign keys behind Ontology links.

export type Severity = "Low" | "Medium" | "High";
export type ContractStatus = "Active" | "Under Review" | "Suspended" | "Expired";
export type PoStatus = "Open" | "Shipped" | "Delayed" | "Delivered";
export type ShipmentStatus = "Planned" | "In Transit" | "Delayed" | "Delivered";
export type RiskType =
  | "Delivery delay"
  | "Quality defect"
  | "Financial"
  | "Geopolitical"
  | "Capacity";
export type ActionStatus = "Open" | "In Progress" | "Closed";
export type MetricName =
  | "onTimeDeliveryRate"
  | "defectRatePpm"
  | "avgLeadTimeDays"
  | "riskScore";

// ISO date strings ("2026-11-13") keep the data JSON-friendly.
export type IsoDate = string;

export interface Supplier {
  id: string; // primary key, e.g. "SUP-001"
  name: string;
  categoryId: string; // link -> Category
  regionName: string; // link -> Region
  contact: string;
  contractStatus: ContractStatus;
}

export interface Category {
  id: string;
  name: string;
}

export interface Region {
  regionName: string; // primary key
}

export interface LineItem {
  partNumber: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface PurchaseOrder {
  poNumber: string; // primary key, e.g. "PO-10042"
  supplierId: string; // link -> Supplier
  lineItems: LineItem[];
  value: number; // sum of quantity * unitPrice
  status: PoStatus;
  orderDate: IsoDate;
  expectedDeliveryDate: IsoDate;
  actualDeliveryDate?: IsoDate; // only once fully delivered
}

export interface Shipment {
  id: string; // primary key, e.g. "SHP-00123"
  poNumber: string; // link -> PurchaseOrder
  supplierId: string; // link -> Supplier (denormalized for easy filtering)
  origin: string;
  destination: string;
  carrier: string;
  status: ShipmentStatus;
  plannedShipDate: IsoDate;
  plannedArrivalDate: IsoDate;
  actualShipDate?: IsoDate;
  actualArrivalDate?: IsoDate;
}

export interface RiskEvent {
  id: string;
  supplierId: string; // link -> Supplier
  type: RiskType;
  severity: Severity;
  description: string;
  detectedDate: IsoDate;
  resolved: boolean;
}

export interface CorrectiveAction {
  id: string;
  supplierId: string; // link -> Supplier
  riskEventId?: string; // link -> RiskEvent
  description: string;
  owner: string;
  status: ActionStatus;
  dueDate: IsoDate;
}

export interface Alert {
  id: string;
  supplierId: string; // link -> Supplier
  severity: Severity;
  message: string;
  createdDate: IsoDate;
  acknowledged: boolean;
}

// One row per supplier per month. In real Foundry this would be a gold
// dataset produced by a pipeline; here the generator writes it directly.
export interface KpiPoint {
  supplierId: string;
  month: string; // "2026-11"
  onTimeDeliveryRate: number; // 0..1
  defectRatePpm: number;
  avgLeadTimeDays: number;
  riskScore: number; // 0..100, higher = riskier
}

export interface ControlTowerData {
  asOfDate: IsoDate;
  suppliers: Supplier[];
  categories: Category[];
  regions: Region[];
  purchaseOrders: PurchaseOrder[];
  shipments: Shipment[];
  riskEvents: RiskEvent[];
  correctiveActions: CorrectiveAction[];
  alerts: Alert[];
  kpiHistory: KpiPoint[];
}
