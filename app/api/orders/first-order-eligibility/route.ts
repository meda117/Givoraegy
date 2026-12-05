import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  extractBearerToken,
  restGetDoc,
  restQueryEquals,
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

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const uid = (searchParams.get('uid') || '').trim();
    const email = (searchParams.get('email') || '').trim().toLowerCase();
    const phone = normalizePhoneDigits(searchParams.get('phone'));

    if (!uid && !email && !phone) {
      return NextResponse.json({ eligible: false, previousOrdersCount: 0, reason: 'not_signed_in' });
    }

    const adminDb = await tryGetAdminDb();
    let previousCount = 0;

    if (adminDb) {
      // Check customer flag first
      if (uid) {
        const custSnap = await adminDb.collection(COLLECTIONS.CUSTOMERS).doc(uid).get().catch(() => null);
        if (custSnap?.exists) {
          const cd = custSnap.data();
          if (cd?.hasUsedAppFreeShipping === true || Number(cd?.ordersCount) > 0 || cd?.lastOrderDate) {
            previousCount = Math.max(1, Number(cd?.ordersCount) || 1);
          }
        }
      }

      const ordersRef = adminDb.collection(COLLECTIONS.ORDERS);

      if (previousCount === 0 && uid) {
        const uidSnap = await ordersRef.where('customerId', '==', uid).limit(10).get();
        uidSnap.forEach((docSnap) => {
          if (docSnap.data()?.status !== 'cancelled') previousCount += 1;
        });
      }

      if (previousCount === 0 && email) {
        const emailSnap = await ordersRef.where('customerEmail', '==', email).limit(10).get();
        emailSnap.forEach((docSnap) => {
          if (docSnap.data()?.status !== 'cancelled') previousCount += 1;
        });
      }

      if (previousCount === 0 && phone && phone.length >= 10) {
        const phoneSnap = await ordersRef.where('phone', '==', phone).limit(10).get();
        phoneSnap.forEach((docSnap) => {
          if (docSnap.data()?.status !== 'cancelled') previousCount += 1;
        });
      }
    } else {
      // Zero-Admin-SDK path: Verify strictly via Firestore REST using the customer's Firebase ID token!
      const idToken = extractBearerToken(req);
      if (uid && idToken) {
        const [custDoc, uidOrders] = await Promise.all([
          restGetDoc(COLLECTIONS.CUSTOMERS, uid, idToken).catch(() => null),
          restQueryEquals(COLLECTIONS.ORDERS, 'customerId', uid, idToken, 10).catch(() => []),
        ]);

        if (
          custDoc?.hasUsedAppFreeShipping === true ||
          Number(custDoc?.ordersCount) > 0 ||
          Boolean(custDoc?.lastOrderDate)
        ) {
          previousCount = Math.max(1, Number(custDoc?.ordersCount) || 1);
        }

        const nonCancelled = uidOrders.filter((o) => o?.status !== 'cancelled').length;
        if (nonCancelled > previousCount) {
          previousCount = nonCancelled;
        }
      } else {
        // Without a verified token or Admin SDK, signal client to check directly via Firestore SDK
        return NextResponse.json(
          { eligible: false, previousOrdersCount: 0, fallbackToClient: true },
          { headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }
    }

    return NextResponse.json(
      {
        eligible: previousCount === 0,
        previousOrdersCount: previousCount,
      },
      {
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      }
    );
  } catch (err: any) {
    console.error('[API /orders/first-order-eligibility] Error:', err);
    return NextResponse.json(
      { eligible: false, previousOrdersCount: 0, error: 'check_failed' },
      { status: 500 }
    );
  }
}
