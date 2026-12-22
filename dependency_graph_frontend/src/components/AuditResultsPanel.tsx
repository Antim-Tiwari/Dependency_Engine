import { GraphAuditReport, ServiceDto } from '../types';

interface AuditResultsPanelProps {
  report: GraphAuditReport;
  services: ServiceDto[];
  onClear: () => void;
  onBreakEdge: (sourceId: string, targetId: string) => void;
}

export function AuditResultsPanel({
  report,
  services,
  onClear,
  onBreakEdge,
}: AuditResultsPanelProps) {
  const nameById = new Map(services.map((s) => [s.id, s.name]));
  const cyclicSccs = report.sccs.filter((s) => s.isCyclic);

  return (
    <div className="panel-section">
      <div className="sidebar__header">
        <h3>Cycle Audit ({report.valid ? 'Clean DAG' : `${cyclicSccs.length} SCC`})</h3>
        <button type="button" className="btn-secondary" onClick={onClear}>
          Clear
        </button>
      </div>

      {report.valid ? (
        <div className="feed-item">No circular dependencies detected.</div>
      ) : (
        <div className="feed-list">
          {cyclicSccs.map((scc) => (
            <div key={scc.id} className="feed-item">
              <strong>{scc.id}:</strong> {scc.nodes.map((n) => n.name).join(' ↔ ')}
            </div>
          ))}
          {report.breakSuggestions.slice(0, 4).map((sug, idx) => (
            <div
              key={idx}
              className="feed-item"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
            >
              <span>
                <strong>Break #{idx + 1}:</strong>{' '}
                {nameById.get(sug.sourceId) ?? sug.sourceId} →{' '}
                {nameById.get(sug.targetId) ?? sug.targetId}
              </span>
              <button
                type="button"
                className="btn-danger"
                style={{ padding: '4px 8px', fontSize: 11, flexShrink: 0 }}
                onClick={() => onBreakEdge(sug.sourceId, sug.targetId)}
              >
                Break
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
