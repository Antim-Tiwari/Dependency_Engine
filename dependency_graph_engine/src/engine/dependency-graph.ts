import {
  CyclicDependencyError,
  DuplicateEdgeError,
  DuplicateNodeError,
  NodeNotFoundError,
  SelfDependencyError,
} from './errors';
import {
  BlastRadiusReport,
  CriticalityScore,
  CycleBreakSuggestion,
  DependencyEdge,
  DependencyReport,
  GraphAuditReport,
  ImpactLevel,
  ImpactedNode,
  RootCauseCandidate,
  ServiceNode,
  StronglyConnectedComponent,
} from './types';

export interface AddEdgeOptions {
  /**
   * When true, skips cycle detection on insert.
   * Useful when loading external/unvalidated graphs to inspect with `detectCycles()`.
   */
  skipCycleCheck?: boolean;
}

export class DependencyGraph {
  private readonly nodes = new Map<string, ServiceNode>();
  /** sourceId -> Map<targetId, DependencyEdge> */
  private readonly downstream = new Map<string, Map<string, DependencyEdge>>();
  /** targetId -> Map<sourceId, DependencyEdge> */
  private readonly upstream = new Map<string, Map<string, DependencyEdge>>();
  private version = 0;

  getVersion(): number {
    return this.version;
  }

  // ---------------------------------------------------------------------------
  // Node CRUD
  // ---------------------------------------------------------------------------

  addNode(node: ServiceNode): ServiceNode {
    if (this.nodes.has(node.id)) {
      throw new DuplicateNodeError(node.id);
    }

    const stored: ServiceNode = {
      ...node,
      metadata: node.metadata ? { ...node.metadata } : undefined,
    };
    this.nodes.set(stored.id, stored);
    this.downstream.set(stored.id, new Map());
    this.upstream.set(stored.id, new Map());
    this.version++;
    return stored;
  }

  getNode(nodeId: string): ServiceNode {
    const node = this.nodes.get(nodeId);
    if (!node) {
      throw new NodeNotFoundError(nodeId);
    }
    return node;
  }

  hasNode(nodeId: string): boolean {
    return this.nodes.has(nodeId);
  }

  getAllNodes(): ServiceNode[] {
    return Array.from(this.nodes.values());
  }

  updateNodeStatus(nodeId: string, status: ServiceNode['status']): ServiceNode {
    const node = this.getNode(nodeId);
    node.status = status;
    this.version++;
    return node;
  }

  removeNode(nodeId: string): void {
    if (!this.nodes.has(nodeId)) {
      throw new NodeNotFoundError(nodeId);
    }

    // Remove outgoing edges from nodeId
    const outgoing = this.downstream.get(nodeId);
    if (outgoing) {
      for (const targetId of outgoing.keys()) {
        this.upstream.get(targetId)?.delete(nodeId);
      }
    }

    // Remove incoming edges into nodeId
    const incoming = this.upstream.get(nodeId);
    if (incoming) {
      for (const sourceId of incoming.keys()) {
        this.downstream.get(sourceId)?.delete(nodeId);
      }
    }

    this.downstream.delete(nodeId);
    this.upstream.delete(nodeId);
    this.nodes.delete(nodeId);
    this.version++;
  }

  // ---------------------------------------------------------------------------
  // Edge CRUD
  // ---------------------------------------------------------------------------

  addEdge(edge: DependencyEdge, options: AddEdgeOptions = {}): DependencyEdge {
    if (!this.nodes.has(edge.sourceId)) {
      throw new NodeNotFoundError(edge.sourceId);
    }
    if (!this.nodes.has(edge.targetId)) {
      throw new NodeNotFoundError(edge.targetId);
    }
    if (edge.sourceId === edge.targetId) {
      throw new SelfDependencyError(edge.sourceId);
    }

    const outgoing = this.downstream.get(edge.sourceId)!;
    if (outgoing.has(edge.targetId)) {
      throw new DuplicateEdgeError(edge.sourceId, edge.targetId);
    }

    if (!options.skipCycleCheck) {
      const cycle = this.wouldCreateCycle(edge.sourceId, edge.targetId);
      if (cycle) {
        throw new CyclicDependencyError(cycle);
      }
    }

    const stored: DependencyEdge = { ...edge };
    outgoing.set(edge.targetId, stored);
    this.upstream.get(edge.targetId)!.set(edge.sourceId, stored);
    this.version++;
    return stored;
  }

  removeEdge(sourceId: string, targetId: string): boolean {
    const outgoing = this.downstream.get(sourceId);
    if (!outgoing || !outgoing.has(targetId)) {
      return false;
    }
    outgoing.delete(targetId);
    this.upstream.get(targetId)?.delete(sourceId);
    this.version++;
    return true;
  }

  getAllEdges(): DependencyEdge[] {
    const edges: DependencyEdge[] = [];
    for (const map of this.downstream.values()) {
      for (const edge of map.values()) {
        edges.push(edge);
      }
    }
    return edges;
  }

  // ---------------------------------------------------------------------------
  // Cycle Detection & Topological Sort
  // ---------------------------------------------------------------------------

  /**
   * Checks whether adding `sourceId -> targetId` would create a cycle.
   * Returns the cycle path `[sourceId, targetId, ..., sourceId]` if so, else null.
   */
  wouldCreateCycle(sourceId: string, targetId: string): string[] | null {
    if (sourceId === targetId) {
      return [sourceId, targetId];
    }

    // BFS from targetId downstream to see if sourceId is reachable
    const queue: string[] = [targetId];
    const visited = new Set<string>([targetId]);
    const parent = new Map<string, string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      const neighbors = this.downstream.get(current);
      if (!neighbors) continue;

      for (const next of neighbors.keys()) {
        if (next === sourceId) {
          // Reconstruct path: sourceId -> targetId -> ... -> current -> sourceId
          const path: string[] = [sourceId];
          let step: string | undefined = current;
          const tail: string[] = [];
          while (step !== undefined) {
            tail.push(step);
            step = parent.get(step);
          }
          tail.reverse();
          return [...path, ...tail, sourceId];
        }

        if (!visited.has(next)) {
          visited.add(next);
          parent.set(next, current);
          queue.push(next);
        }
      }
    }

    return null;
  }

  /**
   * Scans the entire graph using 3-color DFS and returns all detected cycle paths.
   */
  detectCycles(): string[][] {
    const UNVISITED = 0;
    const VISITING = 1;
    const VISITED = 2;

    const state = new Map<string, number>();
    for (const id of this.nodes.keys()) {
      state.set(id, UNVISITED);
    }

    const cycles: string[][] = [];
    const stack: string[] = [];

    const dfs = (nodeId: string): void => {
      state.set(nodeId, VISITING);
      stack.push(nodeId);

      const neighbors = this.downstream.get(nodeId);
      if (neighbors) {
        for (const nextId of neighbors.keys()) {
          const nextState = state.get(nextId);
          if (nextState === VISITING) {
            const cycleStart = stack.indexOf(nextId);
            cycles.push([...stack.slice(cycleStart), nextId]);
          } else if (nextState === UNVISITED) {
            dfs(nextId);
          }
        }
      }

      stack.pop();
      state.set(nodeId, VISITED);
    };

    for (const id of this.nodes.keys()) {
      if (state.get(id) === UNVISITED) {
        dfs(id);
      }
    }

    return cycles;
  }

  /**
   * Computes a valid startup/deployment order using Kahn's algorithm.
   * Providers appear before their dependents.
   */
  getTopologicalOrder(): ServiceNode[] {
    const inDegree = new Map<string, number>();
    const queue: string[] = [];

    for (const id of this.nodes.keys()) {
      const deg = this.upstream.get(id)?.size ?? 0;
      inDegree.set(id, deg);
      if (deg === 0) {
        queue.push(id);
      }
    }

    const order: ServiceNode[] = [];

    while (queue.length > 0) {
      const current = queue.shift()!;
      order.push(this.nodes.get(current)!);

      const neighbors = this.downstream.get(current);
      if (!neighbors) continue;

      for (const next of neighbors.keys()) {
        const updated = (inDegree.get(next) ?? 0) - 1;
        inDegree.set(next, updated);
        if (updated === 0) {
          queue.push(next);
        }
      }
    }

    if (order.length !== this.nodes.size) {
      const cycles = this.detectCycles();
      throw new CyclicDependencyError(cycles[0] ?? []);
    }

    return order;
  }

  // ---------------------------------------------------------------------------
  // Blast Radius, Impact Analysis & Failure Simulation
  // ---------------------------------------------------------------------------

  getBlastRadius(nodeId: string): BlastRadiusReport {
    return this.simulateFailure([nodeId]);
  }

  /**
   * Non-destructive "what-if" simulation for one or more simultaneously failing nodes.
   * Respects HARD vs SOFT dependencies and `redundancyGroup` alternatives.
   */
  simulateFailure(nodeIds: string | string[]): BlastRadiusReport {
    const rootIds = Array.isArray(nodeIds) ? [...new Set(nodeIds)] : [nodeIds];
    for (const id of rootIds) {
      this.getNode(id); // Validate existence
    }

    const failedSet = new Set<string>(rootIds);
    const impactMap = new Map<string, ImpactedNode>();
    const queue: Array<{ id: string; depth: number; level: ImpactLevel; path: string[] }> = [];

    for (const rootId of rootIds) {
      queue.push({ id: rootId, depth: 0, level: 'CRITICAL', path: [rootId] });
    }

    while (queue.length > 0) {
      const current = queue.shift()!;
      const outgoing = this.downstream.get(current.id);
      if (!outgoing) continue;

      for (const [targetId, edge] of outgoing.entries()) {
        if (failedSet.has(targetId)) {
          continue; // Already one of the root failing nodes
        }

        const nextLevel = this.computeEdgeImpact(targetId, edge, current.level, failedSet, impactMap);
        const nextDepth = current.depth + 1;
        const existing = impactMap.get(targetId);

        const shouldUpdate =
          !existing ||
          (existing.impactLevel === 'DEGRADED' && nextLevel === 'CRITICAL') ||
          (existing.impactLevel === nextLevel && nextDepth < existing.depth);

        if (shouldUpdate) {
          const updated: ImpactedNode = {
            node: this.nodes.get(targetId)!,
            depth: nextDepth,
            impactLevel: nextLevel,
            path: [...current.path, targetId],
          };
          impactMap.set(targetId, updated);
          queue.push({
            id: targetId,
            depth: nextDepth,
            level: nextLevel,
            path: updated.path,
          });
        }
      }
    }

    const impactedNodes = Array.from(impactMap.values()).sort(
      (a, b) => a.depth - b.depth || a.node.id.localeCompare(b.node.id),
    );

    const byDepth: Record<number, ImpactedNode[]> = {};
    let criticalCount = 0;
    let degradedCount = 0;

    for (const item of impactedNodes) {
      if (!byDepth[item.depth]) {
        byDepth[item.depth] = [];
      }
      byDepth[item.depth].push(item);
      if (item.impactLevel === 'CRITICAL') {
        criticalCount++;
      } else {
        degradedCount++;
      }
    }

    return {
      rootNodeIds: rootIds,
      totalImpacted: impactedNodes.length,
      criticalCount,
      degradedCount,
      byDepth,
      impactedNodes,
    };
  }

  private computeEdgeImpact(
    targetId: string,
    edge: DependencyEdge,
    sourceLevel: ImpactLevel,
    rootFailedSet: Set<string>,
    impactMap: Map<string, ImpactedNode>,
  ): ImpactLevel {
    if (edge.type === 'SOFT' || sourceLevel === 'DEGRADED') {
      return 'DEGRADED';
    }

    if (!edge.redundancyGroup) {
      return 'CRITICAL';
    }

    // Check if ALL providers in this redundancy group are critically down
    const incoming = this.upstream.get(targetId);
    if (!incoming) return 'CRITICAL';

    for (const [providerId, providerEdge] of incoming.entries()) {
      if (providerEdge.redundancyGroup !== edge.redundancyGroup) {
        continue;
      }
      const isCriticallyDown =
        rootFailedSet.has(providerId) ||
        impactMap.get(providerId)?.impactLevel === 'CRITICAL';

      if (!isCriticallyDown) {
        return 'DEGRADED'; // At least one alternative in the group is still up
      }
    }

    return 'CRITICAL';
  }

  // ---------------------------------------------------------------------------
  // Upstream Dependencies & Root Cause Analysis
  // ---------------------------------------------------------------------------

  getDependencies(nodeId: string): DependencyReport {
    this.getNode(nodeId);

    const visited = new Set<string>([nodeId]);
    const queue: Array<{ id: string; depth: number }> = [{ id: nodeId, depth: 0 }];
    const direct: ServiceNode[] = [];
    const transitive: ServiceNode[] = [];

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      const incoming = this.upstream.get(id);
      if (!incoming) continue;

      for (const sourceId of incoming.keys()) {
        if (visited.has(sourceId)) continue;
        visited.add(sourceId);

        const node = this.nodes.get(sourceId)!;
        if (depth === 0) {
          direct.push(node);
        } else {
          transitive.push(node);
        }
        queue.push({ id: sourceId, depth: depth + 1 });
      }
    }

    return { nodeId, direct, transitive };
  }

  /**
   * Given a set of failing nodes, walks upstream to find common ancestors
   * that could be the shared root cause, ranked by coverage and proximity.
   */
  findRootCauses(failedNodeIds: string[]): RootCauseCandidate[] {
    const uniqueFailed = [...new Set(failedNodeIds)];
    for (const id of uniqueFailed) {
      this.getNode(id);
    }

    if (uniqueFailed.length === 0) {
      return [];
    }

    // Map<candidateId, Map<failedId, minDistance>>
    const coverage = new Map<string, Map<string, number>>();

    for (const failedId of uniqueFailed) {
      const distMap = new Map<string, number>([[failedId, 0]]);
      const queue: string[] = [failedId];

      while (queue.length > 0) {
        const current = queue.shift()!;
        const currentDist = distMap.get(current)!;
        const incoming = this.upstream.get(current);
        if (!incoming) continue;

        for (const sourceId of incoming.keys()) {
          if (!distMap.has(sourceId)) {
            distMap.set(sourceId, currentDist + 1);
            queue.push(sourceId);
          }
        }
      }

      for (const [ancestorId, dist] of distMap.entries()) {
        if (!coverage.has(ancestorId)) {
          coverage.set(ancestorId, new Map());
        }
        coverage.get(ancestorId)!.set(failedId, dist);
      }
    }

    const candidates: RootCauseCandidate[] = [];
    for (const [candidateId, coveredMap] of coverage.entries()) {
      let distanceSum = 0;
      for (const d of coveredMap.values()) {
        distanceSum += d;
      }
      candidates.push({
        node: this.nodes.get(candidateId)!,
        coversCount: coveredMap.size,
        coveredFailedIds: Array.from(coveredMap.keys()),
        distanceSum,
      });
    }

    return candidates.sort(
      (a, b) =>
        b.coversCount - a.coversCount ||
        a.distanceSum - b.distanceSum ||
        a.node.id.localeCompare(b.node.id),
    );
  }

  /**
   * Ranks all nodes by how critical they are based on downstream blast radius.
   * Weight: CRITICAL downstream = 2 pts, DEGRADED downstream = 1 pt.
   */
  getCriticalityRanking(): CriticalityScore[] {
    const scores: CriticalityScore[] = [];

    for (const node of this.nodes.values()) {
      const report = this.getBlastRadius(node.id);
      const score = report.criticalCount * 2 + report.degradedCount;
      scores.push({
        node,
        downstreamCount: report.totalImpacted,
        hardDownstreamCount: report.criticalCount,
        score,
      });
    }

    return scores.sort(
      (a, b) => b.score - a.score || a.node.id.localeCompare(b.node.id),
    );
  }

  // ---------------------------------------------------------------------------
  // Tarjan's Strongly Connected Components (SCC) & Cycle-Breaking Audit
  // ---------------------------------------------------------------------------

  /**
   * Finds all Strongly Connected Components using Tarjan's algorithm.
   * Any SCC with > 1 node represents a circular dependency group.
   */
  getStronglyConnectedComponents(): StronglyConnectedComponent[] {
    let index = 0;
    const indices = new Map<string, number>();
    const lowlink = new Map<string, number>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const sccs: StronglyConnectedComponent[] = [];

    const strongConnect = (v: string): void => {
      indices.set(v, index);
      lowlink.set(v, index);
      index++;
      stack.push(v);
      onStack.add(v);

      const neighbors = this.downstream.get(v);
      if (neighbors) {
        for (const w of neighbors.keys()) {
          if (!indices.has(w)) {
            strongConnect(w);
            lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
          } else if (onStack.has(w)) {
            lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
          }
        }
      }

      if (lowlink.get(v) === indices.get(v)) {
        const componentNodes: ServiceNode[] = [];
        let w: string;
        do {
          w = stack.pop()!;
          onStack.delete(w);
          componentNodes.push(this.nodes.get(w)!);
        } while (w !== v);

        const isCyclic = componentNodes.length > 1;
        sccs.push({
          id: `scc-${sccs.length + 1}`,
          nodes: componentNodes,
          isCyclic,
        });
      }
    };

    for (const id of this.nodes.keys()) {
      if (!indices.has(id)) {
        strongConnect(id);
      }
    }

    return sccs;
  }

  /**
   * Condenses cyclic SCCs into supernodes and returns a valid topological
   * startup/deployment order even when cycles exist.
   */
  getCondensationTopologicalOrder(): StronglyConnectedComponent[] {
    const sccs = this.getStronglyConnectedComponents();
    const nodeToScc = new Map<string, number>();
    sccs.forEach((scc, idx) => {
      for (const n of scc.nodes) {
        nodeToScc.set(n.id, idx);
      }
    });

    const adj = new Map<number, Set<number>>();
    const inDegree = new Array<number>(sccs.length).fill(0);
    for (let i = 0; i < sccs.length; i++) {
      adj.set(i, new Set());
    }

    for (const edge of this.getAllEdges()) {
      const u = nodeToScc.get(edge.sourceId)!;
      const v = nodeToScc.get(edge.targetId)!;
      if (u !== v && !adj.get(u)!.has(v)) {
        adj.get(u)!.add(v);
        inDegree[v]++;
      }
    }

    const queue: number[] = [];
    for (let i = 0; i < sccs.length; i++) {
      if (inDegree[i] === 0) queue.push(i);
    }

    const order: StronglyConnectedComponent[] = [];
    while (queue.length > 0) {
      const u = queue.shift()!;
      order.push(sccs[u]);
      for (const v of adj.get(u)!) {
        inDegree[v]--;
        if (inDegree[v] === 0) queue.push(v);
      }
    }

    return order;
  }

  /**
   * Suggests edges inside cyclic SCCs whose removal or conversion to async
   * events would break circular dependencies, ranked by impact.
   */
  suggestCycleBreaks(): CycleBreakSuggestion[] {
    const sccs = this.getStronglyConnectedComponents().filter((s) => s.isCyclic);
    const cycles = this.detectCycles();
    const suggestions: CycleBreakSuggestion[] = [];

    for (const scc of sccs) {
      const sccIds = new Set(scc.nodes.map((n) => n.id));
      const internalEdges: DependencyEdge[] = [];

      for (const node of scc.nodes) {
        const outgoing = this.downstream.get(node.id);
        if (!outgoing) continue;
        for (const edge of outgoing.values()) {
          if (sccIds.has(edge.targetId)) {
            internalEdges.push(edge);
          }
        }
      }

      for (const edge of internalEdges) {
        let cyclesBroken = 0;
        for (const cycle of cycles) {
          for (let i = 0; i < cycle.length - 1; i++) {
            if (cycle[i] === edge.sourceId && cycle[i + 1] === edge.targetId) {
              cyclesBroken++;
              break;
            }
          }
        }

        const inDegTarget = this.upstream.get(edge.targetId)?.size ?? 0;
        const score = cyclesBroken * 10 + (edge.type === 'SOFT' ? 3 : 0) + inDegTarget;
        suggestions.push({
          sourceId: edge.sourceId,
          targetId: edge.targetId,
          sccId: scc.id,
          sccSize: scc.nodes.length,
          score,
          reason: `Decouple ${edge.sourceId} -> ${edge.targetId} (breaks ${cyclesBroken} detected cycle(s) in ${scc.id})`,
        });
      }
    }

    return suggestions.sort((a, b) => b.score - a.score);
  }

  auditGraph(): GraphAuditReport {
    const cycles = this.detectCycles();
    const sccs = this.getStronglyConnectedComponents();
    const condensationOrder = this.getCondensationTopologicalOrder();
    const breakSuggestions = this.suggestCycleBreaks();

    return {
      valid: cycles.length === 0,
      cycles,
      sccs,
      condensationOrder,
      breakSuggestions,
    };
  }
}

