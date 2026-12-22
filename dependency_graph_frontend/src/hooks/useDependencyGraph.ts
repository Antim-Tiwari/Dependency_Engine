import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { API_BASE_URL, api } from '../api';
import {
  BlastRadiusReport,
  DependencyDto,
  DependencyType,
  GraphAuditReport,
  GraphUpdatedPayload,
  ImpactPropagatedPayload,
  NodeType,
  ServiceDto,
  ServiceEventType,
} from '../types';

export function useDependencyGraph() {
  const [services, setServices] = useState<ServiceDto[]>([]);
  const [dependencies, setDependencies] = useState<DependencyDto[]>([]);
  const [graphVersion, setGraphVersion] = useState<number>(0);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeImpact, setActiveImpact] = useState<BlastRadiusReport | null>(null);
  const [auditReport, setAuditReport] = useState<GraphAuditReport | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [feed, setFeed] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const appendFeed = useCallback((line: string) => {
    setFeed((prev: any) => [`[${new Date().toLocaleTimeString()}] ${line}`, ...prev].slice(0, 30));
  }, []);

  const fetchGraph = useCallback(async () => {
    try {
      const data = await api.getFullGraph();
      setServices(data.nodes);
      setDependencies(data.edges);
      setGraphVersion(data.version);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void fetchGraph();
  }, [fetchGraph]);

  useEffect(() => {
    const socket = io(API_BASE_URL, { transports: ['websocket', 'polling'] });

    socket.on('connect', () => setWsConnected(true));
    socket.on('disconnect', () => setWsConnected(false));

    socket.on('graph.updated', (payload: GraphUpdatedPayload) => {
      setGraphVersion(payload.graphVersion);
      appendFeed(`v${payload.graphVersion}: ${payload.reason}`);
      void fetchGraph();
    });

    socket.on('impact.propagated', (payload: ImpactPropagatedPayload) => {
      setGraphVersion(payload.graphVersion);
      setActiveImpact(payload.impact);
      const count = payload.impact?.totalImpacted ?? 0;
      appendFeed(
        `${payload.eventType} on ${payload.serviceName} -> ${count} impacted (v${payload.graphVersion})`,
      );
      void fetchGraph();
    });

    return () => {
      socket.disconnect();
    };
  }, [appendFeed, fetchGraph]);

  const addService = useCallback(
    async (name: string, type: NodeType) => {
      try {
        setErrorMsg(null);
        await api.createService({ name, type });
        await fetchGraph();
        return true;
      } catch (err) {
        setErrorMsg((err as Error).message);
        return false;
      }
    },
    [fetchGraph],
  );

  const addDependency = useCallback(
    async (payload: {
      sourceServiceId: string;
      targetServiceId: string;
      dependencyType: DependencyType;
      redundancyGroup?: string;
    }) => {
      try {
        setErrorMsg(null);
        await api.createDependency(payload);
        await fetchGraph();
        return true;
      } catch (err) {
        setErrorMsg((err as Error).message);
        return false;
      }
    },
    [fetchGraph],
  );

  const simulateFailure = useCallback(async (serviceId: string) => {
    try {
      setErrorMsg(null);
      const report = await api.simulateFailure([serviceId]);
      setActiveImpact(report);
      setInfoMsg(
        `Simulated failure: ${report.totalImpacted} impacted (${report.criticalCount} critical, ${report.degradedCount} degraded)`,
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }, []);

  const reportEvent = useCallback(
    async (serviceId: string, eventType: ServiceEventType) => {
      try {
        setErrorMsg(null);
        const res = await api.reportEvent({ serviceId, eventType });
        setInfoMsg(`Event ${eventType} queued (job ${res.jobId ?? 'inline'})`);
        if (eventType === 'SERVICE_RECOVERED') {
          setActiveImpact(null);
        }
      } catch (err) {
        setErrorMsg((err as Error).message);
      }
    },
    [],
  );

  const deleteService = useCallback(
    async (serviceId: string) => {
      try {
        setErrorMsg(null);
        await api.deleteService(serviceId);
        setSelectedNodeId(null);
        setActiveImpact(null);
        await fetchGraph();
      } catch (err) {
        setErrorMsg((err as Error).message);
      }
    },
    [fetchGraph],
  );

  const validateGraph = useCallback(async () => {
    try {
      const res = await api.validateGraph();
      setInfoMsg(
        res.valid ? 'Graph is a valid DAG (0 cycles).' : `Cycles found: ${res.cycles.length}`,
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }, []);

  const showTopologicalOrder = useCallback(async () => {
    try {
      const order = await api.getTopologicalOrder();
      setInfoMsg(`Startup order: ${order.map((s) => s.name).join(' → ')}`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }, []);

  const showCriticality = useCallback(async () => {
    try {
      const ranking = await api.getCriticality();
      const top = ranking
        .slice(0, 3)
        .map((r) => `${r.node.name} (${r.score})`)
        .join(', ');
      setInfoMsg(`Top critical: ${top || 'N/A'}`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }, []);

  const clearImpact = useCallback(() => {
    setActiveImpact(null);
    setAuditReport(null);
    setInfoMsg(null);
  }, []);

  const runAudit = useCallback(async () => {
    try {
      setErrorMsg(null);
      const report = await api.auditGraph();
      setAuditReport(report);
      setInfoMsg(
        report.valid
          ? 'Audit passed: 0 cycles detected.'
          : `Audit found ${report.cycles.length} cycle(s) across ${report.sccs.filter((s) => s.isCyclic).length} SCC(s).`,
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  }, []);

  const importGraphJson = useCallback(
    async (
      rawJson: string,
      options: { allowCycles: boolean; replaceExisting: boolean },
    ): Promise<boolean> => {
      try {
        setErrorMsg(null);
        const cleaned = rawJson
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, '');
        const parsed = JSON.parse(cleaned) as {
          nodes?: Array<{ name: string; type?: NodeType }>;
          edges?: Array<{ sourceName: string; targetName: string; dependencyType?: DependencyType }>;
          spans?: unknown[];
          resourceSpans?: unknown[];
        };

        const isOtel = Array.isArray(parsed.spans) || Array.isArray(parsed.resourceSpans);
        const res = isOtel
          ? await api.ingestTraces({
              spans: parsed.spans,
              resourceSpans: parsed.resourceSpans,
            })
          : await api.importGraph({
              nodes: parsed.nodes ?? [],
              edges: parsed.edges ?? [],
              allowCycles: options.allowCycles,
              replaceExisting: options.replaceExisting,
            });
        setAuditReport(res.audit);
        await fetchGraph();
        setInfoMsg(
          `Imported +${res.nodesCreated} nodes, +${res.edgesCreated} edges (v${res.graphVersion}).`,
        );
        return true;
      } catch (err) {
        setErrorMsg((err as Error).message);
        return false;
      }
    },
    [fetchGraph],
  );

  const deleteDependencyByPair = useCallback(
    async (sourceId: string, targetId: string) => {
      const match = dependencies.find(
        (d) => d.sourceServiceId === sourceId && d.targetServiceId === targetId,
      );
      if (!match) return;
      try {
        setErrorMsg(null);
        await api.deleteDependency(match.id);
        await fetchGraph();
        const report = await api.auditGraph();
        setAuditReport(report);
        setInfoMsg(
          report.valid
            ? 'Cycle broken! Graph is now a clean DAG.'
            : `Edge removed. ${report.cycles.length} cycle(s) remaining.`,
        );
      } catch (err) {
        setErrorMsg((err as Error).message);
      }
    },
    [dependencies, fetchGraph],
  );

  return {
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
  };
}
