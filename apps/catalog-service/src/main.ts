import {
  initTelemetry,
  setupMetricsEndpoint,
  StructuredTraceLogger,
} from '@shopsphere/telemetry';

initTelemetry(process.env.OTEL_SERVICE_NAME ?? 'catalog-service');

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { CATALOG_PROTO_PATH } from '@shopsphere/contracts';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new StructuredTraceLogger(
      process.env.OTEL_SERVICE_NAME ?? 'catalog-service',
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
      url: process.env.CATALOG_GRPC_URL ?? '0.0.0.0:50051',
      package: 'catalog',
      protoPath: CATALOG_PROTO_PATH,
    },
  });

  app.enableShutdownHooks();
  setupMetricsEndpoint(app);
  await app.startAllMicroservices();
  await app.listen(process.env.PORT ?? 3001);
}
void bootstrap();
