export const recoveryPath = "/admin/reset-password";
export const recoveryCookieOptions = {
  name: "zaya-recovery-auth",
  path: recoveryPath,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 15 * 60,
};
