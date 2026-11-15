interface Alert {
    id: string;
    supplierId: string; // link -> Supplier
    severity: Severity;
    message: string;
    createdDate: IsoDate;
    acknowledged: boolean;
}