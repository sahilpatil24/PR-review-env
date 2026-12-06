import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { TasksModule } from './tasks/tasks.module';
import { VersionController } from './version/version.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.get<string>('DB_HOST', 'localhost'),
        port: Number(config.get<string>('DB_PORT', '5432')),
        username: config.get<string>('DB_USER', 'taskboard'),
        password: config.get<string>('DB_PASSWORD', 'taskboard'),
        database: config.get<string>('DB_NAME', 'taskboard'),
        autoLoadEntities: true,
        synchronize: config.get<string>('DB_SYNC', 'false') === 'true',
        retryAttempts: 10,
        retryDelay: 3000,
      }),
    }),
    AuthModule,
    TasksModule,
    HealthModule,
  ],
  controllers: [VersionController],
})
export class AppModule {}
