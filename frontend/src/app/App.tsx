import { Routes, Route, Navigate } from "react-router-dom";
import { Sidebar } from "../components/layout/Sidebar";
import { Navbar } from "../components/layout/Navbar";

import { Dashboard } from "../features/market/Dashboard";
import { AlertsPage } from "../features/market/AlertsPage";
import { StatsPage } from "../features/stats/StatsPage";
import { ItemRoutePage } from "../features/items/ItemRoutePage";
import { ComparePage } from "../features/compare/ComparePage";

import { getApiBaseUrl } from "../../lib/config";

export default function App() {
  const apiBase = getApiBaseUrl();
  const apiHostLabel = (() => {
    try {
      return new URL(apiBase).host;
    } catch {
      return apiBase;
    }
  })();

  return (
    <div className="shell">
      <Sidebar apiHostLabel={apiHostLabel} />
      <div className="content">
        <Navbar />
        <main className="main">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/items/:csfloatId" element={<ItemRoutePage />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
