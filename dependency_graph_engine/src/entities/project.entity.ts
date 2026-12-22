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
import { UserEntity } from './user.entity';

@Table({ tableName: 'projects', underscored: true })
export class ProjectEntity extends Model {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @Index({ name: 'UQ_projects_owner_name', unique: true })
  @ForeignKey(() => UserEntity)
  @AllowNull(false)
  @Column({ field: 'owner_id', type: DataType.UUID })
  declare ownerId: string;

  @BelongsTo(() => UserEntity, { onDelete: 'CASCADE' })
  declare owner?: UserEntity;

  @Index({ name: 'UQ_projects_owner_name', unique: true })
  @AllowNull(false)
  @Column(DataType.STRING(120))
  declare name: string;

  @AllowNull(true)
  @Column(DataType.TEXT)
  declare description: string | null;

  @CreatedAt
  @Column({ field: 'created_at', type: DataType.DATE })
  declare createdAt: Date;

  @UpdatedAt
  @Column({ field: 'updated_at', type: DataType.DATE })
  declare updatedAt: Date;
}
