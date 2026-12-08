import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import {
  hashSubscriptionEndpoint,
  syncAdminDeviceToRegistry,
  removeAdminDeviceFromRegistry,
  backfillAdminRegistryFromList,
} from '@/lib/push/server';
import {
  extractBearerToken,
  restListCollection,
  restSetDoc,
  restDeleteDoc,
} from '@/lib/firebase/server-firestore';

export const runtime = 'nodejs';

function normalizePhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  const arabicToWestern = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const digits = arabicToWestern.replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length === 12) return '0' + digits.slice(2);
  return digits;
}

function isStorefrontAndroidUA(ua?: string | null): boolean {
  const s = String(ua || '');
  return /GivoraAndroidApp/i.test(s) && !/GivoraAdminAndroidApp/i.test(s);
}

function isMisclassifiedCustomerAsAdmin(
  data: Record<string, any>,
  adminSession: { uid: string; email: string }
): boolean {
  if (data?.role !== 'admin') return false;
  // 1. Any device from the Customer Storefront APK can NEVER be an admin
  if (isStorefrontAndroidUA(data?.userAgent)) return true;
  // 2. Any subscription carrying a non-admin customer email belongs to a customer
  const subEmail = String(data?.customerEmail || '').trim().toLowerCase();
  const adminEmail = String(adminSession.email || '').trim().toLowerCase();
  if (subEmail && adminEmail && subEmail !== adminEmail) return true;
  // 3. Any subscription carrying a non-admin customer UID belongs to a customer
  const subUid = String(data?.customerId || '').trim();
  if (subUid && adminSession.uid && subUid !== adminSession.uid) return true;
  return false;
}

async function tryGetAdminServices() {
  if (
    (!process.env.FIREBASE_ADMIN_PROJECT_ID ||
      !process.env.FIREBASE_ADMIN_CLIENT_EMAIL ||
      !process.env.FIREBASE_ADMIN_PRIVATE_KEY) &&
    !process.env.FIREBASE_SERVICE_ACCOUNT_KEY &&
    !process.env.FIREBASE_SERVICE_ACCOUNT &&
    !process.env.GOOGLE_SERVICE_ACCOUNT_KEY
  ) {
    return null;
  }
  try {
    const mod = await import('@/lib/firebase/admin');
    return { adminDb: mod.adminDb, adminMessaging: mod.adminMessaging };
  } catch (err: any) {
    console.error('[Push Subscribe] Firebase Admin init failed:', err?.message || err);
    return null;
  }
}

async function tryGetAdminDb() {
  const s = await tryGetAdminServices();
  return s?.adminDb || null;
}

// GET /api/push/subscribe -> returns public VAPID key (and deduplicated, self-healed subscriber stats if admin)
export async function GET(req: NextRequest) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
  const isConfigured = Boolean(publicKey && process.env.VAPID_PRIVATE_KEY?.trim());

  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ publicKey, isConfigured });
  }

  let customerSubscribers = 0;
  let adminSubscribers = 0;
  let androidNativeSubscribers = 0;
  let customerAndroidCount = 0;
  let customerWebCount = 0;
  let reclassifiedCount = 0;
  const devices: Array<{
    id: string;
    role: 'customer' | 'admin';
    platform: string;
    email: string;
    phone: string;
    isStandalone: boolean;
    updatedAt: string;
  }> = [];

  let fcmReady = false;
  try {
    const adminServices = await tryGetAdminServices();
    const adminDb = adminServices?.adminDb || null;
    fcmReady = Boolean(adminServices?.adminMessaging);
    const idToken = extractBearerToken(req);
    let rawDocs: Array<{ id: string; [key: string]: any }> = [];

    if (adminDb) {
      const snap = await adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).get();
      rawDocs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    } else if (idToken) {
      rawDocs = await restListCollection(COLLECTIONS.PUSH_SUBSCRIPTIONS, idToken);
    }

    const seenCustomerKeys = new Set<string>();
    const seenAdminKeys = new Set<string>();

    for (const d of rawDocs) {
      const hasFcm = Boolean(d?.fcmToken);
      const hasWeb = Boolean(d?.endpoint && d?.keys?.p256dh && d?.keys?.auth);
      if (!hasFcm && !hasWeb) continue;

      const deviceKey = String(d.fcmToken || d.endpoint || d.id);
      let effectiveRole: 'customer' | 'admin' = d.role === 'admin' ? 'admin' : 'customer';

      // Auto-heal any customer device that was previously misclassified as admin
      if (isMisclassifiedCustomerAsAdmin(d, session)) {
        effectiveRole = 'customer';
        reclassifiedCount += 1;
        const hash = hashSubscriptionEndpoint(deviceKey);
        const newDocId = hasFcm ? `customer_fcm_${hash}` : `customer_${hash}`;
        const healedData: Record<string, any> = {
          ...d,
          role: 'customer',
          updatedAt: new Date().toISOString(),
        };
        delete healedData.id;

        if (adminDb) {
          await adminDb
            .collection(COLLECTIONS.PUSH_SUBSCRIPTIONS)
            .doc(newDocId)
            .set(healedData, { merge: true })
            .catch(() => {});
          if (d.id !== newDocId) {
            await adminDb
              .collection(COLLECTIONS.PUSH_SUBSCRIPTIONS)
              .doc(d.id)
              .delete()
              .catch(() => {});
          }
        } else if (idToken) {
          await restSetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, newDocId, healedData, idToken, false).catch(() => {});
          if (d.id !== newDocId) {
            await restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, d.id, idToken).catch(() => {});
          }
        }
        await removeAdminDeviceFromRegistry(deviceKey, idToken).catch(() => {});
        d.id = newDocId;
        d.role = 'customer';
      }

      if (effectiveRole === 'admin') {
        if (seenAdminKeys.has(deviceKey)) continue;
        seenAdminKeys.add(deviceKey);
        adminSubscribers += 1;
      } else {
        if (seenCustomerKeys.has(deviceKey)) continue;
        seenCustomerKeys.add(deviceKey);
        customerSubscribers += 1;
        if (hasFcm) customerAndroidCount += 1;
        else customerWebCount += 1;
      }

      if (hasFcm) androidNativeSubscribers += 1;

      devices.push({
        id: d.id,
        role: effectiveRole,
        platform: hasFcm ? 'android' : d.platform === 'ios' ? 'ios' : 'web',
        email: String(d.customerEmail || ''),
        phone: String(d.phoneDigits || ''),
        isStandalone: Boolean(d.isStandalone || hasFcm),
        updatedAt: String(d.updatedAt || d.createdAt || ''),
      });
    }

    if (!adminDb && idToken) {
      backfillAdminRegistryFromList(rawDocs, idToken).catch(() => {});
    }

    devices.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch (err) {
    console.warn('[API /push/subscribe GET] Count lookup skipped:', err);
  }

  return NextResponse.json(
    {
      publicKey,
      isConfigured: isConfigured || fcmReady,
      fcmReady,
      customerSubscribers,
      adminSubscribers,
      androidNativeSubscribers,
      customerAndroidCount,
      customerWebCount,
      reclassifiedCount,
      totalSubscribers: customerSubscribers + adminSubscribers,
      adminEmail: session.email,
      devices: devices.slice(0, 100),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

// POST /api/push/subscribe -> saves EITHER Native Android FCM token OR Web Push subscription
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const fcmToken = typeof body?.fcmToken === 'string' ? body.fcmToken.trim() : '';
    const sub = body?.subscription;

    const isNativeFcm = fcmToken.length >= 20;
    const isWebPush = Boolean(sub?.endpoint && sub?.keys?.p256dh && sub?.keys?.auth);

    if (!isNativeFcm && !isWebPush) {
      return NextResponse.json(
        { success: false, error: 'Invalid push subscription or FCM token' },
        { status: 400 }
      );
    }

    const userAgent = req.headers.get('user-agent')?.slice(0, 180) || '';
    const isFromStoreApk = isStorefrontAndroidUA(userAgent);
    const incomingEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const incomingCustomerId =
      typeof body?.customerId === 'string' && body.customerId.trim()
        ? body.customerId.trim()
        : '';

    // STRICT ROLE SEPARATION:
    // 1. Customer Storefront APK (GivoraAndroidApp) is NEVER allowed to register as admin.
    // 2. role='admin' requires an active verified admin session AND must not carry a non-admin customer UID/email.
    let role: 'customer' | 'admin' = 'customer';
    let verifiedAdminSession: { uid: string; email: string } | null = null;

    if (body?.role === 'admin' && !isFromStoreApk) {
      const session = await getAdminSession();
      if (session) {
        const sessionEmail = String(session.email || '').trim().toLowerCase();
        const emailConflict = Boolean(incomingEmail && sessionEmail && incomingEmail !== sessionEmail);
        const uidConflict = Boolean(incomingCustomerId && session.uid && incomingCustomerId !== session.uid);
        if (!emailConflict && !uidConflict) {
          role = 'admin';
          verifiedAdminSession = session;
        }
      }
    }

    const deviceKey = isNativeFcm ? fcmToken : String(sub.endpoint);
    const hash = hashSubscriptionEndpoint(deviceKey);
    const docId = isNativeFcm ? `${role}_fcm_${hash}` : `${role}_${hash}`;
    const nowIso = new Date().toISOString();

    const baseMeta = {
      role,
      platform: isNativeFcm ? 'android' : body?.platform === 'ios' ? 'ios' : 'web',
      customerId:
        role === 'admin'
          ? verifiedAdminSession?.uid || null
          : incomingCustomerId || null,
      customerEmail:
        role === 'admin'
          ? String(verifiedAdminSession?.email || '').trim().toLowerCase()
          : incomingEmail,
      phoneDigits: role === 'admin' ? '' : normalizePhoneDigits(body?.phone),
      isStandalone: isNativeFcm ? true : Boolean(body?.isStandalone),
      userAgent,
      updatedAt: nowIso,
      createdAt: nowIso,
    };

    const payload = isNativeFcm
      ? {
          ...baseMeta,
          fcmToken,
        }
      : {
          ...baseMeta,
          endpoint: String(sub.endpoint),
          keys: {
            p256dh: String(sub.keys.p256dh),
            auth: String(sub.keys.auth),
          },
        };

    const idToken = extractBearerToken(req);
    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      await adminDb
        .collection(COLLECTIONS.PUSH_SUBSCRIPTIONS)
        .doc(docId)
        .set(payload, { merge: true });

      // If Storefront APK registered this device as customer, remove any accidental old admin doc for the same token
      if (role === 'customer' && isFromStoreApk) {
        const staleAdminId = isNativeFcm ? `admin_fcm_${hash}` : `admin_${hash}`;
        await adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).doc(staleAdminId).delete().catch(() => {});
        await removeAdminDeviceFromRegistry(deviceKey).catch(() => {});
      }
    } else {
      const restPayload = idToken ? payload : { ...payload, customerId: null };
      await restSetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, docId, restPayload, idToken, false);
    }

    if (role === 'admin') {
      await syncAdminDeviceToRegistry(
        isNativeFcm
          ? { fcmToken }
          : {
              endpoint: String(sub.endpoint),
              keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) },
            },
        idToken
      ).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      id: docId,
      role,
      platform: payload.platform,
    });
  } catch (err: any) {
    console.error('[API /push/subscribe POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save subscription' },
      { status: 500 }
    );
  }
}

// PATCH /api/push/subscribe -> Admin tool to move a misclassified device to customer or clean up stale devices
export async function PATCH(req: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '');
    const targetDocId = String(body?.id || '').trim();
    const adminDb = await tryGetAdminDb();
    const idToken = extractBearerToken(req);

    if (action === 'move_to_customer' && targetDocId) {
      if (!adminDb) {
        return NextResponse.json({ success: false, error: 'Admin DB unavailable' }, { status: 503 });
      }
      const ref = adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).doc(targetDocId);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ success: false, error: 'Device not found' }, { status: 404 });
      }
      const data = snap.data() || {};
      const key = String(data.fcmToken || data.endpoint || targetDocId);
      const hash = hashSubscriptionEndpoint(key);
      const newDocId = data.fcmToken ? `customer_fcm_${hash}` : `customer_${hash}`;
      await adminDb
        .collection(COLLECTIONS.PUSH_SUBSCRIPTIONS)
        .doc(newDocId)
        .set({ ...data, role: 'customer', updatedAt: new Date().toISOString() }, { merge: true });
      if (newDocId !== targetDocId) {
        await ref.delete().catch(() => {});
      }
      await removeAdminDeviceFromRegistry(key, idToken).catch(() => {});
      return NextResponse.json({ success: true, newId: newDocId });
    }

    if (action === 'delete_device' && targetDocId) {
      if (adminDb) {
        const ref = adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).doc(targetDocId);
        const snap = await ref.get().catch(() => null);
        const data = snap?.exists ? snap.data() : null;
        await ref.delete().catch(() => {});
        if (data?.fcmToken || data?.endpoint) {
          await removeAdminDeviceFromRegistry(String(data.fcmToken || data.endpoint), idToken).catch(() => {});
        }
      } else if (idToken) {
        await restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, targetDocId, idToken).catch(() => {});
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Action failed' }, { status: 500 });
  }
}

// DELETE /api/push/subscribe -> removes device push subscription or FCM token
export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
    const fcmToken = typeof body?.fcmToken === 'string' ? body.fcmToken.trim() : '';
    if (!endpoint && !fcmToken) {
      return NextResponse.json({ success: false, error: 'Missing endpoint or fcmToken' }, { status: 400 });
    }

    const candidateIds: string[] = [];
    if (endpoint) {
      const hash = hashSubscriptionEndpoint(endpoint);
      candidateIds.push(hash, `customer_${hash}`, `admin_${hash}`);
    }
    if (fcmToken) {
      const hash = hashSubscriptionEndpoint(fcmToken);
      candidateIds.push(`customer_fcm_${hash}`, `admin_fcm_${hash}`);
    }

    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      await Promise.all(
        candidateIds.map((docId) =>
          adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).doc(docId).delete().catch(() => {})
        )
      );
    } else {
      const idToken = extractBearerToken(req);
      await Promise.all(
        candidateIds.map((docId) =>
          restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, docId, idToken).catch(() => {})
        )
      );
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
