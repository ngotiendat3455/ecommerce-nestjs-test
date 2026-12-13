import {
  initTelemetry,
  setupMetricsEndpoint,
  StructuredTraceLogger,
} from '@shopsphere/telemetry';

initTelemetry(process.env.OTEL_SERVICE_NAME ?? 'api-gateway');

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new StructuredTraceLogger(
    process.env.OTEL_SERVICE_NAME ?? 'api-gateway',
  );
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
  });

  // Trust 1 proxy hop (Nginx / K8s Ingress / ALB) so req.ip & Throttler see real client IPs
  app.set('trust proxy', 1);

  // Edge validation at API Gateway before forwarding to internal microservices
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // OpenAPI / Swagger docs (disable on public production via ENABLE_SWAGGER=false)
  const enableSwagger =
    process.env.ENABLE_SWAGGER !== 'false' &&
    process.env.NODE_ENV !== 'production';
  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('ShopSphere E-Commerce API Gateway')
      .setDescription(
        'Production-hardened NestJS Microservices Gateway (Kafka Saga, Transactional Outbox, BullMQ 5m Order TTL, Redis Rate Limit & OpenTelemetry)',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addApiKey(
        { type: 'apiKey', name: 'Idempotency-Key', in: 'header' },
        'Idempotency-Key',
      )
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();
  setupMetricsEndpoint(app);

  const port = process.env.GATEWAY_PORT ?? 4000;
  await app.listen(port);
  logger.log(`API Gateway listening on http://localhost:${port}/api`);
  if (enableSwagger) {
    logger.log(`Swagger UI available at http://localhost:${port}/api/docs`);
  }
}

void bootstrap();
