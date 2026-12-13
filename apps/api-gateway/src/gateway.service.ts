import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CircuitBreaker } from '@shopsphere/telemetry';

export interface ProxyResult {
  status: number;
  body: unknown;
}

@Injectable()
export class GatewayService {
  private readonly logger = new Logger(GatewayService.name);
  private readonly coreUrl: string;
  private readonly catalogUrl: string;
  private readonly breakers = {
    core: new CircuitBreaker('core-api', { failureThreshold: 3, recoveryTimeout: 10000 }),
    catalog: new CircuitBreaker('catalog-service', { failureThreshold: 3, recoveryTimeout: 10000 }),
  };

  constructor(private readonly configService: ConfigService) {
    this.coreUrl = this.configService.get<string>(
      'CORE_API_URL',
      'http://localhost:3000',
    );
    this.catalogUrl = this.configService.get<string>(
      'CATALOG_SERVICE_URL',
      'http://localhost:3001',
    );
  }

  async forward(
    service: 'core' | 'catalog',
    method: string,
    path: string,
    body?: unknown,
    authorization?: string,
    idempotencyKey?: string,
  ): Promise<ProxyResult> {
    const baseUrl = service === 'core' ? this.coreUrl : this.catalogUrl;
    const headers: Record<string, string> = {};

    if (authorization) {
      headers.authorization = authorization;
    }

    if (idempotencyKey) {
      headers['idempotency-key'] = idempotencyKey;
    }

    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    const breaker = this.breakers[service];

    try {
      return await breaker.execute(async () => {
        const response = await fetch(`${baseUrl}${path}`, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(5000),
        });

        // If response is 5xx, consider it an upstream error that trips the breaker
        if (response.status >= 500) {
          throw new Error(`Upstream ${service} returned HTTP ${response.status}`);
        }

        const contentType = response.headers.get('content-type') ?? '';
        const responseBody = contentType.includes('application/json')
          ? await response.json()
          : await response.text();

        return { status: response.status, body: responseBody };
      });
    } catch (err: any) {
      this.logger.warn(`Forward to ${service} failed: ${err.message}. Circuit status: ${breaker.getState()}`);
      throw new ServiceUnavailableException(
        `${service} service unavailable: ${err.message}`,
      );
    }
  }
}

