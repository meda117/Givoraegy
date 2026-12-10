import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminSession, verifyFirebaseIdToken } from '@/lib/firebase/admin-auth';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import { generateOrderNumber } from '@/lib/utils';
import { buildPublicTrackingDoc } from '@/lib/firebase/order-tracking';
import { resolveShippingConfig, type ShippingSettingsDoc } from '@/lib/shipping/config';
import {
  extractBearerToken,
  restGetDoc,
  restSetDoc,
  restDeleteDoc,
  restListCollection,
} from '@/lib/firebase/server-firestore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Recursively strip `undefined` values so Firestore REST never rejects payloads.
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

function clampStr(val: any, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampNum(val: any, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

async function resolveAdminSession(request: NextRequest): Promise<{ uid: string; email: string } | null> {
  const cookieSession = await getAdminSession();
  if (cookieSession) return cookieSession;
  const bearer = extractBearerToken(request);
  if (bearer) {
    const verified = await verifyFirebaseIdToken(bearer).catch(() => null);
    const initialAdminEmail = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
    if (verified && (!initialAdminEmail || verified.email.toLowerCase() === initialAdminEmail)) {
      return { uid: verified.uid, email: verified.email };
    }
  }
  return null;
}

async function resolveWriteToken(request?: NextRequest): Promise<string | undefined> {
  const sa = await getGoogleServiceAccessToken().catch(() => null);
  if (sa?.accessToken) return sa.accessToken;
  return extractBearerToken(request);
}

/**
 * GET /api/abandoned-carts?id=<cartId>  -> Public single-cart recovery by unguessable ID
 * GET /api/abandoned-carts              -> Admin-authenticated full list (newest first)
 */
export async function GET(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get('id')?.trim() || '';

    // 1. Public single-cart recovery
    if (id) {
      if (id.length < 16 || id.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
        return NextResponse.json({ success: false, error: 'Invalid cart ID' }, { status: 400 });
      }
      const token = await resolveWriteToken(request);
      const data = await restGetDoc(COLLECTIONS.ABANDONED_CARTS, id, token);
      if (!data) {
        return NextResponse.json({ success: false, error: 'Cart not found' }, { status: 404 });
      }
      return NextResponse.json(
        { success: true, cart: { ...data, id: data.id || id } },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 2. Admin full list of all abandoned carts
    const session = await resolveAdminSession(request);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const token = await resolveWriteToken(request);
    if (!token) {
      return NextResponse.json({ success: true, carts: [], fallbackToClient: true });
    }

    const carts = await restListCollection(COLLECTIONS.ABANDONED_CARTS, token, 300);
    carts.sort((a, b) => {
      const ta = new Date(a.lastActivityAt || a.updatedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.lastActivityAt || b.updatedAt || b.createdAt || 0).getTime();
      return tb - ta;
    });

    return NextResponse.json(
      { success: true, carts },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    console.error('[AbandonedCarts GET] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load abandoned carts' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/abandoned-carts
 * Upserts an abandoned cart / checkout session using fast Firestore REST API
 * (supports both fetch JSON with keepalive and navigator.sendBeacon).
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
    const items = Array.isArray(body?.items) ? body.items.slice(0, 50) : [];

    if (!id || id.length < 16 || id.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return NextResponse.json({ success: false, error: 'Invalid cart ID' }, { status: 400 });
    }
    if (items.length === 0) {
      return NextResponse.json({ success: false, error: 'Invalid items list' }, { status: 400 });
    }

    const token = await resolveWriteToken(request);
    const nowIso = new Date().toISOString();

    // Check existing record so we preserve createdAt, admin notes, contactedAt,
    // never overwrite a 'recovered' cart back to 'abandoned', and never wipe out previously captured customer info.
    let existingData: Record<string, any> | null = null;
    try {
      existingData = await restGetDoc(COLLECTIONS.ABANDONED_CARTS, id, token);
      if (existingData?.status === 'recovered' && body.status !== 'recovered') {
        return NextResponse.json({ success: true, skipped: 'already_recovered' });
      }
    } catch (_) {}

    const safeStatus =
      body.status === 'recovered'
        ? 'recovered'
        : existingData?.status === 'contacted'
        ? 'contacted'
        : existingData?.status === 'dismissed'
        ? 'abandoned'
        : 'abandoned';

    const pickStr = (incoming: any, existingKey: string, maxLen: number): string => {
      const next = clampStr(incoming, maxLen);
      if (next) return next;
      return clampStr(existingData?.[existingKey], maxLen);
    };

    const incomingStep = clampNum(body.currentStep, 0, 10);
    const existingStep = clampNum(existingData?.currentStep, 0, 10);

    const cleanPayload = stripUndefined({
      id,
      status: safeStatus,
      customerId: token ? pickStr(body.customerId, 'customerId', 128) : '',
      customerName: pickStr(body.customerName, 'customerName', 200),
      phone: pickStr(body.phone, 'phone', 32),
      whatsapp: pickStr(body.whatsapp, 'whatsapp', 32),
      useSameWhatsApp: body.useSameWhatsApp !== false,
      email: pickStr(body.email, 'email', 254),
      governorateId: pickStr(body.governorateId, 'governorateId', 100),
      governorateName: pickStr(body.governorateName, 'governorateName', 200),
      cityId: pickStr(body.cityId, 'cityId', 100),
      cityName: pickStr(body.cityName, 'cityName', 200),
      districtId: pickStr(body.districtId, 'districtId', 100),
      districtName: pickStr(body.districtName, 'districtName', 200),
      street: pickStr(body.street, 'street', 500),
      buildingNumber: pickStr(body.buildingNumber, 'buildingNumber', 50),
      floor: pickStr(body.floor, 'floor', 50),
      apartmentNumber: pickStr(body.apartmentNumber, 'apartmentNumber', 50),
      landmark: pickStr(body.landmark, 'landmark', 300),
      recipientName: pickStr(body.recipientName, 'recipientName', 200),
      giftMessage: pickStr(body.giftMessage, 'giftMessage', 2000),
      orderNotes: pickStr(body.orderNotes, 'orderNotes', 2000),
      hidePrice: Boolean(body.hidePrice),
      paymentMethod: pickStr(body.paymentMethod || 'cash_on_delivery', 'paymentMethod', 64) || 'cash_on_delivery',
      couponCode: clampStr(body.couponCode, 64),
      discountAmount: clampNum(body.discountAmount, 0, 10000000),
      items,
      subtotal: clampNum(body.subtotal, 0, 10000000),
      shippingFee: clampNum(body.shippingFee, 0, 1000000),
      total: clampNum(body.total, 0, 10000000),
      locale: body.locale === 'en' ? 'en' : 'ar',
      currentStep: incomingStep > 0 ? incomingStep : existingStep,
      lastActivityAt: nowIso,
      createdAt: existingData?.createdAt || nowIso,
      updatedAt: nowIso,
      ...(body.status === 'recovered'
        ? {
            recoveredAt: nowIso,
            recoveredOrderNumber: clampStr(body.recoveredOrderNumber, 100),
          }
        : {}),
    });

    await restSetDoc(COLLECTIONS.ABANDONED_CARTS, id, cleanPayload, token, true);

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
 * 1) Shopper recovery completion: { id, recoveredOrderNumber }
 * 2) Admin status / notes update: { id, action: 'admin_update', status?, adminNotes? }
 */
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id.trim() : '';

    if (!id || id.length < 16 || id.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return NextResponse.json({ success: false, error: 'Invalid cart ID' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    // Admin action: Convert an abandoned cart into a real Order in Today's Orders
    // and permanently remove it from abandoned_carts!
    if (body?.action === 'convert_to_order') {
      const session = await resolveAdminSession(request);
      if (!session) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }

      const token = await resolveWriteToken(request);
      if (!token) {
        return NextResponse.json({ success: false, error: 'Missing admin credentials' }, { status: 500 });
      }

      const cartDoc =
        (await restGetDoc(COLLECTIONS.ABANDONED_CARTS, id, token).catch(() => null)) ||
        (body?.cartSnapshot && typeof body.cartSnapshot === 'object' ? body.cartSnapshot : null);

      if (!cartDoc) {
        return NextResponse.json({ success: false, error: 'Abandoned cart not found' }, { status: 404 });
      }

      const rawItems = Array.isArray(cartDoc.items) ? cartDoc.items : [];
      const orderItems = rawItems.map((it: any, idx: number) => {
        const unitPrice = Number(it?.unitPrice) || 0;
        const customizationPrice = Number(it?.customizationPrice) || 0;
        const quantity = Math.max(1, Number(it?.quantity) || 1);
        const nameObj =
          typeof it?.productName === 'object' && it.productName
            ? it.productName
            : typeof it?.name === 'object' && it.name
            ? it.name
            : { ar: String(it?.productName || it?.name || 'منتج جيفورا'), en: String(it?.productName || it?.name || 'Givora Product') };
        const slugStr =
          typeof it?.productSlug === 'object' && it.productSlug
            ? it.productSlug.ar || it.productSlug.en || it.productId || ''
            : String(it?.productSlug || it?.slug || it?.productId || '');

        return stripUndefined({
          id: it?.id || `item_${idx}_${Date.now()}`,
          productId: String(it?.productId || ''),
          name: nameObj,
          productName: nameObj,
          slug: slugStr,
          productImage: String(it?.productImage || it?.image || ''),
          productType: it?.productType || 'standard',
          unitPrice,
          customizationPrice,
          quantity,
          totalPrice: (unitPrice + customizationPrice) * quantity,
          customizationSnapshot: it?.customizationSnapshot || undefined,
          selectedVariants: it?.selectedVariants || undefined,
        });
      });

      const computedSubtotal = orderItems.reduce((sum: number, i: any) => sum + (Number(i.totalPrice) || 0), 0);
      const subtotal = Number(cartDoc.subtotal) > 0 ? Number(cartDoc.subtotal) : computedSubtotal;
      const discountAmount = Math.max(0, Number(cartDoc.discountAmount) || 0);

      let shippingAmount = Math.max(0, Number(cartDoc.shippingFee) || 0);
      if (shippingAmount === 0 && (cartDoc.governorateId || cartDoc.governorateName)) {
        try {
          const shippingDoc = (await restGetDoc(
            COLLECTIONS.WEBSITE_SETTINGS,
            'shipping',
            token
          ).catch(() => null)) as ShippingSettingsDoc | null;
          const resolvedShipping = resolveShippingConfig(shippingDoc);
          const qualifiesFree =
            resolvedShipping.freeShippingEnabled && subtotal >= resolvedShipping.globalThreshold;
          if (!qualifiesFree) {
            const matchedGov = resolvedShipping.governorates.find(
              (g) =>
                (cartDoc.governorateId && g.id === cartDoc.governorateId) ||
                (cartDoc.governorateName &&
                  (g.name.ar === cartDoc.governorateName || g.name.en === cartDoc.governorateName))
            );
            if (matchedGov && matchedGov.shippingFee > 0) {
              shippingAmount = matchedGov.shippingFee;
            }
          }
        } catch {}
      }

      const expectedTotal = Math.max(0, subtotal + shippingAmount - discountAmount);
      const storedTotal = Number(cartDoc.total) || 0;
      const total = storedTotal >= expectedTotal && storedTotal > 0 ? storedTotal : expectedTotal;

      // Confirming an abandoned cart into a real order means the customer confirmed & paid the shipping fee in advance
      const hasAdvanceShippingPaid = shippingAmount > 0;
      const advanceShippingAmount = hasAdvanceShippingPaid ? shippingAmount : 0;
      const remainingAmountDue = Math.max(0, total - advanceShippingAmount);

      const customerName = String(cartDoc.customerName || 'عميل جيفورا').trim() || 'عميل جيفورا';
      const customerPhone = String(cartDoc.phone || cartDoc.whatsapp || '').trim();
      const customerWhatsapp = String(cartDoc.whatsapp || cartDoc.phone || '').trim();
      const customerEmail = String(cartDoc.email || '').trim();
      const paymentMethod = hasAdvanceShippingPaid
        ? 'cash_on_delivery'
        : String(cartDoc.paymentMethod || 'cash_on_delivery');

      const orderNumber = generateOrderNumber();
      const orderId = `order_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      const combinedNotes = [
        String(cartDoc.orderNotes || '').trim(),
        cartDoc.adminNotes ? `ملاحظة الإدارة: ${String(cartDoc.adminNotes).trim()}` : '',
      ]
        .filter(Boolean)
        .join(' — ');

      const orderDoc = stripUndefined({
        id: orderId,
        orderNumber,
        customerId: String(cartDoc.customerId || ''),
        customerName,
        customerEmail,
        email: customerEmail,
        phone: customerPhone,
        whatsappNumber: customerWhatsapp,
        governorateName: String(cartDoc.governorateName || ''),
        cityName: String(cartDoc.cityName || ''),
        districtName: String(cartDoc.districtName || ''),
        shippingAddress: {
          fullName: customerName,
          phone: customerPhone,
          whatsappNumber: customerWhatsapp,
          email: customerEmail,
          governorateId: String(cartDoc.governorateId || ''),
          governorateName: String(cartDoc.governorateName || ''),
          cityId: String(cartDoc.cityId || ''),
          cityName: String(cartDoc.cityName || ''),
          districtId: String(cartDoc.districtId || ''),
          districtName: String(cartDoc.districtName || ''),
          street: String(cartDoc.street || ''),
          buildingNumber: String(cartDoc.buildingNumber || ''),
          floor: String(cartDoc.floor || ''),
          apartmentNumber: String(cartDoc.apartmentNumber || ''),
          landmark: String(cartDoc.landmark || ''),
          recipientName: String(cartDoc.recipientName || ''),
        },
        recipientName: String(cartDoc.recipientName || ''),
        giftMessage: String(cartDoc.giftMessage || ''),
        orderNotes: combinedNotes,
        hidePrice: Boolean(cartDoc.hidePrice),
        couponCode: String(cartDoc.couponCode || ''),
        items: orderItems,
        subtotal,
        shippingAmount,
        shippingFee: shippingAmount,
        discountAmount,
        total,
        status: 'confirmed',
        paymentMethod,
        paymentStatus: hasAdvanceShippingPaid ? 'advance_paid' : 'pending',
        paymentVerificationStatus: hasAdvanceShippingPaid ? 'verified' : 'pending',
        advanceShippingRequired: hasAdvanceShippingPaid,
        advanceShippingAmount,
        remainingAmountDue,
        paymentReceipt: null,
        source: 'abandoned_cart_conversion',
        convertedFromAbandonedCartId: id,
        timeline: [
          {
            id: `evt_${Date.now()}`,
            status: 'confirmed',
            note: hasAdvanceShippingPaid
              ? `تم تأكيد الطلب وسداد رسوم الشحن (${shippingAmount} ج.م) وتحويله من السلات غير المكتملة — المتبقي عند الاستلام ${remainingAmountDue} ج.م`
              : 'تم تأكيد الطلب وتحويله من السلات غير المكتملة بواسطة الإدارة',
            isInternal: false,
            createdAt: nowIso,
            createdBy: session.email || 'admin',
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      // 1. Create the real order in `orders/{orderId}`
      await restSetDoc(COLLECTIONS.ORDERS, orderId, orderDoc, token, false);

      // 2. Create public tracking mirror in `order_tracking/{orderNumber}`
      try {
        const trackingDoc = stripUndefined(buildPublicTrackingDoc(orderId, orderDoc));
        await restSetDoc(COLLECTIONS.ORDER_TRACKING, trackingDoc.orderNumber, trackingDoc, token, true);
      } catch (trackErr) {
        console.warn('[AbandonedCarts convert] order_tracking sync warning:', trackErr);
      }

      // 3. Sync customer profile in `customers/{customerKey}`
      const customerKey =
        String(cartDoc.customerId || '').trim() ||
        customerPhone.replace(/\D/g, '') ||
        (customerEmail ? customerEmail.replace(/[@.]/g, '_') : '');
      if (customerKey) {
        try {
          await restSetDoc(
            COLLECTIONS.CUSTOMERS,
            customerKey,
            stripUndefined({
              uid: String(cartDoc.customerId || customerKey),
              displayName: customerName,
              name: customerName,
              email: customerEmail,
              phone: customerPhone,
              whatsappNumber: customerWhatsapp,
              governorate: String(cartDoc.governorateName || ''),
              city: String(cartDoc.cityName || ''),
              lastOrderDate: nowIso,
              lastActiveAt: nowIso,
              updatedAt: nowIso,
            }),
            token,
            true
          );
        } catch (custErr) {
          console.warn('[AbandonedCarts convert] customer sync warning:', custErr);
        }
      }

      // 4. Permanently remove the converted cart from `abandoned_carts`
      await restDeleteDoc(COLLECTIONS.ABANDONED_CARTS, id, token);

      return NextResponse.json({
        success: true,
        orderId,
        orderNumber,
        convertedCartId: id,
      });
    }

    // Admin status or note update
    if (body?.action === 'admin_update') {
      const session = await resolveAdminSession(request);
      if (!session) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }

      const token = await resolveWriteToken(request);
      if (!token) {
        return NextResponse.json({ success: false, error: 'Missing admin credentials' }, { status: 500 });
      }

      const patch: Record<string, any> = { updatedAt: nowIso };
      if (typeof body.status === 'string' && ['abandoned', 'contacted', 'recovered', 'dismissed'].includes(body.status)) {
        patch.status = body.status;
        if (body.status === 'contacted') patch.contactedAt = nowIso;
        if (body.status === 'recovered') patch.recoveredAt = nowIso;
      }
      if (typeof body.adminNotes === 'string') {
        patch.adminNotes = clampStr(body.adminNotes, 2000);
      }

      await restSetDoc(COLLECTIONS.ABANDONED_CARTS, id, patch, token, true);
      return NextResponse.json({ success: true, id, ...patch });
    }

    // Shopper completed checkout:
    // - If the cart was genuinely contacted by admin or opened via a recovery link (?recover=),
    //   mark it as 'recovered' so the recovery KPI tracks real recovered revenue.
    // - If it was a normal checkout session completed directly by the shopper, DELETE it so
    //   completed orders never clutter the Abandoned Carts list!
    const recoveredOrderNumber = clampStr(body?.recoveredOrderNumber, 100);
    const wasRecoveredSession = Boolean(body?.wasRecoveredSession);
    const token = await resolveWriteToken(request);
    const existing = await restGetDoc(COLLECTIONS.ABANDONED_CARTS, id, token).catch(() => null);
    if (!existing) {
      return NextResponse.json({ success: true, skipped: 'not_found' });
    }

    const isTrueRecovery = wasRecoveredSession || existing.status === 'contacted' || existing.status === 'recovered';
    if (!isTrueRecovery) {
      await restDeleteDoc(COLLECTIONS.ABANDONED_CARTS, id, token).catch(() => {});
      return NextResponse.json({ success: true, id, status: 'deleted_completed_order' });
    }

    await restSetDoc(
      COLLECTIONS.ABANDONED_CARTS,
      id,
      {
        status: 'recovered',
        recoveredAt: nowIso,
        recoveredOrderNumber,
        updatedAt: nowIso,
      },
      token,
      true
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

/**
 * DELETE /api/abandoned-carts?id=<cartId>
 * Admin-only permanent delete of an abandoned cart record.
 */
export async function DELETE(request: NextRequest) {
  try {
    const session = await resolveAdminSession(request);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    let id = request.nextUrl.searchParams.get('id')?.trim() || '';
    if (!id) {
      const body = await request.json().catch(() => ({}));
      id = typeof body?.id === 'string' ? body.id.trim() : '';
    }
    if (!id) {
      return NextResponse.json({ success: false, error: 'Missing cart ID' }, { status: 400 });
    }

    const token = await resolveWriteToken(request);
    if (!token) {
      return NextResponse.json({ success: false, error: 'Missing admin credentials' }, { status: 500 });
    }

    await restDeleteDoc(COLLECTIONS.ABANDONED_CARTS, id, token);
    return NextResponse.json({ success: true, id });
  } catch (err: any) {
    console.error('[AbandonedCarts DELETE] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete abandoned cart' },
      { status: 500 }
    );
  }
}
