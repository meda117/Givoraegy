import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { COLLECTIONS } from '@/lib/firebase/collections';

export const runtime = 'nodejs';

async function tryGetAdminDb() {
  if (
    (!process.env.FIREBASE_ADMIN_PROJECT_ID ||
      !process.env.FIREBASE_ADMIN_CLIENT_EMAIL ||
      !process.env.FIREBASE_ADMIN_PRIVATE_KEY) &&
    !process.env.FIREBASE_SERVICE_ACCOUNT_KEY
  ) {
    return null;
  }
  try {
    const mod = await import('@/lib/firebase/admin');
    return mod.adminDb;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminDb = await tryGetAdminDb();
    if (!adminDb) {
      return NextResponse.json({ history: [] });
    }

    const snap = await adminDb.collection(COLLECTIONS.NOTIFICATIONS).get();
    const history = snap.docs
      .map((d) => ({
        id: d.id,
        ...d.data(),
      }))
      .sort(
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
