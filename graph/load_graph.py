"""SILVER + GOLD -> Neo4j graph.

Run from the project root:
    python graph/load_graph.py              # load (safe to re-run: uses MERGE)
    python graph/load_graph.py --reset      # wipe the database first, then load
    python graph/load_graph.py --dry-run    # no database needed: just check the data is ready to load

Needs a .env file (copy .env.example) with NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD.

GRAPH MODEL
  (Supplier)-[:IN_CATEGORY]->(Category)        (Supplier)-[:LOCATED_IN]->(Region)
  (PurchaseOrder)-[:PLACED_WITH]->(Supplier)   (PurchaseOrder)-[:HAS_LINE_ITEM]->(LineItem)
  (Shipment)-[:FULFILLS]->(PurchaseOrder)
  (RiskEvent)-[:AFFECTS]->(Supplier)           (CorrectiveAction)-[:FOR_SUPPLIER]->(Supplier)
  (CorrectiveAction)-[:ADDRESSES]->(RiskEvent) (Alert)-[:RAISED_FOR]->(Supplier)
  (KpiMonth)-[:MEASURES]->(Supplier)
Each node label is one Ontology object type; each relationship is one Ontology link.
"""
import argparse
import os
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent


def read_table(table: str, folder: str = "silver") -> list[dict]:
    """CSV -> list of plain-Python dicts (NaN -> None) that the Neo4j driver accepts."""
    df = pd.read_csv(ROOT / "data" / folder / f"{table}.csv").convert_dtypes()  # 1126.0 -> 1126 where possible
    df = df.astype(object).where(df.notna(), None)
    return df.to_dict("records")


CONSTRAINTS = [
    "CREATE CONSTRAINT supplier_id IF NOT EXISTS FOR (n:Supplier) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT category_id IF NOT EXISTS FOR (n:Category) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT region_name IF NOT EXISTS FOR (n:Region) REQUIRE n.region_name IS UNIQUE",
    "CREATE CONSTRAINT po_number IF NOT EXISTS FOR (n:PurchaseOrder) REQUIRE n.po_number IS UNIQUE",
    "CREATE CONSTRAINT lineitem_key IF NOT EXISTS FOR (n:LineItem) REQUIRE n.key IS UNIQUE",
    "CREATE CONSTRAINT shipment_id IF NOT EXISTS FOR (n:Shipment) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT risk_id IF NOT EXISTS FOR (n:RiskEvent) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT action_id IF NOT EXISTS FOR (n:CorrectiveAction) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT alert_id IF NOT EXISTS FOR (n:Alert) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT kpi_key IF NOT EXISTS FOR (n:KpiMonth) REQUIRE n.key IS UNIQUE",
]

# (label for the printout, table, folder, Cypher). Order matters: parents before children.
LOADS = [
    ("Category", "categories", "silver", """
        UNWIND $rows AS r
        MERGE (c:Category {id: r.id})
        SET c.name = r.name"""),
    ("Region", "regions", "silver", """
        UNWIND $rows AS r
        MERGE (g:Region {region_name: r.region_name})"""),
    ("Supplier", "suppliers", "silver", """
        UNWIND $rows AS r
        MERGE (s:Supplier {id: r.id})
        SET s.name = r.name, s.contact = r.contact, s.contract_status = r.contract_status
        WITH s, r
        MATCH (c:Category {id: r.category_id})
        MATCH (g:Region {region_name: r.region_name})
        MERGE (s)-[:IN_CATEGORY]->(c)
        MERGE (s)-[:LOCATED_IN]->(g)"""),
    ("PurchaseOrder", "purchase_orders", "silver", """
        UNWIND $rows AS r
        MERGE (p:PurchaseOrder {po_number: r.po_number})
        SET p.value = r.value, p.status = r.status, p.order_date = r.order_date,
            p.expected_delivery_date = r.expected_delivery_date,
            p.actual_delivery_date = r.actual_delivery_date
        WITH p, r
        MATCH (s:Supplier {id: r.supplier_id})
        MERGE (p)-[:PLACED_WITH]->(s)"""),
    ("LineItem", "po_line_items", "silver", """
        UNWIND $rows AS r
        MATCH (p:PurchaseOrder {po_number: r.po_number})
        MERGE (li:LineItem {key: r.po_number + '-' + toString(r.line_no)})
        SET li.line_no = r.line_no, li.part_number = r.part_number, li.description = r.description,
            li.quantity = r.quantity, li.unit_price = r.unit_price
        MERGE (p)-[:HAS_LINE_ITEM]->(li)"""),
    ("Shipment", "shipments", "silver", """
        UNWIND $rows AS r
        MATCH (p:PurchaseOrder {po_number: r.po_number})
        MERGE (sh:Shipment {id: r.id})
        SET sh.origin = r.origin, sh.destination = r.destination, sh.carrier = r.carrier,
            sh.status = r.status, sh.planned_ship_date = r.planned_ship_date,
            sh.planned_arrival_date = r.planned_arrival_date, sh.actual_ship_date = r.actual_ship_date,
            sh.actual_arrival_date = r.actual_arrival_date
        MERGE (sh)-[:FULFILLS]->(p)"""),
    ("RiskEvent", "risk_events", "silver", """
        UNWIND $rows AS r
        MATCH (s:Supplier {id: r.supplier_id})
        MERGE (e:RiskEvent {id: r.id})
        SET e.type = r.type, e.severity = r.severity, e.description = r.description,
            e.detected_date = r.detected_date, e.resolved = r.resolved
        MERGE (e)-[:AFFECTS]->(s)"""),
    ("CorrectiveAction", "corrective_actions", "silver", """
        UNWIND $rows AS r
        MATCH (s:Supplier {id: r.supplier_id})
        MERGE (a:CorrectiveAction {id: r.id})
        SET a.description = r.description, a.owner = r.owner, a.status = r.status, a.due_date = r.due_date
        MERGE (a)-[:FOR_SUPPLIER]->(s)
        WITH a, r
        OPTIONAL MATCH (e:RiskEvent {id: r.risk_event_id})
        FOREACH (_ IN CASE WHEN e IS NULL THEN [] ELSE [1] END | MERGE (a)-[:ADDRESSES]->(e))"""),
    ("Alert", "alerts", "silver", """
        UNWIND $rows AS r
        MATCH (s:Supplier {id: r.supplier_id})
        MERGE (al:Alert {id: r.id})
        SET al.severity = r.severity, al.message = r.message, al.created_date = r.created_date,
            al.acknowledged = r.acknowledged
        MERGE (al)-[:RAISED_FOR]->(s)"""),
    ("KpiMonth", "kpi_monthly", "silver", """
        UNWIND $rows AS r
        MATCH (s:Supplier {id: r.supplier_id})
        MERGE (k:KpiMonth {key: r.supplier_id + '|' + r.month})
        SET k.month = r.month, k.on_time_delivery_rate = r.on_time_delivery_rate,
            k.defect_rate_ppm = r.defect_rate_ppm, k.avg_lead_time_days = r.avg_lead_time_days,
            k.risk_score = r.risk_score
        MERGE (k)-[:MEASURES]->(s)"""),
    # GOLD: the supplier scorecard becomes properties on each Supplier node
    ("Supplier scorecard (gold)", "supplier_scorecard", "gold", """
        UNWIND $rows AS r
        MATCH (s:Supplier {id: r.supplier_id})
        SET s.open_po_count = r.open_po_count, s.open_po_value = r.open_po_value,
            s.delayed_shipments = r.delayed_shipments, s.delivered_90d = r.delivered_90d,
            s.on_time_rate_90d = r.on_time_rate_90d, s.open_risks = r.open_risks,
            s.open_high_risks = r.open_high_risks, s.latest_month = r.latest_month,
            s.latest_risk_score = r.latest_risk_score, s.latest_on_time_rate = r.latest_on_time_rate"""),
]


def batches(rows: list[dict], size: int = 500):
    for i in range(0, len(rows), size):
        yield rows[i : i + size]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true", help="delete everything in the database first")
    ap.add_argument("--dry-run", action="store_true", help="read the files, do not connect to Neo4j")
    args = ap.parse_args()

    tables = {label: read_table(table, folder) for label, table, folder, _ in LOADS}

    if args.dry_run:
        for label, rows in tables.items():
            print(f"{label:28s} {len(rows):4d} rows ready   e.g. {rows[0]}")
        return

    from dotenv import load_dotenv
    from neo4j import GraphDatabase

    load_dotenv(ROOT / ".env")
    uri, user, password = os.environ["NEO4J_URI"], os.environ.get("NEO4J_USER", "neo4j"), os.environ["NEO4J_PASSWORD"]
    database = os.environ.get("NEO4J_DATABASE", "neo4j")

    with GraphDatabase.driver(uri, auth=(user, password)) as driver:
        driver.verify_connectivity()
        print("Connected to", uri)
        with driver.session(database=database) as session:
            if args.reset:
                session.run("MATCH (n) DETACH DELETE n").consume()
                print("Database cleared")
            for statement in CONSTRAINTS:
                session.run(statement).consume()
            for label, table, folder, cypher in LOADS:
                rows = tables[label]
                for batch in batches(rows):
                    session.run(cypher, rows=batch).consume()
                print(f"  loaded {label:28s} {len(rows):4d} rows")

            print("\nNodes by label:")
            for rec in session.run("MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY n DESC"):
                print(f"  {rec['label']:18s} {rec['n']}")
            rel = session.run("MATCH ()-[r]->() RETURN count(r) AS n").single()["n"]
            print(f"Relationships: {rel}")


if __name__ == "__main__":
    main()
