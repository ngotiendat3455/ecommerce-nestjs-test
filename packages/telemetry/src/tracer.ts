import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';

if (process.env.OTEL_DEBUG === 'true') {
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.DEBUG);
}

let sdk: NodeSDK | null = null;

export function initTelemetry(serviceName: string): NodeSDK {
  if (sdk) {
    return sdk;
  }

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

  process.on('SIGTERM', () => {
    sdk
      ?.shutdown()
      .then(() => console.log('[OpenTelemetry] Tracing terminated'))
      .catch((error) =>
        console.error('[OpenTelemetry] Error terminating tracing', error),
      )
      .finally(() => process.exit(0));
  });

  return sdk;
}

export { trace, context, SpanStatusCode } from '@opentelemetry/api';
