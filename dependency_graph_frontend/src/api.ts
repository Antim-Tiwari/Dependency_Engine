import {
  BlastRadiusReport,
  CriticalityScore,
  DependencyDto,
  DependencyType,
  FullGraphResponse,
  GraphAuditReport,
  NodeType,
  ServiceDto,
  ServiceEventType,
} from './types';

export const API_BASE_URL =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL ??
  'http://localhost:3000';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) message = body.message.join(', ');
      else if (body.message) message = body.message;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

export const api = {
  getFullGraph: () => request<FullGraphResponse>('/graph'),

  createService: (payload: { name: string; type: NodeType }) =>
    request<ServiceDto>('/services', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteService: (id: string) =>
    request<void>(`/services/${id}`, { method: 'DELETE' }),

  createDependency: (payload: {
    sourceServiceId: string;
    targetServiceId: string;
    dependencyType: DependencyType;
    redundancyGroup?: string;
  }) =>
    request<DependencyDto>('/dependencies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteDependency: (id: string) =>
    request<void>(`/dependencies/${id}`, { method: 'DELETE' }),

  simulateFailure: (serviceIds: string[]) =>
    request<BlastRadiusReport>('/graph/simulate-failure', {
      method: 'POST',
      body: JSON.stringify({ serviceIds }),
    }),

  reportEvent: (payload: { serviceId: string; eventType: ServiceEventType }) =>
    request<{ queued: boolean; jobId?: string }>('/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  validateGraph: () =>
    request<{ valid: boolean; cycles: string[][] }>('/graph/validate'),

  auditGraph: () => request<GraphAuditReport>('/graph/audit'),

  importGraph: (payload: {
    nodes: Array<{ name: string; type?: NodeType }>;
    edges: Array<{ sourceName: string; targetName: string; dependencyType?: DependencyType }>;
    allowCycles?: boolean;
    replaceExisting?: boolean;
  }) =>
    request<{
      nodesCreated: number;
      edgesCreated: number;
      graphVersion: number;
      audit: GraphAuditReport;
    }>('/graph/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  ingestTraces: (payload: { spans?: unknown[]; resourceSpans?: unknown[] }) =>
    request<{
      nodesCreated: number;
      edgesCreated: number;
      graphVersion: number;
      audit: GraphAuditReport;
    }>('/graph/ingest-traces', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTopologicalOrder: () => request<ServiceDto[]>('/graph/topological-order'),

  getCriticality: () => request<CriticalityScore[]>('/graph/criticality'),
};

