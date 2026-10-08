import "server-only";

// Admin sessions are server-managed. The existing public browser client is
// separate; it neither reads these HttpOnly cookies nor authenticates the Home.
export const adminCookieOptions = {
  name: "zaya-admin-auth",
  path: "/admin",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};
