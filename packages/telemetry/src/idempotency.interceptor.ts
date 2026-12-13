import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Observable, of, from, throwError } from 'rxjs';
import { switchMap, tap, catchError } from 'rxjs/operators';
import Redis from 'ioredis';

export interface IdempotencyRecord {
  state: 'PROCESSING' | 'COMPLETED';
  response?: any;
  createdAt: number;
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);
  private client: Redis | null = null;
  private readonly inMemoryFallback = new Map<
    string,
    { record: IdempotencyRecord; expiresAt: number }
  >();

  constructor() {
    const host = process.env.REDIS_HOST || 'localhost';
    const port = Number(process.env.REDIS_PORT || 6379);

    try {
      this.client = new Redis({
        host,
        port,
        retryStrategy: (times) => {
          if (times > 3) {
            this.logger.warn(
              'Redis connection failed. Idempotency fallback to in-memory store.',
            );
            return null;
          }
          return Math.min(times * 200, 1000);
        },
        lazyConnect: true,
      });

      this.client
        .connect()
        .then(() => {
          this.logger.log(`Idempotency connected to Redis at ${host}:${port}`);
        })
        .catch((err) => {
          this.logger.warn(
            `Redis not reachable for Idempotency (${err.message}). Using in-memory fallback.`,
          );
        });
    } catch (err: any) {
      this.logger.warn(`Idempotency Redis init error: ${err.message}`);
    }
  }

  private async getRecord(key: string): Promise<IdempotencyRecord | null> {
    if (this.client && this.client.status === 'ready') {
      try {
        const raw = await this.client.get(key);
        return raw ? (JSON.parse(raw) as IdempotencyRecord) : null;
      } catch (e: any) {
        this.logger.warn(`Redis get failed (${key}): ${e.message}`);
      }
    }

    const fallback = this.inMemoryFallback.get(key);
    if (fallback) {
      if (Date.now() > fallback.expiresAt) {
        this.inMemoryFallback.delete(key);
        return null;
      }
      return fallback.record;
    }
    return null;
  }

  private async tryAcquireProcessingLock(
    key: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const record: IdempotencyRecord = {
      state: 'PROCESSING',
      createdAt: Date.now(),
    };

    if (this.client && this.client.status === 'ready') {
      try {
        // Atomic Redis SET key value EX ttl NX: only ONE concurrent request can win the lock
        const res = await this.client.set(
          key,
          JSON.stringify(record),
          'EX',
          ttlSeconds,
          'NX',
        );
        return res === 'OK';
      } catch (e: any) {
        this.logger.warn(`Redis SET NX failed (${key}): ${e.message}`);
      }
    }

    const now = Date.now();
    const existing = this.inMemoryFallback.get(key);
    if (existing && now <= existing.expiresAt) {
      return false;
    }

    this.inMemoryFallback.set(key, {
      record,
      expiresAt: now + ttlSeconds * 1000,
    });
    return true;
  }

  private async setRecord(
    key: string,
    record: IdempotencyRecord,
    ttlSeconds: number,
  ): Promise<void> {
    if (this.client && this.client.status === 'ready') {
      try {
        await this.client.set(key, JSON.stringify(record), 'EX', ttlSeconds);
        return;
      } catch (e: any) {
        this.logger.warn(`Redis set failed (${key}): ${e.message}`);
      }
    }

    this.inMemoryFallback.set(key, {
      record,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  private async deleteRecord(key: string): Promise<void> {
    if (this.client && this.client.status === 'ready') {
      try {
        await this.client.del(key);
        return;
      } catch (e: any) {
        this.logger.warn(`Redis del failed (${key}): ${e.message}`);
      }
    }
    this.inMemoryFallback.delete(key);
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const idempotencyKey =
      req?.headers?.['idempotency-key'] || req?.headers?.['x-idempotency-key'];

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return next.handle();
    }

    const cacheKey = `idempotency:${idempotencyKey.trim()}`;

    // Atomic acquire first (SET NX) to eliminate GET-then-SET concurrency race condition
    return from(this.tryAcquireProcessingLock(cacheKey, 60)).pipe(
      switchMap((acquired) => {
        if (!acquired) {
          return from(this.getRecord(cacheKey)).pipe(
            switchMap((cached) => {
              if (cached?.state === 'COMPLETED') {
                this.logger.debug(
                  `[Idempotency HIT] Returning cached response for key: ${idempotencyKey}`,
                );
                if (res?.setHeader) {
                  res.setHeader('X-Idempotent-Replayed', 'true');
                }
                return of(cached.response);
              }
              throw new ConflictException(
                'A request with this Idempotency-Key is currently being processed. Please retry shortly.',
              );
            }),
          );
        }

        return next.handle().pipe(
          tap(async (response) => {
            // Cache completed response for 24 hours (86400s)
            await this.setRecord(
              cacheKey,
              {
                state: 'COMPLETED',
                response,
                createdAt: Date.now(),
              },
              86400,
            );
          }),
          catchError((err) => {
            // On failure, release lock so client can safely retry
            return from(this.deleteRecord(cacheKey)).pipe(
              switchMap(() => throwError(() => err)),
            );
          }),
        );
      }),
    );
  }
}
