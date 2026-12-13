import { initTelemetry, StructuredTraceLogger } from '@shopsphere/telemetry';

initTelemetry(process.env.OTEL_SERVICE_NAME ?? 'shopsphere-worker');

import { NestFactory } from '@nestjs/core';
import { WorkerAppModule } from './worker-app.module';

async function bootstrapWorker(): Promise<void> {
  const logger = new StructuredTraceLogger(
    process.env.OTEL_SERVICE_NAME ?? 'shopsphere-worker',
  );

  // Standalone Nest ApplicationContext — zero HTTP server overhead
  const app = await NestFactory.createApplicationContext(WorkerAppModule, {
    logger,
  });

  // Graceful shutdown: stop pulling new BullMQ jobs and finish active jobs on SIGTERM
  app.enableShutdownHooks();

  logger.log('ShopSphere standalone BullMQ Worker started successfully');
}

void bootstrapWorker();
