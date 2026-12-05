import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';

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
    if (!adminDb) {
      return NextResponse.json({ eligible: true, previousOrdersCount: 0 });
    }

    const ordersRef = adminDb.collection(COLLECTIONS.ORDERS);
    let previousCount = 0;

    // 1. Check by Firebase UID
    if (uid) {
      const uidSnap = await ordersRef.where('customerId', '==', uid).limit(10).get();
      uidSnap.forEach((docSnap) => {
        const status = docSnap.data()?.status;
        if (status !== 'cancelled') previousCount += 1;
      });
    }

    // 2. Also check by email to prevent duplicate-account abuse
    if (previousCount === 0 && email) {
      const emailSnap = await ordersRef.where('customerEmail', '==', email).limit(10).get();
      emailSnap.forEach((docSnap) => {
        const status = docSnap.data()?.status;
        if (status !== 'cancelled') previousCount += 1;
      });
    }

    // 3. Also check by phone number if provided (normalized Egyptian mobile)
    if (previousCount === 0 && phone && phone.length >= 10) {
      const phoneSnap = await ordersRef.where('phone', '==', phone).limit(10).get();
      phoneSnap.forEach((docSnap) => {
        const status = docSnap.data()?.status;
        if (status !== 'cancelled') previousCount += 1;
      });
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
    return NextResponse.json({ eligible: false, previousOrdersCount: 0, error: 'check_failed' }, { status: 500 });
  }
}
