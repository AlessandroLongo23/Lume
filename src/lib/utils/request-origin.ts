import type { NextRequest } from 'next/server';

/**
 * The site the visitor is on, for links sent by email. Follows the forwarded
 * host, so a preview deployment never sends production links.
 */
export function requestOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost) {
    return `${request.headers.get('x-forwarded-proto') ?? 'https'}://${forwardedHost}`;
  }
  return new URL(request.url).origin;
}
