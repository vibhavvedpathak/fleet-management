import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // copies only the files needed to run, for a small Docker image
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
