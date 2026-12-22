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
import { DependencyType } from '../engine/types';
import { ServiceEntity } from './service.entity';

@Table({ tableName: 'dependencies', underscored: true, updatedAt: false })
export class DependencyEntity extends Model {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @Index({ name: 'UQ_dependencies_source_target', unique: true })
  @ForeignKey(() => ServiceEntity)
  @AllowNull(false)
  @Column({ field: 'source_service_id', type: DataType.UUID })
  declare sourceServiceId: string;

  @Index({ name: 'UQ_dependencies_source_target', unique: true })
  @ForeignKey(() => ServiceEntity)
  @AllowNull(false)
  @Column({ field: 'target_service_id', type: DataType.UUID })
  declare targetServiceId: string;

  @BelongsTo(() => ServiceEntity, { foreignKey: 'sourceServiceId', onDelete: 'CASCADE' })
  declare sourceService?: ServiceEntity;

  @BelongsTo(() => ServiceEntity, { foreignKey: 'targetServiceId', onDelete: 'CASCADE' })
  declare targetService?: ServiceEntity;

  @AllowNull(false)
  @Default('HARD')
  @Column({ field: 'dependency_type', type: DataType.STRING(16) })
  declare dependencyType: DependencyType;

  @AllowNull(true)
  @Column({ field: 'redundancy_group', type: DataType.STRING(64) })
  declare redundancyGroup: string | null;

  @CreatedAt
  @Column({ field: 'created_at', type: DataType.DATE })
  declare createdAt: Date;
}
