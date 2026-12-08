import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminSession, verifyFirebaseIdToken } from '@/lib/firebase/admin-auth';
import {
  hashSubscriptionEndpoint,
  syncAdminDeviceToRegistry,
  removeAdminDeviceFromRegistry,
  backfillAdminRegistryFromList,
} from '@/lib/push/server';
import {
  extractBearerToken,
  restGetDoc,
  restListCollection,
  restSetDoc,
  restDeleteDoc,
} from '@/lib/firebase/server-firestore';
import {
  resolveGoogleServiceAccount,
  getGoogleServiceAccessToken,
} from '@/lib/push/fcm-v1';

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

function isAdminAndroidUA(ua?: string | null): boolean {
  return /GivoraAdminAndroidApp/i.test(String(ua || ''));
}

function isMisclassifiedCustomerAsAdmin(
  data: Record<string, any>,
  adminSession: { uid: string; email: string }
): boolean {
  if (data?.role !== 'admin') return false;
  if (isStorefrontAndroidUA(data?.userAgent)) return true;
  const subEmail = String(data?.customerEmail || '').trim().toLowerCase();
  const adminEmail = String(adminSession.email || '').trim().toLowerCase();
  if (subEmail && adminEmail && subEmail !== adminEmail) return true;
  const subUid = String(data?.customerId || '').trim();
  if (subUid && adminSession.uid && subUid !== adminSession.uid) return true;
  return false;
}

async function getBestAuthToken(req: NextRequest): Promise<{
  token?: string;
  isServiceAccount: boolean;
  fcmReady: boolean;
  fcmDiagnostic: string;
}> {
  const sa = resolveGoogleServiceAccount();
  if (sa.creds) {
    try {
      const access = await getGoogleServiceAccessToken();
      if (access?.accessToken) {
        return {
          token: access.accessToken,
          isServiceAccount: true,
          fcmReady: true,
          fcmDiagnostic: 'ok',
        };
      }
    } catch (err: any) {
      return {
        token: extractBearerToken(req),
        isServiceAccount: false,
        fcmReady: false,
        fcmDiagnostic: `oauth_failed:${String(err?.message || err).slice(0, 80)}`,
      };
    }
  }
  return {
    token: extractBearerToken(req),
    isServiceAccount: false,
    fcmReady: false,
    fcmDiagnostic: sa.diagnostic,
  };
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
  let adminAndroidCount = 0;
  let adminWebCount = 0;
  let androidNativeSubscribers = 0;
  let customerAndroidCount = 0;
  let customerWebCount = 0;
  let reclassifiedCount = 0;
  let fcmReady = false;
  let fcmDiagnostic = '';

  const devices: Array<{
    id: string;
    role: 'customer' | 'admin';
    platform: string;
    email: string;
    phone: string;
    isStandalone: boolean;
    updatedAt: string;
  }> = [];

  try {
    const authInfo = await getBestAuthToken(req);
    fcmReady = authInfo.fcmReady;
    fcmDiagnostic = authInfo.fcmDiagnostic;

    let rawDocs: Array<{ id: string; [key: string]: any }> = [];
    if (authInfo.token) {
      rawDocs = await restListCollection(COLLECTIONS.PUSH_SUBSCRIPTIONS, authInfo.token);
    }

    const seenCustomerKeys = new Set<string>();
    const seenAdminKeys = new Set<string>();

    for (const d of rawDocs) {
      const hasFcm = Boolean(d?.fcmToken);
      const hasWeb = Boolean(d?.endpoint && d?.keys?.p256dh && d?.keys?.auth);
      if (!hasFcm && !hasWeb) continue;

      const deviceKey = String(d.fcmToken || d.endpoint || d.id);
      let effectiveRole: 'customer' | 'admin' = d.role === 'admin' ? 'admin' : 'customer';

      // Auto-heal any customer device previously misclassified as admin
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

        if (authInfo.token) {
          await restSetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, newDocId, healedData, authInfo.token, false).catch(() => {});
          if (d.id !== newDocId) {
            await restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, d.id, authInfo.token).catch(() => {});
          }
        }
        await removeAdminDeviceFromRegistry(deviceKey, authInfo.token).catch(() => {});
        d.id = newDocId;
        d.role = 'customer';
      }

      // Auto-heal any GIVORA-Admin.apk device that accidentally registered as customer on /admin/login
      if (effectiveRole === 'customer' && (isAdminAndroidUA(d.userAgent) || d.appFlavor === 'admin_apk')) {
        effectiveRole = 'admin';
        const hash = hashSubscriptionEndpoint(deviceKey);
        const newDocId = hasFcm ? `admin_fcm_${hash}` : `admin_${hash}`;
        const healedData: Record<string, any> = {
          ...d,
          role: 'admin',
          customerId: session.uid,
          customerEmail: String(session.email || '').trim().toLowerCase(),
          updatedAt: new Date().toISOString(),
        };
        delete healedData.id;

        if (authInfo.token) {
          await restSetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, newDocId, healedData, authInfo.token, false).catch(() => {});
          if (d.id !== newDocId) {
            await restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, d.id, authInfo.token).catch(() => {});
          }
        }
        await syncAdminDeviceToRegistry(
          hasFcm ? { fcmToken: String(d.fcmToken) } : { endpoint: String(d.endpoint), keys: d.keys },
          authInfo.token
        ).catch(() => {});
        d.id = newDocId;
        d.role = 'admin';
      }

      if (effectiveRole === 'admin') {
        if (seenAdminKeys.has(deviceKey)) continue;
        seenAdminKeys.add(deviceKey);
        adminSubscribers += 1;
        if (hasFcm) adminAndroidCount += 1;
        else adminWebCount += 1;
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

    if (authInfo.token) {
      backfillAdminRegistryFromList(rawDocs, authInfo.token).catch(() => {});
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
      fcmDiagnostic,
      customerSubscribers,
      adminSubscribers,
      adminAndroidCount,
      adminWebCount,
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

    // Check FULL user-agent BEFORE slicing (Android WebView UA + GivoraAdminAndroidApp/1.0 exceeds 180 chars!)
    const rawUserAgent = req.headers.get('user-agent') || '';
    const userAgent = rawUserAgent.slice(0, 350);
    const bodyFlavor = typeof body?.appFlavor === 'string' ? body.appFlavor : '';
    const isFromAdminApk = isAdminAndroidUA(rawUserAgent) || bodyFlavor === 'admin_apk';
    const isFromStoreApk = !isFromAdminApk && (isStorefrontAndroidUA(rawUserAgent) || bodyFlavor === 'store_apk');
    const incomingEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const incomingCustomerId =
      typeof body?.customerId === 'string' && body.customerId.trim()
        ? body.customerId.trim()
        : '';

    let role: 'customer' | 'admin' = 'customer';
    let verifiedAdminSession: { uid: string; email: string } | null = null;

    if ((body?.role === 'admin' || isFromAdminApk) && !isFromStoreApk) {
      let session: { uid: string; email: string } | null = await getAdminSession();
      // Fallback: verify Firebase Bearer ID token if session cookie wasn't attached yet
      if (!session) {
        const bearer = extractBearerToken(req);
        if (bearer) {
          const verified = await verifyFirebaseIdToken(bearer).catch(() => null);
          const initialAdminEmail = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
          if (verified && (!initialAdminEmail || verified.email.toLowerCase() === initialAdminEmail)) {
            session = { uid: verified.uid, email: verified.email };
          }
        }
      }
      if (session) {
        const sessionEmail = String(session.email || '').trim().toLowerCase();
        const emailConflict = Boolean(incomingEmail && sessionEmail && incomingEmail !== sessionEmail);
        const uidConflict = Boolean(incomingCustomerId && session.uid && incomingCustomerId !== session.uid);
        if (!emailConflict && !uidConflict) {
          role = 'admin';
          verifiedAdminSession = session;
        }
      } else if (isFromAdminApk) {
        // Never misclassify GIVORA-Admin.apk as a customer device before login
        return NextResponse.json(
          { success: false, error: 'Admin login required before registering Admin App notifications' },
          { status: 401 }
        );
      }
    }

    const deviceKey = isNativeFcm ? fcmToken : String(sub.endpoint);
    const hash = hashSubscriptionEndpoint(deviceKey);
    const docId = isNativeFcm ? `${role}_fcm_${hash}` : `${role}_${hash}`;
    const nowIso = new Date().toISOString();

    const baseMeta = {
      role,
      appFlavor: isFromAdminApk ? 'admin_apk' : isFromStoreApk ? 'store_apk' : 'web',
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
      ? { ...baseMeta, fcmToken }
      : {
          ...baseMeta,
          endpoint: String(sub.endpoint),
          keys: {
            p256dh: String(sub.keys.p256dh),
            auth: String(sub.keys.auth),
          },
        };

    const authInfo = await getBestAuthToken(req);
    const restPayload = authInfo.isServiceAccount || authInfo.token ? payload : { ...payload, customerId: null };
    await restSetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, docId, restPayload, authInfo.token, false);

    if (role === 'customer' && isFromStoreApk && authInfo.isServiceAccount && authInfo.token) {
      const staleAdminId = isNativeFcm ? `admin_fcm_${hash}` : `admin_${hash}`;
      await restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, staleAdminId, authInfo.token).catch(() => {});
      await removeAdminDeviceFromRegistry(deviceKey, authInfo.token).catch(() => {});
    }

    if (role === 'admin' && isFromAdminApk && authInfo.isServiceAccount && authInfo.token) {
      const staleCustomerId = isNativeFcm ? `customer_fcm_${hash}` : `customer_${hash}`;
      await restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, staleCustomerId, authInfo.token).catch(() => {});
    }

    if (role === 'admin') {
      await syncAdminDeviceToRegistry(
        isNativeFcm
          ? { fcmToken }
          : {
              endpoint: String(sub.endpoint),
              keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) },
            },
        authInfo.token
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
    const authInfo = await getBestAuthToken(req);

    if (!authInfo.token) {
      return NextResponse.json({ success: false, error: 'Unauthorized token' }, { status: 401 });
    }

    if (action === 'move_to_customer' && targetDocId) {
      const existing = await restGetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, targetDocId, authInfo.token).catch(() => null);
      if (!existing) {
        return NextResponse.json({ success: false, error: 'Device not found' }, { status: 404 });
      }
      const key = String(existing.fcmToken || existing.endpoint || targetDocId);
      const hash = hashSubscriptionEndpoint(key);
      const newDocId = existing.fcmToken ? `customer_fcm_${hash}` : `customer_${hash}`;
      const nextData = { ...existing, role: 'customer', updatedAt: new Date().toISOString() };
      delete (nextData as any).id;

      await restSetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, newDocId, nextData, authInfo.token, false);
      if (newDocId !== targetDocId) {
        await restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, targetDocId, authInfo.token).catch(() => {});
      }
      await removeAdminDeviceFromRegistry(key, authInfo.token).catch(() => {});
      return NextResponse.json({ success: true, newId: newDocId });
    }

    if (action === 'delete_device' && targetDocId) {
      const existing = await restGetDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, targetDocId, authInfo.token).catch(() => null);
      await restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, targetDocId, authInfo.token).catch(() => {});
      if (existing?.fcmToken || existing?.endpoint) {
        await removeAdminDeviceFromRegistry(
          String(existing.fcmToken || existing.endpoint),
          authInfo.token
        ).catch(() => {});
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

    const authInfo = await getBestAuthToken(req);
    await Promise.all(
      candidateIds.map((docId) =>
        restDeleteDoc(COLLECTIONS.PUSH_SUBSCRIPTIONS, docId, authInfo.token).catch(() => {})
      )
    );
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
