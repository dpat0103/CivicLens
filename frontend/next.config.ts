import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/compare": ["./src/data/comparison-release.json"],
    "/compare": ["./src/data/comparison-release.json"],
  },
};

export default nextConfig;
