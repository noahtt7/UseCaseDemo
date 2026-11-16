"""BRONZE -> SILVER (+ one GOLD table) with PySpark.

Run from the project root:   python pipeline/bronze_to_silver.py

  data/bronze/*.csv        raw extracts (messy, everything is text)
  data/silver/*.csv        cleaned, typed, deduplicated, keys validated
  data/quarantine/*.csv    rows rejected, with a reason and the original raw row
  data/gold/*.csv          business-ready aggregate (supplier scorecard)

Every table follows the same recipe:
  1. read as text            2. clean + rename columns         3. reject rows missing required values
  4. keep the latest version of each key (ingested_at)         5. reject rows whose foreign key does not exist
  6. write silver
"""
import os
import sys
from pathlib import Path

os.environ.setdefault("PYSPARK_PYTHON", sys.executable)  # avoids "Python worker failed to connect" on Windows
os.environ.setdefault("PYSPARK_DRIVER_PYTHON", sys.executable)

from pyspark.sql import Column, DataFrame, SparkSession, Window  # noqa: E402
from pyspark.sql import functions as F  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
BRONZE, SILVER, QUARANTINE, GOLD = (ROOT / "data" / p for p in ("bronze", "silver", "quarantine", "gold"))
for p in (SILVER, QUARANTINE, GOLD):
    p.mkdir(parents=True, exist_ok=True)

AS_OF = "2026-11-13"  # the dataset's "today"

spark = (
    SparkSession.builder.master("local[*]")
    .appName("control_tower_bronze_to_silver")
    .config("spark.sql.ansi.enabled", "false")  # bad casts/dates become NULL instead of crashing the job
    .config("spark.sql.legacy.timeParserPolicy", "CORRECTED")  # unparseable dates -> NULL
    .config("spark.sql.session.timeZone", "UTC")
    .config("spark.ui.showConsoleProgress", "false")
    .getOrCreate()
)
spark.sparkContext.setLogLevel("ERROR")


# ======================================================================
# Reusable cleaning helpers (each takes a Column and returns a Column)
# ======================================================================
def squish(c: Column) -> Column:
    """trim + collapse repeated whitespace"""
    return F.trim(F.regexp_replace(c, r"\s+", " "))


def norm_key(c: Column) -> Column:
    """lowercase letters/digits only, so 'In-Transit', 'in_transit', 'IN TRANSIT' all match"""
    return F.regexp_replace(F.lower(c), r"[^a-z0-9]", "")


def lookup(c: Column, mapping: dict) -> Column:
    """Map messy source values to canonical ones. Unknown values become NULL (-> rejected)."""
    pairs = [x for k, v in mapping.items() for x in (F.lit(k), F.lit(v))]
    return F.create_map(*pairs)[norm_key(c)]


def supplier_id(c: Column) -> Column:
    s = F.upper(F.trim(c))
    return F.when(s.rlike(r"^SUP-\d{3}$"), s)  # no otherwise() -> NULL if it doesn't look like an ID


def po_number(c: Column) -> Column:
    digits = F.regexp_extract(c, r"(\d+)", 1)
    return F.when(digits != "", F.concat(F.lit("PO-"), digits))


def to_date(c: Column) -> Column:
    s = F.trim(c)
    return F.coalesce(
        F.to_date(s, "yyyy-MM-dd"),  # 2026-11-13
        F.to_date(s, "MM/dd/yyyy"),  # 11/13/2026 (US order)
        F.to_date(s, "dd-MMM-yyyy"),  # 13-Nov-2026
    )


def to_month(c: Column) -> Column:
    s = F.trim(c)
    d = F.coalesce(
        F.to_date(F.concat(s, F.lit("-01")), "yyyy-MM-dd"),  # 2026-11
        F.to_date(F.concat(F.lit("01 "), s), "dd MMM yyyy"),  # Nov 2026
        F.to_date(F.concat(F.lit("01/"), s), "dd/M/yyyy"),  # 11/2026
    )
    return F.date_format(d, "yyyy-MM")


def to_number(c: Column) -> Column:
    """'$46,560.00' / '5,000 pcs' / '59.8 days' -> number"""
    return F.regexp_replace(c, r"[^0-9.]", "").cast("double")


def blank_to_null(c: Column) -> Column:
    return F.when(F.trim(c) != "", F.trim(c))


# ---- canonical vocabularies: normalized source spelling -> canonical value ----
CONTRACT = {"active": "Active", "underreview": "Under Review", "suspended": "Suspended", "expired": "Expired"}
PO_STATUS = {"open": "Open", "new": "Open", "shipped": "Shipped", "intransit": "Shipped",
             "delayed": "Delayed", "delivered": "Delivered", "completed": "Delivered", "complete": "Delivered"}
SHIP_STATUS = {"planned": "Planned", "scheduled": "Planned", "intransit": "In Transit", "delayed": "Delayed",
               "late": "Delayed", "delivered": "Delivered", "received": "Delivered"}
SEVERITY = {"low": "Low", "l": "Low", "medium": "Medium", "med": "Medium", "m": "Medium",
            "high": "High", "h": "High"}
RISK_TYPE = {"deliverydelay": "Delivery delay", "delay": "Delivery delay", "qualitydefect": "Quality defect",
             "quality": "Quality defect", "financial": "Financial", "geopolitical": "Geopolitical",
             "capacity": "Capacity"}
ACTION_STATUS = {"open": "Open", "inprogress": "In Progress", "closed": "Closed", "done": "Closed"}
BOOL = {"true": "true", "yes": "true", "y": "true", "1": "true",
        "false": "false", "no": "false", "n": "false", "0": "false"}
CATEGORY = {"semiconductors": "CAT-SEMI", "semiconductor": "CAT-SEMI", "passivecomponents": "CAT-PASS",
            "passives": "CAT-PASS", "pcbs": "CAT-PCB", "pcb": "CAT-PCB", "circuitboards": "CAT-PCB",
            "connectors": "CAT-CONN", "displays": "CAT-DISP", "batteries": "CAT-BATT", "battery": "CAT-BATT"}
REGION = {"asiapacific": "Asia-Pacific", "apac": "Asia-Pacific", "northamerica": "North America",
          "na": "North America", "namerica": "North America", "europe": "Europe", "eu": "Europe"}
DESTINATION = {"seattleassembly": "Seattle Assembly", "phoenixplant": "Phoenix Plant", "dallasdc": "Dallas DC"}


# ======================================================================
# Pipeline plumbing
# ======================================================================
REPORT: list[dict] = []
REJECTS: dict[str, list[DataFrame]] = {}


def read_bronze(name: str) -> DataFrame:
    df = spark.read.option("header", True).option("inferSchema", False).csv((BRONZE / f"{name}_raw.csv").as_uri())
    # keep the original row as JSON so a rejected row can still be inspected
    return df.withColumn("_raw", F.to_json(F.struct(*df.columns)))


def ingested(c: str = "ingested_at") -> Column:
    return F.to_timestamp(F.col(c)).alias("ingested_at")


def latest_per_key(df: DataFrame, keys: list[str]) -> DataFrame:
    """Window function: keep only the most recently ingested row for each key."""
    w = Window.partitionBy(*keys).orderBy(F.col("ingested_at").desc())
    return df.withColumn("_rn", F.row_number().over(w)).filter("_rn = 1").drop("_rn")


def build(table: str, raw: DataFrame, cleaned: DataFrame, keys: list[str], required: dict[str, Column],
          out_cols: list[str], foreign_keys: tuple = ()) -> DataFrame:
    """required: {rule_name: condition that must be TRUE}.  foreign_keys: (column, silver_df, ref_column)."""
    n_raw = raw.count()

    # step 3: reject rows that fail a required-value rule (first failing rule is the reason)
    reason = F.coalesce(*[F.when(~F.coalesce(cond, F.lit(False)), F.lit(f"invalid_{name}"))
                          for name, cond in required.items()])
    flagged = cleaned.withColumn("_reject", reason)
    REJECTS.setdefault(table, []).append(flagged.filter("_reject IS NOT NULL"))
    good = flagged.filter("_reject IS NULL").drop("_reject")

    # step 4: duplicates and stale versions -> keep the latest per key
    deduped = latest_per_key(good, keys)

    # step 5: foreign keys must exist in the (already built) silver parent table
    for col, parent, parent_col in foreign_keys:
        parent_keys = parent.select(F.col(parent_col).alias(col)).distinct()
        orphans = deduped.join(parent_keys, on=col, how="left_anti").withColumn("_reject", F.lit(f"unknown_{col}"))
        REJECTS[table].append(orphans)
        deduped = deduped.join(parent_keys, on=col, how="left_semi")

    silver = deduped.select(*out_cols).cache()
    n_silver = silver.count()
    n_bad = sum(r.count() for r in REJECTS[table])
    REPORT.append({"table": table, "bronze_rows": n_raw, "rejected": n_bad,
                   "duplicates_removed": n_raw - n_bad - n_silver, "silver_rows": n_silver})
    silver.toPandas().to_csv(SILVER / f"{table}.csv", index=False)  # small data: pandas avoids Windows Hadoop issues
    return silver


# ======================================================================
# Reference tables
# ======================================================================
raw = read_bronze("categories")
categories = build("categories", raw,
                   raw.select(F.upper(F.trim("category_id")).alias("id"), squish(F.col("category_name")).alias("name"),
                              F.current_timestamp().alias("ingested_at"), "_raw"),
                   ["id"], {"id": F.col("id").isNotNull(), "name": F.col("name") != ""}, ["id", "name"])

raw = read_bronze("regions")
regions = build("regions", raw,
                raw.select(squish(F.col("region_name")).alias("region_name"),
                           F.current_timestamp().alias("ingested_at"), "_raw"),
                ["region_name"], {"region_name": F.col("region_name") != ""}, ["region_name"])

# ======================================================================
# Suppliers
# ======================================================================
raw = read_bronze("suppliers")
name_clean = squish(F.col("supplier_name"))
# ALL-CAPS names become Title Case, which wrongly turns acronyms into "Pcb"; put known acronyms back
title_cased = F.initcap(name_clean)
for acronym in ["PCB", "LCD", "OLED", "DC"]:
    title_cased = F.regexp_replace(title_cased, rf"\b{acronym.capitalize()}\b", acronym)
cleaned = raw.select(
    supplier_id(F.col("supplier_id")).alias("id"),
    F.when(name_clean == F.upper(name_clean), title_cased).otherwise(name_clean).alias("name"),
    lookup(F.col("category"), CATEGORY).alias("category_id"),
    lookup(F.col("region"), REGION).alias("region_name"),
    F.when(F.lower(F.trim("contact_email")).isin("n/a", ""), None).otherwise(F.lower(F.trim("contact_email"))).alias("contact"),
    lookup(F.col("contract_status"), CONTRACT).alias("contract_status"),
    ingested(), "_raw",
)
suppliers = build("suppliers", raw, cleaned, ["id"],
                  {"id": F.col("id").isNotNull(), "category_id": F.col("category_id").isNotNull(),
                   "region_name": F.col("region_name").isNotNull(), "contract_status": F.col("contract_status").isNotNull()},
                  ["id", "name", "category_id", "region_name", "contact", "contract_status"])

# ======================================================================
# Purchase orders and line items
# ======================================================================
raw = read_bronze("purchase_orders")
cleaned = raw.select(
    po_number(F.col("po_number")).alias("po_number"),
    supplier_id(F.col("supplier_id")).alias("supplier_id"),
    F.round(to_number(F.col("total_value")), 2).alias("value"),
    lookup(F.col("po_status"), PO_STATUS).alias("status"),
    to_date(F.col("order_date")).alias("order_date"),
    to_date(F.col("expected_delivery_date")).alias("expected_delivery_date"),
    to_date(F.col("actual_delivery_date")).alias("actual_delivery_date"),
    ingested(), "_raw",
)
purchase_orders = build(
    "purchase_orders", raw, cleaned, ["po_number"],
    {"po_number": F.col("po_number").isNotNull(), "supplier_id": F.col("supplier_id").isNotNull(),
     "value": F.col("value") > 0, "status": F.col("status").isNotNull(),
     "order_date": F.col("order_date").isNotNull(), "expected_delivery_date": F.col("expected_delivery_date").isNotNull()},
    ["po_number", "supplier_id", "value", "status", "order_date", "expected_delivery_date", "actual_delivery_date"],
    foreign_keys=(("supplier_id", suppliers, "id"),),
)

raw = read_bronze("po_line_items")
cleaned = raw.select(
    po_number(F.col("po_number")).alias("po_number"),
    F.col("line_no").cast("int").alias("line_no"),
    F.upper(F.trim("part_number")).alias("part_number"),
    squish(F.col("item_description")).alias("description"),
    F.regexp_replace("qty", r"[^0-9]", "").cast("int").alias("quantity"),
    to_number(F.col("unit_price")).alias("unit_price"),
    F.current_timestamp().alias("ingested_at"), "_raw",
)
po_line_items = build(
    "po_line_items", raw, cleaned, ["po_number", "line_no"],
    {"po_number": F.col("po_number").isNotNull(), "line_no": F.col("line_no").isNotNull(),
     "quantity": F.col("quantity") > 0, "unit_price": F.col("unit_price") > 0},
    ["po_number", "line_no", "part_number", "description", "quantity", "unit_price"],
    foreign_keys=(("po_number", purchase_orders, "po_number"),),
)

# ======================================================================
# Shipments
# ======================================================================
raw = read_bronze("shipments")
cleaned = raw.select(
    F.upper(F.trim("shipment_id")).alias("id"),
    po_number(F.col("po_number")).alias("po_number"),
    supplier_id(F.col("supplier_id")).alias("supplier_id"),
    F.initcap(squish(F.col("origin"))).alias("origin"),
    F.coalesce(lookup(F.col("destination"), DESTINATION), F.initcap(squish(F.col("destination")))).alias("destination"),
    squish(F.col("carrier")).alias("carrier"),
    lookup(F.col("ship_status"), SHIP_STATUS).alias("status"),
    to_date(F.col("planned_ship_date")).alias("planned_ship_date"),
    to_date(F.col("planned_arrival_date")).alias("planned_arrival_date"),
    to_date(F.col("actual_ship_date")).alias("actual_ship_date"),
    to_date(F.col("actual_arrival_date")).alias("actual_arrival_date"),
    ingested(), "_raw",
)
shipments = build(
    "shipments", raw, cleaned, ["id"],
    {"id": F.col("id").isNotNull(), "po_number": F.col("po_number").isNotNull(),
     "supplier_id": F.col("supplier_id").isNotNull(), "status": F.col("status").isNotNull(),
     "planned_ship_date": F.col("planned_ship_date").isNotNull(),
     "planned_arrival_date": F.col("planned_arrival_date").isNotNull()},
    ["id", "po_number", "supplier_id", "origin", "destination", "carrier", "status",
     "planned_ship_date", "planned_arrival_date", "actual_ship_date", "actual_arrival_date"],
    foreign_keys=(("po_number", purchase_orders, "po_number"), ("supplier_id", suppliers, "id")),
)

# ======================================================================
# Risk events, corrective actions, alerts
# ======================================================================
raw = read_bronze("risk_events")
cleaned = raw.select(
    F.upper(F.trim("risk_id")).alias("id"),
    supplier_id(F.col("supplier_id")).alias("supplier_id"),
    lookup(F.col("risk_type"), RISK_TYPE).alias("type"),
    lookup(F.col("severity"), SEVERITY).alias("severity"),
    squish(F.col("description")).alias("description"),
    to_date(F.col("detected_date")).alias("detected_date"),
    lookup(F.col("is_resolved"), BOOL).cast("boolean").alias("resolved"),
    ingested(), "_raw",
)
risk_events = build(
    "risk_events", raw, cleaned, ["id"],
    {"id": F.col("id").isNotNull(), "supplier_id": F.col("supplier_id").isNotNull(),
     "type": F.col("type").isNotNull(), "severity": F.col("severity").isNotNull(),
     "detected_date": F.col("detected_date").isNotNull(), "resolved": F.col("resolved").isNotNull()},
    ["id", "supplier_id", "type", "severity", "description", "detected_date", "resolved"],
    foreign_keys=(("supplier_id", suppliers, "id"),),
)

raw = read_bronze("corrective_actions")
cleaned = raw.select(
    F.upper(F.trim("action_id")).alias("id"),
    supplier_id(F.col("supplier_id")).alias("supplier_id"),
    F.upper(blank_to_null(F.col("risk_id"))).alias("risk_event_id"),
    squish(F.col("description")).alias("description"),
    squish(F.col("owner")).alias("owner"),
    lookup(F.col("status"), ACTION_STATUS).alias("status"),
    to_date(F.col("due_date")).alias("due_date"),
    ingested(), "_raw",
)
corrective_actions = build(
    "corrective_actions", raw, cleaned, ["id"],
    {"id": F.col("id").isNotNull(), "supplier_id": F.col("supplier_id").isNotNull(),
     "status": F.col("status").isNotNull(), "due_date": F.col("due_date").isNotNull()},
    ["id", "supplier_id", "risk_event_id", "description", "owner", "status", "due_date"],
    foreign_keys=(("supplier_id", suppliers, "id"),),
)

raw = read_bronze("alerts")
cleaned = raw.select(
    F.upper(F.trim("alert_id")).alias("id"),
    supplier_id(F.col("supplier_id")).alias("supplier_id"),
    lookup(F.col("severity"), SEVERITY).alias("severity"),
    squish(F.col("message")).alias("message"),
    to_date(F.col("created_date")).alias("created_date"),
    lookup(F.col("acknowledged"), BOOL).cast("boolean").alias("acknowledged"),
    ingested(), "_raw",
)
alerts = build(
    "alerts", raw, cleaned, ["id"],
    {"id": F.col("id").isNotNull(), "supplier_id": F.col("supplier_id").isNotNull(),
     "severity": F.col("severity").isNotNull(), "created_date": F.col("created_date").isNotNull()},
    ["id", "supplier_id", "severity", "message", "created_date", "acknowledged"],
    foreign_keys=(("supplier_id", suppliers, "id"),),
)

# ======================================================================
# Monthly KPIs
# ======================================================================
raw = read_bronze("kpi_monthly")
cleaned = raw.select(
    supplier_id(F.col("supplier_id")).alias("supplier_id"),
    to_month(F.col("month")).alias("month"),
    F.round(to_number(F.col("on_time_delivery_pct")) / 100, 3).alias("on_time_delivery_rate"),
    to_number(F.col("defect_ppm")).cast("int").alias("defect_rate_ppm"),  # blank stays NULL (flagged in the report)
    F.round(to_number(F.col("avg_lead_time")), 1).alias("avg_lead_time_days"),
    F.regexp_extract(F.col("risk_score"), r"^\s*(\d+)", 1).cast("int").alias("risk_score"),
    ingested(), "_raw",
)
kpi_monthly = build(
    "kpi_monthly", raw, cleaned, ["supplier_id", "month"],
    {"supplier_id": F.col("supplier_id").isNotNull(), "month": F.col("month").isNotNull(),
     "on_time_delivery_rate": F.col("on_time_delivery_rate").between(0, 1),
     "risk_score": F.col("risk_score").between(0, 100)},
    ["supplier_id", "month", "on_time_delivery_rate", "defect_rate_ppm", "avg_lead_time_days", "risk_score"],
    foreign_keys=(("supplier_id", suppliers, "id"),),
)

# ======================================================================
# GOLD: one row per supplier, ready for the dashboard
# ======================================================================
as_of = F.to_date(F.lit(AS_OF))
open_pos = (purchase_orders.filter(F.col("status") != "Delivered").groupBy("supplier_id")
            .agg(F.count("*").alias("open_po_count"), F.round(F.sum("value"), 2).alias("open_po_value")))
delayed = shipments.filter(F.col("status") == "Delayed").groupBy("supplier_id").agg(F.count("*").alias("delayed_shipments"))
recent = (shipments.filter((F.col("status") == "Delivered") & (F.col("actual_arrival_date") >= F.date_sub(as_of, 90)))
          .groupBy("supplier_id")
          .agg(F.count("*").alias("delivered_90d"),
               F.sum(F.when(F.col("actual_arrival_date") <= F.col("planned_arrival_date"), 1).otherwise(0)).alias("on_time_90d")))
risks = (risk_events.filter(~F.col("resolved")).groupBy("supplier_id")
         .agg(F.count("*").alias("open_risks"),
              F.sum(F.when(F.col("severity") == "High", 1).otherwise(0)).alias("open_high_risks")))
latest_kpi = (kpi_monthly.withColumn("_rn", F.row_number().over(Window.partitionBy("supplier_id").orderBy(F.col("month").desc())))
              .filter("_rn = 1")
              .select("supplier_id", F.col("month").alias("latest_month"),
                      F.col("risk_score").alias("latest_risk_score"),
                      F.col("on_time_delivery_rate").alias("latest_on_time_rate")))

categories_dim = categories.select(F.col("id").alias("category_id"), F.col("name").alias("category_name"))
supplier_dim = (suppliers.join(categories_dim, "category_id", "left")
                .select(F.col("id").alias("supplier_id"), F.col("name").alias("supplier_name"),
                        "category_id", "category_name", "region_name", "contract_status"))

scorecard = (supplier_dim
             .join(open_pos, "supplier_id", "left").join(delayed, "supplier_id", "left")
             .join(recent, "supplier_id", "left").join(risks, "supplier_id", "left")
             .join(latest_kpi, "supplier_id", "left")
             .fillna(0, subset=["open_po_count", "open_po_value", "delayed_shipments", "delivered_90d",
                                "on_time_90d", "open_risks", "open_high_risks"])
             .withColumn("on_time_rate_90d",
                         F.when(F.col("delivered_90d") > 0, F.round(F.col("on_time_90d") / F.col("delivered_90d"), 3)))
             .drop("on_time_90d").orderBy("supplier_id"))
scorecard.toPandas().to_csv(GOLD / "supplier_scorecard.csv", index=False)

# GOLD: spend by category (all purchase orders in the dataset)
spend_by_category = (purchase_orders.join(supplier_dim.select("supplier_id", "category_id", "category_name"), "supplier_id")
                     .groupBy("category_id", "category_name")
                     .agg(F.round(F.sum("value"), 2).alias("total_spend"), F.count("*").alias("po_count"))
                     .withColumn("share", F.round(F.col("total_spend") / F.sum("total_spend").over(Window.partitionBy()), 3))
                     .orderBy(F.col("total_spend").desc()))
spend_by_category.toPandas().to_csv(GOLD / "spend_by_category.csv", index=False)

# GOLD: on-time delivery by month, averaged across suppliers
otd_monthly = (kpi_monthly.groupBy("month")
               .agg(F.round(F.avg("on_time_delivery_rate"), 3).alias("on_time_delivery_rate"),
                    F.min("on_time_delivery_rate").alias("lowest_on_time_rate"),
                    F.min_by("supplier_id", "on_time_delivery_rate").alias("lowest_supplier_id"),
                    F.round(F.avg("risk_score"), 1).alias("avg_risk_score"),
                    F.countDistinct("supplier_id").alias("suppliers_reporting"))
               .join(supplier_dim.select(F.col("supplier_id").alias("lowest_supplier_id"),
                                         F.col("supplier_name").alias("lowest_supplier_name")),
                     "lowest_supplier_id", "left")
               .select("month", "on_time_delivery_rate", "lowest_on_time_rate", "lowest_supplier_id",
                       "lowest_supplier_name", "avg_risk_score", "suppliers_reporting")
               .orderBy("month"))
otd_monthly.toPandas().to_csv(GOLD / "otd_monthly.csv", index=False)

# GOLD: unacknowledged alerts with supplier names, most severe and newest first
severity_rank = F.when(F.col("severity") == "High", 0).when(F.col("severity") == "Medium", 1).otherwise(2)
open_alerts = (alerts.filter(~F.col("acknowledged"))
               .join(supplier_dim.select("supplier_id", "supplier_name"), "supplier_id")
               .select(F.col("id").alias("alert_id"), "supplier_id", "supplier_name", "severity", "message", "created_date")
               .orderBy(severity_rank, F.col("created_date").desc()))
open_alerts.toPandas().to_csv(GOLD / "open_alerts.csv", index=False)

# ======================================================================
# Write quarantine + data-quality report
# ======================================================================
for table, parts in REJECTS.items():
    df = parts[0]
    for p in parts[1:]:
        df = df.unionByName(p, allowMissingColumns=True)
    if df.count():
        df.select("_reject", "_raw").toPandas().to_csv(QUARANTINE / f"{table}_rejected.csv", index=False)

print("\n=== DATA QUALITY REPORT ===")
print(f"{'table':20s}{'bronze':>8s}{'rejected':>10s}{'dupes/stale':>13s}{'silver':>8s}")
for r in REPORT:
    print(f"{r['table']:20s}{r['bronze_rows']:8d}{r['rejected']:10d}{r['duplicates_removed']:13d}{r['silver_rows']:8d}")
nulls = kpi_monthly.filter(F.col("defect_rate_ppm").isNull()).count()
print(f"\nkpi_monthly rows with missing defect_rate_ppm (kept as NULL): {nulls}")

# informational check: does each PO's value match its line items?
li_total = po_line_items.groupBy("po_number").agg(F.round(F.sum(F.col("quantity") * F.col("unit_price")), 2).alias("li_total"))
mismatch = purchase_orders.join(li_total, "po_number", "left").filter(F.abs(F.col("value") - F.col("li_total")) > 0.05).count()
print(f"purchase orders whose value differs from the sum of their line items: {mismatch}")
print(f"\nSilver  -> {SILVER}\nGold    -> {GOLD}\nRejects -> {QUARANTINE}")
spark.stop()
