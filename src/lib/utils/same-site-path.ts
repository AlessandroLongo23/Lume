/** `next` only when it stays on this site: "//host", "/\\host" and "@host" would leave it. */
export function sameSitePath(next: string | null, origin: string): string | null {
  if (!next || !next.startsWith('/')) return null;
  const url = new URL(next, origin);
  return url.origin === origin ? `${url.pathname}${url.search}${url.hash}` : null;
}
