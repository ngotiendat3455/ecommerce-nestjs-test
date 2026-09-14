import {
  initTelemetry,
  setupMetricsEndpoint,
  StructuredTraceLogger,
} from '@shopsphere/telemetry';

initTelemetry(process.env.OTEL_SERVICE_NAME ?? 'core-api');

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new StructuredTraceLogger(
      process.env.OTEL_SERVICE_NAME ?? 'core-api',
    ),
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672'],
      queue: 'core_queue',
      queueOptions: {
        durable: true,
      },
    },
  });

  setupMetricsEndpoint(app);
  await app.startAllMicroservices();
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
