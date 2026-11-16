"""Sanity check: does the cleaned SILVER data match the original story data?
Run from the project root after the pipeline:  python scripts/verify_silver.py
(In real life you would not have the answer key. Here it proves the cleaning rules work.)"""
import json
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
truth = json.loads((ROOT / "source" / "story_data.json").read_text(encoding="utf-8"))
S = ROOT / "data" / "silver"
problems = 0


def compare(table, truth_rows, key, cols, rename=None):
    global problems
    rename = rename or {}
    silver = pd.read_csv(S / f"{table}.csv", dtype=str, keep_default_na=False).set_index(key)
    t = {r[rename.get(key, key)] if False else r[key]: r for r in truth_rows}
    missing = set(t) - set(silver.index)
    extra = set(silver.index) - set(t)
    bad = 0
    for k, row in silver.iterrows():
        if k not in t:
            continue
        for c in cols:
            tv = t[k].get(c)
            sv = row[c]
            tv = "" if tv is None else str(tv)
            if isinstance(t[k].get(c), bool):
                tv = str(t[k][c])
            try:
                if tv != sv and abs(float(tv) - float(sv)) < 1e-6:
                    continue
            except ValueError:
                pass
            if tv != sv:
                bad += 1
                if bad <= 3:
                    print(f"   {table} {k} {c}: expected {tv!r} got {sv!r}")
    status = "OK " if not (missing or extra or bad) else "FAIL"
    problems += bool(missing or extra or bad)
    print(f"{status} {table:20s} rows={len(silver):4d} missing={len(missing)} extra={len(extra)} value_diffs={bad}")


# silver uses snake_case; truth uses camelCase, so translate the truth first
def snake(rows):
    import re
    return [{re.sub(r"([A-Z])", lambda m: "_" + m.group(1).lower(), k): v for k, v in r.items()} for r in rows]

compare("suppliers", snake(truth["suppliers"]), "id", ["name", "category_id", "region_name", "contact", "contract_status"])
compare("purchase_orders", snake(truth["purchaseOrders"]), "po_number",
        ["supplier_id", "value", "status", "order_date", "expected_delivery_date", "actual_delivery_date"])
compare("shipments", snake(truth["shipments"]), "id",
        ["po_number", "supplier_id", "origin", "destination", "carrier", "status", "planned_ship_date",
         "planned_arrival_date", "actual_ship_date", "actual_arrival_date"])
compare("risk_events", snake(truth["riskEvents"]), "id",
        ["supplier_id", "type", "severity", "description", "detected_date", "resolved"])
compare("corrective_actions", snake(truth["correctiveActions"]), "id",
        ["supplier_id", "risk_event_id", "description", "owner", "status", "due_date"])
compare("alerts", snake(truth["alerts"]), "id", ["supplier_id", "severity", "message", "created_date", "acknowledged"])

k = pd.read_csv(S / "kpi_monthly.csv", dtype=str, keep_default_na=False)
k["key"] = k["supplier_id"] + "|" + k["month"]
tk = {f"{r['supplierId']}|{r['month']}": r for r in truth["kpiHistory"]}
bad = sum(1 for _, r in k.iterrows()
          if abs(float(r["on_time_delivery_rate"]) - tk[r["key"]]["onTimeDeliveryRate"]) > 1e-3
          or int(r["risk_score"]) != tk[r["key"]]["riskScore"])
print(f"{'OK ' if not bad else 'FAIL'} kpi_monthly          rows={len(k)} value_diffs={bad}")
print("\nALL GOOD" if not problems and not bad else "\nSOMETHING DIFFERS")
