interface RiskEvent {
    id: string;
    supplierId: string;
    severity: "Low" | "Medium" | "High"
}