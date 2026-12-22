import {
  AllowNull,
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  Index,
  Model,
  PrimaryKey,
  Table,
} from 'sequelize-typescript';
import { ServiceEntity } from './service.entity';

export type ServiceEventType = 'SERVICE_DOWN' | 'SERVICE_DEGRADED' | 'SERVICE_RECOVERED';

@Table({ tableName: 'service_events', underscored: true, updatedAt: false })
export class ServiceEventEntity extends Model {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @Index('IDX_service_events_service_created')
  @ForeignKey(() => ServiceEntity)
  @AllowNull(false)
  @Column({ field: 'service_id', type: DataType.UUID })
  declare serviceId: string;

  @BelongsTo(() => ServiceEntity, { onDelete: 'CASCADE' })
  declare service?: ServiceEntity;

  @AllowNull(false)
  @Column({ field: 'event_type', type: DataType.STRING(32) })
  declare eventType: ServiceEventType;

  @AllowNull(true)
  @Column(DataType.JSONB)
  declare metadata: Record<string, unknown> | null;

  @Index('IDX_service_events_service_created')
  @CreatedAt
  @Column({ field: 'created_at', type: DataType.DATE })
  declare createdAt: Date;
}
