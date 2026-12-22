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
import { ProjectEntity } from './project.entity';

@Table({ tableName: 'graph_versions', underscored: true, updatedAt: false })
export class GraphVersionEntity extends Model {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @Index('IDX_graph_versions_project_version')
  @ForeignKey(() => ProjectEntity)
  @AllowNull(false)
  @Column({ field: 'project_id', type: DataType.UUID })
  declare projectId: string;

  @BelongsTo(() => ProjectEntity, { onDelete: 'CASCADE' })
  declare project?: ProjectEntity;

  @Index('IDX_graph_versions_project_version')
  @AllowNull(false)
  @Column(DataType.INTEGER)
  declare version: number;

  @AllowNull(false)
  @Default('mutation')
  @Column(DataType.STRING(160))
  declare reason: string;

  @CreatedAt
  @Column({ field: 'changed_at', type: DataType.DATE })
  declare changedAt: Date;
}
