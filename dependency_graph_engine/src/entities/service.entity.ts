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
  UpdatedAt,
} from 'sequelize-typescript';
import { NodeStatus, NodeType } from '../engine/types';
import { ProjectEntity } from './project.entity';

@Table({ tableName: 'services', underscored: true })
export class ServiceEntity extends Model {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @Index({ name: 'UQ_services_project_name', unique: true })
  @ForeignKey(() => ProjectEntity)
  @AllowNull(false)
  @Column({ field: 'project_id', type: DataType.UUID })
  declare projectId: string;

  @BelongsTo(() => ProjectEntity, { onDelete: 'CASCADE' })
  declare project?: ProjectEntity;

  @Index({ name: 'UQ_services_project_name', unique: true })
  @AllowNull(false)
  @Column(DataType.STRING(120))
  declare name: string;

  @AllowNull(false)
  @Default('SERVICE')
  @Column(DataType.STRING(32))
  declare type: NodeType;

  @AllowNull(false)
  @Default('HEALTHY')
  @Column(DataType.STRING(32))
  declare status: NodeStatus;

  @AllowNull(true)
  @Column(DataType.JSONB)
  declare metadata: Record<string, unknown> | null;

  @CreatedAt
  @Column({ field: 'created_at', type: DataType.DATE })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at', type: DataType.DATE })
  declare updatedAt: Date;
}
