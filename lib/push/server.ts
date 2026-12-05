// ============================================================
// GIVORA — SERVER-SIDE WEB PUSH ENGINE (VAPID) + CLICK TRACKING
// Sends rich, luxury branded push notifications even when the app is closed,
// and tracks exact deliveredCount, failedCount, and clickedCount per campaign.
// ============================================================
import crypto from 'crypto';
import * as webpush from 'web-push';
import { COLLECTIONS } from '@/lib/firebase/collections';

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

export async function sendLuxuryPushNotification(input: LuxuryPushPayload): Promise<{
  success: boolean;
  configured: boolean;
  campaignId?: string;
  totalTargets: number;
  deliveredCount: number;
  failedCount: number;
  removedExpired: number;
}> {
  const configured = ensureVapidConfigured();
  const adminDb = await tryGetAdminDb();
  const target = input.target || 'customers';

  if (!adminDb) {
    return {
      success: false,
      configured,
      totalTargets: 0,
      deliveredCount: 0,
      failedCount: 0,
      removedExpired: 0,
    };
  }

  const shouldLog = input.logToHistory !== false && target !== 'admins' && target !== 'user';
  const campaignRef = shouldLog ? adminDb.collection(COLLECTIONS.NOTIFICATIONS).doc() : null;
  const campaignId = campaignRef ? campaignRef.id : '';

  const subsCol = adminDb.collection(COLLECTIONS.PUSH_SUBSCRIPTIONS);
  const allSnap = await subsCol.get();

  const targetPhone = normalizePhoneDigits(input.customerPhone);
  const matchingDocs = allSnap.docs.filter((d) => {
    const data = d.data();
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

  let deliveredCount = 0;
  let failedCount = 0;
  let removedExpired = 0;

  const normalizedImage = normalizePushImageUrl(input.image);

  if (configured && matchingDocs.length > 0) {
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
      matchingDocs.map(async (docSnap) => {
        const sub = docSnap.data();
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
          if (statusCode === 404 || statusCode === 410) {
            await docSnap.ref.delete().catch(() => {});
            removedExpired += 1;
          }
        }
      })
    );
  }

  if (campaignRef) {
    try {
      await campaignRef.set({
        id: campaignId,
        title: input.title,
        body: input.body,
        type: input.type || 'custom',
        url: input.url || '/ar',
        image: input.image || '',
        target,
        recipientCount: matchingDocs.length,
        deliveredCount,
        failedCount,
        clickedCount: 0,
        sentAt: new Date().toISOString(),
      });
    } catch {}
  }

  return {
    success: true,
    configured,
    campaignId: campaignId || undefined,
    totalTargets: matchingDocs.length,
    deliveredCount,
    failedCount,
    removedExpired,
  };
}
