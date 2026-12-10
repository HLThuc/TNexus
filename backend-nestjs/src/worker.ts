import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { WorkerModule } from './worker/worker.module';

async function bootstrap() {
  const app = await NestFactory.create(WorkerModule);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Automatically remove extraneous fields not declared in the DTO.
      forbidNonWhitelisted: true, // Return a 400 error if the client intentionally sends an unexpected field.
      transform: true, // Automatically convert data types (e.g., string '123' -> number 123)
    }),
  );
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
