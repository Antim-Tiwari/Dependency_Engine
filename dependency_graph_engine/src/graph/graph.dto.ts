import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DependencyType, NodeStatus, NodeType } from '../engine/types';
import { ServiceEventType } from '../entities/service-event.entity';

const NODE_TYPES: NodeType[] = ['DATABASE', 'SERVICE', 'QUEUE', 'CLIENT', 'EXTERNAL'];
const NODE_STATUSES: NodeStatus[] = ['HEALTHY', 'DEGRADED', 'DOWN'];
const DEPENDENCY_TYPES: DependencyType[] = ['HARD', 'SOFT'];
const EVENT_TYPES: ServiceEventType[] = ['SERVICE_DOWN', 'SERVICE_DEGRADED', 'SERVICE_RECOVERED'];

export class CreateServiceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsIn(NODE_TYPES)
  @IsOptional()
  type?: NodeType;

  @IsIn(NODE_STATUSES)
  @IsOptional()
  status?: NodeStatus;

  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class ImportNodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsIn(NODE_TYPES)
  @IsOptional()
  type?: NodeType;

  @IsIn(NODE_STATUSES)
  @IsOptional()
  status?: NodeStatus;
}

export class ImportEdgeDto {
  @IsString()
  @IsNotEmpty()
  sourceName: string;

  @IsString()
  @IsNotEmpty()
  targetName: string;

  @IsIn(DEPENDENCY_TYPES)
  @IsOptional()
  dependencyType?: DependencyType;

  @IsString()
  @IsOptional()
  @MaxLength(64)
  redundancyGroup?: string;
}

export class ImportGraphDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportNodeDto)
  nodes: ImportNodeDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportEdgeDto)
  edges: ImportEdgeDto[];

  @IsBoolean()
  @IsOptional()
  allowCycles?: boolean;

  @IsBoolean()
  @IsOptional()
  replaceExisting?: boolean;
}

export class TraceSpanDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  caller: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  callee: string;

  @IsIn(NODE_TYPES)
  @IsOptional()
  callerType?: NodeType;

  @IsIn(NODE_TYPES)
  @IsOptional()
  calleeType?: NodeType;

  @IsIn(DEPENDENCY_TYPES)
  @IsOptional()
  dependencyType?: DependencyType;
}

export class IngestTracesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TraceSpanDto)
  @IsOptional()
  spans?: TraceSpanDto[];

  /**
   * Optional raw OpenTelemetry OTLP JSON (`resourceSpans`).
   */
  @IsArray()
  @IsOptional()
  resourceSpans?: unknown[];
}

export class UpdateServiceStatusDto {
  @IsIn(NODE_STATUSES)
  status: NodeStatus;
}

export class CreateDependencyDto {
  @IsUUID()
  sourceServiceId: string;

  @IsUUID()
  targetServiceId: string;

  @IsIn(DEPENDENCY_TYPES)
  @IsOptional()
  dependencyType?: DependencyType;

  @IsString()
  @IsOptional()
  @MaxLength(64)
  redundancyGroup?: string;
}

export class SimulateFailureDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  serviceIds: string[];
}

export class RootCauseDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  failedServiceIds: string[];
}

export class ReportEventDto {
  @IsUUID()
  serviceId: string;

  @IsIn(EVENT_TYPES)
  eventType: ServiceEventType;

  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}

