// ============================================================
// GIVORA — CLIENT-SIDE WEB PUSH SUBSCRIPTION HELPER
// Sends authenticated Firebase ID token + has direct Firestore
// client fallback so push subscription NEVER fails with 503.
// ============================================================
import { doc, setDoc } from 'firebase/firestore';
import { db, adminClientDb } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuthHeaders, getCustomerAuthHeaders } from '@/lib/firebase/admin-client-headers';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function normalizePhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  const arabicToWestern = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const digits = arabicToWestern.replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length === 12) return '0' + digits.slice(2);
  return digits;
}

async function sha256Hex40(text: string): Promise<string> {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 40);
  } catch {
    return `sub_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function isPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

async function persistSubscription(
  subJson: PushSubscriptionJSON,
  meta: {
    role?: 'customer' | 'admin';
    customerId?: string;
    email?: string;
    phone?: string;
    isStandalone?: boolean;
  }
): Promise<boolean> {
  const role = meta.role || 'customer';
  const authHeaders =
    role === 'admin'
      ? await getAdminAuthHeaders({ 'Content-Type': 'application/json' })
      : await getCustomerAuthHeaders({ 'Content-Type': 'application/json' });

  // 1. Primary: Save via /api/push/subscribe (with Bearer token)
  try {
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        subscription: subJson,
        role,
        customerId: meta.customerId || '',
        email: meta.email || '',
        phone: meta.phone || '',
        isStandalone: Boolean(meta.isStandalone),
      }),
    });
    if (res.ok) return true;
  } catch {}

  // 2. Fallback: Save directly via authenticated Firestore client SDK
  try {
    if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) return false;
    const docId = `${role}_${await sha256Hex40(subJson.endpoint)}`;
    const nowIso = new Date().toISOString();
    const targetDb = role === 'admin' ? adminClientDb : db;
    await setDoc(
      doc(targetDb, COLLECTIONS.PUSH_SUBSCRIPTIONS, docId),
      {
        endpoint: String(subJson.endpoint),
        keys: {
          p256dh: String(subJson.keys.p256dh),
          auth: String(subJson.keys.auth),
        },
        role,
        customerId: meta.customerId?.trim() || null,
        customerEmail: (meta.email || '').trim().toLowerCase(),
        phoneDigits: normalizePhoneDigits(meta.phone),
        isStandalone: Boolean(meta.isStandalone),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : '',
        updatedAt: nowIso,
        createdAt: nowIso,
      },
      { merge: true }
    );
    return true;
  } catch (fallbackErr) {
    console.warn('Direct Firestore push_subscriptions fallback failed:', fallbackErr);
    return false;
  }
}

export async function subscribeToPush(meta: {
  role?: 'customer' | 'admin';
  customerId?: string;
  email?: string;
  phone?: string;
  isStandalone?: boolean;
}): Promise<{ success: boolean; permission: NotificationPermission | 'unsupported'; error?: string }> {
  if (!isPushSupported()) {
    return { success: false, permission: 'unsupported', error: 'المتصفح لا يدعم الإشعارات الفورية' };
  }

  try {
    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return { success: false, permission, error: 'لم يتم السماح بالإشعارات في المتصفح' };
    }

    // Fetch public VAPID key (from env or API)
    let publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
    if (!publicKey) {
      const keyRes = await fetch('/api/push/subscribe', { cache: 'no-store' });
      if (keyRes.ok) {
        const keyJson = await keyRes.json();
        publicKey = keyJson.publicKey || '';
      }
    }
    if (!publicKey) {
      return { success: false, permission, error: 'مفاتيح الإشعارات غير مهيأة على السيرفر' };
    }

    // Ensure SW is registered before awaiting .ready
    let registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) {
      registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    registration = await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
      });
    }

    const saved = await persistSubscription(subscription.toJSON(), meta);
    if (!saved) {
      return { success: false, permission, error: 'تعذر حفظ اشتراك الإشعارات، حاول مرة أخرى' };
    }

    return { success: true, permission };
  } catch (err: any) {
    console.warn('Push subscription error:', err);
    return {
      success: false,
      permission: Notification.permission,
      error: err?.message || 'تعذر تفعيل الإشعارات',
    };
  }
}

export async function syncExistingPushSubscription(meta: {
  role?: 'customer' | 'admin';
  customerId?: string;
  email?: string;
  phone?: string;
  isStandalone?: boolean;
}): Promise<void> {
  if (!isPushSupported() || Notification.permission !== 'granted') return;
  try {
    let registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) {
      registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    registration = await navigator.serviceWorker.ready;
    let existing = await registration.pushManager.getSubscription();

    // If user previously granted permission before VAPID was ready, create the PushSubscription silently now
    if (!existing) {
      let publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
      if (!publicKey) {
        const keyRes = await fetch('/api/push/subscribe', { cache: 'no-store' }).catch(() => null);
        if (keyRes?.ok) {
          const keyJson = await keyRes.json().catch(() => null);
          publicKey = keyJson?.publicKey || '';
        }
      }
      if (publicKey) {
        existing = await registration.pushManager
          .subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
          })
          .catch(() => null);
      }
    }

    if (existing) {
      await persistSubscription(existing.toJSON(), meta);
    }
  } catch {}
}
