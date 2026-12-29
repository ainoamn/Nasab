import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { env } from "../lib/env";
import { getSessionCookieOptions } from "../lib/cookies";
import { Session } from "@contracts/constants";
import { getClientIp } from "../lib/client-ip";
import { ensureUserIdentity } from "../couponService";
import { getBrowserOrigin } from "../lib/request-origin";
import { issueSessionForUser } from "../lib/issue-session";
import { rateLimit, clientRateKey } from "../lib/rate-limit";
import {
  BHD_OAUTH_STATE_COOKIE,
  bhdAuthorizeUrl,
  bhdEndSessionUrl,
  bhdIdentityIssuer,
  bhdOauthClientId,
  bhdOauthClientSecret,
  bhdPostLogoutRedirectUri,
  bhdRedirectUri,
  createPkce,
  decodeOauthStateCookie,
  defaultReturnTo,
  encodeOauthStateCookie,
  isBhdIdentityReady,
  isSafeReturnTo,
  oauthStateCookieOptions,
  randomUrlToken,
  verifyBhdIdToken,
} from "../lib/bhd-identity";
import { linkOrCreateBhdUser } from "../queries/bhd-users";
import { incrementSessionVersion } from "../queries/users";
import { authenticateRequest } from "../kimi/auth";
import { identitySessionMaxAgeSecCached } from "../lib/bhd-runtime";
import { findUserByBhdSub } from "../queries/bhd-users";

function oauthCookieOpts(headers: Headers) {
  const host = headers.get("host") || "";
  const localhost =
    host.startsWith("localhost:") || host.startsWith("127.0.0.1:");
  const secure = process.env.NODE_ENV === "production" && !localhost;
  return oauthStateCookieOptions(secure);
}

function loginErrorRedirect(reason?: string) {
  const params = new URLSearchParams({ error: "bhd" });
  if (reason) params.set("reason", reason);
  return `/login?${params.toString()}`;
}

export function createBhdStartHandler() {
  return async (c: Context) => {
    if (!isBhdIdentityReady()) {
      return c.redirect(loginErrorRedirect(), 302);
    }

    const ip = getClientIp(c.req.raw.headers);
    const rl = await rateLimit({
      key: clientRateKey("oauth-bhd", ip),
      limit: 10,
      windowMs: 60_000,
    });
    if (!rl.ok) return c.json({ error: "Too many requests" }, 429);

    const origin = getBrowserOrigin(c.req.raw.headers, c.req.url);
    const redirectUri = bhdRedirectUri(origin);
    const issuer = bhdIdentityIssuer();
    const clientId = bhdOauthClientId();
    const requested = c.req.query("returnTo");
    const returnTo = isSafeReturnTo(requested) ? requested! : defaultReturnTo();
    const state = randomUrlToken();
    const nonce = randomUrlToken();
    const { verifier, challenge } = createPkce();

    const authorize = bhdAuthorizeUrl({
      issuer,
      clientId,
      redirectUri,
      state,
      nonce,
      challenge,
    });

    setCookie(
      c,
      BHD_OAUTH_STATE_COOKIE,
      encodeOauthStateCookie({ state, nonce, verifier, returnTo, redirectUri }),
      oauthCookieOpts(c.req.raw.headers),
    );
    return c.redirect(authorize, 302);
  };
}

export function createBhdCallbackHandler() {
  return async (c: Context) => {
    const cookieOpts = oauthCookieOpts(c.req.raw.headers);
    const saved = decodeOauthStateCookie(getCookie(c, BHD_OAUTH_STATE_COOKIE));
    deleteCookie(c, BHD_OAUTH_STATE_COOKIE, cookieOpts);

    const error = c.req.query("error");
    const code = c.req.query("code");
    const state = c.req.query("state");

    if (!isBhdIdentityReady()) {
      return c.redirect(loginErrorRedirect("ready"), 302);
    }
    if (error) {
      if (error === "ACCOUNT_SECURITY_HOLD" || error === "security_hold") {
        return c.redirect(`${bhdIdentityIssuer()}/recover`, 302);
      }
      return c.redirect(loginErrorRedirect(error === "access_denied" ? "denied" : error.slice(0, 40)), 302);
    }
    if (!saved || !code || !state || saved.state !== state) {
      return c.redirect(loginErrorRedirect("state"), 302);
    }

    const issuer = bhdIdentityIssuer();
    const clientId = bhdOauthClientId();

    try {
      const tokenResp = await fetch(`${issuer}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: saved.redirectUri,
          client_id: clientId,
          client_secret: bhdOauthClientSecret(),
          code_verifier: saved.verifier,
        }),
      });
      if (!tokenResp.ok) {
        console.error("[BHD OIDC] token", tokenResp.status, await tokenResp.text());
        return c.redirect(loginErrorRedirect("token"), 302);
      }
      const tokens = (await tokenResp.json()) as {
        id_token?: string;
        access_token?: string;
      };
      if (!tokens.id_token) {
        return c.redirect(loginErrorRedirect("id_token"), 302);
      }

      const claims = await verifyBhdIdToken(
        tokens.id_token,
        {
          issuer,
          audience: clientId,
          nonce: saved.nonce,
        },
        tokens.access_token,
      );

      const user = await linkOrCreateBhdUser({
        sub: claims.sub,
        email: claims.email,
        name: claims.name,
        picture: claims.picture,
        preferredUsername: claims.preferredUsername,
        phoneNumber: claims.phoneNumber,
        ip: getClientIp(c.req.raw.headers),
      });
      await ensureUserIdentity(user.id);

      /** القسم 0.7 / 0.2: امسح جلسة المنتج السابقة قبل ضبط كوكي الحساب القادم من الهوية */
      const sessionCookie = getSessionCookieOptions(c.req.raw.headers);
      try {
        const previous = await authenticateRequest(c.req.raw.headers);
        if (previous.id !== user.id) {
          await incrementSessionVersion(previous.id);
        }
      } catch {
        /* لا جلسة سابقة */
      }
      setCookie(c, Session.cookieName, "", {
        ...sessionCookie,
        maxAge: 0,
      });

      const token = await issueSessionForUser(
        user.id,
        user.unionId,
        env.appId || "nasab-app",
      );
      setCookie(c, Session.cookieName, token, {
        ...sessionCookie,
        maxAge: identitySessionMaxAgeSecCached(),
      });

      const dest = isSafeReturnTo(saved.returnTo)
        ? saved.returnTo
        : defaultReturnTo();
      return c.redirect(dest, 302);
    } catch (err) {
      const message = err instanceof Error ? err.message : "callback";
      console.error("[BHD OIDC]", err);
      return c.redirect(loginErrorRedirect(message.slice(0, 40)), 302);
    }
  };
}

export function createBhdLogoutHandler() {
  return async (c: Context) => {
    const origin = getBrowserOrigin(c.req.raw.headers, c.req.url);
    const sessionOpts = getSessionCookieOptions(c.req.raw.headers);
    try {
      const user = await authenticateRequest(c.req.raw.headers);
      await incrementSessionVersion(user.id);
    } catch {
      /* already signed out */
    }
    setCookie(c, Session.cookieName, "", {
      ...sessionOpts,
      maxAge: 0,
    });

    if (!isBhdIdentityReady()) {
      return c.redirect("/login", 302);
    }
    const dest = bhdEndSessionUrl({
      issuer: bhdIdentityIssuer(),
      clientId: bhdOauthClientId(),
      postLogoutRedirectUri: bhdPostLogoutRedirectUri(origin),
    });
    if (c.req.method === "POST") {
      return c.json({ ok: true, endSessionUrl: dest });
    }
    return c.redirect(dest, 302);
  };
}

type WindowProfile = {
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
};

async function profileFromWindowToken(token: string): Promise<WindowProfile> {
  const issuer = bhdIdentityIssuer();
  const response = await fetch(`${issuer}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`me_${response.status}`);
  const body = (await response.json()) as {
    user?: { id?: string; email?: string; name?: string; picture?: string | null } | null;
  };
  const user = body.user;
  const email = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
  if (!user?.id || !email) throw new Error("claims");
  return {
    sub: user.id,
    email,
    name: typeof user.name === "string" && user.name.trim() ? user.name.trim() : email.split("@")[0],
    picture: typeof user.picture === "string" && user.picture.startsWith("https://") ? user.picture : null,
  };
}

function bindReturnPath(returnTo: string, sub: string) {
  const safe = isSafeReturnTo(returnTo) ? returnTo : defaultReturnTo();
  try {
    const url = new URL(safe, "https://bhd.local");
    url.searchParams.set("au", sub);
    url.searchParams.set("_bhd", String(Date.now()));
    return `${url.pathname}${url.search}`;
  } catch {
    return safe;
  }
}

function wantsJson(c: Context) {
  const accept = c.req.header("accept") || "";
  return accept.includes("application/json");
}

export function createBhdRebindHandler() {
  return async (c: Context) => {
    const json = wantsJson(c);
    if (!isBhdIdentityReady()) {
      if (json) return c.json({ ok: false, error: "sso" }, 503);
      return c.redirect("/login?local=1", 303);
    }

    let token = "";
    let returnTo = "/";
    const contentType = c.req.header("content-type") || "";
    if (c.req.method === "POST" && contentType.includes("application/json")) {
      const json = (await c.req.json().catch(() => ({}))) as { token?: string; returnTo?: string };
      token = typeof json.token === "string" ? json.token.trim() : "";
      returnTo = isSafeReturnTo(json.returnTo) ? json.returnTo! : defaultReturnTo();
    } else if (c.req.method === "POST") {
      const form = (await c.req.parseBody().catch(() => ({}))) as Record<
        string,
        string | File
      >;
      token = String(form.token || "").trim();
      const rawReturn = String(form.returnTo || "");
      returnTo = isSafeReturnTo(rawReturn) ? rawReturn : defaultReturnTo();
    } else {
      returnTo = isSafeReturnTo(c.req.query("returnTo")) ? c.req.query("returnTo")! : defaultReturnTo();
    }

    const header = c.req.header("authorization");
    if (!token && header?.toLowerCase().startsWith("bearer ")) token = header.slice(7).trim();
    if (!token || token.length < 20) {
      if (json) return c.json({ ok: false, error: "token" }, 401);
      return c.redirect(`/api/auth/bhd/start?returnTo=${encodeURIComponent(returnTo)}`, 303);
    }

    const sessionCookie = getSessionCookieOptions(c.req.raw.headers);
    const maxAge = identitySessionMaxAgeSecCached();

    try {
      const profile = await profileFromWindowToken(token);
      let currentBhdSub: string | null = null;
      let currentUser: Awaited<ReturnType<typeof authenticateRequest>> | null = null;
      try {
        currentUser = await authenticateRequest(c.req.raw.headers);
        if (currentUser.bhdSub) currentBhdSub = String(currentUser.bhdSub);
        else if (currentUser.unionId?.startsWith("bhd:")) currentBhdSub = currentUser.unionId.slice(4);
      } catch {
        /* no product session */
      }

      if (currentBhdSub && currentBhdSub === profile.sub) {
        if (json) {
          c.header("Cache-Control", "no-store, no-cache, must-revalidate, private");
          c.header("Pragma", "no-cache");
          return c.json({
            ok: true,
            unchanged: true,
            user: {
              id: profile.sub,
              email: currentUser?.email ?? profile.email,
              name: currentUser?.name ?? profile.name ?? profile.email,
            },
          });
        }
        const existing = await findUserByBhdSub(profile.sub);
        if (existing) {
          const sessionToken = await issueSessionForUser(
            existing.id,
            existing.unionId,
            env.appId || "nasab-app",
          );
          setCookie(c, Session.cookieName, sessionToken, { ...sessionCookie, maxAge });
        }
        c.header("Cache-Control", "no-store, no-cache, must-revalidate");
        c.header("Pragma", "no-cache");
        return c.redirect(returnTo, 303);
      }

      const linked = await linkOrCreateBhdUser({
        sub: profile.sub,
        email: profile.email,
        name: profile.name,
        picture: profile.picture,
        preferredUsername: null,
        phoneNumber: null,
        ip: getClientIp(c.req.raw.headers),
      });
      await ensureUserIdentity(linked.id);
      try {
        const previous = await authenticateRequest(c.req.raw.headers);
        if (previous.id !== linked.id) {
          await incrementSessionVersion(previous.id);
        }
      } catch {
        /* none */
      }
      setCookie(c, Session.cookieName, "", { ...sessionCookie, maxAge: 0 });
      const sessionToken = await issueSessionForUser(
        linked.id,
        linked.unionId,
        env.appId || "nasab-app",
      );
      setCookie(c, Session.cookieName, sessionToken, { ...sessionCookie, maxAge });
      c.header("Cache-Control", "no-store, no-cache, must-revalidate, private");
      c.header("Pragma", "no-cache");

      if (json) {
        return c.json({
          ok: true,
          user: {
            id: profile.sub,
            email: linked.email ?? profile.email,
            name: linked.name ?? profile.name ?? profile.email,
          },
        });
      }
      return c.redirect(bindReturnPath(returnTo, profile.sub), 303);
    } catch {
      setCookie(c, Session.cookieName, "", { ...sessionCookie, maxAge: 0 });
      if (json) {
        return c.json({ ok: false, error: "rebind" }, 401);
      }
      const continueUrl = `/api/auth/bhd/start?returnTo=${encodeURIComponent(returnTo)}`;
      return c.redirect(`/api/auth/bhd/logout?continue=${encodeURIComponent(continueUrl)}`, 303);
    }
  };
}

export function bhdEndSessionUrlForOrigin(
  origin: string,
  options?: { all?: boolean },
): string | undefined {
  if (!isBhdIdentityReady()) return undefined;
  return bhdEndSessionUrl({
    issuer: bhdIdentityIssuer(),
    clientId: bhdOauthClientId(),
    postLogoutRedirectUri: bhdPostLogoutRedirectUri(origin),
    all: options?.all,
  });
}
