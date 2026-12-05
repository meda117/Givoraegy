// ============================================================
// GIVORA — SERVER-SIDE WEB PUSH ENGINE (VAPID) + CLICK TRACKING
// Sends rich, luxury branded push notifications even when the app is closed,
// and tracks exact deliveredCount, failedCount, and clickedCount per campaign.
// Works seamlessly with Firebase Admin SDK OR authenticated Firestore REST API.
// ============================================================
import crypto from 'crypto';
import * as webpush from 'web-push';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  restGetDoc,
  restListCollection,
  restSetDoc,
  restDeleteDoc,
} from '@/lib/firebase/server-firestore';

const ADMIN_PUSH_REGISTRY_COLLECTION = 'admin_push_registry';

/**
 * Deterministic, unguessable 48-char server-only document ID derived from VAPID_PRIVATE_KEY.
 * Allows customer-triggered server routes (POST /api/orders & POST /api/reviews) to read
 * admin push endpoints via Firestore REST without exposing PII and without Admin SDK env vars.
 */
export function getAdminPushRegistryDocId(): string | null {
  const secret = (process.env.VAPID_PRIVATE_KEY || process.env.NEXTAUTH_SECRET || '').trim();
  if (!secret) return null;
  return crypto
    .createHmac('sha256', secret)
    .update('givora_admin_push_registry_v1')
    .digest('hex')
    .slice(0, 48);
}

/**
 * Mirrors an admin device subscription into the secret-ID admin_push_registry doc
 * so ALL supervisors receive instant closed-app push notifications for every new order & review.
 */
export async function syncAdminDeviceToRegistry(
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  adminIdToken?: string
): Promise<void> {
  const registryId = getAdminPushRegistryDocId();
  if (!registryId || !sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return;

  const devHash = hashSubscriptionEndpoint(sub.endpoint);
  const nowIso = new Date().toISOString();
  const entry = {
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    updatedAt: nowIso,
  };

  try {
    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      const ref = adminDb.collection(ADMIN_PUSH_REGISTRY_COLLECTION).doc(registryId);
      const snap = await ref.get();
      const devices = (snap.exists && snap.data()?.devices && typeof snap.data()?.devices === 'object')
        ? { ...snap.data()!.devices }
        : {};
      devices[devHash] = entry;
      await ref.set({ devices, updatedAt: nowIso }, { merge: true });
      return;
    }

    if (!adminIdToken) return;
    const existing = await restGetDoc(ADMIN_PUSH_REGISTRY_COLLECTION, registryId, adminIdToken).catch(() => null);
    const devices =
      existing?.devices && typeof existing.devices === 'object' ? { ...existing.devices } : {};
    devices[devHash] = entry;
    await restSetDoc(
      ADMIN_PUSH_REGISTRY_COLLECTION,
      registryId,
      { devices, updatedAt: nowIso },
      adminIdToken,
      false
    );
  } catch (err) {
    console.warn('[Push] Admin registry sync warning:', err);
  }
}

export async function backfillAdminRegistryFromList(
  subs: Array<Record<string, any>>,
  adminIdToken?: string
): Promise<void> {
  const registryId = getAdminPushRegistryDocId();
  if (!registryId || !adminIdToken) return;
  const adminSubs = subs.filter(
    (s) => s.role === 'admin' && s.endpoint && s.keys?.p256dh && s.keys?.auth
  );
  if (adminSubs.length === 0) return;

  try {
    const existing = await restGetDoc(ADMIN_PUSH_REGISTRY_COLLECTION, registryId, adminIdToken).catch(() => null);
    const devices: Record<string, any> =
      existing?.devices && typeof existing.devices === 'object' ? { ...existing.devices } : {};
    const nowIso = new Date().toISOString();
    let changed = false;

    for (const s of adminSubs) {
      const h = hashSubscriptionEndpoint(s.endpoint!);
      if (!devices[h] || devices[h].endpoint !== s.endpoint) {
        devices[h] = {
          endpoint: s.endpoint!,
          p256dh: s.keys!.p256dh!,
          auth: s.keys!.auth!,
          updatedAt: nowIso,
        };
        changed = true;
      }
    }

    if (changed) {
      await restSetDoc(
        ADMIN_PUSH_REGISTRY_COLLECTION,
        registryId,
        { devices, updatedAt: nowIso },
        adminIdToken,
        false
      );
    }
  } catch {}
}

export interface LuxuryPushPayload {
  title: string;
  body: string;
  url?: string;
  image?: string;
  tag?: string;
  type?: 'new_product' | 'discount' | 'offer' | 'order_status' | 'admin_new_order' | 'custom';
  target?: 'customers' | 'admins' | 'all' | 'user';
  customerId?: string;
  customerPhone?: string;
  logToHistory?: boolean;
  /** Admin Firebase ID token from browser for Firestore REST auth when Admin SDK is absent */
  adminIdToken?: string;
}

function normalizePhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  const arabicToWestern = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const digits = arabicToWestern.replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length === 12) return '0' + digits.slice(2);
  return digits;
}

const SITE_ORIGIN = (
  process.env.NEXT_PUBLIC_APP_URL && !process.env.NEXT_PUBLIC_APP_URL.includes('localhost')
    ? process.env.NEXT_PUBLIC_APP_URL
    : 'https://www.givoraegy.com'
).replace(/\/$/, '');

/**
 * Ensures product/offer images in Web Push notifications are always absolute HTTPS URLs
 * and converted to universally supported fast JPEG (1024x512 max) on ImageKit CDN
 * so Android/Windows/macOS lock screens ALWAYS render the product photo cleanly.
 */
function normalizePushImageUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  let absoluteUrl = trimmed;
  if (trimmed.startsWith('/')) {
    absoluteUrl = `${SITE_ORIGIN}${trimmed}`;
  } else if (!/^https?:\/\//i.test(trimmed)) {
    return '';
  }

  // ImageKit CDN: force fast universal JPEG (some Android Web Push builds skip WebP banners)
  if (absoluteUrl.includes('ik.imagekit.io') && !absoluteUrl.includes('tr=')) {
    const sep = absoluteUrl.includes('?') ? '&' : '?';
    return `${absoluteUrl}${sep}tr=w-1024,h-512,c-at_max,f-jpg,q-85`;
  }
  return absoluteUrl;
}

export function hashSubscriptionEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 40);
}

let vapidConfigured = false;
function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:care@givoraegy.com').trim();

  if (!publicKey || !privateKey) {
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.error('[Push] Invalid VAPID configuration:', err);
    return false;
  }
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
  } catch {
    return null;
  }
}

interface StoredSub {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  role?: string;
  customerId?: string;
  phoneDigits?: string;
}

export async function sendLuxuryPushNotification(input: LuxuryPushPayload): Promise<{
  success: boolean;
  configured: boolean;
  campaignId?: string;
  totalTargets: number;
  deliveredCount: number;
  failedCount: number;
  removedExpired: number;
  error?: string;
}> {
  const configured = ensureVapidConfigured();
  if (!configured) {
    return {
      success: false,
      configured: false,
      totalTargets: 0,
      deliveredCount: 0,
      failedCount: 0,
      removedExpired: 0,
      error: 'مفاتيح الإشعارات (VAPID) غير مهيأة على السيرفر.',
    };
  }

  const adminDb = await tryGetAdminDb();
  const target = input.target || 'customers';
  const shouldLog = input.logToHistory !== false && target !== 'admins' && target !== 'user';

  let allSubs: StoredSub[] = [];
  let campaignId = '';

  if (adminDb) {
    const subsSnap = await adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS).get();
    allSubs = subsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as any),
    }));
    if (shouldLog) {
      campaignId = adminDb.collection(COLLECTIONS.NOTIFICATIONS).doc().id;
    }
  } else if (target === 'admins' && !input.adminIdToken) {
    // Customer-triggered server push (new order / new review): read server-secret admin_push_registry doc!
    const registryId = getAdminPushRegistryDocId();
    if (!registryId) {
      return {
        success: false,
        configured,
        totalTargets: 0,
        deliveredCount: 0,
        failedCount: 0,
        removedExpired: 0,
        error: 'Admin push registry key missing.',
      };
    }
    try {
      const regDoc = await restGetDoc(ADMIN_PUSH_REGISTRY_COLLECTION, registryId);
      const devicesMap = regDoc?.devices && typeof regDoc.devices === 'object' ? regDoc.devices : {};
      allSubs = Object.entries(devicesMap)
        .filter(([, v]: [string, any]) => v?.endpoint && v?.p256dh && v?.auth)
        .map(([k, v]: [string, any]) => ({
          id: `admin_${k}`,
          endpoint: String(v.endpoint),
          keys: { p256dh: String(v.p256dh), auth: String(v.auth) },
          role: 'admin',
        }));
    } catch (err: any) {
      console.warn('[Push] Failed to read admin_push_registry:', err?.message || err);
      return {
        success: false,
        configured,
        totalTargets: 0,
        deliveredCount: 0,
        failedCount: 0,
        removedExpired: 0,
        error: 'Failed to load admin push registry.',
      };
    }
  } else {
    try {
      const restDocs = await restListCollection(
        COLLECTIONS.PUSH_SUBSCRIPTIONS,
        input.adminIdToken
      );
      allSubs = restDocs as StoredSub[];
      if (shouldLog) {
        campaignId = `push_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      }
    } catch (err: any) {
      console.warn('[Push] REST list push_subscriptions failed:', err?.message || err);
      return {
        success: false,
        configured,
        totalTargets: 0,
        deliveredCount: 0,
        failedCount: 0,
        removedExpired: 0,
        error: input.adminIdToken
          ? 'تعذر قراءة قائمة الأجهزة المشتركة من Firestore — تأكد من نشر قواعد firestore.rules المحدثة في Firebase Console.'
          : 'تعذر الوصول لقائمة الأجهزة بدون صلاحية الأدمن.',
      };
    }
  }

  const targetPhone = normalizePhoneDigits(input.customerPhone);
  const rawMatchingSubs = allSubs.filter((data) => {
    if (!data?.endpoint || !data?.keys?.p256dh || !data?.keys?.auth) return false;
    const role = data.role || 'customer';

    if (target === 'admins') return role === 'admin';
    if (target === 'customers') return role !== 'admin';
    if (target === 'all') return true;
    if (target === 'user') {
      if (input.customerId && data.customerId && data.customerId === input.customerId) return true;
      if (targetPhone && data.phoneDigits && data.phoneDigits === targetPhone) return true;
      return false;
    }
    return false;
  });

  // Deduplicate by endpoint so a device subscribed as both admin + customer gets exactly 1 notification
  const seenEndpoints = new Set<string>();
  const matchingSubs: StoredSub[] = [];
  for (const sub of rawMatchingSubs) {
    if (!seenEndpoints.has(sub.endpoint)) {
      seenEndpoints.add(sub.endpoint);
      matchingSubs.push(sub);
    }
  }

  let deliveredCount = 0;
  let failedCount = 0;
  let removedExpired = 0;
  let lastError: string | undefined;

  const normalizedImage = normalizePushImageUrl(input.image);

  if (matchingSubs.length > 0) {
    const iconPath = target === 'admins' ? '/admin-icon-192.png' : '/icon-192.png';
    const pushData = JSON.stringify({
      campaignId,
      title: input.title,
      body: input.body,
      url: input.url || '/ar',
      image: normalizedImage,
      tag: input.tag || `givora-${input.type || 'general'}-${campaignId || Date.now()}`,
      icon: `${SITE_ORIGIN}${iconPath}`,
      badge: `${SITE_ORIGIN}${iconPath}`,
      type: input.type || 'custom',
    });

    await Promise.all(
      matchingSubs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.keys.p256dh,
                auth: sub.keys.auth,
              },
            },
            pushData,
            { TTL: 60 * 60 * 24 }
          );
          deliveredCount += 1;
        } catch (err: any) {
          failedCount += 1;
          const statusCode = err?.statusCode;
          if (!lastError) {
            lastError = `Push error (${statusCode || 'network'}): ${err?.body || err?.message || 'unknown'}`;
          }
          if (statusCode === 404 || statusCode === 410) {
            if (adminDb) {
              await adminDb
                .collection(COLLECTIONS.PUSH_SUBSCRIPTIONS)
                .doc(sub.id)
                .delete()
                .catch(() => {});
            } else {
              await restDeleteDoc(
                COLLECTIONS.PUSH_SUBSCRIPTIONS,
                sub.id,
                input.adminIdToken
              ).catch(() => {});
            }
            removedExpired += 1;
          }
        }
      })
    );
  }

  if (shouldLog && campaignId) {
    const campaignDoc = {
      id: campaignId,
      title: input.title,
      body: input.body,
      type: input.type || 'custom',
      url: input.url || '/ar',
      image: input.image || '',
      target,
      recipientCount: matchingSubs.length,
      deliveredCount,
      failedCount,
      clickedCount: 0,
      sentAt: new Date().toISOString(),
    };
    try {
      if (adminDb) {
        await adminDb.collection(COLLECTIONS.NOTIFICATIONS).doc(campaignId).set(campaignDoc);
      } else {
        await restSetDoc(
          COLLECTIONS.NOTIFICATIONS,
          campaignId,
          campaignDoc,
          input.adminIdToken
        );
      }
    } catch (logErr) {
      console.warn('[Push] Failed to save campaign log:', logErr);
    }
  }

  return {
    success: true,
    configured,
    campaignId: campaignId || undefined,
    totalTargets: matchingSubs.length,
    deliveredCount,
    failedCount,
    removedExpired,
    ...(lastError ? { error: lastError } : {}),
  };
}
