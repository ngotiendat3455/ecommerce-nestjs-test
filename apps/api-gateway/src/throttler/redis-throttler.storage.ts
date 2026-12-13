import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage } from '@nestjs/throttler';
import Redis from 'ioredis';

interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

@Injectable()
export class RedisThrottlerStorage
  implements ThrottlerStorage, OnModuleDestroy
{
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly client: Redis | null = null;
  private readonly fallback = new Map<
    string,
    { hits: number; expiresAt: number }
  >();

  constructor(configService: ConfigService) {
    const host = configService.get<string>('REDIS_HOST', 'localhost');
    const port = Number(configService.get<string>('REDIS_PORT', '6379'));

    this.client = new Redis({
      host,
      port,
      lazyConnect: true,
      retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
    });

    this.client
      .connect()
      .then(() =>
        this.logger.log(
          `[Throttler] Connected to distributed Redis store at ${host}:${port}`,
        ),
      )
      .catch((err) =>
        this.logger.warn(
          `[Throttler] Redis unavailable (${err?.message}); falling back to in-memory store`,
        ),
      );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client && this.client.status !== 'end') {
      await this.client.quit().catch(() => {});
    }
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const redisKey = `throttle:${throttlerName}:${key}`;

    if (this.client && this.client.status === 'ready') {
      try {
        const totalHits = await this.client.incr(redisKey);
        if (totalHits === 1) {
          await this.client.pexpire(redisKey, ttl);
        }
        const pttl = await this.client.pttl(redisKey);
        const timeToExpire = Math.max(0, Math.ceil(pttl / 1000));
        const isBlocked = totalHits > limit;
        const timeToBlockExpire = isBlocked
          ? Math.max(timeToExpire, Math.ceil(blockDuration / 1000))
          : 0;

        return { totalHits, timeToExpire, isBlocked, timeToBlockExpire };
      } catch (err: any) {
        this.logger.warn(
          `[Throttler] Redis increment failed (${err?.message}); using fallback`,
        );
      }
    }

    // In-memory fallback for local dev without Redis
    const now = Date.now();
    const existing = this.fallback.get(redisKey);
    if (!existing || now > existing.expiresAt) {
      this.fallback.set(redisKey, { hits: 1, expiresAt: now + ttl });
      return {
        totalHits: 1,
        timeToExpire: Math.ceil(ttl / 1000),
        isBlocked: 1 > limit,
        timeToBlockExpire: 0,
      };
    }

    existing.hits += 1;
    const timeToExpire = Math.max(0, Math.ceil((existing.expiresAt - now) / 1000));
    const isBlocked = existing.hits > limit;
    return {
      totalHits: existing.hits,
      timeToExpire,
      isBlocked,
      timeToBlockExpire: isBlocked ? timeToExpire : 0,
    };
  }
}
