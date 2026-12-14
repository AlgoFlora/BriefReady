import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: { BRIEFREADY_HOSTED: String(process.env.NETLIFY === "true") },
  outputFileTracingRoot: process.cwd(),
  outputFileTracingExcludes: { "/*": ["./data/**/*", "./.local-tools/**/*", "./.env*"] },
  // Keep local production builds separate from the dev server.
  distDir:
    process.env.NODE_ENV === "production" && process.env.NETLIFY !== "true" ? ".next-workspace" : ".next",
  webpack(config, { isServer }) {
    if (!isServer) config.resolve.alias["../llm/adapter$"] = path.resolve("src/lib/llm/offline.ts");
    return config;
  },
  experimental: { cpus: 3 },
  devIndicators: false,
  poweredByHeader: false,
  serverExternalPackages: ["mammoth", "pdfkit", "pg", "@netlify/database"],
  outputFileTracingIncludes: { "/api/projects/*/pdf": ["./assets/fonts/*.ttf"] },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self';",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
