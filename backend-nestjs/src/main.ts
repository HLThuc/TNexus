import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as express from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', 1);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Automatically remove extraneous fields not declared in the DTO.
      forbidNonWhitelisted: true, // Return a 400 error if the client intentionally sends an unexpected field.
      transform: true, // Automatically convert data types (e.g., string '123' -> number 123)
    }),
  );
  app.enableCors({
    origin: '*',
    methods: ['GET', 'PUT', 'PATCH', 'POST', 'DELETE'],
    credentials: false,
  });
  app.use(express.json({ limit: '32kb' }));
  app.use(express.urlencoded({ limit: '32kb', extended: true }));
  const config = new DocumentBuilder()
    .setTitle('API Documentation')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: 'Enter the JWT Access Token here.',
        in: 'header',
      },
      'JWT-auth', // Security Key Name
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api-docs', app, document, {
    swaggerOptions: {
      tagsSorter: 'alpha',
    },
  });

  await app.listen(3456);
}
bootstrap().catch((err) => {
  console.error('Failed to start app:', err);
  process.exit(1);
});
