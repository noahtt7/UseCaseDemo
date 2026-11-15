"""Turn the clean story data into messy 'source system' CSV extracts (BRONZE).

Run from the project root:   python scripts/make_bronze.py
Writes:                      data/bronze/*.csv

The bronze files deliberately contain the kinds of problems real extracts have,
so the PySpark job has something real to fix:
  * inconsistent casing/whitespace in IDs, names, statuses
  * 3 date formats, money/quantity as text ("$46,560.00", "5,000 pcs")
  * source-system synonyms ("Completed" = Delivered, "Late" = Delayed, "APAC" = Asia-Pacific)
  * exact duplicate rows AND stale versions of rows (older ingested_at, outdated values)
  * orphan rows (unknown supplier / PO) and unparseable dates
  * a few blank KPI cells
The story is unchanged: SUP-001 (Meridian Components) is the supplier in trouble.
"""
import csv
import json
import random
from datetime import date, datetime, timedelta
from pathlib import Path

random.seed(7)
ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source" / "story_data.json"
OUT = ROOT / "data" / "bronze"
OUT.mkdir(parents=True, exist_ok=True)

d = json.loads(SRC.read_text(encoding="utf-8"))

INGEST = datetime(2026, 11, 12, 6, 0, 0)  # the "current" extract
STALE = INGEST - timedelta(days=3)  # an older extract of the same rows


def ts(base: datetime) -> str:
    return (base + timedelta(seconds=random.randint(0, 3000))).strftime("%Y-%m-%d %H:%M:%S")


# ---------- noise helpers ----------
def pad(s: str) -> str:
    r = random.random()
    if r < 0.07:
        return " " + s
    if r < 0.14:
        return s + "  "
    return s


def pick_variant(canonical: str, variants: dict[str, list[str]]) -> str:
    return pad(random.choice(variants[canonical]))


def fmt_date(iso: str | None) -> str:
    if not iso:
        return ""
    y, m, dd = (int(x) for x in iso.split("-"))
    dt = date(y, m, dd)
    r = random.random()
    if r < 0.6:
        return iso  # 2026-11-13
    if r < 0.85:
        return dt.strftime("%m/%d/%Y")  # 11/13/2026 (US order)
    return dt.strftime("%d-%b-%Y")  # 13-Nov-2026


def sup_id(sid: str) -> str:
    r = random.random()
    if r < 0.82:
        return sid
    if r < 0.9:
        return sid.lower()
    if r < 0.95:
        return " " + sid
    return sid + " "


def po_id(po: str) -> str:
    n = po.split("-")[1]
    r = random.random()
    if r < 0.7:
        return po
    if r < 0.8:
        return po.lower()
    if r < 0.95:
        return n
    return " " + po


def money(x: float) -> str:
    r = random.random()
    if r < 0.4:
        return f"{x:.2f}".rstrip("0").rstrip(".")
    if r < 0.7:
        return f"{x:,.2f}"
    return f"${x:,.2f}"


def qty(n: int) -> str:
    r = random.random()
    if r < 0.5:
        return str(n)
    if r < 0.8:
        return f"{n:,}"
    return f"{n:,} pcs"


# ---------- vocabularies (canonical -> source-system spellings) ----------
CONTRACT = {
    "Active": ["Active", "active", "ACTIVE"],
    "Under Review": ["Under Review", "under_review", "UNDER REVIEW", "under review"],
    "Suspended": ["Suspended", "suspended", "SUSPENDED"],
    "Expired": ["Expired", "expired", "EXPIRED"],
}
PO_STATUS = {
    "Open": ["Open", "open", "OPEN", "New"],
    "Shipped": ["Shipped", "shipped", "SHIPPED", "In Transit"],
    "Delayed": ["Delayed", "delayed", "DELAYED"],
    "Delivered": ["Delivered", "delivered", "DELIVERED", "Completed", "Complete"],
}
SHIP_STATUS = {
    "Planned": ["Planned", "planned", "Scheduled"],
    "In Transit": ["In Transit", "in_transit", "IN-TRANSIT", "in transit"],
    "Delayed": ["Delayed", "delayed", "DELAYED", "Late"],
    "Delivered": ["Delivered", "delivered", "DELIVERED", "Received"],
}
SEVERITY = {
    "Low": ["Low", "low", "LOW", "L"],
    "Medium": ["Medium", "medium", "MED", "M"],
    "High": ["High", "HIGH", "high", "H"],
}
RISK_TYPE = {
    "Delivery delay": ["Delivery delay", "delivery_delay", "DELIVERY DELAY", "Delay"],
    "Quality defect": ["Quality defect", "quality_defect", "Quality", "QUALITY DEFECT"],
    "Financial": ["Financial", "financial", "FINANCIAL"],
    "Geopolitical": ["Geopolitical", "geopolitical", "GEOPOLITICAL"],
    "Capacity": ["Capacity", "capacity", "CAPACITY"],
}
ACTION_STATUS = {
    "Open": ["Open", "open", "OPEN"],
    "In Progress": ["In Progress", "in_progress", "IN PROGRESS"],
    "Closed": ["Closed", "closed", "Done"],
}
BOOL = {True: ["TRUE", "true", "Y", "yes", "1"], False: ["FALSE", "false", "N", "no", "0"]}
CATEGORY_NAME = {
    "CAT-SEMI": ["Semiconductors", "semiconductors", "SEMICONDUCTORS", "Semiconductor"],
    "CAT-PASS": ["Passive Components", "passive components", "Passives", "PASSIVE COMPONENTS"],
    "CAT-PCB": ["PCBs", "pcbs", "PCB", "Circuit Boards"],
    "CAT-CONN": ["Connectors", "connectors", "CONNECTORS"],
    "CAT-DISP": ["Displays", "displays", "DISPLAYS"],
    "CAT-BATT": ["Batteries", "batteries", "BATTERIES", "Battery"],
}
REGION_NAME = {
    "Asia-Pacific": ["Asia-Pacific", "APAC", "Asia Pacific", "asia-pacific"],
    "North America": ["North America", "NA", "N. America", "north america"],
    "Europe": ["Europe", "EU", "europe", "EUROPE"],
}
CITY_CASE = [lambda s: s, lambda s: s.upper(), lambda s: s.lower(), lambda s: s + " "]


def write(name: str, header: list[str], rows: list[list]) -> None:
    random.shuffle(rows)
    with open(OUT / name, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    print(f"  {name:28s} {len(rows):4d} rows")


print("Writing bronze files to", OUT)

# ---------- reference tables ----------
write("categories_raw.csv", ["category_id", "category_name"],
      [[c["id"], c["name"]] for c in d["categories"]])
write("regions_raw.csv", ["region_name"], [[r["regionName"]] for r in d["regions"]])

# ---------- suppliers ----------
rows = []
for s in d["suppliers"]:
    rows.append([
        sup_id(s["id"]),
        pad(s["name"]) if random.random() > 0.1 else s["name"].upper(),
        random.choice(CATEGORY_NAME[s["categoryId"]]),
        random.choice(REGION_NAME[s["regionName"]]),
        s["contact"] if random.random() > 0.15 else s["contact"].upper(),
        pick_variant(s["contractStatus"], CONTRACT),
        ts(INGEST),
    ])
# stale older versions (outdated contract status / contact) -> latest ingest must win
for s in [d["suppliers"][0], d["suppliers"][1], d["suppliers"][5], d["suppliers"][9]]:
    rows.append([
        s["id"], s["name"], random.choice(CATEGORY_NAME[s["categoryId"]]),
        random.choice(REGION_NAME[s["regionName"]]),
        "old.contact@" + s["contact"].split("@")[1],
        "Active", ts(STALE),
    ])
rows.append(["", "Unknown Trading Co", "Connectors", "Europe", "n/a", "Active", ts(INGEST)])  # no key
write("suppliers_raw.csv",
      ["supplier_id", "supplier_name", "category", "region", "contact_email", "contract_status", "ingested_at"],
      rows)

# ---------- purchase orders + line items ----------
po_rows, li_rows = [], []
for p in d["purchaseOrders"]:
    po_rows.append([
        po_id(p["poNumber"]), sup_id(p["supplierId"]), money(p["value"]),
        pick_variant(p["status"], PO_STATUS), fmt_date(p["orderDate"]),
        fmt_date(p["expectedDeliveryDate"]), fmt_date(p.get("actualDeliveryDate")), ts(INGEST),
    ])
    for n, li in enumerate(p["lineItems"], start=1):
        li_rows.append([po_id(p["poNumber"]), n, li["partNumber"], pad(li["description"]),
                        qty(li["quantity"]), "$" + str(li["unitPrice"]) if random.random() < 0.3 else li["unitPrice"]])

delivered = [p for p in d["purchaseOrders"] if p["status"] == "Delivered"]
for p in random.sample(delivered, 12):  # stale: was still "Shipped", no delivery date yet
    po_rows.append([p["poNumber"], p["supplierId"], money(p["value"]), "Shipped",
                    p["orderDate"], p["expectedDeliveryDate"], "", ts(STALE)])
for r in random.sample(po_rows[: len(d["purchaseOrders"])], 8):  # exact duplicates
    po_rows.append(list(r))
for k in range(3):  # orphan: supplier not in supplier list
    po_rows.append([f"PO-9{k}001", "SUP-099", money(12500), "Open", "2026-11-01", "2026-12-15", "", ts(INGEST)])
for k in range(2):  # orphan: no supplier at all
    po_rows.append([f"PO-9{k}101", "", money(8300), "Open", "2026-11-03", "2026-12-20", "", ts(INGEST)])
write("purchase_orders_raw.csv",
      ["po_number", "supplier_id", "total_value", "po_status", "order_date",
       "expected_delivery_date", "actual_delivery_date", "ingested_at"], po_rows)
write("po_line_items_raw.csv",
      ["po_number", "line_no", "part_number", "item_description", "qty", "unit_price"], li_rows)

# ---------- shipments ----------
sh_rows = []
for s in d["shipments"]:
    sh_rows.append([
        s["id"], po_id(s["poNumber"]), sup_id(s["supplierId"]),
        random.choice(CITY_CASE)(s["origin"]), random.choice(CITY_CASE)(s["destination"]), s["carrier"],
        pick_variant(s["status"], SHIP_STATUS),
        fmt_date(s["plannedShipDate"]), fmt_date(s["plannedArrivalDate"]),
        fmt_date(s.get("actualShipDate")), fmt_date(s.get("actualArrivalDate")), ts(INGEST),
    ])
delivered_sh = [s for s in d["shipments"] if s["status"] == "Delivered"]
for s in random.sample(delivered_sh, 15):  # stale: still in transit
    sh_rows.append([s["id"], s["poNumber"], s["supplierId"], s["origin"], s["destination"], s["carrier"],
                    "In Transit", s["plannedShipDate"], s["plannedArrivalDate"],
                    s.get("actualShipDate", ""), "", ts(STALE)])
for r in random.sample(sh_rows[: len(d["shipments"])], 8):  # exact duplicates
    sh_rows.append(list(r))
for k in range(4):  # orphan shipments: PO does not exist
    sh_rows.append([f"SHP-9{k}001", "PO-99999", "SUP-003", "Austin", "Dallas DC", "AirBridge", "Planned",
                    "2026-11-20", "2026-12-05", "", "", ts(INGEST)])
for k in range(2):  # unparseable planned arrival date
    base = d["shipments"][k]
    sh_rows.append([f"SHP-9{k}101", base["poNumber"], base["supplierId"], base["origin"], base["destination"],
                    base["carrier"], "Planned", "2026-11-25", "TBD", "", "", ts(INGEST)])
write("shipments_raw.csv",
      ["shipment_id", "po_number", "supplier_id", "origin", "destination", "carrier", "ship_status",
       "planned_ship_date", "planned_arrival_date", "actual_ship_date", "actual_arrival_date", "ingested_at"],
      sh_rows)

# ---------- risk events ----------
rk_rows = []
for r in d["riskEvents"]:
    rk_rows.append([r["id"], sup_id(r["supplierId"]), pick_variant(r["type"], RISK_TYPE),
                    pick_variant(r["severity"], SEVERITY), pad(r["description"]),
                    fmt_date(r["detectedDate"]), random.choice(BOOL[r["resolved"]]), ts(INGEST)])
for r in [x for x in d["riskEvents"] if x["resolved"]]:  # stale: was unresolved
    rk_rows.append([r["id"], r["supplierId"], r["type"], r["severity"], r["description"],
                    r["detectedDate"], "FALSE", ts(STALE)])
write("risk_events_raw.csv",
      ["risk_id", "supplier_id", "risk_type", "severity", "description", "detected_date",
       "is_resolved", "ingested_at"], rk_rows)

# ---------- corrective actions ----------
ca_rows = [[c["id"], sup_id(c["supplierId"]), c.get("riskEventId", ""), pad(c["description"]), c["owner"],
            pick_variant(c["status"], ACTION_STATUS), fmt_date(c["dueDate"]), ts(INGEST)]
           for c in d["correctiveActions"]]
write("corrective_actions_raw.csv",
      ["action_id", "supplier_id", "risk_id", "description", "owner", "status", "due_date", "ingested_at"],
      ca_rows)

# ---------- alerts ----------
al_rows = [[a["id"], sup_id(a["supplierId"]), pick_variant(a["severity"], SEVERITY), pad(a["message"]),
            fmt_date(a["createdDate"]), random.choice(BOOL[a["acknowledged"]]), ts(INGEST)]
           for a in d["alerts"]]
write("alerts_raw.csv",
      ["alert_id", "supplier_id", "severity", "message", "created_date", "acknowledged", "ingested_at"],
      al_rows)

# ---------- monthly KPIs ----------
MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def fmt_month(m: str) -> str:
    y, mm = m.split("-")
    r = random.random()
    if r < 0.6:
        return m  # 2026-11
    if r < 0.85:
        return f"{MONTH_ABBR[int(mm) - 1]} {y}"  # Nov 2026
    return f"{int(mm)}/{y}"  # 11/2026


kpi_rows = []
blank_budget = 6  # a few missing defect/lead-time cells, never for SUP-001
for k in d["kpiHistory"]:
    otd = f"{k['onTimeDeliveryRate'] * 100:.1f}"
    otd = otd + "%" if random.random() < 0.4 else otd
    defect = f"{k['defectRatePpm']:,}" if random.random() < 0.3 else str(k["defectRatePpm"])
    lead = f"{k['avgLeadTimeDays']} days" if random.random() < 0.3 else str(k["avgLeadTimeDays"])
    risk = f"{k['riskScore']}/100" if random.random() < 0.2 else str(k["riskScore"])
    if blank_budget and k["supplierId"] != "SUP-001" and random.random() < 0.03:
        defect = ""
        blank_budget -= 1
    kpi_rows.append([sup_id(k["supplierId"]), fmt_month(k["month"]), otd, defect, lead, risk, ts(INGEST)])
write("kpi_monthly_raw.csv",
      ["supplier_id", "month", "on_time_delivery_pct", "defect_ppm", "avg_lead_time", "risk_score",
       "ingested_at"], kpi_rows)
print("Done.")
