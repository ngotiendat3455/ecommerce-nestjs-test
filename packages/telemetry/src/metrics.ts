import {
  Registry,
  collectDefaultMetrics,
  Counter,
  Histogram,
} from 'prom-client';

export const metricsRegistry = new Registry();

// Collect Node.js default runtime metrics (Memory, CPU, Event loop lag, GC)
collectDefaultMetrics({ register: metricsRegistry });

export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests processed',
  labelNames: ['method', 'route', 'status_code'],
  registers: [metricsRegistry],
});

export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [metricsRegistry],
});

export const sagaEventsTotal = new Counter({
  name: 'saga_events_total',
  help: 'Total number of Saga choreography events handled',
  labelNames: ['event_type', 'status'],
  registers: [metricsRegistry],
});

export function recordSagaEvent(
  eventType: string,
  status: 'SUCCESS' | 'FAILED' | 'RECEIVED' | string,
): void {
  sagaEventsTotal.inc({
    event_type: eventType,
    status,
  });
}

export async function getMetrics(): Promise<string> {
  return metricsRegistry.metrics();
}

export function getMetricsContentType(): string {
  return metricsRegistry.contentType;
}

export function setupMetricsEndpoint(app: any): void {
  const server = app.getHttpAdapter().getInstance();

  server.use((req: any, res: any, next: any) => {
    if (req.path === '/metrics') {
      return next();
    }
    const start = performance.now();
    res.on('finish', () => {
      const duration = (performance.now() - start) / 1000;

      let route = 'unknown';
      if (req.route?.path) {
        route = `${req.baseUrl || ''}${req.route.path}`;
      } else if (res.statusCode === 404) {
        route = 'not_found';
      } else if (typeof req.path === 'string') {
        route = req.baseUrl ? `${req.baseUrl}${req.path}` : req.path;
      }

      const labels = {
        method: req.method,
        route,
        status_code: String(res.statusCode),
      };

      httpRequestsTotal.inc(labels);
      httpRequestDuration.observe(labels, duration);
    });
    next();
  });

  server.get('/metrics', async (_req: any, res: any) => {
    res.setHeader('Content-Type', getMetricsContentType());
    res.send(await getMetrics());
  });
}

