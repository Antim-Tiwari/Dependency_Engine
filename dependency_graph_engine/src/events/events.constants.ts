export const SERVICE_EVENTS_QUEUE = 'service-events';

export interface ServiceEventJobData {
  serviceId: string;
  eventType: 'SERVICE_DOWN' | 'SERVICE_DEGRADED' | 'SERVICE_RECOVERED';
  metadata?: Record<string, unknown>;
}

