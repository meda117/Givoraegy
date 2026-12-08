import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { extractBearerToken, restListCollection } from '@/lib/firebase/server-firestore';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let token = extractBearerToken(req);
    try {
      const sa = await getGoogleServiceAccessToken();
      if (sa?.accessToken) token = sa.accessToken;
    } catch {}

    let history: any[] = [];
    if (token) {
      history = await restListCollection(COLLECTIONS.NOTIFICATIONS, token).catch(() => []);
    }

    history.sort(
      (a: any, b: any) =>
        new Date(b.sentAt || 0).getTime() - new Date(a.sentAt || 0).getTime()
    );

    return NextResponse.json(
      { history },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    console.error('[API /push/history] Error:', err);
    return NextResponse.json({ history: [] }, { status: 500 });
  }
}
