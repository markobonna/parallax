import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Card pages and their share images read these files at request time.
  outputFileTracingIncludes: {
    "/*": ["./data/published/**/*", "./data/benchmark/wikicollide-all.json"],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
