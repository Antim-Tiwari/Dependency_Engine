import { ServiceDto, ServiceEventType } from '../types';

interface SelectedServicePanelProps {
  service: ServiceDto;
  onSimulate: (serviceId: string) => void;
  onClearImpact: () => void;
  onReportEvent: (serviceId: string, eventType: ServiceEventType) => void;
  onDelete: (serviceId: string) => void;
}

export function SelectedServicePanel({
  service,
  onSimulate,
  onClearImpact,
  onReportEvent,
  onDelete,
}: SelectedServicePanelProps) {
  return (
    <div className="panel-section">
      <h3>Selected: {service.name}</h3>
      <div className="btn-grid">
        <button type="button" onClick={() => onSimulate(service.id)}>
          Simulate Failure
        </button>
        <button type="button" className="btn-secondary" onClick={onClearImpact}>
          Clear Impact
        </button>
        <button
          type="button"
          className="btn-danger"
          onClick={() => onReportEvent(service.id, 'SERVICE_DOWN')}
        >
          Mark DOWN
        </button>
        <button
          type="button"
          className="btn-warning"
          onClick={() => onReportEvent(service.id, 'SERVICE_DEGRADED')}
        >
          Mark DEGRADED
        </button>
        <button
          type="button"
          className="btn-success"
          onClick={() => onReportEvent(service.id, 'SERVICE_RECOVERED')}
        >
          Recover
        </button>
        <button type="button" className="btn-secondary" onClick={() => onDelete(service.id)}>
          Delete Node
        </button>
      </div>
    </div>
  );
}

