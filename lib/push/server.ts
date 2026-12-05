// ============================================================
// GIVORA — SERVER-SIDE WEB PUSH ENGINE (VAPID)
// Sends rich, luxury branded push notifications even when the app is closed.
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
  totalTargets: number;
  deliveredCount: number;
  removedExpired: number;
}> {
  const configured = ensureVapidConfigured();
  const adminDb = await tryGetAdminDb();
  const target = input.target || 'customers';

  if (!adminDb) {
    return { success: false, configured, totalTargets: 0, deliveredCount: 0, removedExpired: 0 };
  }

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
  let removedExpired = 0;

  if (configured && matchingDocs.length > 0) {
    const pushData = JSON.stringify({
      title: input.title,
      body: input.body,
      url: input.url || '/ar',
      image: input.image || '',
      tag: input.tag || `givora-${input.type || 'general'}-${Date.now()}`,
      icon: target === 'admins' ? '/admin-icon-192.png' : '/icon-192.png',
      badge: target === 'admins' ? '/admin-icon-192.png' : '/icon-192.png',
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
            { TTL: 60 * 60 * 24 } // 24h TTL so sleeping devices receive it when waking up
          );
          deliveredCount += 1;
        } catch (err: any) {
          const statusCode = err?.statusCode;
          // Auto-prune dead / unsubscribed endpoints to keep Firestore clean
          if (statusCode === 404 || statusCode === 410) {
            await docSnap.ref.delete().catch(() => {});
            removedExpired += 1;
          }
        }
      })
    );
  }

  // Record campaign in notifications history if requested (broadcasts / offers / new products / discounts)
  if (input.logToHistory !== false && target !== 'admins' && target !== 'user') {
    try {
      await adminDb.collection(COLLECTIONS.NOTIFICATIONS).add({
        title: input.title,
        body: input.body,
        type: input.type || 'custom',
        url: input.url || '/ar',
        image: input.image || '',
        target,
        recipientCount: matchingDocs.length,
        deliveredCount,
        sentAt: new Date().toISOString(),
      });
    } catch {}
  }

  return {
    success: true,
    configured,
    totalTargets: matchingDocs.length,
    deliveredCount,
    removedExpired,
  };
}
