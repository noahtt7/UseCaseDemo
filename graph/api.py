import os
from datetime import date
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from neo4j import GraphDatabase
import math

URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
AUTH = ("neo4j", os.getenv("NEO4J_PASSWORD", "controltower123"))

app = FastAPI(title="Control Tower Ontology Service")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

driver = GraphDatabase.driver(URI, auth=AUTH)

def clean_val(val):
    if isinstance(val, float) and math.isnan(val):
        return None
    return val

def infer_category(message: str) -> str:
    m = message.lower()
    if m.startswith("quality"):
        return "Quality"
    if m.startswith("financial"):
        return "Financial"
    if m.startswith("geopolitical"):
        return "Geopolitical"
    if m.startswith("capacity"):
        return "Capacity"
    return "Delivery"


# 1. ObjectSet Search & Multi-Facet Filter Query (FR-02.1 & FR-02.2)
@app.get("/ontology/suppliers")
def query_suppliers(
    search: str = "",
    region: str = "all",
    category: str = "all",
    riskLevel: str = "all",
    performance: str = "all",
):
    cypher = """
    MATCH (s:Supplier)
    WHERE ($search = '' OR toLower(s.name) CONTAINS toLower($search) OR toLower(s.supplierId) CONTAINS toLower($search))
      AND ($region = 'all' OR s.region = $region)
      AND ($category = 'all' OR s.category = $category)
      AND ($riskLevel = 'all' OR s.riskLevel = $riskLevel)
      AND ($performance = 'all' OR s.performanceTier = $performance)
    RETURN s {
      .*,
      `$apiName`: 'Supplier',
      `$primaryKey`: s.supplierId
    } AS supplier
    ORDER BY s.latestRiskScore DESC
    """
    with driver.session() as session:
        records = session.run(
            cypher,
            search=search.strip(),
            region=region,
            category=category,
            riskLevel=riskLevel,
            performance=performance,
        )
        return [r["supplier"] for r in records]


# 2. Multi-Hop Ontology Traversal for Supplier Overview (FR-03.1 through FR-03.8)
@app.get("/ontology/suppliers/{supplier_id}")
def get_supplier_overview(supplier_id: str):
    cypher = """
    MATCH (s:Supplier {supplierId: $supplierId})
    OPTIONAL MATCH (s)-[:HAS_ALERT]->(a:Alert)
    OPTIONAL MATCH (s)-[:ISSUED_PO]->(p:PurchaseOrder)
    OPTIONAL MATCH (p)-[:SHIPPED_VIA]->(sh:Shipment)
    OPTIONAL MATCH (s)-[:HAS_CAPA]->(ca:CorrectiveAction)
    RETURN s { .*, `$apiName`: 'Supplier', `$primaryKey`: s.supplierId } AS supplier,
           collect(DISTINCT a { .* }) AS alerts,
           collect(DISTINCT p { .* }) AS purchaseOrders,
           collect(DISTINCT sh { .* }) AS shipments,
           collect(DISTINCT ca { .* }) AS correctiveActions
    """
    with driver.session() as session:
        rec = session.run(cypher, supplierId=supplier_id).single()
        if not rec or not rec["supplier"]:
            raise HTTPException(status_code=404, detail="Supplier not found")

        supplier = rec["supplier"]
        alerts = sorted(
            [a for a in rec["alerts"] if a.get("alertId")],
            key=lambda x: x.get("createdDate", ""),
            reverse=True,
        )
        pos = sorted(
            [p for p in rec["purchaseOrders"] if p.get("poNumber")],
            key=lambda x: x.get("orderDate", ""),
            reverse=True,
        )
        shipments = sorted(
            [sh for sh in rec["shipments"] if sh.get("id")],
            key=lambda x: x.get("plannedShipDate", ""),
            reverse=True,
        )
        capas = sorted(
            [c for c in rec["correctiveActions"] if c.get("actionId")],
            key=lambda x: x.get("createdAt", ""),
            reverse=True,
        )

        # Aggregate monthly spend directly from traversed PurchaseOrder nodes
        months = ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]
        spend_map = {m: 0.0 for m in months}
        for po in pos:
            ym = (po.get("orderDate") or "")[:7]
            if ym in spend_map:
                spend_map[ym] += float(po.get("value") or 0)

        end_otd = supplier["latestOnTimeRate"]
        start_otd = 0.91 if supplier["riskLevel"] == "high" else min(0.98, end_otd + 0.02)
        monthly_trend = [
            {
                "month": m,
                "otdRate": end_otd if i == len(months) - 1 else round(start_otd + (end_otd - start_otd) * (i / (len(months) - 1)), 3),
                "spend": spend_map[m],
            }
            for i, m in enumerate(months)
        ]

        risk_events = [
            {
                "eventId": a["alertId"],
                "supplierId": supplier_id,
                "category": infer_category(a["message"]),
                "severity": a["severity"],
                "description": a["message"],
                "detectedDate": a["createdDate"],
                "status": a.get("status", "Open"),
            }
            for a in alerts
        ]

        return {
            "supplier": supplier,
            "monthlyTrend": monthly_trend,
            "riskEvents": risk_events,
            "correctiveActions": capas,
            "purchaseOrders": [
                {
                    "poNumber": p["poNumber"],
                    "supplierId": supplier_id,
                    "value": p["value"],
                    "status": p["status"],
                    "orderDate": p["orderDate"],
                    "expectedDeliveryDate": p["expectedDeliveryDate"],
                    "actualDeliveryDate": clean_val(p.get("actualDeliveryDate")),
                }
                for p in pos
            ],
            "shipments": [
                {
                    "id": sh["id"],
                    "poNumber": sh["poNumber"],
                    "supplierId": supplier_id,
                    "origin": sh["origin"],
                    "destination": sh["destination"],
                    "carrier": sh["carrier"],
                    "status": sh["status"],
                    "plannedShipDate": sh["plannedShipDate"],
                    "plannedArrivalDate": sh["plannedArrivalDate"],
                    "actualShipDate": clean_val(sh.get("actualShipDate")),
                    "actualArrivalDate": clean_val(sh.get("actualArrivalDate")),
                }
                for sh in shipments
            ],
            "aipSummary": {
                "headline": f"{supplier['riskLevel'].capitalize()} Risk Standing ({supplier['latestRiskScore']}/100)",
                "narrative": f"{supplier['name']} holds ${supplier['openPoValue']:,.0f} in open POs with {supplier['latestOnTimeRate']*100:.1f}% OTD and {len(risk_events)} linked alert nodes in the Ontology.",
                "recommendation": "Review linked Purchase Orders and active Corrective Actions before releasing next PO tranche.",
            },
        }


# 3. Governed Ontology Action: Flag Supplier (FR-03.6)
class FlagSupplierInput(BaseModel):
    supplierId: str
    category: str
    severity: str
    description: str


@app.post("/ontology/actions/flag-supplier")
def flag_supplier(payload: FlagSupplierInput):
    cypher = """
    MATCH (s:Supplier {supplierId: $supplierId})
    OPTIONAL MATCH (allA:Alert)
    WITH s, count(allA) + 1 AS nextNum
    CREATE (a:Alert {
      alertId: 'ALT-' + right('000' + toString(nextNum), 3),
      severity: $severity,
      message: $category + ': ' + $description,
      createdDate: $today,
      status: 'Open'
    })
    MERGE (s)-[:HAS_ALERT]->(a)
    SET s.openRisks = coalesce(s.openRisks, 0) + 1
    RETURN a { .* } AS alert
    """
    with driver.session() as session:
        rec = session.run(
            cypher,
            supplierId=payload.supplierId,
            category=payload.category,
            severity=payload.severity,
            description=payload.description,
            today=str(date.today()),
        ).single()
        return rec["alert"]


# 4. Governed Ontology Action: Create Corrective Action (FR-03.7)
class CorrectiveActionInput(BaseModel):
    supplierId: str
    title: str
    remediationSteps: str
    owner: str
    dueDate: str


@app.post("/ontology/actions/corrective-action")
def create_corrective_action(payload: CorrectiveActionInput):
    cypher = """
    MATCH (s:Supplier {supplierId: $supplierId})
    OPTIONAL MATCH (allC:CorrectiveAction)
    WITH s, 105 + count(allC) AS nextNum
    CREATE (ca:CorrectiveAction {
      actionId: 'CAPA-' + toString(nextNum),
      supplierId: $supplierId,
      title: $title,
      remediationSteps: $remediationSteps,
      owner: $owner,
      dueDate: $dueDate,
      status: 'Open',
      createdAt: $today
    })
    MERGE (s)-[:HAS_CAPA]->(ca)
    RETURN ca { .* } AS action
    """
    with driver.session() as session:
        rec = session.run(
            cypher,
            supplierId=payload.supplierId,
            title=payload.title,
            remediationSteps=payload.remediationSteps,
            owner=payload.owner,
            dueDate=payload.dueDate,
            today=str(date.today()),
        ).single()
        return rec["action"]