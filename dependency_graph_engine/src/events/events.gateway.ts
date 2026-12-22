import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { BlastRadiusReport } from '../engine/types';
import { ServiceEventType } from '../entities/service-event.entity';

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

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(EventsGateway.name);

  @WebSocketServer()
  server?: Server;

  handleConnection(client: Socket): void {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket): void {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  emitImpactPropagated(payload: ImpactPropagatedPayload): void {
    this.server?.emit('impact.propagated', payload);
  }

  emitGraphUpdated(payload: GraphUpdatedPayload): void {
    this.server?.emit('graph.updated', payload);
  }
}

