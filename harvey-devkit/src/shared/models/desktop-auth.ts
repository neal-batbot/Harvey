import crypto from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';

import { db } from '@/core/db';
import { envConfigs } from '@/config';
import { desktopAuthCode, desktopSession, user } from '@/config/db/schema';
import { getUuid } from '@/shared/lib/hash';

const ACCESS_TOKEN_TTL_MS =
  parseInt(envConfigs.desktop_token_ttl_minutes, 10) * 60 * 1000;
const REFRESH_TOKEN_TTL_MS =
  parseInt(envConfigs.desktop_refresh_ttl_days, 10) * 24 * 60 * 60 * 1000;

function base64UrlEncode(input: Buffer | string) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + (4 - (normalized.length % 4 || 4)), '=');
  return Buffer.from(padded, 'base64');
}

export type DesktopTokenPayload = {
  sub: string;
  type: 'desktop';
  iat: number;
  exp: number;
};

export function signDesktopToken(userId: string, expiresAt: Date) {
  const secret = envConfigs.auth_secret;
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload: DesktopTokenPayload = {
    sub: userId,
    type: 'desktop',
    iat: now,
    exp: Math.floor(expiresAt.getTime() / 1000),
  };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const data = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(data)
    .digest();
  return `${data}.${base64UrlEncode(signature)}`;
}

export function verifyDesktopToken(token: string): DesktopTokenPayload | null {
  try {
    const [headerB64, payloadB64, signatureB64] = token.split('.');
    if (!headerB64 || !payloadB64 || !signatureB64) return null;
    const data = `${headerB64}.${payloadB64}`;
    const expected = crypto
      .createHmac('sha256', envConfigs.auth_secret)
      .update(data)
      .digest();
    const actual = base64UrlDecode(signatureB64);
    if (!crypto.timingSafeEqual(expected, actual)) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    if (payload?.type !== 'desktop') return null;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) {
      return null;
    }
    return payload as DesktopTokenPayload;
  } catch {
    return null;
  }
}

export async function createDesktopAuthCode(userId: string) {
  const code = crypto.randomUUID().replace(/-/g, '');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await db().insert(desktopAuthCode).values({
    id: getUuid(),
    code,
    userId,
    expiresAt,
  });
  return code;
}

export async function consumeDesktopAuthCode(code: string) {
  const now = new Date();
  const [record] = await db()
    .select()
    .from(desktopAuthCode)
    .where(
      and(
        eq(desktopAuthCode.code, code),
        isNull(desktopAuthCode.consumedAt),
        gt(desktopAuthCode.expiresAt, now)
      )
    )
    .limit(1);

  if (!record || record.expiresAt < now) {
    return null;
  }

  await db()
    .update(desktopAuthCode)
    .set({ consumedAt: now })
    .where(eq(desktopAuthCode.id, record.id));

  return record.userId;
}

export async function createDesktopSession(input: {
  userId: string;
  deviceInfo?: string | null;
}) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ACCESS_TOKEN_TTL_MS);
  const refreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
  const token = signDesktopToken(input.userId, expiresAt);
  const refreshToken = crypto.randomUUID();

  await db().insert(desktopSession).values({
    id: getUuid(),
    userId: input.userId,
    token,
    refreshToken,
    expiresAt,
    refreshTokenExpiresAt: refreshExpiresAt,
    deviceInfo: input.deviceInfo ?? null,
  });

  return { token, refreshToken, expiresAt, refreshTokenExpiresAt: refreshExpiresAt };
}

export async function refreshDesktopSession(refreshToken: string) {
  const now = new Date();
  const [record] = await db()
    .select()
    .from(desktopSession)
    .where(
      and(
        eq(desktopSession.refreshToken, refreshToken),
        gt(desktopSession.refreshTokenExpiresAt, now)
      )
    )
    .limit(1);

  if (!record) {
    return null;
  }

  const expiresAt = new Date(now.getTime() + ACCESS_TOKEN_TTL_MS);
  const newRefreshToken = crypto.randomUUID();
  const token = signDesktopToken(record.userId, expiresAt);

  await db()
    .update(desktopSession)
    .set({
      token,
      refreshToken: newRefreshToken,
      expiresAt,
      refreshTokenExpiresAt: record.refreshTokenExpiresAt,
    })
    .where(eq(desktopSession.id, record.id));

  const [userRecord] = await db()
    .select()
    .from(user)
    .where(eq(user.id, record.userId));

  return {
    token,
    refreshToken: newRefreshToken,
    expiresAt,
    user: userRecord ?? null,
  };
}
