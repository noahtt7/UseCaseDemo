// Example wiring. Merge this into your own App.tsx rather than overwriting it.
import { BrowserRouter, Route, Routes, useNavigate } from "react-router-dom";
import ExecutiveDashboard from "./executive/ExecutiveDashboard";

function Home() {
  const navigate = useNavigate();
  return <ExecutiveDashboard onSelectSupplier={(id) => navigate(`/suppliers/${id}`)} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        {/* <Route path="/suppliers" element={<SuppliersList />} /> */}
        {/* <Route path="/suppliers/:id" element={<SupplierOverview />} /> */}
      </Routes>
    </BrowserRouter>
  );
}
