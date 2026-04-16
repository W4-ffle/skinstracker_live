import { useNavigate } from "react-router-dom";
import { TopMovers } from "./TopMovers";
import { MarketOverview } from "./MarketOverview";
import { MarketAggChart } from "./MarketAggChart";

export function Dashboard() {
  const nav = useNavigate();

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <MarketOverview />
      <MarketAggChart />
      <TopMovers onSelect={(id) => nav(`/items/${encodeURIComponent(id)}`)} />
    </div>
  );
}
