import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import {
  hashSubscriptionEndpoint,
  syncAdminDeviceToRegistry,
  backfillAdminRegistryFromList,
} from '@/lib/push/server';
import {
  extractBearerToken,
  restListCollection,
  restSetDoc,
  restDeleteDoc,
} from '@/lib/firebase/server-firestore';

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
export async function GET(req: NextRequest) {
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
    } else {
      const idToken = extractBearerToken(req);
      if (idToken) {
        const docs = await restListCollection(COLLECTIONS.PUSH_SUBSCRIPTIONS, idToken);
        for (const d of docs) {
          if (d.role === 'admin') adminSubscribers += 1;
          else customerSubscribers += 1;
        }
        // Automatically mirror any existing admin devices into admin_push_registry for closed-app order alerts
        backfillAdminRegistryFromList(docs, idToken).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[API /push/subscribe GET] Count lookup skipped:', err);
  }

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

// POST /api/push/subscribe -> saves device push subscription (Admin SDK OR Firestore REST)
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

    const docId = `${role}_${hashSubscriptionEndpoint(String(sub.endpoint))}`;
    const nowIso = new Date().toISOString();
    const payload = {
      endpoint: String(sub.endpoint),
      keys: {
        p256dh: String(sub.keys.p256dh),
        auth: String(sub.keys.auth),
      },
      role,
      customerId: typeof body?.customerId === 'string' && body.customerId.trim() ? body.customerId.trim() : null,
      customerEmail: typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '',
      phoneDigits: normalizePhoneDigits(body?.phone),
      isStandalone: Boolean(body?.isStandalone),
      userAgent: req.headers.get('user-agent')?.slice(0, 180) || '',
      updatedAt: nowIso,
      createdAt: nowIso,
    };

    const idToken = extractBearerToken(req);
    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      await adminDb
        .collection(COLLECTIONS.PUSH_SUBSCRIPTIONS)
        .doc(docId)
        .set(payload, { merge: true });
    } else {
      // If unauthenticated guest/customer doesn't pass token, ensure customerId is null so Firestore rule passes
      const restPayload = idToken ? payload : { ...payload, customerId: null };
      await restSetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, docId, restPayload, idToken, false);
    }

    // Mirror admin devices into admin_push_registry so closed-app order & review alerts ALWAYS arrive
    if (role === 'admin') {
      await syncAdminDeviceToRegistry(
        {
          endpoint: payload.endpoint,
          keys: payload.keys,
        },
        idToken
      ).catch(() => {});
    }

    return NextResponse.json({ success: true, id: docId, role });
  } catch (err: any) {
    console.error('[API /push/subscribe POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save subscription' },
      { status: 500 }
    );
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
    const hash = hashSubscriptionEndpoint(endpoint);
    const candidateIds = [hash, `customer_${hash}`, `admin_${hash}`];
    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      await Promise.all(
        candidateIds.map((docId) =>
          adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).doc(docId).delete().catch(() => {})
        )
      );
    } else {
      const idToken = extractBearerToken(req);
      await Promise.all(
        candidateIds.map((docId) =>
          restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, docId, idToken).catch(() => {})
        )
      );
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
