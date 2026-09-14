import {
  initTelemetry,
  setupMetricsEndpoint,
  StructuredTraceLogger,
} from '@shopsphere/telemetry';

initTelemetry(process.env.OTEL_SERVICE_NAME ?? 'api-gateway');

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new StructuredTraceLogger(
      process.env.OTEL_SERVICE_NAME ?? 'api-gateway',
    ),
  });
  setupMetricsEndpoint(app);
  await app.listen(process.env.GATEWAY_PORT ?? 4000);
}

void bootstrap();
