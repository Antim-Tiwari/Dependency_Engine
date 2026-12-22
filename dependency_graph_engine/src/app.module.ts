import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import type { ConnectionOptions } from 'bullmq';
import { RedisCacheService } from './cache/redis-cache.service';
import {
  buildPostgresConnectionConfig,
  buildRedisConnectionOptions,
} from './config/env.helpers';
import { DependencyEntity } from './entities/dependency.entity';
import { GraphVersionEntity } from './entities/graph-version.entity';
import { ProjectEntity } from './entities/project.entity';
import { ServiceEventEntity } from './entities/service-event.entity';
import { ServiceEntity } from './entities/service.entity';
import { UserEntity } from './entities/user.entity';
import { EventPropagationProcessor } from './events/event-propagation.processor';
import { EventsGateway } from './events/events.gateway';
import { SERVICE_EVENTS_QUEUE } from './events/events.constants';
import { GraphController } from './graph/graph.controller';
import { GraphOrchestratorService } from './graph/graph-orchestrator.service';
import { JwtModule } from '@nestjs/jwt';
import { AuthModule } from './auth/auth.module';

@Module({
  imports: [
    SequelizeModule.forRoot({
      ...buildPostgresConnectionConfig(),
      models: [
        UserEntity,
        ProjectEntity,
        ServiceEntity,
        DependencyEntity,
        ServiceEventEntity,
        GraphVersionEntity,
      ],
      autoLoadModels: true,
      synchronize: process.env.DB_SYNCHRONIZE === 'true',
      logging: false,
    }),
    SequelizeModule.forFeature([
      UserEntity,
      ProjectEntity,
      ServiceEntity,
      DependencyEntity,
      ServiceEventEntity,
      GraphVersionEntity,
    ]),
    BullModule.forRoot({
      connection: buildRedisConnectionOptions() as ConnectionOptions,
    }),
    BullModule.registerQueue({
      name: SERVICE_EVENTS_QUEUE,
    }),
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET ?? 'secret_key',
      signOptions: {
        expiresIn: '1h'
      }
    }),
    AuthModule,
  ],
  controllers: [GraphController],
  providers: [
    RedisCacheService,
    EventsGateway,
    GraphOrchestratorService,
    EventPropagationProcessor,
  ],
})
export class AppModule {}
