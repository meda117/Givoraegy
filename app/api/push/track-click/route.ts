import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { restIncrementNotificationClick } from '@/lib/firebase/server-firestore';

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const campaignId = typeof body?.campaignId === 'string' ? body.campaignId.trim() : '';
    if (!campaignId || campaignId.length > 120) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      const ref = adminDb.collection(COLLECTIONS.NOTIFICATIONS).doc(campaignId);
      const snap = await ref.get();
      if (snap.exists) {
        await ref.update({
          clickedCount: FieldValue.increment(1),
          lastClickedAt: new Date().toISOString(),
        });
      }
      return NextResponse.json({ success: true });
    }

    await restIncrementNotificationClick(COLLECTIONS.NOTIFICATIONS, campaignId).catch(() => false);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.warn('[API /push/track-click] Error:', err);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
