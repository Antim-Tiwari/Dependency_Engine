import { Handle, Position, NodeToolbar, type Node, type NodeProps } from '@xyflow/react';
import { Database, Globe, Layers, Server, Smartphone, Info } from 'lucide-react';
import { ImpactLevel, NodeStatus, NodeType } from '../types';
import { useState } from 'react';

export interface ServiceNodeData extends Record<string, unknown> {
  label: string;
  nodeType: NodeType;
  status: NodeStatus;
  impactState?: 'ROOT' | ImpactLevel | null;
  impactDepth?: number;
  inCycle?: boolean;
  dependencies?: Array<{name: string; type: string}>;
  dependents?: Array<{name: string; type: string}>;
  connectionState?: 'incoming' | 'outgoing' | 'dimmed' | null;
}

export type ServiceFlowNode = Node<ServiceNodeData, 'serviceNode'>;

const TYPE_ICONS: Record<NodeType, typeof Server> = {
  DATABASE: Database,
  SERVICE: Server,
  QUEUE: Layers,
  CLIENT: Smartphone,
  EXTERNAL: Globe,
};

export function ServiceNodeCard({ data, selected }: NodeProps<ServiceFlowNode>) {
  const Icon = TYPE_ICONS[data.nodeType] ?? Server;
  const [showInfo, setShowInfo] = useState(false);

  const impactClass =
    data.impactState === 'ROOT'
      ? 'node-card--root'
      : data.impactState === 'CRITICAL'
        ? 'node-card--critical'
        : data.impactState === 'DEGRADED'
          ? 'node-card--degraded'
          : data.inCycle
            ? 'node-card--cycle'
            : '';

  const statusBadgeClass =
    data.status === 'DOWN'
      ? 'badge--down'
      : data.status === 'DEGRADED'
        ? 'badge--degraded'
        : 'badge--healthy';
  
  const connectionClass = data.connectionState ? `node-card--${data.connectionState}` : '';

  return (
    <div className={`node-card ${impactClass} ${connectionClass} ${selected ? 'node-card--selected' : ''}`}>
      <Handle type="target" position={Position.Top} className="node-handle" />
      <NodeToolbar isVisible={showInfo} position={Position.Top} offset={8}>
        <div className="node-tooltip">
          <div className="node-tooltip__title">{data.label}</div>
          <div className="node-tooltip__meta">
            Type: {data.nodeType} • Status: {data.status}
          </div>
          <div className='node-tooltip__section'>
            <div className='node-tooltip__label'>Previous (Dependencies):</div>
            {data.dependencies?.length ? (
              <ul className="node-tooltip__list">
                {data.dependencies.map((dep, idx) => (
                  <li key={idx}>
                    {dep.name} ({dep.type})
                  </li>
                ))}
              </ul>
            ) : (
              <div className="node-tooltip__empty">No dependencies</div>
            )}
          </div>

          <div className='node-tooltip__section'>
            <div className='node-tooltip__label'>Next (Dependents):</div>
            {data.dependents?.length ? (
              <ul className="node-tooltip__list">
                {data.dependents.map((dep, idx) => (
                  <li key={idx}>
                    {dep.name} ({dep.type})
                  </li>
                ))}
              </ul>
            ) : (
              <div className="node-tooltip__empty">No Dependents</div>
            )}
          </div>
        </div>
      </NodeToolbar>
      <div className="node-card__header">
        <span className='node-card__type'>
          <Icon size={14}/>
          {data.nodeType}
        </span>
        <div className='node-card__header-right'>
          <span className='node-card__info-icon nodrag' onMouseEnter={() => setShowInfo(true)} onMouseLeave={() => setShowInfo(false)}>
            <Info size={12} />
          </span>
          <span className={`badge ${statusBadgeClass}`}>{data.status}</span>
        </div>
      </div>

      <div className="node-card__title">{data.label}</div>

      {data.impactState ? (
        <div className="node-card__impact">
          {data.impactState === 'ROOT'
            ? 'FAILURE SOURCE'
            : `${data.impactState} (Hop ${data.impactDepth ?? '?'})`}
        </div>
      ) : (
        data.inCycle && (
          <div className="node-card__cycle">CIRCULAR DEPENDENCY (SCC)</div>
        )
      )}

      <Handle type="source" position={Position.Bottom} className="node-handle" />
    </div>
  );
}

