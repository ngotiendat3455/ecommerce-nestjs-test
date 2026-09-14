import {
  initTelemetry,
  setupMetricsEndpoint,
  StructuredTraceLogger,
} from '@shopsphere/telemetry';

initTelemetry(process.env.OTEL_SERVICE_NAME ?? 'inventory-service');

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { INVENTORY_PROTO_PATH } from '@shopsphere/contracts';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new StructuredTraceLogger(
      process.env.OTEL_SERVICE_NAME ?? 'inventory-service',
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
    transport: Transport.GRPC,
    options: {
      url: process.env.INVENTORY_GRPC_URL ?? '0.0.0.0:50052',
      package: 'inventory',
      protoPath: INVENTORY_PROTO_PATH,
    },
  });

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672'],
      queue: 'inventory_queue',
      queueOptions: {
        durable: true,
      },
    },
  });

  setupMetricsEndpoint(app);
  await app.startAllMicroservices();
  await app.listen(process.env.PORT ?? 3002);
}
void bootstrap();
