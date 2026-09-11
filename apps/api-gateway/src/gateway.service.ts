import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface ProxyResult {
  status: number;
  body: unknown;
}

@Injectable()
export class GatewayService {
  private readonly coreUrl: string;
  private readonly catalogUrl: string;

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
  ): Promise<ProxyResult> {
    const baseUrl = service === 'core' ? this.coreUrl : this.catalogUrl;
    const headers: Record<string, string> = {};

    if (authorization) {
      headers.authorization = authorization;
    }

    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      const contentType = response.headers.get('content-type') ?? '';
      const responseBody = contentType.includes('application/json')
        ? await response.json()
        : await response.text();

      return { status: response.status, body: responseBody };
    } catch {
      throw new ServiceUnavailableException(`${service} service unavailable`);
    }
  }
}
