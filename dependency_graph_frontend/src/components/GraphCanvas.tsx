import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Connection,
  type Edge,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import { useEffect } from 'react';
import { layoutGraph } from '../layout';
import { BlastRadiusReport, DependencyDto, GraphAuditReport, ServiceDto } from '../types';
import { ServiceFlowNode, ServiceNodeCard } from './ServiceNodeCard';

const nodeTypes = { serviceNode: ServiceNodeCard };

interface GraphCanvasProps {
  services: ServiceDto[];
  dependencies: DependencyDto[];
  activeImpact: BlastRadiusReport | null;
  auditReport: GraphAuditReport | null;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onConnectNodes: (sourceId: string, targetId: string) => void;
}

export function GraphCanvas({
  services,
  dependencies,
  activeImpact,
  auditReport,
  selectedNodeId,
  onSelectNode,
  onConnectNodes,
}: GraphCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<ServiceFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  useEffect(() => {
    const impactLookup = new Map<
      string,
      { level: 'ROOT' | 'CRITICAL' | 'DEGRADED'; depth?: number }
    >();

    if (activeImpact) {
      for (const rootId of activeImpact.rootNodeIds) {
        impactLookup.set(rootId, { level: 'ROOT', depth: 0 });
      }
      for (const item of activeImpact.impactedNodes) {
        impactLookup.set(item.node.id, { level: item.impactLevel, depth: item.depth });
      }
    }

    const cycleNodeIds = new Set<string>();
    if (auditReport && !auditReport.valid) {
      for (const scc of auditReport.sccs) {
        if (scc.isCyclic) {
          for (const n of scc.nodes) {
            cycleNodeIds.add(n.id);
          }
        }
      }
    }

    const nameById = new Map(services.map((s) => [s.id, s.name]));

    // for highlight nodes related to selected node
    const incomingNodeIds = new Set<string>();
    const outgoingNodeIds = new Set<string>();
    if(selectedNodeId) {
      for (const d of dependencies) {
        if (d.targetServiceId === selectedNodeId) {
          incomingNodeIds.add(d.sourceServiceId);
        }
        if (d.sourceServiceId === selectedNodeId) {
          outgoingNodeIds.add(d.targetServiceId);
        }
      }  
    }

    const rawNodes: ServiceFlowNode[] = services.map((s) => {
      const imp = impactLookup.get(s.id);
      const connectionState = !selectedNodeId || s.id === selectedNodeId ? null : incomingNodeIds.has(s.id) ? 'incoming' : outgoingNodeIds.has(s.id) ? 'outgoing' : 'dimmed';
      const nodeDependencies = dependencies
        .filter((d) => d.targetServiceId === s.id)
        .map((d) => ({
          name: nameById.get(d.sourceServiceId) ?? d.sourceServiceId,
          type: d.dependencyType,
        }));
      const nodeDependents = dependencies
        .filter((d) => d.sourceServiceId === s.id)
        .map((d) => ({
          name: nameById.get(d.targetServiceId) ?? d.targetServiceId,
          type: d.dependencyType,
        }));

      return {
        id: s.id,
        type: 'serviceNode',
        position: { x: 0, y: 0 },
        data: {
          label: s.name,
          nodeType: s.type,
          status: s.status,
          impactState: imp?.level ?? null,
          impactDepth: imp?.depth,
          inCycle: cycleNodeIds.has(s.id),
          dependencies: nodeDependencies,
          dependents: nodeDependents,
          connectionState,
        },
      };
    });

    const rawEdges: Edge[] = dependencies.map((d) => {
      const sourceImpacted = impactLookup.has(d.sourceServiceId);
      const targetImpacted = impactLookup.has(d.targetServiceId);
      const isIncoming = Boolean(selectedNodeId && d.targetServiceId === selectedNodeId);
      const isOutgoing = Boolean(selectedNodeId && d.sourceServiceId === selectedNodeId);
      const isDimmed = Boolean(selectedNodeId && !isIncoming && !isOutgoing);
      const isHot = sourceImpacted && targetImpacted;
      const isCycleEdge =
        cycleNodeIds.has(d.sourceServiceId) && cycleNodeIds.has(d.targetServiceId);
      const strokeColor = isIncoming
      ? '#22d3ee'
      : isOutgoing
        ? '#f472b6'
        : isHot
          ? '#ef4444'
          : isCycleEdge
            ? '#c084fc'
            : d.dependencyType === 'SOFT'
              ? '#94a3b8'
              : '#60a5fa';

      return {
        id: d.id,
        type: 'smoothstep',
        source: d.sourceServiceId,
        target: d.targetServiceId,
        label: d.redundancyGroup ? `${d.dependencyType} (${d.redundancyGroup})` : d.dependencyType,
        animated: isHot || isCycleEdge,
        zIndex: isIncoming || isOutgoing ? 20 : 10,
        style: {
          stroke: strokeColor,
          strokeWidth: isIncoming || isOutgoing || isHot || isCycleEdge ? 3.5 : 2.5,
          strokeDasharray: d.dependencyType === 'SOFT' ? '6 4' : undefined,
          opacity: isDimmed ? 0.18 : 1,
        },
        labelStyle: {
          fill: '#f1f5f9',
          fontSize: 11,
          fontWeight: 600,
          opacity: isDimmed ? 0.18 : 1,
        },
        labelBgStyle: {
          fill: '#0f172a',
          fillOpacity: isDimmed? 0.18 : 0.9,
        },
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 4,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
          width: 18,
          height: 18,
        },
      };
    });

    const layouted = layoutGraph(rawNodes, rawEdges);
    setNodes(layouted.nodes);
    setEdges(layouted.edges);
  }, [services, dependencies, activeImpact, auditReport, selectedNodeId, setNodes, setEdges]);

  const handleConnect = (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    onConnectNodes(connection.source, connection.target);
  };

  return (
    <main className="canvas-wrap">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onNodeClick={(_, node) => onSelectNode(node.id)}
        onPaneClick={() => onSelectNode(null)}
        fitView
      >
        <Background color="#1e293b" gap={20} />
        <Controls />
        <MiniMap
          nodeColor={(n) => {
            const impact = (n.data as ServiceFlowNode['data'] | undefined)?.impactState;
            if (impact === 'ROOT' || impact === 'CRITICAL') return '#ef4444';
            if (impact === 'DEGRADED') return '#f59e0b';
            return '#3b82f6';
          }}
          maskColor="rgba(11, 16, 32, 0.75)"
        />
      </ReactFlow>
    </main>
  );
}

