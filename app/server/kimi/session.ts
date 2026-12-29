import * as jose from "jose";
import { Session } from "@contracts/constants";
import { env } from "../lib/env";
import type { SessionPayload } from "./types";

const JWT_ALG = "HS256";

export function sessionMaxAgeSec(overrideSec?: number): number {
  if (typeof overrideSec === "number" && overrideSec > 0) {
    return Math.floor(overrideSec);
  }
  return Math.floor(Session.maxAgeMs / 1000);
}

export async function signSessionToken(
  payload: SessionPayload,
  maxAgeSec?: number,
): Promise<string> {
  const secret = new TextEncoder().encode(env.appSecret);
  const ttl = sessionMaxAgeSec(maxAgeSec);
  return new jose.SignJWT({ ...payload })
    .setProtectedHeader({ alg: JWT_ALG })
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(secret);
}

export async function verifySessionToken(
  token: string,
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const secret = new TextEncoder().encode(env.appSecret);
    const { payload } = await jose.jwtVerify(token, secret, {
      algorithms: [JWT_ALG],
    });
    const unionId = payload.unionId as string | undefined;
    const clientId = payload.clientId as string | undefined;
    const sessionVersion = Number(payload.sessionVersion ?? 0);
    if (!unionId || !clientId) return null;
    return { unionId, clientId, sessionVersion };
  } catch {
    return null;
  }
}
