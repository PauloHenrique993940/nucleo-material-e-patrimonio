import { createHash } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from '../repositories/db.js';

type LimitRow = { count: number; resetAt: Date };

/** A database-backed fixed-window limiter shared by every API instance. */
export function persistentRateLimit({
  key,
  windowMs,
  limit,
  message,
}: {
  key: (req: Request) => string;
  windowMs: number;
  limit: number;
  message: string;
}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const digest = createHash('sha256').update(key(req)).digest('hex');
    const rows = await db.$queryRaw<LimitRow[]>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${digest}, 1, NOW() + (${windowMs} * INTERVAL '1 millisecond'))
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW()
          THEN NOW() + (${windowMs} * INTERVAL '1 millisecond') ELSE "RateLimitBucket"."resetAt" END
      RETURNING "count", "resetAt"
    `;
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - rows[0].count)));
    if (rows[0].count > limit) {
      res.setHeader(
        'Retry-After',
        String(Math.max(1, Math.ceil((rows[0].resetAt.getTime() - Date.now()) / 1000))),
      );
      res.status(429).json({ message });
      return;
    }
    res.on('finish', () => {
      if (res.statusCode < 400)
        void db.$executeRaw`UPDATE "RateLimitBucket" SET "count" = GREATEST(0, "count" - 1)
          WHERE "key" = ${digest} AND "resetAt" = ${rows[0].resetAt}`.catch(() => undefined);
    });
    // Opportunistically remove expired IP/account hashes without a separate worker.
    if (Math.random() < 0.01)
      void db.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "resetAt" < NOW() - INTERVAL '1 day'`.catch(() => undefined);
    next();
  };
}
