import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Tells a returning browser whether what it kept is from this release (src/lib/last-visit.ts).
  env: {
    NEXT_PUBLIC_BUILD: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "local",
  },
  partialPrefetching: true,
  // Bundled OFL fonts read at runtime by the profile & Wrapped OG card renderers.
  outputFileTracingIncludes: {
    "/opengraph-image": ["./assets/fonts/**/*", "./src/app/apple-icon.png", "./public/sample-family/**/*"],
    "/api/og/profile": ["./assets/fonts/**/*"],
    "/api/bot/card": ["./assets/fonts/**/*"],
    "/api/og/wrapped": ["./assets/fonts/**/*"],
    "/api/og/wrapped/family": ["./assets/fonts/**/*"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'self' https://discord.com https://*.discord.com https://*.discordsays.com",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
