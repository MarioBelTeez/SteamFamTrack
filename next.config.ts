import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Bundled OFL fonts read at runtime by the profile & Wrapped OG card renderers.
  outputFileTracingIncludes: {
    "/opengraph-image": ["./assets/fonts/**/*", "./src/app/apple-icon.png", "./public/sample-family/**/*"],
    "/api/og/profile": ["./assets/fonts/**/*"],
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
