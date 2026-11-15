export interface PurchaseOrder {
    supplier: string;
    po_number: number;
    line_items: string;
    value: number;
    status: string;
    expected_delivery_date: string;
    
}