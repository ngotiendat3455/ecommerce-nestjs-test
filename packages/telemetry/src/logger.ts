import { LoggerService } from '@nestjs/common';
import { trace } from '@opentelemetry/api';

export interface LogEntry {
  timestamp: string;
  service: string;
  level: string;
  context?: string;
  traceId?: string;
  spanId?: string;
  message: string;
  stack?: string;
  [key: string]: any;
}

const SENSITIVE_KEY_PATTERN =
  /password|authorization|accesstoken|refresh_?token|token|cookie|secret/i;

function redactObject(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactObject(item, depth + 1));
  }
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      output[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? '[REDACTED]'
        : redactObject(val, depth + 1);
    }
    return output;
  }
  return value;
}

function redactString(input: string): string {
  return input
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(
      /("(?:password|passwordHash|accessToken|authorization|secret|cookie)"\s*:\s*")[^"]*(")/gi,
      '$1[REDACTED]$2',
    );
}

export class StructuredTraceLogger implements LoggerService {
  private readonly serviceName: string;
  private readonly isProduction: boolean;

  constructor(serviceName?: string) {
    this.serviceName =
      serviceName || process.env.SERVICE_NAME || process.env.OTEL_SERVICE_NAME || 'shopsphere-service';
    this.isProduction = process.env.NODE_ENV === 'production';
  }

  private getTraceContext(): { traceId?: string; spanId?: string } {
    try {
      const activeSpan = trace.getActiveSpan();
      if (!activeSpan) {
        return {};
      }
      const spanContext = activeSpan.spanContext();
      if (!spanContext.traceId) {
        return {};
      }
      return {
        traceId: spanContext.traceId,
        spanId: spanContext.spanId,
      };
    } catch {
      return {};
    }
  }

  private formatMessage(
    level: string,
    message: any,
    context?: string,
    stack?: string,
  ): void {
    const { traceId, spanId } = this.getTraceContext();
    const timestamp = new Date().toISOString();

    const rawMessage =
      typeof message === 'object' && message !== null
        ? JSON.stringify(redactObject(message))
        : String(message);
    const formattedMessage = redactString(rawMessage);

    if (this.isProduction || process.env.LOG_FORMAT === 'json') {
      // Production Structured JSON output (for Datadog, ELK, Loki ingestion)
      const logEntry: LogEntry = {
        timestamp,
        service: this.serviceName,
        level,
        context: context || undefined,
        traceId,
        spanId,
        message: formattedMessage,
        ...(stack ? { stack } : {}),
      };
      process.stdout.write(`${JSON.stringify(logEntry)}\n`);
    } else {
      // Readable Development output with Trace Context
      const traceInfo = traceId ? ` [trace_id=${traceId.slice(0, 8)}.. span_id=${spanId?.slice(0, 8)}..]` : '';
      const ctx = context ? ` [${context}]` : '';
      const color =
        level === 'ERROR'
          ? '\x1b[31m'
          : level === 'WARN'
          ? '\x1b[33m'
          : level === 'DEBUG'
          ? '\x1b[35m'
          : '\x1b[32m';
      const reset = '\x1b[0m';

      const line = `${color}[${this.serviceName}]${reset} ${timestamp} ${color}${level.padEnd(
        5,
      )}${reset}${ctx}${traceInfo} ${formattedMessage}`;

      if (level === 'ERROR') {
        process.stderr.write(`${line}\n`);
        if (stack) {
          process.stderr.write(`${stack}\n`);
        }
      } else {
        process.stdout.write(`${line}\n`);
      }
    }
  }

  log(message: any, context?: string): void {
    this.formatMessage('INFO', message, context);
  }

  error(message: any, stack?: string, context?: string): void {
    this.formatMessage('ERROR', message, context, stack);
  }

  warn(message: any, context?: string): void {
    this.formatMessage('WARN', message, context);
  }

  debug(message: any, context?: string): void {
    this.formatMessage('DEBUG', message, context);
  }

  verbose(message: any, context?: string): void {
    this.formatMessage('VERBOSE', message, context);
  }
}
