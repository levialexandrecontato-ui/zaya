import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // The temporary reference crops are already small WebP assets; avoid upscaling them.
  // Enable the default optimizer when higher-resolution kit photography is supplied.
  images: { unoptimized: true },
};

export default nextConfig;
