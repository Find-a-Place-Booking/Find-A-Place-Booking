import type { NextConfig } from "next";
import { createHash, randomUUID } from "node:crypto";

const deploymentIdentity = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL;
const webAppRelease = process.env.NODE_ENV === "development"
  ? "local-development"
  : deploymentIdentity
    ? createHash("sha256").update(deploymentIdentity).digest("hex").slice(0, 32)
    : randomUUID();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_FAP_WEBAPP_RELEASE: webAppRelease,
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "thumb.wikimedia.org" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "microphone=(), geolocation=()" },
        ],
      },
      ...["/host-agreement", "/terms", "/cancellation-policy", "/privacy"].map((source) => ({
        source,
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      })),
    ];
  },
};

export default nextConfig;
