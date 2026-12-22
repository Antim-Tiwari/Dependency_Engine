import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { GraphOrchestratorService } from '../graph/graph-orchestrator.service';
import { EventsGateway } from './events.gateway';
import { SERVICE_EVENTS_QUEUE, ServiceEventJobData } from './events.constants';

@Processor(SERVICE_EVENTS_QUEUE)
export class EventPropagationProcessor extends WorkerHost {
  private readonly logger = new Logger(EventPropagationProcessor.name);

  constructor(
    private readonly orchestrator: GraphOrchestratorService,
    private readonly gateway: EventsGateway,
  ) {
    super();
  }

  async process(job: Job<ServiceEventJobData>): Promise<unknown> {
    this.logger.log(
      `Processing job ${job.id}: ${job.data.eventType} for service ${job.data.serviceId}`,
    );

    const result = await this.orchestrator.reportEvent(job.data);

    this.gateway.emitImpactPropagated({
      eventId: result.event.id,
      serviceId: result.service.id,
      serviceName: result.service.name,
      eventType: result.event.eventType,
      graphVersion: result.graphVersion,
      impact: result.impact,
      timestamp: new Date().toISOString(),
    });

    return {
      eventId: result.event.id,
      graphVersion: result.graphVersion,
      totalImpacted: result.impact?.totalImpacted ?? 0,
    };
  }
}

