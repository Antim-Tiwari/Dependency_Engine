export type NodeType = 'DATABASE' | 'SERVICE' | 'QUEUE' | 'CLIENT' | 'EXTERNAL';
export type NodeStatus = 'HEALTHY' | 'DEGRADED' | 'DOWN';
export type DependencyType = 'HARD' | 'SOFT';
export type ImpactLevel = 'CRITICAL' | 'DEGRADED';
export type ServiceEventType = 'SERVICE_DOWN' | 'SERVICE_DEGRADED' | 'SERVICE_RECOVERED';

export interface ServiceDto {
  id: string;
  name: string;
  type: NodeType;
  status: NodeStatus;
  metadata?: Record<string, unknown> | null;
}

export interface DependencyDto {
  id: string;
  sourceServiceId: string;
  targetServiceId: string;
  dependencyType: DependencyType;
  redundancyGroup?: string | null;
}

export interface FullGraphResponse {
  version: number;
  nodes: ServiceDto[];
  edges: DependencyDto[];
}

export interface ImpactedNode {
  node: ServiceDto;
  depth: number;
  impactLevel: ImpactLevel;
  path: string[];
}

export interface BlastRadiusReport {
  rootNodeIds: string[];
  totalImpacted: number;
  criticalCount: number;
  degradedCount: number;
  byDepth: Record<number, ImpactedNode[]>;
  impactedNodes: ImpactedNode[];
}

export interface CriticalityScore {
  node: ServiceDto;
  downstreamCount: number;
  hardDownstreamCount: number;
  score: number;
}

export interface ImpactPropagatedPayload {
  eventId: string;
  serviceId: string;
  serviceName: string;
  eventType: ServiceEventType;
  graphVersion: number;
  impact: BlastRadiusReport | null;
  timestamp: string;
}

export interface GraphUpdatedPayload {
  graphVersion: number;
  reason: string;
  timestamp: string;
}

export interface StronglyConnectedComponent {
  id: string;
  nodes: ServiceDto[];
  isCyclic: boolean;
}

export interface CycleBreakSuggestion {
  sourceId: string;
  targetId: string;
  sccId: string;
  sccSize: number;
  score: number;
  reason: string;
}

export interface GraphAuditReport {
  valid: boolean;
  cycles: string[][];
  sccs: StronglyConnectedComponent[];
  condensationOrder: StronglyConnectedComponent[];
  breakSuggestions: CycleBreakSuggestion[];
}

