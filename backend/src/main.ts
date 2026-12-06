import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // Lets Nest close DB connections cleanly when Docker sends SIGTERM on `docker stop`.
  app.enableShutdownHooks();
  // 0.0.0.0 = listen on all interfaces. Inside a container, listening on
  // 127.0.0.1 only would make the app unreachable from outside the container.
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
void bootstrap();
