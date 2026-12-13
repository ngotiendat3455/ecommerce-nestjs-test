import {
  Controller,
  Get,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

const MAX_HEAP_BYTES = 512 * 1024 * 1024;

@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Get('live')
  live() {
    return {
      status: 'ok',
      service: 'inventory-service',
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  @Get('ready')
  async ready() {
    const heapUsed = process.memoryUsage().heapUsed;
    if (heapUsed > MAX_HEAP_BYTES) {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'inventory-service',
        reason: 'heap_limit_exceeded',
      });
    }

    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'inventory-service',
        database: 'disconnected',
      });
    }

    return {
      status: 'ok',
      service: 'inventory-service',
      database: 'connected',
      heapUsedMb: Math.round(heapUsed / (1024 * 1024)),
      timestamp: new Date().toISOString(),
    };
  }
}
