import type { NextConfig } from "next";
const photoHost = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Auth redirects must preserve the exact host that owns the PKCE cookies.
  skipProxyUrlNormalize: true,
  // Next 16 can log Server Function arguments in development; Auth forms are private.
  logging: {
    serverFunctions: false,
    browserToTerminal: false,
    incomingRequests: { ignore: [/\/admin(?:\/|\?|$)/, /\/api\/webhooks\/(?:meta-whatsapp|mercadopago)(?:\/|\?|$)/, /\/api\/cart\/bookings(?:\/|\?|$)/, /\/reserva(?:\/|\?|$)/] },
  },
  images: {
    remotePatterns: photoHost ? [{ protocol: photoHost.protocol === "https:" ? "https" : "http", hostname: photoHost.hostname, port: photoHost.port, pathname: "/storage/v1/object/public/zaya-product-images/**", search: "" }] : [],
    qualities: [75,85], maximumRedirects: 0, maximumResponseBody: 5*1024*1024,
    // Only the isolated local Supabase fixture uses a loopback image host.
    dangerouslyAllowLocalIP: photoHost?.hostname === "127.0.0.1" || photoHost?.hostname === "localhost",
  },
};

export default nextConfig;
