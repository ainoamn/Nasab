/**
 * Vercel Edge middleware — BHD-ACCOUNT-SWITCHER §5
 * بلا جلسة منتج صالحة → 307 إلى start (الهوية تُكمل صامتاً إن وُجدت bhd_id).
 */

const PROTECTED =
  /^\/(app|dashboard|account|checkout|admin|trees|setup)(\/|$)/;

function readCookie(cookieHeader, name) {
  if (!cookieHeader) return "";
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

function safeReturnTo(pathname, search) {
  const full = `${pathname}${search || ""}`;
  if (!full.startsWith("/") || full.startsWith("//") || full.includes("://")) {
    return "/app";
  }
  return full.length <= 512 ? full : "/app";
}

function b64urlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function verifyProductJwt(token, secret) {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!ok) return false;
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
    if (payload.exp && payload.exp * 1000 < Date.now()) return false;
    return Boolean(payload.unionId && payload.clientId);
  } catch {
    return false;
  }
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const { pathname, search } = url;

  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/docs/") ||
    pathname === "/login" ||
    pathname.startsWith("/share/") ||
    pathname.startsWith("/invite/") ||
    !PROTECTED.test(pathname)
  ) {
    return new Response(null, {
      headers: { "x-middleware-next": "1" },
    });
  }

  const token = readCookie(request.headers.get("cookie"), "kimi_sid");
  const secret = (typeof process !== "undefined" && process.env && process.env.APP_SECRET) || "";
  if (await verifyProductJwt(token, secret)) {
    return new Response(null, {
      headers: { "x-middleware-next": "1" },
    });
  }

  const dest = new URL("/api/auth/bhd/start", url.origin);
  dest.searchParams.set("returnTo", safeReturnTo(pathname, search));
  return Response.redirect(dest, 307);
}
