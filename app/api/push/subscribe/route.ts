import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { hashSubscriptionEndpoint } from '@/lib/push/server';

export const runtime = 'nodejs';

function normalizePhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  const arabicToWestern = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const digits = arabicToWestern.replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length === 12) return '0' + digits.slice(2);
  return digits;
}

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

// GET /api/push/subscribe -> returns public VAPID key (and subscriber counts if admin)
export async function GET() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
  const isConfigured = Boolean(publicKey && process.env.VAPID_PRIVATE_KEY?.trim());

  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ publicKey, isConfigured });
  }

  let customerSubscribers = 0;
  let adminSubscribers = 0;
  try {
    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      const snap = await adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).get();
      snap.forEach((d) => {
        if (d.data()?.role === 'admin') adminSubscribers += 1;
        else customerSubscribers += 1;
      });
    }
  } catch {}

  return NextResponse.json(
    {
      publicKey,
      isConfigured,
      customerSubscribers,
      adminSubscribers,
      totalSubscribers: customerSubscribers + adminSubscribers,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

// POST /api/push/subscribe -> saves device push subscription
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const sub = body?.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return NextResponse.json({ success: false, error: 'Invalid push subscription' }, { status: 400 });
    }

    let role: 'customer' | 'admin' = 'customer';
    if (body?.role === 'admin') {
      const session = await getAdminSession();
      if (session) role = 'admin';
    }

    const adminDb = await tryGetAdminDb();
    if (!adminDb) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const docId = hashSubscriptionEndpoint(String(sub.endpoint));
    const nowIso = new Date().toISOString();

    await adminDb
      .collection(COLLECTIONS.PUSH_SUBSCRIPTIONS)
      .doc(docId)
      .set(
        {
          endpoint: String(sub.endpoint),
          keys: {
            p256dh: String(sub.keys.p256dh),
            auth: String(sub.keys.auth),
          },
          role,
          customerId: typeof body?.customerId === 'string' ? body.customerId.trim() : '',
          customerEmail: typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '',
          phoneDigits: normalizePhoneDigits(body?.phone),
          isStandalone: Boolean(body?.isStandalone),
          userAgent: req.headers.get('user-agent')?.slice(0, 180) || '',
          updatedAt: nowIso,
          createdAt: nowIso,
        },
        { merge: true }
      );

    return NextResponse.json({ success: true, id: docId, role });
  } catch (err: any) {
    console.error('[API /push/subscribe POST] Error:', err);
    return NextResponse.json({ success: false, error: 'Failed to save subscription' }, { status: 500 });
  }
}

// DELETE /api/push/subscribe -> removes device push subscription
export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
    if (!endpoint) {
      return NextResponse.json({ success: false, error: 'Missing endpoint' }, { status: 400 });
    }
    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      const docId = hashSubscriptionEndpoint(endpoint);
      await adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).doc(docId).delete().catch(() => {});
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
