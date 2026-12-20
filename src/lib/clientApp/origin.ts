import 'server-only';
import { networkInterfaces } from 'node:os';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]']);

/**
 * The origin the caller actually used (https://lume.app, http://192.168.1.20:3100),
 * for links that will be opened on another device: QR codes and WhatsApp links.
 * request.nextUrl.origin reports the address the server listens on, which in
 * development is http://0.0.0.0:3100 and opens nowhere. Same approach as the
 * public booking route's cancel links.
 *
 * In development, an admin opened at localhost would put "localhost" in the
 * link, which on a phone means the phone itself. There the host is swapped
 * for this machine's address on the local network, port kept, so a phone on
 * the same Wi-Fi can open it.
 */
export function requestOrigin(request: Request): string {
  const h = request.headers;
  let host = h.get('x-forwarded-host') ?? h.get('host');
  if (!host) return new URL(request.url).origin;
  if (process.env.NODE_ENV !== 'production') {
    const { hostname, port } = new URL(`http://${host}`);
    const lan = LOOPBACK.has(hostname) ? lanAddress() : null;
    if (lan) host = port ? `${lan}:${port}` : lan;
  }
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || /^\d+\.\d+\.\d+\.\d+/.test(host) ? 'http' : 'https');
  return `${proto}://${host}`;
}

/** The first non-internal IPv4 address, private ranges first (a VPN tunnel can list a public one earlier). */
function lanAddress(): string | null {
  const all = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a!.address);
  return all.find((a) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a)) ?? all[0] ?? null;
}
