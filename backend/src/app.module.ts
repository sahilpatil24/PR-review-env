import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvVars: process.env.NODE_ENV !== 'production',
    }),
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
        // synchronize auto-creates tables from entities. Convenient for
        // learning and preview environments; real production uses migrations.
        synchronize: config.get<string>('DB_SYNC', 'false') === 'true',
        // The DB container may be a few seconds slower than the API on startup.
        retryAttempts: 10,
        retryDelay: 3000,
      }),
    }),
  ],
})
export class AppModule {}
