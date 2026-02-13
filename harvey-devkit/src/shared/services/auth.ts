import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { findApikeyByKey } from '@/shared/models/apikey';
import { findUserById } from '@/shared/models/user';
import { verifyDesktopToken } from '@/shared/models/desktop-auth';

function readHeaderValue(allHeaders: Headers, key: string) {
  return allHeaders.get(key) || allHeaders.get(key.toLowerCase());
}

function getBearerToken(allHeaders: Headers) {
  const auth = readHeaderValue(allHeaders, 'authorization');
  if (!auth) return null;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}

export async function resolveApiUser() {
  const hdrs = await headers();
  const internalKey = readHeaderValue(hdrs, 'x-harvey-internal-key');
  const internalUserId = readHeaderValue(hdrs, 'x-harvey-user-id');
  if (
    internalKey &&
    internalUserId &&
    process.env.HARVEY_INTERNAL_API_KEY &&
    internalKey === process.env.HARVEY_INTERNAL_API_KEY
  ) {
    return await findUserById(internalUserId);
  }
  const desktopToken = readHeaderValue(hdrs, 'x-desktop-token');
  if (desktopToken) {
    const payload = verifyDesktopToken(desktopToken);
    if (payload?.sub) {
      return await findUserById(payload.sub);
    }
  }

  const apiKey = readHeaderValue(hdrs, 'x-api-key') || getBearerToken(hdrs);
  if (apiKey) {
    const keyRecord = await findApikeyByKey(apiKey);
    if (keyRecord?.userId) {
      return await findUserById(keyRecord.userId);
    }
  }

  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: hdrs });
  return session?.user ?? null;
}
