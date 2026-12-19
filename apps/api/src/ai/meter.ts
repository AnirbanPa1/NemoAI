import { and, eq, lt, sql } from 'drizzle-orm';
import { aiUsage, type Db } from '../db.ts';
import { ServiceError } from '../errors.ts';
import type { Meter } from './types.ts';

function limit(name: string, fallback: number) {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) throw new ServiceError(503, 'An AI quota setting is invalid.');
  return value;
}

export function createMeter(db: Db): Meter {
  return {
    async reserve(model, context) {
      context.signal?.throwIfAborted();
      const now = Date.now();
      const minute = new Date(Math.floor(now / 60_000) * 60_000);
      const day = new Date(Math.floor(now / 86_400_000) * 86_400_000);
      const scopes = [
        { scope: 'minute:' + model, bucket: minute, maximum: limit('AI_MODEL_REQUESTS_PER_MINUTE', 8), window: 60_000 },
        { scope: 'model:' + model, bucket: day, maximum: limit('AI_MODEL_REQUESTS_PER_DAY', 90), window: 86_400_000 },
        { scope: 'account:' + context.owner, bucket: day, maximum: limit('AI_ACCOUNT_REQUESTS_PER_DAY', 20), window: 86_400_000 },
      ];
      await db.transaction(async tx => {
        for (const {scope, bucket, maximum, window} of scopes) {
          const [reserved] = await tx.insert(aiUsage).values({scope, bucket, requests:1})
            .onConflictDoUpdate({
              target:[aiUsage.scope, aiUsage.bucket],
              set:{requests:sql`${aiUsage.requests} + 1`},
              setWhere:lt(aiUsage.requests,maximum),
            }).returning({requests:aiUsage.requests});
          if (!reserved) {
            const wait = Math.max(1, Math.ceil((bucket.getTime() + window - now) / 1000));
            const message = window === 60_000 ? 'Nemo is busy. Try again in a moment.' : 'Nemo reached its daily AI limit. Try again after midnight UTC.';
            throw new ServiceError(429,message,wait);
          }
        }
        context.signal?.throwIfAborted();
      });
      return day.toISOString();
    },
    async record(model, day, usage) {
      await db.update(aiUsage).set({
        inputTokens:sql`${aiUsage.inputTokens} + ${usage.input}`,
        outputTokens:sql`${aiUsage.outputTokens} + ${usage.output}`,
      }).where(and(eq(aiUsage.scope,'model:'+model),eq(aiUsage.bucket,new Date(day))));
    },
  };
}

export async function pruneUsage(db: Db) {
  await db.delete(aiUsage).where(sql`(${aiUsage.scope} like 'model:%' and ${aiUsage.bucket} < now() - interval '30 days')
    or (${aiUsage.scope} not like 'model:%' and ${aiUsage.bucket} < now() - interval '2 days')`);
}
