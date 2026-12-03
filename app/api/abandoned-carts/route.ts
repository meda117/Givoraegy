import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';

export const runtime = 'nodejs';

/**
 * Recursively strip `undefined` values so Firestore never rejects payloads.
 */
function stripUndefined(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)).filter((item) => item !== undefined);
  }
  if (typeof obj === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out;
  }
  return obj;
}

/**
 * GET /api/abandoned-carts?id=<cartId>
 * Loads a single abandoned cart by its unguessable recovery ID so a customer
 * clicking their WhatsApp recovery link restores their exact products & data.
 */
export async function GET(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get('id')?.trim() || '';
    if (!id || id.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return NextResponse.json({ success: false, error: 'Invalid cart ID' }, { status: 400 });
    }

    const snap = await getDoc(doc(db, COLLECTIONS.ABANDONED_CARTS, id));
    if (!snap.exists()) {
      return NextResponse.json({ success: false, error: 'Cart not found' }, { status: 404 });
    }

    const data = snap.data();
    return NextResponse.json({
      success: true,
      cart: { ...data, id: snap.id },
    });
  } catch (err: any) {
    console.error('[AbandonedCarts GET] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load cart' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/abandoned-carts
 * Upserts an abandoned checkout session (supports both fetch JSON and navigator.sendBeacon).
 */
export async function POST(request: NextRequest) {
  try {
    const rawText = await request.text();
    if (!rawText) {
      return NextResponse.json({ success: false, error: 'Empty payload' }, { status: 400 });
    }

    let body: any;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
    }

    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const items = Array.isArray(body?.items) ? body.items : [];

    if (!id || id.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return NextResponse.json({ success: false, error: 'Invalid cart ID' }, { status: 400 });
    }
    if (items.length === 0 || items.length > 50) {
      return NextResponse.json({ success: false, error: 'Invalid items list' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const docRef = doc(db, COLLECTIONS.ABANDONED_CARTS, id);

    // Check existing record so we preserve createdAt and never overwrite a 'recovered' cart back to 'abandoned'
    let existingData: any = null;
    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        existingData = existingSnap.data();
        if (existingData?.status === 'recovered' && body.status !== 'recovered') {
          return NextResponse.json({ success: true, skipped: 'already_recovered' });
        }
      }
    } catch (_) {}

    const safeStatus =
      body.status === 'recovered'
        ? 'recovered'
        : existingData?.status === 'contacted'
        ? 'contacted'
        : 'abandoned';

    const cleanPayload = stripUndefined({
      id,
      status: safeStatus,
      customerId: '',
      customerName: String(body.customerName || '').trim(),
      phone: String(body.phone || '').trim(),
      whatsapp: String(body.whatsapp || '').trim(),
      useSameWhatsApp: body.useSameWhatsApp !== false,
      email: String(body.email || '').trim(),
      governorateId: String(body.governorateId || '').trim(),
      governorateName: String(body.governorateName || '').trim(),
      cityId: String(body.cityId || '').trim(),
      cityName: String(body.cityName || '').trim(),
      districtId: String(body.districtId || '').trim(),
      districtName: String(body.districtName || '').trim(),
      street: String(body.street || '').trim(),
      buildingNumber: String(body.buildingNumber || '').trim(),
      floor: String(body.floor || '').trim(),
      apartmentNumber: String(body.apartmentNumber || '').trim(),
      landmark: String(body.landmark || '').trim(),
      recipientName: String(body.recipientName || '').trim(),
      giftMessage: String(body.giftMessage || '').trim(),
      orderNotes: String(body.orderNotes || '').trim(),
      hidePrice: Boolean(body.hidePrice),
      paymentMethod: String(body.paymentMethod || 'cash_on_delivery'),
      couponCode: String(body.couponCode || '').trim(),
      discountAmount: Number(body.discountAmount) || 0,
      items,
      subtotal: Number(body.subtotal) || 0,
      shippingFee: Number(body.shippingFee) || 0,
      total: Number(body.total) || 0,
      locale: body.locale === 'en' ? 'en' : 'ar',
      currentStep: Number(body.currentStep) || 1,
      lastActivityAt: nowIso,
      createdAt: existingData?.createdAt || nowIso,
      updatedAt: nowIso,
      ...(body.status === 'recovered'
        ? {
            recoveredAt: nowIso,
            recoveredOrderNumber: String(body.recoveredOrderNumber || ''),
          }
        : {}),
    });

    await setDoc(docRef, cleanPayload, { merge: true });

    return NextResponse.json({ success: true, id, status: safeStatus });
  } catch (err: any) {
    console.error('[AbandonedCarts POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save abandoned cart' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/abandoned-carts
 * Marks an abandoned cart session as recovered once the customer completes their order.
 */
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const recoveredOrderNumber = typeof body?.recoveredOrderNumber === 'string' ? body.recoveredOrderNumber.trim() : '';

    if (!id || id.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return NextResponse.json({ success: false, error: 'Invalid cart ID' }, { status: 400 });
    }

    const docRef = doc(db, COLLECTIONS.ABANDONED_CARTS, id);
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      return NextResponse.json({ success: true, skipped: 'not_found' });
    }

    const nowIso = new Date().toISOString();
    await setDoc(
      docRef,
      {
        status: 'recovered',
        recoveredAt: nowIso,
        recoveredOrderNumber,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    return NextResponse.json({ success: true, id, status: 'recovered' });
  } catch (err: any) {
    console.error('[AbandonedCarts PATCH] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update abandoned cart' },
      { status: 500 }
    );
  }
}
