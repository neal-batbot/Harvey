import { NextResponse } from 'next/server';

export function respData<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ success: true, data }, init);
}

export function respErr(message: string, init?: ResponseInit) {
  return NextResponse.json(
    { success: false, error: message },
    init ?? { status: 400 }
  );
}
