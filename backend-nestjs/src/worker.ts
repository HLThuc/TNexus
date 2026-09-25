import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker/worker.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);

  const shutdown = (signal: string) => {
    void app
      .close()
      .then(() => {
        process.exit(0);
      })
      .catch((err) => {
        console.error(`Error during shutdown (${signal}):`, err);
        process.exit(1);
      });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
bootstrap().catch((err) => {
  console.error('Failed to start worker:', err);
  process.exit(1);
});
