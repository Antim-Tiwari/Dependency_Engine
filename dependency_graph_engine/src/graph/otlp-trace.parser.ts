import { DependencyType, NodeType } from '../engine/types';
import { IngestTracesDto } from './graph.dto';

interface OtlpAttr {
  key?: string;
  value?: { stringValue?: string };
}

interface OtlpSpan {
  spanId?: string;
  parentSpanId?: string;
  attributes?: OtlpAttr[];
}

interface OtlpScopeSpan {
  spans?: OtlpSpan[];
}

interface OtlpResourceSpan {
  resource?: { attributes?: OtlpAttr[] };
  scopeSpans?: OtlpScopeSpan[];
}

function getAttr(attrs: OtlpAttr[] | undefined, key: string): string | undefined {
  return attrs?.find((a) => a.key === key)?.value?.stringValue;
}

function normalizeInfraName(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('postgres')) return 'PostgreSQL';
  if (lower.includes('redis')) return 'Redis';
  if (lower.includes('mongo')) return 'MongoDB';
  if (lower.includes('sqs')) return 'AWS SQS';
  if (lower.includes('kafka')) return 'Kafka';
  if (lower.includes('rabbit') || lower.includes('amqp')) return 'RabbitMQ';
  return raw;
}

export function extractGraphFromTraces(dto: IngestTracesDto): {
  nodes: Array<{ name: string; type: NodeType }>;
  edges: Array<{ sourceName: string; targetName: string; dependencyType: DependencyType }>;
} {
  const nodesMap = new Map<string, NodeType>();
  const edgesMap = new Map<string, { sourceName: string; targetName: string; dependencyType: DependencyType }>();

  const addNode = (name: string, type: NodeType) => {
    if (!nodesMap.has(name)) nodesMap.set(name, type);
  };

  // Remember direction: `sourceName` (provider/callee) -> `targetName` (consumer/caller)
  const addEdge = (sourceName: string, targetName: string, dependencyType: DependencyType) => {
    if (sourceName === targetName) return;
    const key = `${sourceName}->${targetName}`;
    if (!edgesMap.has(key)) {
      edgesMap.set(key, { sourceName, targetName, dependencyType });
    }
  };

  // 1. Simple span pairs: { caller, callee }
  for (const span of dto.spans ?? []) {
    addNode(span.caller, span.callerType ?? 'SERVICE');
    addNode(span.callee, span.calleeType ?? 'SERVICE');
    addEdge(span.callee, span.caller, span.dependencyType ?? 'HARD');
  }

  // 2. Standard OpenTelemetry OTLP `resourceSpans`
  const spanLookup = new Map<string, { serviceName: string; parentSpanId?: string; attrs?: OtlpAttr[] }>();
  for (const rs of (dto.resourceSpans ?? []) as OtlpResourceSpan[]) {
    const serviceName = getAttr(rs.resource?.attributes, 'service.name');
    if (!serviceName) continue;
    addNode(serviceName, 'SERVICE');

    for (const ss of rs.scopeSpans ?? []) {
      for (const sp of ss.spans ?? []) {
        if (!sp.spanId) continue;
        spanLookup.set(sp.spanId, {
          serviceName,
          parentSpanId: sp.parentSpanId,
          attrs: sp.attributes,
        });
      }
    }
  }

  for (const sp of spanLookup.values()) {
    if (sp.parentSpanId) {
      const parent = spanLookup.get(sp.parentSpanId);
      if (parent && parent.serviceName !== sp.serviceName) {
        // Parent called child -> child (provider) -> parent (consumer)
        addEdge(sp.serviceName, parent.serviceName, 'HARD');
      }
    }

    const dbSystem = getAttr(sp.attrs, 'db.system');
    if (dbSystem) {
      const dbName = normalizeInfraName(dbSystem);
      addNode(dbName, 'DATABASE');
      addEdge(dbName, sp.serviceName, dbName === 'Redis' ? 'SOFT' : 'HARD');
    }

    const msgSystem = getAttr(sp.attrs, 'messaging.system');
    if (msgSystem) {
      const queueName = normalizeInfraName(msgSystem);
      addNode(queueName, 'QUEUE');
      addEdge(queueName, sp.serviceName, 'HARD');
    }

    const peerService = getAttr(sp.attrs, 'peer.service');
    if (peerService) {
      addNode(peerService, 'EXTERNAL');
      addEdge(peerService, sp.serviceName, 'HARD');
    }
  }

  return {
    nodes: Array.from(nodesMap.entries()).map(([name, type]) => ({ name, type })),
    edges: Array.from(edgesMap.values()),
  };
}

