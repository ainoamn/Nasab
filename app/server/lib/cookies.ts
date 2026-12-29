import type { CookieOptions } from "hono/utils/cookie";

function isLocalhost(headers: Headers): boolean {
  const host = headers.get("host") || "";
  return host.startsWith("localhost:") || host.startsWith("127.0.0.1:");
}

/**
 * Session cookies are Host-only and SameSite=Lax (BHD session policy).
 * Production HTTPS: Secure. Localhost / non-prod: Lax without Secure for HTTP Vite.
 */
export function getSessionCookieOptions(headers: Headers): CookieOptions {
  const localhost = isLocalhost(headers);
  const isProduction = process.env.NODE_ENV === "production";

  if (isProduction && !localhost) {
    return {
      httpOnly: true,
      path: "/",
      sameSite: "Lax",
      secure: true,
    };
  }

  return {
    httpOnly: true,
    path: "/",
    sameSite: "Lax",
    secure: false,
  };
}
