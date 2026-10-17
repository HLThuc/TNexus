import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { WorkerModule } from './worker/worker.module';

async function bootstrap() {
  const app = await NestFactory.create(WorkerModule);
  app.enableShutdownHooks();
  app.useWebSocketAdapter(new WsAdapter(app));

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
  await app.listen(3000);
  // const wsApp = await NestFactory.create(WorkerModule);
  // wsApp.useWebSocketAdapter(new WsAdapter(wsApp));
  // await wsApp.listen(3001);
}
bootstrap().catch((err) => {
  console.error('Failed to start worker:', err);
  process.exit(1);
});
