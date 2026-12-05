import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  extractBearerToken,
  restGetDoc,
  restQueryEquals,
} from '@/lib/firebase/server-firestore';
import {
  checkFreeShippingClaims,
  normalizeEgyptianPhone,
  type ClaimType,
} from '@/lib/orders/free-shipping-claims';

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

const MATCHED_BY_AR: Record<ClaimType, string> = {
  uid: 'هذا الحساب استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  email: 'هذا البريد الإلكتروني استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  phone: 'رقم الموبايل هذا استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  whatsapp: 'رقم الواتساب هذا استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  address: 'عنوان التوصيل هذا استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  device: 'هذا الجهاز استخدم عرض الشحن المجاني لأول طلب مسبقاً',
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const uid = (searchParams.get('uid') || '').trim();
    const email = (searchParams.get('email') || '').trim().toLowerCase();
    const phone = normalizeEgyptianPhone(searchParams.get('phone'));
    const whatsapp = normalizeEgyptianPhone(searchParams.get('whatsapp'));
    const deviceId = (searchParams.get('deviceId') || '').trim();
    const governorateId = (searchParams.get('governorateId') || '').trim();
    const cityId = (searchParams.get('cityId') || '').trim();
    const street = (searchParams.get('street') || '').trim();
    const buildingNumber = (searchParams.get('buildingNumber') || '').trim();

    if (!uid && !email && !phone && !whatsapp && !deviceId) {
      return NextResponse.json({
        eligible: false,
        previousOrdersCount: 0,
        reason: 'not_signed_in',
      });
    }

    // 1. PRIMARY 6-SIGNAL CRYPTOGRAPHIC ANTI-ABUSE CHECK (works ALWAYS, zero Admin SDK needed!)
    const claimHit = await checkFreeShippingClaims({
      uid,
      email,
      phone,
      whatsapp,
      deviceId,
      governorateId,
      cityId,
      street,
      buildingNumber,
    });

    if (claimHit.claimed) {
      return NextResponse.json(
        {
          eligible: false,
          previousOrdersCount: 1,
          reason: 'already_claimed',
          matchedBy: claimHit.matchedBy,
          messageAr: claimHit.matchedBy ? MATCHED_BY_AR[claimHit.matchedBy] : MATCHED_BY_AR.uid,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 2. SECONDARY ORDERS + CUSTOMER PROFILE HISTORY CHECK
    const adminDb = await tryGetAdminDb();
    let previousCount = 0;

    if (adminDb) {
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
      }
    }

    return NextResponse.json(
      {
        eligible: previousCount === 0,
        previousOrdersCount: previousCount,
        ...(previousCount > 0
          ? { reason: 'previous_orders', messageAr: MATCHED_BY_AR.uid }
          : {}),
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
