import { useMemo, useState } from 'react';
import { AddDependencyForm } from './components/AddDependencyForm';
import { AddServiceForm } from './components/AddServiceForm';
import { AuditResultsPanel } from './components/AuditResultsPanel';
import { GraphAnalysisPanel } from './components/GraphAnalysisPanel';
import { GraphCanvas } from './components/GraphCanvas';
import { ImportGraphModal } from './components/ImportGraphModal';
import { LiveEventFeed } from './components/LiveEventFeed';
import { SelectedServicePanel } from './components/SelectedServicePanel';
import { useDependencyGraph } from './hooks/useDependencyGraph';

export function App() {
  const [importModalOpen, setImportModalOpen] = useState(false);

  const {
    services,
    dependencies,
    graphVersion,
    selectedNodeId,
    setSelectedNodeId,
    activeImpact,
    auditReport,
    wsConnected,
    feed,
    errorMsg,
    infoMsg,
    fetchGraph,
    addService,
    addDependency,
    simulateFailure,
    reportEvent,
    deleteService,
    validateGraph,
    showTopologicalOrder,
    showCriticality,
    clearImpact,
    runAudit,
    importGraphJson,
    deleteDependencyByPair,
  } = useDependencyGraph();

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedNodeId) ?? null,
    [services, selectedNodeId],
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar__header">
          <h1 className="sidebar__title">Dependency Graph</h1>
          <span className={`ws-pill ${wsConnected ? 'ws-pill--on' : 'ws-pill--off'}`}>
            {wsConnected ? `WS Live · v${graphVersion}` : 'WS Offline'}
          </span>
        </div>

        {errorMsg && <div className="error-banner">{errorMsg}</div>}
        {infoMsg && <div className="info-banner">{infoMsg}</div>}

        <AddServiceForm onAddService={addService} />
        <AddDependencyForm services={services} onAddDependency={addDependency} />

        {selectedService && (
          <SelectedServicePanel
            service={selectedService}
            onSimulate={simulateFailure}
            onClearImpact={clearImpact}
            onReportEvent={reportEvent}
            onDelete={deleteService}
          />
        )}

        <GraphAnalysisPanel
          onValidate={validateGraph}
          onAudit={() => void runAudit()}
          onTopologicalOrder={showTopologicalOrder}
          onCriticality={showCriticality}
          onRefresh={() => void fetchGraph()}
          onOpenImport={() => setImportModalOpen(true)}
        />

        {auditReport && (
          <AuditResultsPanel
            report={auditReport}
            services={services}
            onClear={clearImpact}
            onBreakEdge={(sourceId, targetId) => void deleteDependencyByPair(sourceId, targetId)}
          />
        )}

        <LiveEventFeed feed={feed} />
      </aside>

      <GraphCanvas
        services={services}
        dependencies={dependencies}
        activeImpact={activeImpact}
        auditReport={auditReport}
        onSelectNode={setSelectedNodeId}
        selectedNodeId={selectedNodeId}
        onConnectNodes={(sourceServiceId, targetServiceId) =>
          void addDependency({
            sourceServiceId,
            targetServiceId,
            dependencyType: 'HARD',
          })
        }
      />

      {importModalOpen && (
        <ImportGraphModal
          onClose={() => setImportModalOpen(false)}
          onImport={importGraphJson}
        />
      )}
    </div>
  );
}

export default App;
