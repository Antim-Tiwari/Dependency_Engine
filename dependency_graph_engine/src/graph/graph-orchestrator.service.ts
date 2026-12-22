import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Queue } from 'bullmq';
import { CreationAttributes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { RedisCacheService } from '../cache/redis-cache.service';
import { EventsGateway } from '../events/events.gateway';
import { SERVICE_EVENTS_QUEUE, ServiceEventJobData } from '../events/events.constants';
import { DependencyGraph } from '../engine/dependency-graph';
import {
  CyclicDependencyError,
  DuplicateEdgeError,
  DuplicateNodeError,
  NodeNotFoundError,
  SelfDependencyError,
} from '../engine/errors';
import {
  BlastRadiusReport,
  CriticalityScore,
  DependencyReport,
  GraphAuditReport,
  NodeStatus,
  RootCauseCandidate,
  ServiceNode,
} from '../engine/types';
import { DependencyEntity } from '../entities/dependency.entity';
import { GraphVersionEntity } from '../entities/graph-version.entity';
import { ServiceEventEntity, ServiceEventType } from '../entities/service-event.entity';
import { ServiceEntity } from '../entities/service.entity';
import {
  CreateDependencyDto,
  CreateServiceDto,
  ImportGraphDto,
  IngestTracesDto,
  ReportEventDto,
} from './graph.dto';
import { extractGraphFromTraces } from './otlp-trace.parser';

export interface CachedResult<T> {
  data: T;
  cacheHit: boolean;
  graphVersion: number;
}

@Injectable()
export class GraphOrchestratorService {
  constructor(
    @InjectModel(ServiceEntity)
    private readonly serviceModel: typeof ServiceEntity,
    @InjectModel(DependencyEntity)
    private readonly dependencyModel: typeof DependencyEntity,
    @InjectModel(ServiceEventEntity)
    private readonly eventModel: typeof ServiceEventEntity,
    @InjectModel(GraphVersionEntity)
    private readonly versionModel: typeof GraphVersionEntity,
    private readonly cache: RedisCacheService,
    private readonly sequelize: Sequelize,
    @Optional() private readonly gateway?: EventsGateway,
    @Optional()
    @InjectQueue(SERVICE_EVENTS_QUEUE)
    private readonly eventQueue?: Queue<ServiceEventJobData>,
  ) {}

  // ---------------------------------------------------------------------------
  // Graph Loading & Versioning
  // ---------------------------------------------------------------------------

  async getCurrentVersion(): Promise<number> {
    const latest = await this.versionModel.findOne({
      order: [['version', 'DESC']],
    });
    return latest?.version ?? 0;
  }

  private async bumpVersion(reason: string): Promise<number> {
    const current = await this.getCurrentVersion();
    const next = current + 1;
    await this.versionModel.create({ version: next, reason });
    this.gateway?.emitGraphUpdated({
      graphVersion: next,
      reason,
      timestamp: new Date().toISOString(),
    });
    return next;
  }

  async buildEngineGraph(): Promise<{ graph: DependencyGraph; version: number }> {
    const [services, dependencies, version] = await Promise.all([
      this.serviceModel.findAll(),
      this.dependencyModel.findAll(),
      this.getCurrentVersion(),
    ]);

    const graph = new DependencyGraph();
    for (const s of services) {
      graph.addNode({
        id: s.id,
        name: s.name,
        type: s.type,
        status: s.status,
        metadata: s.metadata ?? undefined,
      });
    }

    for (const d of dependencies) {
      graph.addEdge(
        {
          sourceId: d.sourceServiceId,
          targetId: d.targetServiceId,
          type: d.dependencyType,
          redundancyGroup: d.redundancyGroup ?? undefined,
        },
        { skipCycleCheck: true },
      );
    }

    return { graph, version };
  }

  // ---------------------------------------------------------------------------
  // Services CRUD
  // ---------------------------------------------------------------------------

  async createService(dto: CreateServiceDto): Promise<ServiceEntity> {
    const existing = await this.serviceModel.findOne({ where: { name: dto.name } });
    if (existing) {
      throw new ConflictException(`Service "${dto.name}" already exists.`);
    }

    const saved = await this.serviceModel.create({
      name: dto.name,
      type: dto.type ?? 'SERVICE',
      status: dto.status ?? 'HEALTHY',
      metadata: dto.metadata ?? null,
    });

    await this.bumpVersion(`service:create:${saved.name}`);
    return saved;
  }

  async listServices(): Promise<ServiceEntity[]> {
    return this.serviceModel.findAll({ order: [['createdAt', 'ASC']] });
  }

  async getService(id: string): Promise<ServiceEntity> {
    const service = await this.serviceModel.findByPk(id);
    if (!service) {
      throw new NotFoundException(`Service "${id}" not found.`);
    }
    return service;
  }

  async updateServiceStatus(id: string, status: NodeStatus): Promise<ServiceEntity> {
    const service = await this.getService(id);
    service.status = status;
    const saved = await service.save();
    await this.bumpVersion(`service:status:${saved.name}:${status}`);
    return saved;
  }

  async deleteService(id: string): Promise<void> {
    const service = await this.getService(id);
    await service.destroy();
    await this.bumpVersion(`service:delete:${service.name}`);
  }

  // ---------------------------------------------------------------------------
  // Dependencies CRUD (with Cycle Detection)
  // ---------------------------------------------------------------------------

  async createDependency(dto: CreateDependencyDto): Promise<DependencyEntity> {
    const { graph } = await this.buildEngineGraph();

    try {
      graph.addEdge({
        sourceId: dto.sourceServiceId,
        targetId: dto.targetServiceId,
        type: dto.dependencyType ?? 'HARD',
        redundancyGroup: dto.redundancyGroup,
      });
    } catch (err) {
      this.rethrowAsHttp(err);
    }

    const saved = await this.dependencyModel.create({
      sourceServiceId: dto.sourceServiceId,
      targetServiceId: dto.targetServiceId,
      dependencyType: dto.dependencyType ?? 'HARD',
      redundancyGroup: dto.redundancyGroup ?? null,
    });

    await this.bumpVersion(`dependency:create:${dto.sourceServiceId}->${dto.targetServiceId}`);
    return saved;
  }

  async listDependencies(): Promise<DependencyEntity[]> {
    return this.dependencyModel.findAll({ order: [['createdAt', 'ASC']] });
  }

  async deleteDependency(id: string): Promise<void> {
    const dep = await this.dependencyModel.findByPk(id);
    if (!dep) {
      throw new NotFoundException(`Dependency "${id}" not found.`);
    }
    await dep.destroy();
    await this.bumpVersion(`dependency:delete:${dep.sourceServiceId}->${dep.targetServiceId}`);
  }

  // ---------------------------------------------------------------------------
  // Graph Analysis & Redis Caching
  // ---------------------------------------------------------------------------

  async getFullGraph(): Promise<{
    version: number;
    nodes: ServiceEntity[];
    edges: DependencyEntity[];
  }> {
    const [version, nodes, edges] = await Promise.all([
      this.getCurrentVersion(),
      this.listServices(),
      this.listDependencies(),
    ]);
    return { version, nodes, edges };
  }

  async validateGraph(): Promise<{ valid: boolean; cycles: string[][] }> {
    const { graph } = await this.buildEngineGraph();
    const cycles = graph.detectCycles();
    return { valid: cycles.length === 0, cycles };
  }

  async auditGraph(): Promise<GraphAuditReport> {
    const { graph } = await this.buildEngineGraph();
    return graph.auditGraph();
  }

  async importGraph(dto: ImportGraphDto): Promise<{
    nodesCreated: number;
    edgesCreated: number;
    graphVersion: number;
    audit: GraphAuditReport;
  }> {
    if (dto.replaceExisting) {
      await this.dependencyModel.destroy({ where: {} });
      await this.serviceModel.destroy({ where: {} });
    }

    const existingServices = await this.serviceModel.findAll();
    const serviceByName = new Map(existingServices.map((s) => [s.name, s]));
    const nodesToInsert: CreationAttributes<ServiceEntity>[] = dto.nodes
      .filter((n) => !serviceByName.has(n.name))
      .map((n) => ({
        name: n.name,
        type: n.type ?? 'SERVICE',
        status: n.status ?? 'HEALTHY',
        metadata: null,
      }));

    if (nodesToInsert.length > 0) {
      const savedNodes = await this.serviceModel.bulkCreate(nodesToInsert);
      for (const saved of savedNodes) {
        serviceByName.set(saved.name, saved);
      }
    }
    const nodesCreated = nodesToInsert.length;

    const { graph } = await this.buildEngineGraph();
    const existingEdges = new Set(
      (await this.dependencyModel.findAll()).map((d) => `${d.sourceServiceId}->${d.targetServiceId}`),
    );
    const edgesToInsert: CreationAttributes<DependencyEntity>[] = [];

    for (const e of dto.edges) {
      const src = serviceByName.get(e.sourceName);
      const tgt = serviceByName.get(e.targetName);
      if (!src || !tgt || src.id === tgt.id) continue;

      const key = `${src.id}->${tgt.id}`;
      if (existingEdges.has(key)) continue;

      try {
        graph.addEdge(
          {
            sourceId: src.id,
            targetId: tgt.id,
            type: e.dependencyType ?? 'HARD',
            redundancyGroup: e.redundancyGroup,
          },
          { skipCycleCheck: Boolean(dto.allowCycles) },
        );
      } catch (err) {
        this.rethrowAsHttp(err);
      }

      edgesToInsert.push({
        sourceServiceId: src.id,
        targetServiceId: tgt.id,
        dependencyType: e.dependencyType ?? 'HARD',
        redundancyGroup: e.redundancyGroup ?? null,
      });
      existingEdges.add(key);
    }

    if (edgesToInsert.length > 0) {
      await this.dependencyModel.bulkCreate(edgesToInsert);
    }
    const edgesCreated = edgesToInsert.length;

    const graphVersion = await this.bumpVersion(
      `graph:import:+${nodesCreated}n/+${edgesCreated}e`,
    );
    const audit = graph.auditGraph();

    return { nodesCreated, edgesCreated, graphVersion, audit };
  }

  async ingestTraces(dto: IngestTracesDto): Promise<{
    nodesCreated: number;
    edgesCreated: number;
    graphVersion: number;
    audit: GraphAuditReport;
  }> {
    const { nodes, edges } = extractGraphFromTraces(dto);
    return this.importGraph({
      nodes,
      edges,
      allowCycles: true,
      replaceExisting: false,
    });
  }

  async getTopologicalOrder(): Promise<CachedResult<ServiceNode[]>> {
    const version = await this.getCurrentVersion();
    const cacheKey = this.cache.versionedKey(version, 'topological-order');
    const cached = await this.cache.get<ServiceNode[]>(cacheKey);
    if (cached) {
      return { data: cached, cacheHit: true, graphVersion: version };
    }

    const { graph } = await this.buildEngineGraph();
    try {
      const order = graph.getTopologicalOrder();
      await this.cache.set(cacheKey, order);
      return { data: order, cacheHit: false, graphVersion: version };
    } catch (err) {
      this.rethrowAsHttp(err);
    }
  }

  async getUpstreamDependencies(serviceId: string): Promise<CachedResult<DependencyReport>> {
    const version = await this.getCurrentVersion();
    const cacheKey = this.cache.versionedKey(version, `deps:${serviceId}`);
    const cached = await this.cache.get<DependencyReport>(cacheKey);
    if (cached) {
      return { data: cached, cacheHit: true, graphVersion: version };
    }

    const { graph } = await this.buildEngineGraph();
    try {
      const report = graph.getDependencies(serviceId);
      await this.cache.set(cacheKey, report);
      return { data: report, cacheHit: false, graphVersion: version };
    } catch (err) {
      this.rethrowAsHttp(err);
    }
  }

  async getBlastRadius(serviceId: string): Promise<CachedResult<BlastRadiusReport>> {
    const version = await this.getCurrentVersion();
    const cacheKey = this.cache.versionedKey(version, `impact:${serviceId}`);
    const cached = await this.cache.get<BlastRadiusReport>(cacheKey);
    if (cached) {
      return { data: cached, cacheHit: true, graphVersion: version };
    }

    const { graph } = await this.buildEngineGraph();
    try {
      const report = graph.getBlastRadius(serviceId);
      await this.cache.set(cacheKey, report);
      return { data: report, cacheHit: false, graphVersion: version };
    } catch (err) {
      this.rethrowAsHttp(err);
    }
  }

  async simulateFailure(serviceIds: string[]): Promise<BlastRadiusReport> {
    const { graph } = await this.buildEngineGraph();
    try {
      return graph.simulateFailure(serviceIds);
    } catch (err) {
      this.rethrowAsHttp(err);
    }
  }

  async findRootCauses(failedServiceIds: string[]): Promise<RootCauseCandidate[]> {
    const { graph } = await this.buildEngineGraph();
    try {
      return graph.findRootCauses(failedServiceIds);
    } catch (err) {
      this.rethrowAsHttp(err);
    }
  }

  async getCriticalityRanking(): Promise<CachedResult<CriticalityScore[]>> {
    const version = await this.getCurrentVersion();
    const cacheKey = this.cache.versionedKey(version, 'criticality');
    const cached = await this.cache.get<CriticalityScore[]>(cacheKey);
    if (cached) {
      return { data: cached, cacheHit: true, graphVersion: version };
    }

    const { graph } = await this.buildEngineGraph();
    const ranking = graph.getCriticalityRanking();
    await this.cache.set(cacheKey, ranking);
    return { data: ranking, cacheHit: false, graphVersion: version };
  }

  // ---------------------------------------------------------------------------
  // Event Propagation & Health
  // ---------------------------------------------------------------------------

  async enqueueEvent(dto: ReportEventDto): Promise<{
    queued: boolean;
    jobId: string | undefined;
    serviceId: string;
    eventType: ServiceEventType;
  }> {
    await this.getService(dto.serviceId);

    if (!this.eventQueue) {
      const processed = await this.reportEvent(dto);
      return {
        queued: false,
        jobId: processed.event.id,
        serviceId: dto.serviceId,
        eventType: dto.eventType,
      };
    }

    const job = await this.eventQueue.add(
      'propagate',
      {
        serviceId: dto.serviceId,
        eventType: dto.eventType,
        metadata: dto.metadata,
      },
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 500 },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    );

    return {
      queued: true,
      jobId: job.id,
      serviceId: dto.serviceId,
      eventType: dto.eventType,
    };
  }

  async listEvents(limit = 50): Promise<ServiceEventEntity[]> {
    return this.eventModel.findAll({
      order: [['createdAt', 'DESC']],
      limit,
    });
  }

  async reportEvent(dto: ReportEventDto): Promise<{
    event: ServiceEventEntity;
    service: ServiceEntity;
    impact: BlastRadiusReport | null;
    graphVersion: number;
  }> {
    const statusMap: Record<ServiceEventType, NodeStatus> = {
      SERVICE_DOWN: 'DOWN',
      SERVICE_DEGRADED: 'DEGRADED',
      SERVICE_RECOVERED: 'HEALTHY',
    };

    const service = await this.getService(dto.serviceId);
    service.status = statusMap[dto.eventType];
    const savedService = await service.save();

    const savedEvent = await this.eventModel.create({
      serviceId: dto.serviceId,
      eventType: dto.eventType,
      metadata: dto.metadata ?? null,
    });

    const graphVersion = await this.bumpVersion(`event:${dto.eventType}:${service.name}`);

    let impact: BlastRadiusReport | null = null;
    if (dto.eventType !== 'SERVICE_RECOVERED') {
      const { graph } = await this.buildEngineGraph();
      impact = graph.getBlastRadius(dto.serviceId);
    }

    return {
      event: savedEvent,
      service: savedService,
      impact,
      graphVersion,
    };
  }

  async checkHealth(): Promise<{
    status: 'ok' | 'degraded';
    postgres: boolean;
    redis: boolean;
  }> {
    let postgres = false;
    try {
      await this.sequelize.authenticate();
      postgres = true;
    } catch {
      postgres = false;
    }

    const redis = await this.cache.ping();
    return {
      status: postgres && redis ? 'ok' : 'degraded',
      postgres,
      redis,
    };
  }

  private rethrowAsHttp(err: unknown): never {
    if (err instanceof NodeNotFoundError) {
      throw new NotFoundException(err.message);
    }
    if (
      err instanceof CyclicDependencyError ||
      err instanceof DuplicateEdgeError ||
      err instanceof DuplicateNodeError
    ) {
      throw new ConflictException(err.message);
    }
    if (err instanceof SelfDependencyError) {
      throw new BadRequestException(err.message);
    }
    throw err;
  }
}

