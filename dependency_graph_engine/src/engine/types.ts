export type NodeType = 'DATABASE' | 'SERVICE' | 'QUEUE' | 'CLIENT' | 'EXTERNAL';

export type NodeStatus = 'HEALTHY' | 'DEGRADED' | 'DOWN';

export type DependencyType = 'HARD' | 'SOFT';

export interface ServiceNode {
  id: string;
  name: string;
  type: NodeType;
  status: NodeStatus;
  metadata?: Record<string, unknown>;
}

/**
 * Directed edge: `sourceId` -> `targetId` means `targetId` depends on `sourceId`.
 * Failures in `sourceId` propagate downstream to `targetId`.
 */
export interface DependencyEdge {
  sourceId: string;
  targetId: string;
  type: DependencyType;
  /**
   * Optional group name for alternative/redundant dependencies into the same target.
   * Example: Order Service depends on PaymentA and PaymentB both in group "payment".
   * Order Service only suffers a CRITICAL impact if ALL providers in the group fail.
   */
  redundancyGroup?: string;
}

export type ImpactLevel = 'CRITICAL' | 'DEGRADED';

export interface ImpactedNode {
  node: ServiceNode;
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

export interface DependencyReport {
  nodeId: string;
  direct: ServiceNode[];
  transitive: ServiceNode[];
}

export interface RootCauseCandidate {
  node: ServiceNode;
  coversCount: number;
  coveredFailedIds: string[];
  distanceSum: number;
}

export interface CriticalityScore {
  node: ServiceNode;
  downstreamCount: number;
  hardDownstreamCount: number;
  score: number;
}

export interface StronglyConnectedComponent {
  id: string;
  nodes: ServiceNode[];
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
