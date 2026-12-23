import 'server-only';
import { createHmac } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { AdminClient } from '@/lib/supabase/admin';

export const HOUR = 60 * 60;
export const DAY = 24 * HOUR;

export interface RateLimit {
  /** What is counted, e.g. `booking:ip`. */
  name: string;
  /** Who it is counted for: an IP, an email, a phone, a salon id. Stored hashed. */
  value: string;
  max: number;
  windowSeconds: number;
}

/** The visitor's address as set by the hosting proxy, which overwrites what a client sends. */
export function clientIp(request: NextRequest): string {
  return (
    request.headers.get('x-real-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function hashedKey({ name, value }: RateLimit): string {
  const digest = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update(`lume:rate-limit:v1:${name}:${value.trim().toLowerCase()}`)
    .digest('base64url');
  return `${name}:${digest}`;
}

/**
 * Counts one hit on every limit and answers whether all of them allow it. When
 * the counter itself fails the request goes through: a visitor must not lose a
 * booking because of it.
 */
export async function withinRateLimits(admin: AdminClient, limits: RateLimit[]): Promise<boolean> {
  const results = await Promise.all(
    limits.map(async (limit) => {
      const { data, error } = await admin.rpc('hit_rate_limit', {
        p_key: hashedKey(limit),
        p_max: limit.max,
        p_window_seconds: limit.windowSeconds,
      });
      if (error) {
        console.error(`Rate limit ${limit.name} not counted:`, error.message);
        return true;
      }
      return data;
    }),
  );
  return results.every(Boolean);
}
