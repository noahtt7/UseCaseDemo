import { useState } from 'react'
import './App.css'
import ExecutiveDashboard from './executive/ExecutiveDashboard'
import SuppliersList from './suppliers/SuppliersList'
import SupplierOverview from './supplier-overview/SupplierOverview'
import "./executive/executive.css"

function App() {
  const [view, setView] = useState<"executive" | "suppliers" | "overview">("executive");
  //const [count, setCount] = useState(0)
  const [activeSupplierId, setActiveSupplierId] = useState<string>("SUP-001");

  const openSupplierOverview = (supplierId: string) => {
    setActiveSupplierId(supplierId);
    setView("overview");
  };

  return (
    <div>
      <header style={{ background: "var(--panel)", borderBottom: "1px solid var(--line)" }}>
        <nav
          aria-label="Workshop modules"
          style={{
            maxWidth: 1280,
            margin: "0 auto",
            padding: "10px 24px",
            display: "flex",
            gap: 16,
          }}
        >
          <button
            type="button"
            className="linklike"
            style={{
              fontWeight: view === "executive" ? 600 : 400,
              color: view === "executive" ? "var(--navy)" : "var(--muted)",
            }}
            onClick={() => setView("executive")}
          >
            Executive overview
          </button>
          <button
            type="button"
            className="linklike"
            style={{
              fontWeight: view === "suppliers" ? 600 : 400,
              color: view === "suppliers" ? "var(--navy)" : "var(--muted)",
            }}
            onClick={() => setView("suppliers")}
          >
            Suppliers list
          </button>
          <button
            type="button"
            className="linklike"
            style={{
              fontWeight: view === "overview" ? 600 : 400,
              color: view === "overview" ? "var(--navy)" : "var(--muted)",
            }}
            onClick={() => setView("overview")}
          >
            Supplier overview
          </button>
        </nav>
      </header>

      {view === "executive" && (
        <ExecutiveDashboard onSelectSupplier={openSupplierOverview} />
      )}
      {view === "suppliers" && (
        <SuppliersList onSelectSupplier={openSupplierOverview} />
      )}
      {view === "overview" && (
        <SupplierOverview
          supplierId={activeSupplierId}
          onBackToList={() => setView("suppliers")}
        />
      )}
    </div>
  )
}

export default App
