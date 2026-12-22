interface GraphAnalysisPanelProps {
  onValidate: () => void;
  onAudit: () => void;
  onTopologicalOrder: () => void;
  onCriticality: () => void;
  onRefresh: () => void;
  onOpenImport: () => void;
}

export function GraphAnalysisPanel({
  onValidate,
  onAudit,
  onTopologicalOrder,
  onCriticality,
  onRefresh,
  onOpenImport,
}: GraphAnalysisPanelProps) {
  return (
    <div className="panel-section">
      <h3>Graph Analysis</h3>
      <div className="btn-grid">
        <button type="button" className="btn-secondary" onClick={onValidate}>
          Validate DAG
        </button>
        <button type="button" className="btn-secondary" onClick={onAudit}>
          Audit Cycles
        </button>
        <button type="button" className="btn-secondary" onClick={onTopologicalOrder}>
          Startup Order
        </button>
        <button type="button" className="btn-secondary" onClick={onCriticality}>
          Criticality
        </button>
        <button type="button" className="btn-secondary" onClick={onRefresh}>
          Refresh
        </button>
        <button type="button" className="btn-secondary" onClick={onOpenImport}>
          Import JSON
        </button>
      </div>
    </div>
  );
}

