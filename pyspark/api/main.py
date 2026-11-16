"""FastAPI layer between the React dashboard and Neo4j.

Run from the project root:
    uvicorn api.main:app --reload --port 8000
Then open http://localhost:8000/docs for an interactive page that lets you try every endpoint.

Why this layer exists: a browser cannot (and should not) talk to Neo4j directly. The database
speaks its own protocol (Bolt) and needs a password. So React calls this small HTTP API, and the API
runs Cypher queries. In Foundry, the OSDK plays this role between your app and the Ontology.

Every query returns camelCase field names (`AS contractStatus`) so the JSON matches the TypeScript
interfaces you already wrote.
"""
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from neo4j import GraphDatabase
from neo4j.exceptions import Neo4jError, ServiceUnavailable

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

app = FastAPI(title="Electronics Supply Chain Control Tower API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

_driver = None


def get_driver():
    global _driver
    if _driver is None:
        _driver = GraphDatabase.driver(
            os.environ["NEO4J_URI"],
            auth=(os.environ.get("NEO4J_USER", "neo4j"), os.environ["NEO4J_PASSWORD"]),
        )
    return _driver


def run(query: str, **params) -> list[dict]:
    """Run one Cypher query and return the rows as plain dicts."""
    try:
        with get_driver().session(database=os.environ.get("NEO4J_DATABASE", "neo4j")) as session:
            return [record.data() for record in session.run(query, **params)]
    except KeyError as e:
        raise HTTPException(500, f"Missing environment variable {e}. Did you create the .env file?")
    except ServiceUnavailable:
        raise HTTPException(503, "Cannot reach Neo4j. Check NEO4J_URI and that the database is running.")
    except Neo4jError as e:
        raise HTTPException(500, f"Neo4j error: {e.message}")


SUPPLIER_FIELDS = """
    s.id AS id, s.name AS name, c.id AS categoryId, c.name AS categoryName, g.region_name AS regionName,
    s.contact AS contact, s.contract_status AS contractStatus,
    s.latest_risk_score AS riskScore, s.latest_on_time_rate AS onTimeDeliveryRate,
    s.on_time_rate_90d AS onTimeRate90d, s.open_po_count AS openPoCount, s.open_po_value AS openPoValue,
    s.delayed_shipments AS delayedShipments, s.open_risks AS openRisks, s.open_high_risks AS openHighRisks
"""
SEVERITY_ORDER = "CASE {v}.severity WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END"


@app.get("/health")
def health():
    return {"ok": run("RETURN 1 AS ok")[0]["ok"] == 1}


@app.get("/categories")
def categories():
    return run("MATCH (c:Category) RETURN c.id AS id, c.name AS name ORDER BY c.name")


@app.get("/regions")
def regions():
    return run("MATCH (g:Region) RETURN g.region_name AS regionName ORDER BY g.region_name")


@app.get("/suppliers")
def suppliers(
    search: str | None = None,
    category_id: str | None = Query(None, alias="categoryId"),
    region_name: str | None = Query(None, alias="regionName"),
    contract_status: str | None = Query(None, alias="contractStatus"),
):
    """Supplier list with optional search + filters. Empty filters are ignored."""
    return run(
        f"""
        MATCH (s:Supplier)-[:IN_CATEGORY]->(c:Category), (s)-[:LOCATED_IN]->(g:Region)
        WHERE ($search IS NULL OR toLower(s.name) CONTAINS toLower($search))
          AND ($category_id IS NULL OR c.id = $category_id)
          AND ($region_name IS NULL OR g.region_name = $region_name)
          AND ($contract_status IS NULL OR s.contract_status = $contract_status)
        RETURN {SUPPLIER_FIELDS}
        ORDER BY s.name
        """,
        search=search or None,
        category_id=category_id or None,
        region_name=region_name or None,
        contract_status=contract_status or None,
    )


@app.get("/suppliers/{supplier_id}")
def supplier(supplier_id: str):
    rows = run(
        f"""
        MATCH (s:Supplier {{id: $id}})-[:IN_CATEGORY]->(c:Category), (s)-[:LOCATED_IN]->(g:Region)
        RETURN {SUPPLIER_FIELDS}
        """,
        id=supplier_id,
    )
    if not rows:
        raise HTTPException(404, f"Supplier {supplier_id} not found")
    return rows[0]


@app.get("/suppliers/{supplier_id}/kpis")
def supplier_kpis(supplier_id: str):
    """Monthly KPI history, oldest first (ready for a line chart)."""
    return run(
        """
        MATCH (k:KpiMonth)-[:MEASURES]->(:Supplier {id: $id})
        RETURN k.month AS month, k.on_time_delivery_rate AS onTimeDeliveryRate,
               k.defect_rate_ppm AS defectRatePpm, k.avg_lead_time_days AS avgLeadTimeDays,
               k.risk_score AS riskScore
        ORDER BY month
        """,
        id=supplier_id,
    )


@app.get("/suppliers/{supplier_id}/risks")
def supplier_risks(supplier_id: str):
    """Open risks first, then High -> Low, newest first."""
    return run(
        f"""
        MATCH (e:RiskEvent)-[:AFFECTS]->(:Supplier {{id: $id}})
        RETURN e.id AS id, e.type AS type, e.severity AS severity, e.description AS description,
               e.detected_date AS detectedDate, e.resolved AS resolved
        ORDER BY e.resolved, {SEVERITY_ORDER.format(v='e')}, e.detected_date DESC
        """,
        id=supplier_id,
    )


@app.get("/suppliers/{supplier_id}/actions")
def supplier_actions(supplier_id: str):
    return run(
        """
        MATCH (a:CorrectiveAction)-[:FOR_SUPPLIER]->(:Supplier {id: $id})
        OPTIONAL MATCH (a)-[:ADDRESSES]->(e:RiskEvent)
        RETURN a.id AS id, a.description AS description, a.owner AS owner, a.status AS status,
               a.due_date AS dueDate, e.id AS riskEventId
        ORDER BY a.due_date
        """,
        id=supplier_id,
    )


@app.get("/suppliers/{supplier_id}/purchase-orders")
def supplier_purchase_orders(supplier_id: str):
    return run(
        """
        MATCH (p:PurchaseOrder)-[:PLACED_WITH]->(:Supplier {id: $id})
        RETURN p.po_number AS poNumber, p.value AS value, p.status AS status, p.order_date AS orderDate,
               p.expected_delivery_date AS expectedDeliveryDate, p.actual_delivery_date AS actualDeliveryDate
        ORDER BY p.order_date DESC
        """,
        id=supplier_id,
    )


@app.get("/suppliers/{supplier_id}/shipments")
def supplier_shipments(supplier_id: str):
    """Two-hop graph traversal: Shipment -> PurchaseOrder -> Supplier."""
    return run(
        """
        MATCH (sh:Shipment)-[:FULFILLS]->(p:PurchaseOrder)-[:PLACED_WITH]->(:Supplier {id: $id})
        RETURN sh.id AS id, p.po_number AS poNumber, sh.origin AS origin, sh.destination AS destination,
               sh.carrier AS carrier, sh.status AS status, sh.planned_ship_date AS plannedShipDate,
               sh.planned_arrival_date AS plannedArrivalDate, sh.actual_ship_date AS actualShipDate,
               sh.actual_arrival_date AS actualArrivalDate
        ORDER BY sh.planned_ship_date
        """,
        id=supplier_id,
    )


@app.get("/risks/{risk_id}/impact")
def risk_impact(risk_id: str):
    """What does one risk event put in danger? Risk -> Supplier <- open Purchase Orders."""
    rows = run(
        """
        MATCH (e:RiskEvent {id: $id})-[:AFFECTS]->(s:Supplier)
        OPTIONAL MATCH (p:PurchaseOrder)-[:PLACED_WITH]->(s) WHERE p.status <> 'Delivered'
        RETURN e.id AS riskId, e.description AS description, e.severity AS severity,
               s.id AS supplierId, s.name AS supplierName,
               count(p) AS openPurchaseOrders, coalesce(sum(p.value), 0) AS openPoValue
        """,
        id=risk_id,
    )
    if not rows:
        raise HTTPException(404, f"Risk event {risk_id} not found")
    return rows[0]


@app.get("/summary/executive")
def executive_summary():
    """Everything the Executive Dashboard needs in one call."""
    tiles = run(
        """
        MATCH (s:Supplier)
        RETURN count(s) AS supplierCount, sum(s.open_po_count) AS openPoCount,
               sum(s.open_po_value) AS openPoValue, sum(s.delayed_shipments) AS delayedShipments,
               sum(s.open_high_risks) AS openHighRisks
        """
    )[0]
    trend = run(
        """
        MATCH (k:KpiMonth)
        RETURN k.month AS month, avg(k.on_time_delivery_rate) AS onTimeDeliveryRate,
               avg(k.risk_score) AS avgRiskScore
        ORDER BY month
        """
    )
    at_risk = run(
        """
        MATCH (s:Supplier)-[:IN_CATEGORY]->(c:Category)
        WHERE s.latest_risk_score IS NOT NULL
        RETURN s.id AS id, s.name AS name, c.name AS categoryName, s.latest_risk_score AS riskScore,
               s.open_high_risks AS openHighRisks, s.latest_on_time_rate AS onTimeDeliveryRate
        ORDER BY s.latest_risk_score DESC
        LIMIT 5
        """
    )
    open_risks = run(
        """
        MATCH (e:RiskEvent) WHERE NOT e.resolved
        RETURN e.severity AS severity, count(e) AS count
        """
    )
    alerts = run(
        f"""
        MATCH (a:Alert)-[:RAISED_FOR]->(s:Supplier) WHERE NOT a.acknowledged
        RETURN a.id AS id, a.severity AS severity, a.message AS message, a.created_date AS createdDate,
               s.id AS supplierId, s.name AS supplierName
        ORDER BY {SEVERITY_ORDER.format(v='a')}, a.created_date DESC
        LIMIT 10
        """
    )
    return {"tiles": tiles, "onTimeTrend": trend, "suppliersAtRisk": at_risk, "openRisks": open_risks, "alerts": alerts}
