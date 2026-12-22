import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import {
  CreateDependencyDto,
  CreateServiceDto,
  ImportGraphDto,
  IngestTracesDto,
  ReportEventDto,
  RootCauseDto,
  SimulateFailureDto,
  UpdateServiceStatusDto,
} from './graph.dto';
import { CachedResult, GraphOrchestratorService } from './graph-orchestrator.service';

@Controller()
export class GraphController {
  constructor(private readonly orchestrator: GraphOrchestratorService) {}

  private sendCached<T>(res: Response, result: CachedResult<T>): T {
    res.setHeader('X-Cache', result.cacheHit ? 'HIT' : 'MISS');
    res.setHeader('X-Graph-Version', String(result.graphVersion));
    return result.data;
  }

  // ---------------------------------------------------------------------------
  // System
  // ---------------------------------------------------------------------------

  @Get('health')
  health() {
    return this.orchestrator.checkHealth();
  }

  // ---------------------------------------------------------------------------
  // Services
  // ---------------------------------------------------------------------------

  @Post('services')
  createService(@Body() dto: CreateServiceDto) {
    return this.orchestrator.createService(dto);
  }

  @Get('services')
  listServices() {
    return this.orchestrator.listServices();
  }

  @Get('services/:id')
  getService(@Param('id', ParseUUIDPipe) id: string) {
    return this.orchestrator.getService(id);
  }

  @Patch('services/:id/status')
  updateServiceStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceStatusDto,
  ) {
    return this.orchestrator.updateServiceStatus(id, dto.status);
  }

  @Delete('services/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteService(@Param('id', ParseUUIDPipe) id: string) {
    return this.orchestrator.deleteService(id);
  }

  // ---------------------------------------------------------------------------
  // Dependencies
  // ---------------------------------------------------------------------------

  @Post('dependencies')
  createDependency(@Body() dto: CreateDependencyDto) {
    return this.orchestrator.createDependency(dto);
  }

  @Get('dependencies')
  listDependencies() {
    return this.orchestrator.listDependencies();
  }

  @Delete('dependencies/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDependency(@Param('id', ParseUUIDPipe) id: string) {
    return this.orchestrator.deleteDependency(id);
  }

  // ---------------------------------------------------------------------------
  // Graph Analysis
  // ---------------------------------------------------------------------------

  @Get('graph')
  getFullGraph() {
    return this.orchestrator.getFullGraph();
  }

  @Get('graph/validate')
  validateGraph() {
    return this.orchestrator.validateGraph();
  }

  @Get('graph/audit')
  auditGraph() {
    return this.orchestrator.auditGraph();
  }

  @Post('graph/import')
  @HttpCode(HttpStatus.OK)
  importGraph(@Body() dto: ImportGraphDto) {
    return this.orchestrator.importGraph(dto);
  }

  @Post('graph/ingest-traces')
  @HttpCode(HttpStatus.OK)
  ingestTraces(@Body() dto: IngestTracesDto) {
    return this.orchestrator.ingestTraces(dto);
  }

  @Get('graph/topological-order')
  async getTopologicalOrder(@Res({ passthrough: true }) res: Response) {
    const result = await this.orchestrator.getTopologicalOrder();
    return this.sendCached(res, result);
  }

  @Get('graph/criticality')
  async getCriticality(@Res({ passthrough: true }) res: Response) {
    const result = await this.orchestrator.getCriticalityRanking();
    return this.sendCached(res, result);
  }

  @Get('graph/:id/dependencies')
  async getUpstreamDependencies(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.orchestrator.getUpstreamDependencies(id);
    return this.sendCached(res, result);
  }

  @Get('impact/:id')
  async getImpact(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.orchestrator.getBlastRadius(id);
    return this.sendCached(res, result);
  }

  @Post('graph/simulate-failure')
  @HttpCode(HttpStatus.OK)
  simulateFailure(@Body() dto: SimulateFailureDto) {
    return this.orchestrator.simulateFailure(dto.serviceIds);
  }

  @Post('graph/root-cause')
  @HttpCode(HttpStatus.OK)
  findRootCause(@Body() dto: RootCauseDto) {
    return this.orchestrator.findRootCauses(dto.failedServiceIds);
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------

  @Post('events')
  @HttpCode(HttpStatus.ACCEPTED)
  enqueueEvent(@Body() dto: ReportEventDto) {
    return this.orchestrator.enqueueEvent(dto);
  }

  @Get('events')
  listEvents() {
    return this.orchestrator.listEvents();
  }
}

