import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

function supabaseStoragePattern() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    return [{
      protocol: url.protocol.replace(':', '') as 'http' | 'https',
      hostname: url.hostname,
      port: url.port,
      pathname: '/storage/v1/object/public/**',
    }];
  } catch {
    return [];
  }
}

/**
 * This machine's IPv4 addresses on the local network. In development Next
 * blocks its own scripts and hot reload for any origin but localhost, so a page
 * opened from a phone (the client-app preview QR, an invite link) renders but
 * never hydrates: nothing responds to a tap. Read at server start, so restart
 * the dev server after changing network.
 */
function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a!.address);
}

const nextConfig: NextConfig = {
  // scripts/dev-local-db.sh builds into .next-local so it can run beside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Development only: Next ignores this option in production builds.
  allowedDevOrigins: lanAddresses(),
  // The client app's API authenticates with a bearer token, never cookies, so
  // any origin may call it (native apps send no Origin; the Expo web preview does).
  async headers() {
    return [
      {
        source: '/api/app/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, DELETE, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'authorization, content-type' },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      // The configured Supabase host, so storage images also load from the
      // local stack (http://127.0.0.1:54431 under `npm run dev:local`).
      ...supabaseStoragePattern(),
      // Local only: the demo salon's mock photos (supabase/local/mock_photos.sql)
      // are Unsplash URLs. Allowed only under `npm run dev:local`, never in a build.
      ...(process.env.NEXT_DIST_DIR === '.next-local'
        ? [{ protocol: 'https' as const, hostname: 'images.unsplash.com', pathname: '/**' }]
        : []),
    ],
  },
};

export default nextConfig;
