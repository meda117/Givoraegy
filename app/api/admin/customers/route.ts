import { NextRequest, NextResponse } from 'next/server';
import { doc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { normalizeOrderCode, normalizePhoneDigits } from '@/lib/firebase/order-tracking';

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
 * Returns all registered customer profiles from Firestore using Firebase Admin SDK.
 */
export async function GET() {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminDb = await tryGetAdminDb();
    if (!adminDb) {
      return NextResponse.json({ customers: [] });
    }

    const [snap, pushSnap] = await Promise.all([
      adminDb.collection(COLLECTIONS.CUSTOMERS).get(),
      adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).get().catch(() => null),
    ]);

    const pushByUid = new Map<string, { hasPush: boolean; isStandalone: boolean }>();
    const pushByPhone = new Map<string, { hasPush: boolean; isStandalone: boolean }>();
    if (pushSnap) {
      pushSnap.forEach((pDoc) => {
        const pd = pDoc.data();
        if (pd?.role === 'admin') return;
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
      });
    }

    const customers = snap.docs.map((d) => {
      const data = d.data();
      const phoneDigits = normalizePhoneDigits(data.phone || data.whatsappNumber || '');
      const pInfo = pushByUid.get(d.id) || (phoneDigits ? pushByPhone.get(phoneDigits) : undefined);
      return {
        id: d.id,
        ...data,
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
 * from Firebase Firestore to reclaim storage & document limits.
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
    let deletedCount = 0;

    if (adminDb) {
      // 1. Delete customer docs by direct candidate IDs
      for (const cid of candidateCustomerDocIds) {
        try {
          await adminDb.collection(COLLECTIONS.CUSTOMERS).doc(cid).delete();
          deletedCount++;
        } catch {}
      }

      // 2. Also scan & delete any customer docs matching phone or email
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

      // 3. Delete user profile doc if uid exists
      if (uid) {
        await adminDb.collection(COLLECTIONS.USERS).doc(uid).delete().catch(() => {});
      }

      // 4. Delete linked orders & order_tracking mirrors if requested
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
