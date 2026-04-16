import { useParams, useNavigate } from "react-router-dom";
import { ItemPage } from "./ItemPage";
import { Card } from "../../components/ui/Card";

export function ItemRoutePage() {
  const nav = useNavigate();
  const { csfloatId } = useParams();

  if (!csfloatId) {
    return (
      <Card title="Item">
        <div className="muted">Missing csfloat id.</div>
      </Card>
    );
  }

  return (
    <ItemPage
      csfloatId={csfloatId}
      onClose={() => nav("/", { replace: false })}
    />
  );
}
