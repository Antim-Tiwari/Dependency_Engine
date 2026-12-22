import 'dotenv/config';
import { Sequelize } from 'sequelize-typescript';
import { buildPostgresConnectionConfig } from '../config/env.helpers';
import { DependencyEntity } from '../entities/dependency.entity';
import { GraphVersionEntity } from '../entities/graph-version.entity';
import { ProjectEntity } from '../entities/project.entity';
import { ServiceEventEntity } from '../entities/service-event.entity';
import { ServiceEntity } from '../entities/service.entity';
import { UserEntity } from '../entities/user.entity';

export function createSequelizeInstance(): Sequelize {
  const config = buildPostgresConnectionConfig();
  const models = [
    UserEntity,
    ProjectEntity,
    ServiceEntity,
    DependencyEntity,
    ServiceEventEntity,
    GraphVersionEntity,
  ];

  if (config.uri) {
    return new Sequelize(config.uri, {
      dialect: 'postgres',
      dialectOptions: config.dialectOptions,
      models,
      logging: false,
    });
  }

  return new Sequelize({
    dialect: 'postgres',
    host: config.host,
    port: config.port,
    username: config.username,
    password: config.password,
    database: config.database,
    dialectOptions: config.dialectOptions,
    models,
    logging: false,
  });
}
