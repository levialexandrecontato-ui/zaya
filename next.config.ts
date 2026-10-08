import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Auth redirects must preserve the exact host that owns the PKCE cookies.
  skipProxyUrlNormalize: true,
  // Next 16 can log Server Function arguments in development; Auth forms are private.
  logging: {
    serverFunctions: false,
    browserToTerminal: false,
    incomingRequests: { ignore: [/\/admin(?:\/|\?|$)/] },
  },
  // The temporary reference crops are already small WebP assets; avoid upscaling them.
  // Enable the default optimizer when higher-resolution kit photography is supplied.
  images: { unoptimized: true },
};

export default nextConfig;
