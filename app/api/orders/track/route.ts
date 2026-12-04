import { NextRequest, NextResponse } from 'next/server';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';

export const runtime = 'nodejs';

async function tryGetAdminDb() {
  if (
    !process.env.FIREBASE_ADMIN_PROJECT_ID ||
    !process.env.FIREBASE_ADMIN_CLIENT_EMAIL ||
    !process.env.FIREBASE_ADMIN_PRIVATE_KEY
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

function normalizePhoneDigits(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  // Normalize Egyptian numbers: +2010... / 2010... / 002010... -> 010...
  if (digits.startsWith('0020') && digits.length >= 14) return digits.slice(3);
  if (digits.startsWith('20') && digits.length >= 12) return '0' + digits.slice(2);
  if (digits.startsWith('1') && digits.length === 10) return '0' + digits;
  return digits;
}

function normalizeOrderCode(raw: string): string {
  return (raw || '').trim().replace(/^#+/, '').toUpperCase();
}

function sanitizeOrderForPublicTracking(id: string, data: any) {
  const shipping = data.shippingAddress || {};
  const rawName = (data.customerName || shipping.fullName || '').trim();
  const firstName = rawName ? rawName.split(/\s+/)[0] : '';

  return {
    id,
    orderNumber: data.orderNumber || `GIV-${id.slice(0, 8)}`,
    customerFirstName: firstName,
    status: data.status || 'new',
    paymentMethod: data.paymentMethod || 'cash_on_delivery',
    paymentStatus: data.paymentStatus || 'pending',
    paymentVerificationStatus: data.paymentVerificationStatus || null,
    subtotal: Number(data.subtotal) || Number(data.total) || 0,
    shippingAmount: Number(data.shippingAmount) || Number(data.shippingFee) || 0,
    discountAmount: Number(data.discountAmount) || 0,
    total: Number(data.total) || 0,
    advanceShippingRequired: Boolean(data.advanceShippingRequired),
    advanceShippingAmount: Number(data.advanceShippingAmount) || 0,
    remainingAmountDue:
      Number(data.remainingAmountDue) ||
      Math.max(0, (Number(data.total) || 0) - (Number(data.advanceShippingAmount) || 0)),
    governorateName: shipping.governorateName || data.governorateName || '',
    cityName: shipping.cityName || data.cityName || '',
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || data.createdAt || new Date().toISOString(),
    items: Array.isArray(data.items)
      ? data.items.map((i: any, idx: number) => ({
          id: i.id || `item_${idx}`,
          name:
            typeof i.name === 'object'
              ? i.name
              : typeof i.productName === 'object'
              ? i.productName
              : { ar: i.name || i.productName || 'منتج', en: i.name || i.productName || 'Product' },
          quantity: Number(i.quantity) || 1,
          unitPrice: Number(i.unitPrice) || Number(i.price) || 0,
          image:
            i.image ||
            i.productImage ||
            (Array.isArray(i.images) ? i.images[0]?.url || i.images[0] : '') ||
            '',
        }))
      : [],
  };
}

/**
 * GET /api/orders/track?q=<orderNumber-or-phone>
 * Public privacy-safe order tracking endpoint (supports searching by order code OR phone number)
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

    const adminDb = await tryGetAdminDb();
    let allDocs: Array<{ id: string; data: any }> = [];

    if (adminDb) {
      const snap = await adminDb.collection(COLLECTIONS.ORDERS).get();
      allDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    } else {
      const snap = await getDocs(collection(db, COLLECTIONS.ORDERS));
      allDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    }

    const matched = allDocs
      .filter(({ id, data }) => {
        const docOrderCode = normalizeOrderCode(data.orderNumber || '');
        const docIdCode = normalizeOrderCode(id);

        if (docOrderCode && (docOrderCode === qCode || docOrderCode.endsWith(qCode) && qCode.length >= 5)) {
          return true;
        }
        if (docIdCode === qCode) {
          return true;
        }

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

          return candidates.some((p) => p === qPhone || (qPhone.length >= 10 && p.endsWith(qPhone.slice(-10))));
        }

        return false;
      })
      .map(({ id, data }) => sanitizeOrderForPublicTracking(id, data))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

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
