import { NextRequest, NextResponse } from 'next/server';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  buildPublicTrackingDoc,
  normalizeOrderCode,
  normalizePhoneDigits,
} from '@/lib/firebase/order-tracking';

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
  } catch (err) {
    console.warn('Admin SDK unavailable in /api/orders/track:', err);
    return null;
  }
}

function toPublicTrackResponse(id: string, data: any) {
  const docObj = buildPublicTrackingDoc(id, data);
  return {
    id: docObj.orderId || id,
    orderNumber: docObj.orderNumber,
    customerFirstName: docObj.customerFirstName,
    status: docObj.status,
    paymentMethod: docObj.paymentMethod,
    paymentStatus: docObj.paymentStatus,
    paymentVerificationStatus: docObj.paymentVerificationStatus,
    subtotal: docObj.subtotal,
    shippingAmount: docObj.shippingAmount,
    discountAmount: docObj.discountAmount,
    total: docObj.total,
    advanceShippingRequired: docObj.advanceShippingRequired,
    advanceShippingAmount: docObj.advanceShippingAmount,
    remainingAmountDue: docObj.remainingAmountDue,
    governorateName: docObj.governorateName,
    cityName: docObj.cityName,
    createdAt: docObj.createdAt,
    updatedAt: docObj.updatedAt,
    items: docObj.items,
  };
}

/**
 * GET /api/orders/track?q=<orderNumber-or-phone>
 * Dual-path lookup:
 * 1. Firebase Admin SDK against `orders` (works for all historical + new orders)
 * 2. Fallback to privacy-safe `order_tracking` collection (works even without Admin SDK env vars)
 */
export async function GET(request: NextRequest) {
  try {
    const qRaw = (request.nextUrl.searchParams.get('q') || '').trim();
    if (!qRaw || qRaw.length < 4) {
      return NextResponse.json(
        { error: 'Please enter a valid order code or phone number', orders: [] },
        { status: 400 }
      );
    }

    const qCode = normalizeOrderCode(qRaw);
    const qPhone = normalizePhoneDigits(qRaw);
    const looksLikePhone = qPhone.length >= 9 && !/[a-zA-Z]/.test(qRaw);

    let matched: ReturnType<typeof toPublicTrackResponse>[] = [];

    // PATH 1: Firebase Admin SDK (queries full `orders` collection securely server-side)
    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      try {
        const snap = await adminDb.collection(COLLECTIONS.ORDERS).get();
        matched = snap.docs
          .filter((d) => {
            const data = d.data();
            const docOrderCode = normalizeOrderCode(data.orderNumber || '');
            const docIdCode = normalizeOrderCode(d.id);

            if (
              docOrderCode &&
              (docOrderCode === qCode || (qCode.length >= 5 && docOrderCode.endsWith(qCode)))
            ) {
              return true;
            }
            if (docIdCode === qCode) return true;

            if (looksLikePhone) {
              const candidates = [
                data.phone,
                data.whatsappNumber,
                data.shippingAddress?.phone,
                data.shippingAddress?.whatsappNumber,
                data.customer?.phone,
              ]
                .map((p) => normalizePhoneDigits(String(p || '')))
                .filter(Boolean);

              return candidates.some(
                (p) => p === qPhone || (qPhone.length >= 10 && p.endsWith(qPhone.slice(-10)))
              );
            }
            return false;
          })
          .map((d) => toPublicTrackResponse(d.id, d.data()));
      } catch (adminErr) {
        console.warn('Admin SDK orders query failed, falling back to order_tracking:', adminErr);
      }
    }

    // PATH 2: Fallback to privacy-safe `order_tracking` collection (exact code getDoc OR bounded phone query)
    if (matched.length === 0) {
      const seen = new Map<string, ReturnType<typeof toPublicTrackResponse>>();

      // 2a. Exact order code lookup
      if (qCode.length >= 6 && qCode.length <= 64) {
        try {
          const directSnap = await getDoc(doc(db, COLLECTIONS.ORDER_TRACKING, qCode));
          if (directSnap.exists()) {
            const item = toPublicTrackResponse(directSnap.id, directSnap.data());
            seen.set(item.orderNumber, item);
          }
        } catch (err) {
          console.warn('order_tracking direct lookup warning:', err);
        }
      }

      // 2b. Phone number bounded query
      if (looksLikePhone && qPhone.length >= 9) {
        try {
          const phoneQ = query(
            collection(db, COLLECTIONS.ORDER_TRACKING),
            where('phoneDigits', '==', qPhone),
            limit(15)
          );
          const phoneSnap = await getDocs(phoneQ);
          phoneSnap.forEach((d) => {
            const item = toPublicTrackResponse(d.id, d.data());
            seen.set(item.orderNumber, item);
          });
        } catch (err) {
          console.warn('order_tracking phone query warning:', err);
        }

        try {
          const waQ = query(
            collection(db, COLLECTIONS.ORDER_TRACKING),
            where('whatsappDigits', '==', qPhone),
            limit(15)
          );
          const waSnap = await getDocs(waQ);
          waSnap.forEach((d) => {
            const item = toPublicTrackResponse(d.id, d.data());
            seen.set(item.orderNumber, item);
          });
        } catch (err) {
          console.warn('order_tracking whatsapp query warning:', err);
        }
      }

      matched = Array.from(seen.values());
    }

    matched.sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    return NextResponse.json(
      {
        success: true,
        query: qRaw,
        count: matched.length,
        orders: matched,
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch (error: any) {
    console.error('Order tracking API error:', error);
    return NextResponse.json(
      { error: 'Failed to track order', orders: [] },
      { status: 500 }
    );
  }
}
