import {
  Controller,
  Get,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

const MAX_HEAP_BYTES = 512 * 1024 * 1024; // 512 MB

@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  /** Liveness probe: process-only check (NEVER touches DB/Redis to avoid restart storms) */
  @Get('live')
  live() {
    return {
      status: 'ok',
      service: 'core-api',
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  /** Readiness probe: verifies PostgreSQL connectivity + V8 heap threshold */
  @Get('ready')
  async ready() {
    const heapUsed = process.memoryUsage().heapUsed;
    if (heapUsed > MAX_HEAP_BYTES) {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'core-api',
        reason: 'heap_limit_exceeded',
        heapUsedBytes: heapUsed,
      });
    }

    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'core-api',
        database: 'disconnected',
      });
    }

    return {
      status: 'ok',
      service: 'core-api',
      database: 'connected',
      heapUsedMb: Math.round(heapUsed / (1024 * 1024)),
      timestamp: new Date().toISOString(),
    };
  }
}
