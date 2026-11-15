interface CorrectiveAction {
    id: string;
    supplierId: string; // link -> Supplier
    riskEventId?: string; // link -> RiskEvent
    description: string;
    owner: string;
    status: ActionStatus;
    dueDate: IsoDate;
}