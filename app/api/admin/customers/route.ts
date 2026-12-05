import { NextRequest, NextResponse } from 'next/server';
import { doc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { normalizeOrderCode, normalizePhoneDigits } from '@/lib/firebase/order-tracking';
import {
  extractBearerToken,
  restListCollection,
  restDeleteDoc,
} from '@/lib/firebase/server-firestore';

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

/**
 * GET /api/admin/customers
 * Returns all registered customer profiles merged with push subscription status
 * using Firebase Admin SDK OR authenticated Admin Firestore REST API.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminDb = await tryGetAdminDb();
    let customerDocs: Array<{ id: string; [key: string]: any }> = [];
    let pushDocs: Array<{ id: string; [key: string]: any }> = [];

    if (adminDb) {
      const [snap, pushSnap] = await Promise.all([
        adminDb.collection(COLLECTIONS.CUSTOMERS).get(),
        adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).get().catch(() => null),
      ]);
      customerDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (pushSnap) {
        pushDocs = pushSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
    } else {
      const idToken = extractBearerToken(req);
      if (!idToken) {
        return NextResponse.json({ customers: [], fallbackToClient: true });
      }
      const [cList, pList] = await Promise.all([
        restListCollection(COLLECTIONS.CUSTOMERS, idToken).catch(() => []),
        restListCollection(COLLECTIONS.PUSH_SUBSCRIPTIONS, idToken).catch(() => []),
      ]);
      customerDocs = cList;
      pushDocs = pList;
    }

    const pushByUid = new Map<string, { hasPush: boolean; isStandalone: boolean }>();
    const pushByPhone = new Map<string, { hasPush: boolean; isStandalone: boolean }>();
    const pushByEmail = new Map<string, { hasPush: boolean; isStandalone: boolean }>();

    for (const pd of pushDocs) {
      if (pd?.role === 'admin') continue;
      const info = { hasPush: true, isStandalone: Boolean(pd?.isStandalone) };
      if (pd?.customerId) {
        const prev = pushByUid.get(pd.customerId);
        pushByUid.set(pd.customerId, {
          hasPush: true,
          isStandalone: Boolean(prev?.isStandalone || info.isStandalone),
        });
      }
      if (pd?.phoneDigits) {
        const prev = pushByPhone.get(pd.phoneDigits);
        pushByPhone.set(pd.phoneDigits, {
          hasPush: true,
          isStandalone: Boolean(prev?.isStandalone || info.isStandalone),
        });
      }
      if (pd?.customerEmail) {
        const em = String(pd.customerEmail).trim().toLowerCase();
        const prev = pushByEmail.get(em);
        pushByEmail.set(em, {
          hasPush: true,
          isStandalone: Boolean(prev?.isStandalone || info.isStandalone),
        });
      }
    }

    const customers = customerDocs.map((data) => {
      const phoneDigits = normalizePhoneDigits(data.phone || data.whatsappNumber || '');
      const emailLower = (data.email || '').trim().toLowerCase();
      const pInfo =
        pushByUid.get(data.id) ||
        (data.uid ? pushByUid.get(data.uid) : undefined) ||
        (phoneDigits ? pushByPhone.get(phoneDigits) : undefined) ||
        (emailLower ? pushByEmail.get(emailLower) : undefined);

      return {
        ...data,
        id: data.id,
        hasPushEnabled: Boolean(pInfo?.hasPush),
        registeredFromApp: Boolean(data.registeredFromApp || data.usedApp || pInfo?.isStandalone),
      };
    });

    return NextResponse.json(
      { customers },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error: any) {
    console.error('Admin GET /api/admin/customers error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to load customers' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/customers
 * Permanently removes a customer profile (and optionally their linked orders + tracking mirrors)
 */
export async function DELETE(request: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const orderIds: Array<{ id: string; orderNumber?: string }> = Array.isArray(body.orders)
      ? body.orders
      : [];
    const deleteOrders = body.deleteOrders !== false;

    const cleanPhoneDigits = normalizePhoneDigits(phone);
    const emailKey = email ? email.replace(/[@.]/g, '_') : '';
    const candidateCustomerDocIds = Array.from(
      new Set([uid, phone, cleanPhoneDigits, emailKey].filter(Boolean))
    );

    const adminDb = await tryGetAdminDb();
    const idToken = extractBearerToken(request);
    let deletedCount = 0;

    if (adminDb) {
      for (const cid of candidateCustomerDocIds) {
        try {
          await adminDb.collection(COLLECTIONS.CUSTOMERS).doc(cid).delete();
          deletedCount++;
        } catch {}
      }
      if (phone) {
        try {
          const byPhone = await adminDb
            .collection(COLLECTIONS.CUSTOMERS)
            .where('phone', '==', phone)
            .get();
          for (const d of byPhone.docs) {
            await d.ref.delete();
            deletedCount++;
          }
        } catch {}
      }
      if (email) {
        try {
          const byEmail = await adminDb
            .collection(COLLECTIONS.CUSTOMERS)
            .where('email', '==', email)
            .get();
          for (const d of byEmail.docs) {
            await d.ref.delete();
            deletedCount++;
          }
        } catch {}
      }
      if (uid) {
        await adminDb.collection(COLLECTIONS.USERS).doc(uid).delete().catch(() => {});
      }
      if (deleteOrders && orderIds.length > 0) {
        for (const o of orderIds) {
          if (o?.id) {
            await adminDb.collection(COLLECTIONS.ORDERS).doc(o.id).delete().catch(() => {});
            deletedCount++;
          }
          if (o?.orderNumber) {
            const code = normalizeOrderCode(o.orderNumber);
            await adminDb.collection(COLLECTIONS.ORDER_TRACKING).doc(code).delete().catch(() => {});
          }
        }
      }
    } else if (idToken) {
      for (const cid of candidateCustomerDocIds) {
        await restDeleteDoc(COLLECTIONS.CUSTOMERS, cid, idToken).catch(() => {});
        deletedCount++;
      }
      if (uid) {
        await restDeleteDoc(COLLECTIONS.USERS, uid, idToken).catch(() => {});
      }
      if (deleteOrders && orderIds.length > 0) {
        for (const o of orderIds) {
          if (o?.id) {
            await restDeleteDoc(COLLECTIONS.ORDERS, o.id, idToken).catch(() => {});
            deletedCount++;
          }
          if (o?.orderNumber) {
            const code = normalizeOrderCode(o.orderNumber);
            await restDeleteDoc(COLLECTIONS.ORDER_TRACKING, code, idToken).catch(() => {});
          }
        }
      }
    } else {
      for (const cid of candidateCustomerDocIds) {
        await deleteDoc(doc(db, COLLECTIONS.CUSTOMERS, cid)).catch(() => {});
        deletedCount++;
      }
      if (deleteOrders && orderIds.length > 0) {
        for (const o of orderIds) {
          if (o?.id) {
            await deleteDoc(doc(db, COLLECTIONS.ORDERS, o.id)).catch(() => {});
            deletedCount++;
          }
          if (o?.orderNumber) {
            const code = normalizeOrderCode(o.orderNumber);
            await deleteDoc(doc(db, COLLECTIONS.ORDER_TRACKING, code)).catch(() => {});
          }
        }
      }
    }

    return NextResponse.json({ success: true, deletedCount });
  } catch (error: any) {
    console.error('Admin DELETE /api/admin/customers error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to delete customer' },
      { status: 500 }
    );
  }
}
