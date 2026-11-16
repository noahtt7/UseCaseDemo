"""GOLD CSVs -> one JSON file the React Executive Dashboard reads.

Run from the project root after the pipeline:
    python scripts/export_dashboard_json.py
    python scripts/export_dashboard_json.py --out ../control-tower-app/src/data/executiveSummary.json

Reads:  data/gold/supplier_scorecard.csv, spend_by_category.csv, otd_monthly.csv, open_alerts.csv
Writes: data/gold/executive_summary.json  (or the path you pass with --out)

All the arithmetic for the KPI cards happens here, so the React code only has to display numbers.
"""
import argparse
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
GOLD = ROOT / "data" / "gold"
AS_OF = "2026-11-13"
OTD_TARGET = 0.85  # same threshold the "On-time delivery fell below 85%" alert uses


def nn(value):
    """NaN -> None so it becomes null in JSON."""
    return None if pd.isna(value) else value


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(GOLD / "executive_summary.json"))
    args = ap.parse_args()

    scorecard = pd.read_csv(GOLD / "supplier_scorecard.csv")
    spend = pd.read_csv(GOLD / "spend_by_category.csv")
    trend = pd.read_csv(GOLD / "otd_monthly.csv")
    alerts = pd.read_csv(GOLD / "open_alerts.csv")

    latest, previous = trend.iloc[-1], (trend.iloc[-2] if len(trend) > 1 else None)

    summary = {
        "asOfDate": AS_OF,
        "kpis": {
            "openPurchaseOrders": {
                "count": int(scorecard["open_po_count"].sum()),
                "value": round(float(scorecard["open_po_value"].sum()), 2),
            },
            "onTimeDelivery": {
                "month": latest["month"],
                "rate": float(latest["on_time_delivery_rate"]),
                "previousMonth": None if previous is None else previous["month"],
                "previousRate": None if previous is None else float(previous["on_time_delivery_rate"]),
                "target": OTD_TARGET,
            },
            "activeSuppliers": {
                "active": int((scorecard["contract_status"] == "Active").sum()),
                "total": int(len(scorecard)),
            },
            "alerts": {"open": int(len(alerts)), "high": int((alerts["severity"] == "High").sum())},
        },
        "spendByCategory": [
            {"categoryId": r.category_id, "categoryName": r.category_name, "totalSpend": float(r.total_spend),
             "poCount": int(r.po_count), "share": float(r.share)}
            for r in spend.itertuples()
        ],
        "onTimeTrend": [
            {"month": r.month, "onTimeDeliveryRate": float(r.on_time_delivery_rate),
             "lowestRate": float(r.lowest_on_time_rate), "lowestSupplierName": r.lowest_supplier_name}
            for r in trend.itertuples()
        ],
        "alerts": [
            {"id": r.alert_id, "supplierId": r.supplier_id, "supplierName": r.supplier_name,
             "severity": r.severity, "message": r.message, "createdDate": r.created_date}
            for r in alerts.itertuples()
        ],
        "topRiskSuppliers": [
            {"supplierId": r.supplier_id, "supplierName": r.supplier_name, "riskScore": int(r.latest_risk_score),
             "regionName": r.region_name, "categoryName": r.category_name,
             "onTimeDeliveryRate": nn(r.latest_on_time_rate), "openHighRisks": int(r.open_high_risks)}
            for r in scorecard.dropna(subset=["latest_risk_score"]).sort_values("latest_risk_score", ascending=False).head(5).itertuples()
        ],
    }

    out = Path(args.out)
    if not out.parent.exists():
        raise SystemExit(f"Folder {out.parent} does not exist. Check the --out path.")
    out.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    k = summary["kpis"]
    print(f"Wrote {out}")
    print(f"  open POs {k['openPurchaseOrders']['count']} (${k['openPurchaseOrders']['value']:,.0f}), "
          f"OTD {k['onTimeDelivery']['rate']:.1%}, active suppliers {k['activeSuppliers']['active']}/"
          f"{k['activeSuppliers']['total']}, open alerts {k['alerts']['open']} ({k['alerts']['high']} high)")


if __name__ == "__main__":
    main()
