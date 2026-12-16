import { NextRequest, NextResponse } from 'next/server';
import { generateOrderNumber } from '@/lib/utils';
import { doc, setDoc, collection, getDocs, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminSession, verifyFirebaseIdToken } from '@/lib/firebase/admin-auth';
import { buildPublicTrackingDoc, normalizeOrderCode } from '@/lib/firebase/order-tracking';
import { sendLuxuryPushNotification } from '@/lib/push/server';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import { dispatchServerConversionEvent } from '@/lib/marketing/server-capi';
import { getPurchaseEventId } from '@/lib/marketing/pixels';
import { getAllProductsRest } from '@/lib/firebase/rest';
import {
  buildProductCostMap,
  computeOrderFinancials,
  resolveItemUnitCost,
} from '@/lib/orders/financials';
import {
  getLiveFreeShippingSettingsServer,
  recordFreeShippingClaims,
  verifyAppFreeShippingEligibilityServer,
} from '@/lib/orders/free-shipping-claims';
import { resolveShippingConfig } from '@/lib/shipping/config';
import {
  extractBearerToken,
  restListCollection,
  restGetDoc,
  restSetDoc,
  restDeleteDoc,
} from '@/lib/firebase/server-firestore';

export const runtime = 'nodejs';

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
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
  } catch (err) {
    console.warn('Admin SDK unavailable in /api/orders, falling back to Service Account REST:', err);
    return null;
  }
}

async function hasAdminAuth(request: NextRequest): Promise<boolean> {
  const session = await getAdminSession();
  if (session) return true;
  const bearer = extractBearerToken(request);
  if (!bearer) return false;
  const verified = await verifyFirebaseIdToken(bearer).catch(() => null);
  return Boolean(verified);
}

/**
 * GET /api/orders — Admin-authenticated live fetch of all orders (newest first)
 */
export async function GET(request: NextRequest) {
  try {
    if (!(await hasAdminAuth(request))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminDb = await tryGetAdminDb();
    let orders: any[] = [];

    if (adminDb) {
      const snap = await adminDb.collection(COLLECTIONS.ORDERS).get();
      orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } else {
      const sa = await getGoogleServiceAccessToken().catch(() => null);
      const idToken = extractBearerToken(request);
      const restToken = sa?.accessToken || idToken;
      if (restToken) {
        orders = await restListCollection(COLLECTIONS.ORDERS, restToken, 500);
      } else {
        // Without Admin SDK, Service Account, or Bearer token, let client fallback cleanly
        return NextResponse.json({ success: true, orders: [], fallbackToClient: true });
      }
    }

    orders.sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    return NextResponse.json(
      { success: true, orders },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error: any) {
    console.error('Admin GET /api/orders error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to load orders' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/orders — Create a new customer order reliably in Firestore
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { items, shippingAddress, paymentMethod, total } = body;

    if (!items?.length || !shippingAddress || !paymentMethod || total === undefined) {
      return NextResponse.json(
        { error: 'Missing required order fields' },
        { status: 400 }
      );
    }

    // STRICT MANDATORY RECEIPT VERIFICATION:
    // Whenever advance shipping transfer or full digital transfer (InstaPay / Wallets) is required,
    // block order creation unless a real uploaded receipt URL is attached!
    const requiresReceipt =
      (Boolean(body.advanceShippingRequired) && Number(body.shippingAmount || 0) > 0) ||
      paymentMethod === 'instapay' ||
      paymentMethod === 'wallets';
    if (requiresReceipt && !body.paymentReceipt?.url) {
      return NextResponse.json(
        {
          success: false,
          code: 'RECEIPT_REQUIRED',
          error: 'يرجى إرفاق صورة إيصال التحويل أولاً قبل تأكيد وإرسال الطلب.',
        },
        { status: 400 }
      );
    }

    const effectiveEmail = body.customerEmail || body.email || body.shippingAddress?.email || '';
    const customerPhone = body.phone || body.shippingAddress?.phone || '';
    const customerWhatsapp =
      body.whatsappNumber || body.shippingAddress?.whatsappNumber || customerPhone;
    const customerName = body.customerName || body.shippingAddress?.fullName || '';
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';

    const claimIdentity = {
      uid: body.customerId || '',
      email: effectiveEmail,
      phone: customerPhone,
      whatsapp: customerWhatsapp,
      deviceId,
      governorateId: body.shippingAddress?.governorateId || '',
      cityId: body.shippingAddress?.cityId || '',
      street: body.shippingAddress?.street || '',
      buildingNumber: body.shippingAddress?.buildingNumber || '',
    };

    // STRICT SERVER-SIDE SHIPPING & ANTI-ABUSE ENFORCEMENT:
    // Never trust client-submitted `shippingAmount: 0` or `appFirstOrderFreeShippingApplied: true`!
    // Always verify live Admin settings (`freeShippingEnabled` & `appFirstOrderFreeShippingEnabled`)
    // AND all 6 identity signals + full order history on the server BEFORE saving.
    const liveShippingSettings = await getLiveFreeShippingSettingsServer();
    const resolvedShipping = resolveShippingConfig(liveShippingSettings.shippingDoc);
    const reqGovId = String(body.shippingAddress?.governorateId || '').trim();
    const matchedGov = resolvedShipping.governorates.find((g) => g.id === reqGovId);
    const expectedGovFee = matchedGov ? matchedGov.shippingFee : resolvedShipping.defaultShippingFee;
    const orderSubtotalNum = Number(body.subtotal) || 0;
    const thresholdFreeApplies =
      liveShippingSettings.freeShippingEnabled && orderSubtotalNum >= liveShippingSettings.globalThreshold;

    const clientClaimedAppFree = body.appFirstOrderFreeShippingApplied === true;
    const clientSentZeroShipping = Number(body.shippingAmount || 0) <= 0;

    if (clientClaimedAppFree || (clientSentZeroShipping && !thresholdFreeApplies && expectedGovFee > 0)) {
      const callerToken = extractBearerToken(request);
      const elig = await verifyAppFreeShippingEligibilityServer(claimIdentity, callerToken);

      if (!elig.promoEnabled) {
        return NextResponse.json(
          {
            success: false,
            code: 'APP_FREE_SHIPPING_DISABLED',
            expectedShippingFee: expectedGovFee,
            error:
              'عذراً، عرض الشحن المجاني للتطبيق غير مفعل حالياً — سيتم احتساب رسوم الشحن الطبيعية للمحافظة.',
          },
          { status: 409 }
        );
      }

      if (!elig.eligible) {
        return NextResponse.json(
          {
            success: false,
            code: 'APP_FREE_SHIPPING_ALREADY_USED',
            matchedBy: elig.matchedBy,
            expectedShippingFee: expectedGovFee,
            error:
              elig.messageAr ||
              'عذراً، تم استخدام عرض الشحن المجاني لأول طلب من التطبيق مسبقاً لهذا الحساب أو رقم الموبايل أو العنوان أو الجهاز — سيتم احتساب رسوم الشحن الطبيعية.',
          },
          { status: 409 }
        );
      }
    }

    const orderNumber = generateOrderNumber();
    const orderId = `order_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();
    const purchaseEventId = getPurchaseEventId(orderNumber);

    const rawAttribution = body.attribution && typeof body.attribution === 'object' ? body.attribution : null;
    const cleanAttribution = rawAttribution
      ? stripUndefinedDeep({
          utm_source: typeof rawAttribution.utm_source === 'string' ? rawAttribution.utm_source.slice(0, 120) : undefined,
          utm_medium: typeof rawAttribution.utm_medium === 'string' ? rawAttribution.utm_medium.slice(0, 120) : undefined,
          utm_campaign: typeof rawAttribution.utm_campaign === 'string' ? rawAttribution.utm_campaign.slice(0, 180) : undefined,
          utm_content: typeof rawAttribution.utm_content === 'string' ? rawAttribution.utm_content.slice(0, 180) : undefined,
          utm_term: typeof rawAttribution.utm_term === 'string' ? rawAttribution.utm_term.slice(0, 180) : undefined,
          fbclid: typeof rawAttribution.fbclid === 'string' ? rawAttribution.fbclid.slice(0, 220) : undefined,
          gclid: typeof rawAttribution.gclid === 'string' ? rawAttribution.gclid.slice(0, 220) : undefined,
          ttclid: typeof rawAttribution.ttclid === 'string' ? rawAttribution.ttclid.slice(0, 220) : undefined,
          landingPage: typeof rawAttribution.landingPage === 'string' ? rawAttribution.landingPage.slice(0, 300) : undefined,
          referrer: typeof rawAttribution.referrer === 'string' ? rawAttribution.referrer.slice(0, 300) : undefined,
          firstTouchAt: typeof rawAttribution.firstTouchAt === 'string' ? rawAttribution.firstTouchAt.slice(0, 64) : undefined,
        })
      : undefined;

    // Snapshot live product costPrice onto each order item so historical Net Profit stays 100% accurate
    // even if product costs are changed later!
    const catalogForCost = await getAllProductsRest().catch(() => []);
    const productCostMap = buildProductCostMap(catalogForCost as any[]);
    const enrichedItems = Array.isArray(items)
      ? items.map((it: any) => {
          const unitCost = resolveItemUnitCost(it, productCostMap);
          return unitCost > 0 ? { ...it, unitCost } : it;
        })
      : items;

    const initialShippingAmt = Math.max(0, Number(body.shippingAmount) || 0);
    const initialShippingFeePaid =
      initialShippingAmt === 0
        ? true
        : body.paymentStatus === 'paid' || body.paymentStatus === 'advance_paid';
    const initialDepositPaid = body.paymentStatus === 'paid';
    const initialProductSales = Math.max(
      0,
      (Number(body.subtotal) || 0) - (Number(body.discountAmount) || 0)
    );
    const initialDepositAmount = initialDepositPaid ? initialProductSales : 0;

    const previewFin = computeOrderFinancials(
      {
        ...body,
        items: enrichedItems,
        shippingFeePaid: initialShippingFeePaid,
        depositPaid: initialDepositPaid,
        depositAmount: initialDepositAmount,
      },
      productCostMap
    );

    const order = stripUndefinedDeep({
      id: orderId,
      orderNumber,
      ...body,
      items: enrichedItems,
      costTotal: previewFin.totalCost,
      netProfit: previewFin.netProfit,
      shippingFeePaid: initialShippingFeePaid,
      depositPaid: initialDepositPaid,
      depositAmount: initialDepositAmount,
      ...(cleanAttribution && Object.keys(cleanAttribution).length > 0 ? { attribution: cleanAttribution } : {}),
      customerName,
      customerEmail: effectiveEmail,
      email: effectiveEmail,
      phone: customerPhone,
      giftMessage: body.giftMessage || '',
      orderNotes: body.orderNotes || '',
      status: 'new',
      paymentStatus: body.paymentStatus || 'pending',
      paymentVerificationStatus: body.paymentReceipt?.url
        ? 'receipt_submitted'
        : body.advanceShippingRequired
        ? 'awaiting_receipt'
        : 'pending',
      advanceShippingRequired: Boolean(body.advanceShippingRequired),
      advanceShippingAmount: Number(body.advanceShippingAmount) || 0,
      remainingAmountDue:
        Number(body.remainingAmountDue) ||
        Math.max(0, Number(total) - (Number(body.advanceShippingAmount) || 0)),
      paymentReceipt: body.paymentReceipt || null,
      timeline: [
        {
          id: `evt_${Date.now()}`,
          status: 'new',
          note: body.paymentReceipt?.url
            ? 'Order placed with payment receipt attached - awaiting admin review'
            : 'Order placed - awaiting confirmation',
          isInternal: false,
          createdAt: nowIso,
          createdBy: 'customer',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const adminDb = await tryGetAdminDb();

    // 1. Save order to Firestore (Admin SDK preferred, client SDK fallback)
    if (adminDb) {
      await adminDb.collection(COLLECTIONS.ORDERS).doc(orderId).set(order);
    } else {
      await setDoc(doc(db, COLLECTIONS.ORDERS, orderId), order);
    }

    // 1a. Permanently record all 6 hashed anti-abuse claims so this account/email/phone/WhatsApp/address/device
    // can NEVER claim App 1st-Order Free Shipping a second time!
    await recordFreeShippingClaims(claimIdentity, orderNumber).catch((claimErr) => {
      console.warn('Failed to record free-shipping claims (non-fatal):', claimErr);
    });

    // 1b. Sync privacy-safe public tracking mirror in `order_tracking/{orderNumber}`
    try {
      const trackingDoc = stripUndefinedDeep(buildPublicTrackingDoc(orderId, order));
      if (adminDb) {
        await adminDb
          .collection(COLLECTIONS.ORDER_TRACKING)
          .doc(trackingDoc.orderNumber)
          .set(trackingDoc, { merge: true });
      } else {
        await setDoc(doc(db, COLLECTIONS.ORDER_TRACKING, trackingDoc.orderNumber), trackingDoc);
      }
    } catch (trackErr) {
      console.warn('Failed to write order_tracking mirror (non-fatal):', trackErr);
    }

    // 1c. Clean up abandoned cart records immediately on the server so normal completed orders
    // NEVER remain inside the Admin Abandoned Carts list!
    // (Only carts that were truly contacted by admin or restored via ?recover= are kept as 'recovered'.)
    try {
      const sa = await getGoogleServiceAccessToken().catch(() => null);
      const cleanupToken = sa?.accessToken;
      if (cleanupToken) {
        const submittedCartId = typeof body.abandonedCartId === 'string' ? body.abandonedCartId.trim() : '';
        const wasRecoveredSession = Boolean(body.wasRecoveredSession);
        const orderPhoneDigits = String(customerPhone || '').replace(/\D/g, '');
        const orderWaDigits = String(customerWhatsapp || '').replace(/\D/g, '');
        const orderUid = typeof body.customerId === 'string' ? body.customerId.trim() : '';

        const handleCompletedCartDoc = async (cartDoc: Record<string, any>) => {
          const cid = String(cartDoc.id || '').trim();
          if (!cid) return;
          const isTrueRecovery =
            (submittedCartId && cid === submittedCartId && wasRecoveredSession) ||
            cartDoc.status === 'contacted' ||
            cartDoc.status === 'recovered';

          if (isTrueRecovery) {
            await restSetDoc(
              COLLECTIONS.ABANDONED_CARTS,
              cid,
              {
                status: 'recovered',
                recoveredAt: nowIso,
                recoveredOrderNumber: orderNumber,
                updatedAt: nowIso,
              },
              cleanupToken,
              true
            ).catch(() => {});
          } else {
            await restDeleteDoc(COLLECTIONS.ABANDONED_CARTS, cid, cleanupToken).catch(() => {});
          }
        };

        const handledIds = new Set<string>();
        if (submittedCartId && submittedCartId.length >= 16) {
          const exactDoc = await restGetDoc(COLLECTIONS.ABANDONED_CARTS, submittedCartId, cleanupToken).catch(() => null);
          if (exactDoc) {
            handledIds.add(submittedCartId);
            await handleCompletedCartDoc(exactDoc);
          }
        }

        // Also sweep any other uncontacted abandoned cart belonging to this same customer (same UID or phone)
        if (orderPhoneDigits.length >= 8 || orderWaDigits.length >= 8 || orderUid) {
          const allCarts = await restListCollection(COLLECTIONS.ABANDONED_CARTS, cleanupToken, 300).catch(() => []);
          for (const c of allCarts) {
            if (!c?.id || handledIds.has(c.id)) continue;
            if (c.status && c.status !== 'abandoned' && c.status !== 'contacted') continue;
            const cPhone = String(c.phone || '').replace(/\D/g, '');
            const cWa = String(c.whatsapp || '').replace(/\D/g, '');
            const cUid = String(c.customerId || '').trim();
            const phoneMatches =
              (orderPhoneDigits.length >= 8 && (cPhone === orderPhoneDigits || cWa === orderPhoneDigits)) ||
              (orderWaDigits.length >= 8 && (cPhone === orderWaDigits || cWa === orderWaDigits));
            const uidMatches = Boolean(orderUid && cUid && cUid === orderUid);
            if (phoneMatches || uidMatches) {
              handledIds.add(c.id);
              await handleCompletedCartDoc(c);
            }
          }
        }
      }
    } catch (cleanupErr) {
      console.warn('Abandoned cart cleanup after order failed (non-fatal):', cleanupErr);
    }

    // 2. Synchronize customer profile in customers collection (using privileged token so it NEVER fails!)
    const customerKey =
      body.customerId ||
      customerPhone?.replace(/\D/g, '') ||
      (effectiveEmail ? effectiveEmail.replace(/[@.]/g, '_') : null);

    if (customerKey) {
      try {
        const saForCustomer = adminDb ? null : await getGoogleServiceAccessToken().catch(() => null);
        const custToken = saForCustomer?.accessToken;

        let existingOrdersCount = 0;
        if (adminDb) {
          const existingSnap = await adminDb.collection(COLLECTIONS.CUSTOMERS).doc(customerKey).get().catch(() => null);
          if (existingSnap?.exists) {
            existingOrdersCount = Number(existingSnap.data()?.ordersCount || existingSnap.data()?.totalOrders || 0) || 0;
          }
        } else if (custToken) {
          const existingDoc = await restGetDoc(COLLECTIONS.CUSTOMERS, customerKey, custToken).catch(() => null);
          if (existingDoc) {
            existingOrdersCount = Number(existingDoc.ordersCount || existingDoc.totalOrders || 0) || 0;
          }
        }

        const nextOrdersCount = existingOrdersCount + 1;
        const customerPayload = stripUndefinedDeep({
          uid: body.customerId || customerKey,
          displayName: customerName,
          name: customerName,
          email: effectiveEmail,
          phone: customerPhone,
          whatsappNumber:
            body.whatsappNumber || body.shippingAddress?.whatsappNumber || customerPhone,
          governorate: body.shippingAddress?.governorateName || '',
          city: body.shippingAddress?.cityName || '',
          address: `${body.shippingAddress?.street || ''} ${
            body.shippingAddress?.buildingNumber
              ? 'عمارة ' + body.shippingAddress.buildingNumber
              : ''
          }`.trim(),
          hasUsedAppFreeShipping: true,
          ordersCount: nextOrdersCount,
          totalOrders: nextOrdersCount,
          lastOrderDate: nowIso,
          lastActiveAt: nowIso,
          ...(Array.isArray(body.viewedProducts) && body.viewedProducts.length > 0
            ? { viewedProducts: body.viewedProducts }
            : {}),
        });

        if (adminDb) {
          await adminDb
            .collection(COLLECTIONS.CUSTOMERS)
            .doc(customerKey)
            .set(customerPayload, { merge: true });
        } else if (custToken) {
          await restSetDoc(COLLECTIONS.CUSTOMERS, customerKey, customerPayload, custToken, true);
        } else {
          await setDoc(doc(db, COLLECTIONS.CUSTOMERS, customerKey), customerPayload, {
            merge: true,
          });
        }
      } catch (custErr) {
        console.warn('Failed to sync customer profile from order:', custErr);
      }
    }

    // Instant luxury push notification to ALL subscribed GIVORA Admin app devices (multi-supervisor parallel fan-out)
    const orderItemsCount = Array.isArray(order.items) ? order.items.length : 1;
    const firstItemImage =
      Array.isArray(order.items) && order.items[0]?.productImage
        ? String(order.items[0].productImage)
        : '';
    const orderGovName =
      body.shippingAddress?.governorateName || body.governorateName || '';
    const sourceBadge = body.orderedFromApp ? ' • من التطبيق' : '';

    // Split customer name safely for hashed Advanced Matching (never logged)
    const nameParts = String(customerName || '').trim().split(/\s+/);
    const clientIp =
      (request.headers.get('x-forwarded-for') || '').split(',')[0]?.trim() ||
      request.headers.get('x-real-ip')?.trim() ||
      '';
    const userAgent = (request.headers.get('user-agent') || '').slice(0, 400);

    // Run Admin Push + Authoritative Server-Side Purchase (Meta CAPI + TikTok Events API 2.0) in parallel!
    await Promise.race([
      Promise.allSettled([
        sendLuxuryPushNotification({
          type: 'admin_new_order',
          target: 'admins',
          title: `طلب جديد في GIVORA — #${orderNumber}`,
          body: `${body.customerName || body.shippingAddress?.fullName || 'عميل جديد'}${orderGovName ? ` (${orderGovName})` : ''} • ${orderItemsCount} منتج • الإجمالي ${order.total} ج.م${sourceBadge}`,
          image: firstItemImage,
          url: `/ar/admin/orders?tab=today&order=${encodeURIComponent(orderNumber)}`,
          tag: `givora-admin-order-${orderNumber}`,
          logToHistory: false,
        }).catch((err) => {
          console.warn('[API /orders POST] Admin push warning:', err);
        }),
        dispatchServerConversionEvent({
          eventName: 'Purchase',
          eventId: purchaseEventId,
          eventSourceUrl:
            typeof body.eventSourceUrl === 'string' && /^https?:\/\//i.test(body.eventSourceUrl)
              ? body.eventSourceUrl
              : 'https://www.givoraegy.com/ar/checkout',
          currency: 'EGP',
          value: Number(order.total) || 0,
          orderId: orderNumber,
          items: Array.isArray(order.items)
            ? order.items.map((it: any) => ({
                id: String(it?.productId || it?.id || ''),
                name:
                  typeof it?.name === 'object'
                    ? it.name?.ar || it.name?.en || 'منتج جيفورا'
                    : String(it?.name || it?.productName || 'منتج جيفورا'),
                price: (Number(it?.unitPrice) || 0) + (Number(it?.customizationPrice) || 0),
                quantity: Math.max(1, Number(it?.quantity) || 1),
              }))
            : [],
          customer: {
            email: effectiveEmail,
            phone: customerPhone,
            firstName: nameParts[0] || '',
            lastName: nameParts.slice(1).join(' '),
            city: body.shippingAddress?.cityName || orderGovName || '',
            externalId: body.customerId || '',
          },
          attribution: rawAttribution
            ? {
                fbp: typeof rawAttribution.fbp === 'string' ? rawAttribution.fbp : undefined,
                fbc: typeof rawAttribution.fbc === 'string' ? rawAttribution.fbc : undefined,
                ttp: typeof rawAttribution.ttp === 'string' ? rawAttribution.ttp : undefined,
                ttclid: typeof rawAttribution.ttclid === 'string' ? rawAttribution.ttclid : undefined,
                referrer: typeof rawAttribution.referrer === 'string' ? rawAttribution.referrer : undefined,
              }
            : undefined,
          clientIp,
          userAgent,
        }).catch(() => {}),
      ]),
      new Promise((resolve) => setTimeout(resolve, 4500)),
    ]);

    return NextResponse.json({
      success: true,
      orderId,
      orderNumber,
      purchaseEventId,
      order,
    });
  } catch (error: any) {
    console.error('Order creation error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to create order' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/orders — Admin-authenticated order status / payment verification update
 */
export async function PATCH(request: NextRequest) {
  try {
    if (!(await hasAdminAuth(request))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { orderId, orderNumber, updates } = body || {};

    if (!orderId || !updates || typeof updates !== 'object') {
      return NextResponse.json({ error: 'Missing orderId or updates' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const cleanUpdates = stripUndefinedDeep({
      ...updates,
      updatedAt: nowIso,
    });

    const adminDb = await tryGetAdminDb();
    const idToken = extractBearerToken(request);
    const saToken = !adminDb
      ? (await getGoogleServiceAccessToken().catch(() => null))?.accessToken
      : undefined;
    const restToken = saToken || idToken;
    let trackingSynced = false;

    if (adminDb) {
      await adminDb.collection(COLLECTIONS.ORDERS).doc(orderId).update(cleanUpdates);

      // Keep `order_tracking/{orderNumber}` in sync with live status & payment verification changes
      try {
        const orderSnap = await adminDb.collection(COLLECTIONS.ORDERS).doc(orderId).get();
        if (orderSnap.exists) {
          const orderData = orderSnap.data() || {};
          const trackingDoc = stripUndefinedDeep(buildPublicTrackingDoc(orderId, orderData));
          await adminDb
            .collection(COLLECTIONS.ORDER_TRACKING)
            .doc(trackingDoc.orderNumber)
            .set(trackingDoc, { merge: true });
          trackingSynced = true;

          // Notify customer instantly on their mobile device when order status changes
          if (updates.status) {
            const statusMessages: Record<string, { title: string; body: string }> = {
              confirmed: {
                title: `تم تأكيد طلبك #${trackingDoc.orderNumber}`,
                body: 'تمت مراجعة وتأكيد طلبك في GIVORA بنجاح وسيبدأ تجهيزه قريباً.',
              },
              preparing: {
                title: `جاري تجهيز طلبك #${trackingDoc.orderNumber}`,
                body: 'فريق GIVORA يقوم الآن بتجهيز وتغليف طلبك بأعلى عناية.',
              },
              ready_for_shipping: {
                title: `طلبك #${trackingDoc.orderNumber} جاهز للشحن`,
                body: 'تم تغليف طلبك بالكامل وجاري تسليمه لشركة الشحن.',
              },
              shipped: {
                title: `طلبك #${trackingDoc.orderNumber} في الطريق إليك!`,
                body: 'طلبك خرج الآن مع المندوب — تابع حالة التوصيل لحظة بلحظة من تطبيق GIVORA.',
              },
              delivered: {
                title: `تم تسليم طلبك #${trackingDoc.orderNumber}`,
                body: 'شكراً لتسوقك من GIVORA — نتمنى أن ينال طلبك إعجابك!',
              },
            };
            const msg = statusMessages[String(updates.status)];
            if (msg) {
              sendLuxuryPushNotification({
                type: 'order_status',
                target: 'user',
                customerId: orderData.customerId || '',
                customerPhone: orderData.phone || orderData.shippingAddress?.phone || '',
                title: msg.title,
                body: msg.body,
                url: '/ar/track-order',
                logToHistory: false,
              }).catch(() => {});
            }
          }
        } else if (orderNumber) {
          const code = normalizeOrderCode(orderNumber);
          await adminDb
            .collection(COLLECTIONS.ORDER_TRACKING)
            .doc(code)
            .set(
              stripUndefinedDeep({
                orderNumber: code,
                ...(updates.status ? { status: updates.status } : {}),
                ...(updates.paymentStatus ? { paymentStatus: updates.paymentStatus } : {}),
                ...(updates.paymentVerificationStatus !== undefined
                  ? { paymentVerificationStatus: updates.paymentVerificationStatus }
                  : {}),
                updatedAt: nowIso,
              }),
              { merge: true }
            );
          trackingSynced = true;
        }
      } catch (syncErr) {
        console.warn('order_tracking sync on PATCH warning:', syncErr);
      }
    } else if (restToken) {
      await restSetDoc(COLLECTIONS.ORDERS, orderId, cleanUpdates, restToken, true);
      try {
        const orderData = await restGetDoc(COLLECTIONS.ORDERS, orderId, restToken);
        if (orderData) {
          const trackingDoc = stripUndefinedDeep(buildPublicTrackingDoc(orderId, orderData));
          await restSetDoc(COLLECTIONS.ORDER_TRACKING, trackingDoc.orderNumber, trackingDoc, restToken, true);
          trackingSynced = true;

          if (updates.status) {
            const statusMessages: Record<string, { title: string; body: string }> = {
              confirmed: {
                title: `تم تأكيد طلبك #${trackingDoc.orderNumber}`,
                body: 'تمت مراجعة وتأكيد طلبك في GIVORA بنجاح وسيبدأ تجهيزه قريباً.',
              },
              preparing: {
                title: `جاري تجهيز طلبك #${trackingDoc.orderNumber}`,
                body: 'فريق GIVORA يقوم الآن بتجهيز وتغليف طلبك بأعلى عناية.',
              },
              ready_for_shipping: {
                title: `طلبك #${trackingDoc.orderNumber} جاهز للشحن`,
                body: 'تم تغليف طلبك بالكامل وجاري تسليمه لشركة الشحن.',
              },
              shipped: {
                title: `طلبك #${trackingDoc.orderNumber} في الطريق إليك!`,
                body: 'طلبك خرج الآن مع المندوب — تابع حالة التوصيل لحظة بلحظة من تطبيق GIVORA.',
              },
              delivered: {
                title: `تم تسليم طلبك #${trackingDoc.orderNumber}`,
                body: 'شكراً لتسوقك من GIVORA — نتمنى أن ينال طلبك إعجابك!',
              },
            };
            const msg = statusMessages[String(updates.status)];
            if (msg) {
              sendLuxuryPushNotification({
                type: 'order_status',
                target: 'user',
                customerId: orderData.customerId || '',
                customerPhone: orderData.phone || orderData.shippingAddress?.phone || '',
                title: msg.title,
                body: msg.body,
                url: '/ar/track-order',
                logToHistory: false,
                adminIdToken: idToken,
              }).catch(() => {});
            }
          }
        }
      } catch (syncErr) {
        console.warn('REST order_tracking sync on PATCH warning:', syncErr);
      }
    } else {
      await updateDoc(doc(db, COLLECTIONS.ORDERS, orderId), cleanUpdates);
      if (orderNumber) {
        try {
          const code = normalizeOrderCode(orderNumber);
          const trackingPatch = stripUndefinedDeep({
            ...(updates.status ? { status: updates.status } : {}),
            ...(updates.paymentStatus ? { paymentStatus: updates.paymentStatus } : {}),
            ...(updates.paymentVerificationStatus !== undefined
              ? { paymentVerificationStatus: updates.paymentVerificationStatus }
              : {}),
            updatedAt: nowIso,
          });
          await updateDoc(doc(db, COLLECTIONS.ORDER_TRACKING, code), trackingPatch);
          trackingSynced = true;
        } catch {}
      }
    }

    return NextResponse.json({ success: true, orderId, trackingSynced });
  } catch (error: any) {
    console.error('Admin PATCH /api/orders error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to update order' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/orders — Permanently delete an order and its tracking mirror from Firestore
 */
export async function DELETE(request: NextRequest) {
  try {
    if (!(await hasAdminAuth(request))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const orderId = (body?.orderId || request.nextUrl.searchParams.get('orderId') || '').trim();
    let orderNumber = (body?.orderNumber || request.nextUrl.searchParams.get('orderNumber') || '').trim();

    if (!orderId) {
      return NextResponse.json({ error: 'Missing orderId' }, { status: 400 });
    }

    const adminDb = await tryGetAdminDb();
    const idToken = extractBearerToken(request);
    const saToken = !adminDb
      ? (await getGoogleServiceAccessToken().catch(() => null))?.accessToken
      : undefined;
    const restToken = saToken || idToken;
    if (adminDb) {
      if (!orderNumber) {
        try {
          const snap = await adminDb.collection(COLLECTIONS.ORDERS).doc(orderId).get();
          if (snap.exists) {
            orderNumber = snap.data()?.orderNumber || '';
          }
        } catch {}
      }

      await adminDb.collection(COLLECTIONS.ORDERS).doc(orderId).delete();

      if (orderNumber) {
        const code = normalizeOrderCode(orderNumber);
        await adminDb.collection(COLLECTIONS.ORDER_TRACKING).doc(code).delete().catch(() => {});
      }
    } else if (restToken) {
      if (!orderNumber) {
        const existing = await restGetDoc(COLLECTIONS.ORDERS, orderId, restToken).catch(() => null);
        if (existing?.orderNumber) orderNumber = existing.orderNumber;
      }
      await restDeleteDoc(COLLECTIONS.ORDERS, orderId, restToken);
      if (orderNumber) {
        const code = normalizeOrderCode(orderNumber);
        await restDeleteDoc(COLLECTIONS.ORDER_TRACKING, code, restToken).catch(() => {});
      }
    } else {
      await deleteDoc(doc(db, COLLECTIONS.ORDERS, orderId));
      if (orderNumber) {
        const code = normalizeOrderCode(orderNumber);
        await deleteDoc(doc(db, COLLECTIONS.ORDER_TRACKING, code)).catch(() => {});
      }
    }

    return NextResponse.json({ success: true, orderId, deleted: true });
  } catch (error: any) {
    console.error('Admin DELETE /api/orders error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to delete order' },
      { status: 500 }
    );
  }
}
