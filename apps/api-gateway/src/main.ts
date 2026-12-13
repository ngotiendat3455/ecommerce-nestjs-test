import {
  initTelemetry,
  setupMetricsEndpoint,
  StructuredTraceLogger,
} from '@shopsphere/telemetry';

initTelemetry(process.env.OTEL_SERVICE_NAME ?? 'api-gateway');

import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new StructuredTraceLogger(
      process.env.OTEL_SERVICE_NAME ?? 'api-gateway',
    ),
  });

  // Trust 1 proxy hop (Nginx / K8s Ingress / ALB) so req.ip & Throttler see real client IPs
  app.set('trust proxy', 1);
  app.enableShutdownHooks();

  setupMetricsEndpoint(app);
  await app.listen(process.env.GATEWAY_PORT ?? 4000);
}

void bootstrap();
