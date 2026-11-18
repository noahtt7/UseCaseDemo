import os
import pandas as pd
from neo4j import GraphDatabase

URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
AUTH = ("neo4j", os.getenv("NEO4J_PASSWORD", "controltower123"))

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOLD_DIR = os.path.join(BASE_DIR, "pyspark", "data", "gold")
SILVER_DIR = os.path.join(BASE_DIR, "pyspark", "data", "silver")


def clean_records(df: pd.DataFrame) -> list[dict]:
    # Convert NaN/NaT to None so Neo4j stores clean nulls
    return df.where(pd.notnull(df), None).to_dict(orient="records")


def ingest():
    driver = GraphDatabase.driver(URI, auth=AUTH)

    scorecard = clean_records(pd.read_csv(os.path.join(GOLD_DIR, "supplier_scorecard.csv")))
    alerts = clean_records(pd.read_csv(os.path.join(GOLD_DIR, "open_alerts.csv")))
    pos = clean_records(pd.read_csv(os.path.join(SILVER_DIR, "purchase_orders.csv")))
    shipments = clean_records(pd.read_csv(os.path.join(SILVER_DIR, "shipments.csv")))

    with driver.session() as session:
        # 1. Uniqueness constraints (Primary Keys in Ontology)
        constraints = [
            "CREATE CONSTRAINT IF NOT EXISTS FOR (s:Supplier) REQUIRE s.supplierId IS UNIQUE",
            "CREATE CONSTRAINT IF NOT EXISTS FOR (c:Category) REQUIRE c.categoryId IS UNIQUE",
            "CREATE CONSTRAINT IF NOT EXISTS FOR (r:Region) REQUIRE r.name IS UNIQUE",
            "CREATE CONSTRAINT IF NOT EXISTS FOR (a:Alert) REQUIRE a.alertId IS UNIQUE",
            "CREATE CONSTRAINT IF NOT EXISTS FOR (p:PurchaseOrder) REQUIRE p.poNumber IS UNIQUE",
            "CREATE CONSTRAINT IF NOT EXISTS FOR (sh:Shipment) REQUIRE sh.id IS UNIQUE",
            "CREATE CONSTRAINT IF NOT EXISTS FOR (ca:CorrectiveAction) REQUIRE ca.actionId IS UNIQUE",
        ]
        for q in constraints:
            session.run(q)

        # 2. Load Suppliers, Categories, and Regions
        session.run(
            """
            UNWIND $rows AS row
            MERGE (s:Supplier {supplierId: row.supplier_id})
            SET s.name = row.supplier_name,
                s.category = row.category_name,
                s.region = row.region_name,
                s.contact = 'procurement@' + toLower(replace(row.supplier_name, ' ', '')) + '.com',
                s.contractStatus = row.contract_status,
                s.openPoCount = toInteger(row.open_po_count),
                s.openPoValue = toFloat(row.open_po_value),
                s.delayedShipments = toInteger(row.delayed_shipments),
                s.delivered90d = toInteger(row.delivered_90d),
                s.openRisks = toInteger(row.open_risks),
                s.openHighRisks = toInteger(row.open_high_risks),
                s.latestMonth = row.latest_month,
                s.latestRiskScore = toInteger(row.latest_risk_score),
                s.latestOnTimeRate = toFloat(row.latest_on_time_rate),
                s.onTimeRate90d = toFloat(row.on_time_rate_90d),
                s.riskLevel = CASE
                    WHEN toInteger(row.latest_risk_score) >= 70 THEN 'high'
                    WHEN toInteger(row.latest_risk_score) >= 45 THEN 'medium'
                    ELSE 'low'
                END,
                s.performanceTier = CASE
                    WHEN toFloat(row.latest_on_time_rate) >= 0.90 THEN 'optimal'
                    WHEN toFloat(row.latest_on_time_rate) >= 0.85 THEN 'watch'
                    ELSE 'at-risk'
                END

            MERGE (c:Category {categoryId: row.category_id})
            SET c.name = row.category_name
            MERGE (s)-[:IN_CATEGORY]->(c)

            MERGE (r:Region {name: row.region_name})
            MERGE (s)-[:LOCATED_IN]->(r)
            """,
            rows=scorecard,
        )

        # 3. Load Open Alerts -> (:Supplier)-[:HAS_ALERT]->(:Alert)
        session.run(
            """
            UNWIND $rows AS row
            MATCH (s:Supplier {supplierId: row.supplier_id})
            MERGE (a:Alert {alertId: row.alert_id})
            SET a.severity = row.severity,
                a.message = row.message,
                a.createdDate = row.created_date,
                a.status = 'Open'
            MERGE (s)-[:HAS_ALERT]->(a)
            """,
            rows=alerts,
        )

        # 4. Load Purchase Orders -> (:Supplier)-[:ISSUED_PO]->(:PurchaseOrder)
        session.run(
            """
            UNWIND $rows AS row
            MATCH (s:Supplier {supplierId: row.supplier_id})
            MERGE (p:PurchaseOrder {poNumber: row.po_number})
            SET p.value = toFloat(row.value),
                p.status = row.status,
                p.orderDate = row.order_date,
                p.expectedDeliveryDate = row.expected_delivery_date,
                p.actualDeliveryDate = row.actual_delivery_date
            MERGE (s)-[:ISSUED_PO]->(p)
            """,
            rows=pos,
        )

        # 5. Load Shipments -> (:PurchaseOrder)-[:SHIPPED_VIA]->(:Shipment)
        session.run(
            """
            UNWIND $rows AS row
            MATCH (p:PurchaseOrder {poNumber: row.po_number})
            MERGE (sh:Shipment {id: row.id})
            SET sh.supplierId = row.supplier_id,
                sh.poNumber = row.po_number,
                sh.origin = row.origin,
                sh.destination = row.destination,
                sh.carrier = row.carrier,
                sh.status = row.status,
                sh.plannedShipDate = row.planned_ship_date,
                sh.plannedArrivalDate = row.planned_arrival_date,
                sh.actualShipDate = row.actual_ship_date,
                sh.actualArrivalDate = row.actual_arrival_date
            MERGE (p)-[:SHIPPED_VIA]->(sh)
            """,
            rows=shipments,
        )

    driver.close()
    print("Ontology graph hydrated successfully.")


if __name__ == "__main__":
    ingest()