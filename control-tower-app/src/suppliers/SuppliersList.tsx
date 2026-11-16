import { useEffect, useMemo, useState } from "react";
import { querySuppliers } from "../data/suppliers";
import type { SupplierObject, SupplierQueryFilters, RiskLevel, PerformanceTier } from "./types";
import "../executive/executive.css";
import "./suppliers.css";

interface Props {
  /** Mirrors ExecutiveDashboard's navigation callback */
  onSelectSupplier?: (supplierId: string) => void;
}

const DEFAULT_FILTERS: SupplierQueryFilters = {
  search: "",
  region: "all",
  category: "all",
  riskLevel: "all",
  performance: "all",
};

const RISK_LABELS: Record<RiskLevel, string> = {
  High: "High",
  Medium: "Medium",
  Low: "Low",
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function SuppliersList({ onSelectSupplier }: Props) {
  const [allSuppliers, setAllSuppliers] = useState<SupplierObject[]>([]);
  const [filteredSuppliers, setFilteredSuppliers] = useState<SupplierObject[]>([]);
  const [filters, setFilters] = useState<SupplierQueryFilters>(DEFAULT_FILTERS);
  const [loading, setLoading] = useState(true);

  // Load full ObjectSet once to populate dynamic filter dropdown options
  useEffect(() => {
    querySuppliers().then((rows) => {
      setAllSuppliers(rows);
      setFilteredSuppliers(rows);
      setLoading(false);
    });
  }, []);

  // Re-run OSDK ObjectSet query whenever search or filter facets change (FR-02.1 & FR-02.2)
  useEffect(() => {
    let cancelled = false;
    querySuppliers(filters).then((rows) => {
      if (!cancelled) setFilteredSuppliers(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [filters]);

  const regions = useMemo(
    () => Array.from(new Set(allSuppliers.map((s) => s.region))).sort(),
    [allSuppliers]
  );

  const categories = useMemo(
    () => Array.from(new Set(allSuppliers.map((s) => s.category))).sort(),
    [allSuppliers]
  );

  const hasActiveFilters =
    filters.search !== "" ||
    filters.region !== "all" ||
    filters.category !== "all" ||
    filters.riskLevel !== "all" ||
    filters.performance !== "all";

  if (loading) {
    return (
      <main className="dash">
        <p className="state" role="status">Loading supplier object set…</p>
      </main>
    );
  }

  return (
    <main className="dash">
      <header className="dash-head">
        <div>
          <h1>Suppliers directory</h1>
          <p className="sub">Search and filter the active supplier base by risk, delivery performance, and spend</p>
        </div>
        <p className="asof">Ontology: Supplier ({allSuppliers.length} objects)</p>
      </header>

      {/* FR-02.1 (Search) & FR-02.2 (Combined Multi-Facet Filtering) */}
      <section className="panel" aria-label="Supplier search and filters">
        <div className="filter-bar">
          <div className="field search-field">
            <label htmlFor="sup-search">Search supplier</label>
            <input
              id="sup-search"
              type="search"
              className="control"
              placeholder="Name or ID (e.g. Meridian, SUP-001)…"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            />
          </div>

          <div className="field">
            <label htmlFor="sup-region">Region</label>
            <select
              id="sup-region"
              className="control"
              value={filters.region}
              onChange={(e) => setFilters((f) => ({ ...f, region: e.target.value }))}
            >
              <option value="all">All regions</option>
              {regions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="sup-category">Category</label>
            <select
              id="sup-category"
              className="control"
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="sup-risk">Risk level</label>
            <select
              id="sup-risk"
              className="control"
              value={filters.riskLevel}
              onChange={(e) =>
                setFilters((f) => ({ ...f, riskLevel: e.target.value as RiskLevel | "all" }))
              }
            >
              <option value="all">All risk levels</option>
              <option value="high">High (≥ 70)</option>
              <option value="medium">Medium (45–69)</option>
              <option value="low">Low (&lt; 45)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="sup-perf">Performance (OTD)</label>
            <select
              id="sup-perf"
              className="control"
              value={filters.performance}
              onChange={(e) =>
                setFilters((f) => ({ ...f, performance: e.target.value as PerformanceTier | "all" }))
              }
            >
              <option value="all">All performance</option>
              <option value="optimal">Optimal (≥ 90%)</option>
              <option value="watch">Watch (85–89.9%)</option>
              <option value="at-risk">At Risk (&lt; 85%)</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="btn-reset"
              onClick={() => setFilters(DEFAULT_FILTERS)}
            >
              Clear filters
            </button>
          )}
        </div>
      </section>

      {/* FR-02.3: Operational Supplier Table */}
      <section className="panel sup-panel" aria-label="Supplier results">
        <div className="results-meta">
          <span>
            Showing <strong>{filteredSuppliers.length}</strong> of {allSuppliers.length} suppliers
          </span>
          <span>Data as of Nov 2026</span>
        </div>

        {filteredSuppliers.length === 0 ? (
          <p className="empty">No suppliers match the selected filter criteria.</p>
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Category</th>
                  <th>Region</th>
                  <th>Risk level</th>
                  <th className="num">OTD</th>
                  <th className="num">Open spend</th>
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.map((sup) => (
                  <tr key={sup.supplierId}>
                    <th scope="row">
                      {onSelectSupplier ? (
                        <button
                          type="button"
                          className="linklike"
                          onClick={() => onSelectSupplier(sup.supplierId)}
                        >
                          {sup.name}
                        </button>
                      ) : (
                        <span className="supplier">{sup.name}</span>
                      )}
                      <span className="sup-id">{sup.supplierId}</span>
                    </th>
                    <td>{sup.category}</td>
                    <td>{sup.region}</td>
                    <td>
                      <div className="risk-cell">
                        <span className="risk-num">{sup.latestRiskScore}</span>
                        <span className="meter" aria-hidden="true">
                          <span
                            className={`meter-fill lvl-${sup.riskLevel}`}
                            style={{ width: `${sup.latestRiskScore}%` }}
                          />
                        </span>
                        <span className={`risk-label lvl-${sup.riskLevel}`}>
                          {RISK_LABELS[sup.riskLevel]}
                        </span>
                      </div>
                    </td>
                    <td className="num">
                      <span className={sup.latestOnTimeRate < 0.85 ? "otd-bad" : "otd-good"}>
                        {(sup.latestOnTimeRate * 100).toFixed(1)}%
                      </span>
                    </td>
                    <td className="num">{formatCurrency(sup.openPoValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}