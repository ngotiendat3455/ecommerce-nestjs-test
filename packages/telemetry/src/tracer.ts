import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import {
  context,
  diag,
  DiagConsoleLogger,
  DiagLogLevel,
  propagation,
  ROOT_CONTEXT,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api';

if (process.env.OTEL_DEBUG === 'true') {
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.DEBUG);
}

let sdk: NodeSDK | null = null;
let currentServiceName = 'shopsphere-service';

export function initTelemetry(serviceName: string): NodeSDK {
  if (sdk) {
    return sdk;
  }

  currentServiceName = serviceName;
  const endpoint =
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318/v1/traces';

  const traceExporter = new OTLPTraceExporter({
    url: endpoint,
  });

  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: serviceName,
    }),
    traceExporter,
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': {
          enabled: false,
        },
      }),
    ],
  });

  sdk.start();
  console.log(
    `[OpenTelemetry] Tracer started for [${serviceName}] -> sending traces to ${endpoint}`,
  );

  // NOTE: Do NOT call process.exit(0) on SIGTERM here!
  // Let NestJS app.enableShutdownHooks() drain HTTP requests, close DB pools & Kafka first.
  process.once('beforeExit', () => {
    void shutdownTelemetry();
  });

  return sdk;
}

export async function shutdownTelemetry(): Promise<void> {
  if (!sdk) {
    return;
  }
  const activeSdk = sdk;
  sdk = null;
  try {
    await activeSdk.shutdown();
    console.log('[OpenTelemetry] Tracing flushed and terminated cleanly');
  } catch (error) {
    console.error('[OpenTelemetry] Error terminating tracing', error);
  }
}

/**
 * Extracts the current W3C `traceparent` header value from the active OpenTelemetry span
 * so it can be persisted in Outbox tables and propagated across async Kafka boundaries.
 */
export function getActiveTraceparent(): string | undefined {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier.traceparent;
}

/**
 * Restores a parent trace context from a persisted W3C `traceparent` string and executes
 * `fn` inside a linked child span, keeping distributed traces unbroken across Outbox & Kafka.
 */
export async function runWithTraceparent<T>(
  traceparent: string | undefined,
  spanName: string,
  fn: () => Promise<T>,
  attributes?: Record<string, string | number | boolean>,
): Promise<T> {
  const parentContext = traceparent
    ? propagation.extract(ROOT_CONTEXT, { traceparent })
    : context.active();

  const tracer = trace.getTracer(currentServiceName);

  return context.with(parentContext, async () => {
    return tracer.startActiveSpan(spanName, async (span) => {
      if (attributes) {
        for (const [key, value] of Object.entries(attributes)) {
          span.setAttribute(key, value);
        }
      }
      try {
        const result = await fn();
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (err: any) {
        span.recordException(err);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: err?.message ?? String(err),
        });
        throw err;
      } finally {
        span.end();
      }
    });
  });
}

export { trace, context, propagation, SpanStatusCode } from '@opentelemetry/api';
