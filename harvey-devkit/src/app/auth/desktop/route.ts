import { NextResponse } from 'next/server';

import { envConfigs } from '@/config';
import { getAuth } from '@/core/auth';
import { createDesktopAuthCode } from '@/shared/models/desktop-auth';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session?.user) {
    const signInUrl = `${envConfigs.app_url}/api/auth/sign-in?callbackUrl=${encodeURIComponent(
      url.toString()
    )}`;
    if (url.searchParams.get('auto') === 'true') {
      return NextResponse.redirect(signInUrl);
    }
    return NextResponse.json(
      { error: 'unauthorized', signInUrl },
      { status: 401 }
    );
  }

  const code = await createDesktopAuthCode(session.user.id);
  const callback = url.searchParams.get('callback');
  const protocol = url.searchParams.get('protocol');

  if (callback) {
    const callbackUrl = new URL(callback);
    callbackUrl.searchParams.set('code', code);
    return NextResponse.redirect(callbackUrl.toString());
  }

  if (protocol) {
    return NextResponse.redirect(`${protocol}://auth?code=${encodeURIComponent(code)}`);
  }

  return NextResponse.json({ code });
}
