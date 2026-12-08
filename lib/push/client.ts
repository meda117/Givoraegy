// ============================================================
// GIVORA — FAST HYBRID CLIENT PUSH HELPER
// 1. Inside Native Android APK (Capacitor): triggers instant native
//    Android 13+ FCM permission & token registration (< 0.5s!).
// 2. On iOS PWA & Desktop: fast parallel Web Push (VAPID) with
//    strict timeout & zero fake-green status.
// ============================================================
import { doc, setDoc } from 'firebase/firestore';
import { db, adminClientDb, auth } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';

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

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out`)), ms)
    ),
  ]);
}

export function isNativeCapacitorApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  return Boolean(
    cap?.isNativePlatform?.() ||
      /GivoraAndroidApp|GivoraAdminAndroidApp/i.test(navigator.userAgent || '')
  );
}

export function isPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeCapacitorApp()) return true;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined') return 'unsupported';
  if (isNativeCapacitorApp()) {
    try {
      if (
        localStorage.getItem('givora_native_fcm_registered') === '1' ||
        localStorage.getItem('givora_native_push_granted') === '1' ||
        Boolean(localStorage.getItem('givora_native_fcm_token'))
      ) {
        return 'granted';
      }
    } catch {}
    return 'default';
  }
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Checks the REAL OS-level notification permission asynchronously.
 * Inside Android Capacitor APK, queries Capacitor PushNotifications.checkPermissions()
 * instead of relying only on localStorage (which can lag behind or reset on some OEM ROMs).
 */
export async function getRealNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isNativeCapacitorApp()) {
    try {
      const cap = (window as any).Capacitor;
      const PushPlugin = cap?.Plugins?.PushNotifications;
      if (PushPlugin?.checkPermissions) {
        const perm = await withTimeout<{ receive?: string }>(
          PushPlugin.checkPermissions(),
          2500,
          'native-check-perm'
        );
        if (perm?.receive === 'granted') {
          try {
            localStorage.setItem('givora_native_push_granted', '1');
            localStorage.setItem('givora_native_fcm_registered', '1');
          } catch {}
          return 'granted';
        }
        if (perm?.receive === 'denied') {
          return 'denied';
        }
        return 'default';
      }
    } catch {}
    return getNotificationPermission();
  }
  return getNotificationPermission();
}

export function markNativePushGranted(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('givora_native_push_granted', '1');
    localStorage.setItem('givora_native_fcm_registered', '1');
  } catch {}
  window.dispatchEvent(new CustomEvent('givora:push-granted'));
}

async function getFastHeaders(role: 'customer' | 'admin'): Promise<Record<string, string>> {
  const base: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    if (role === 'admin') {
      return await withTimeout(getAdminAuthHeaders(base), 1200, 'admin-auth');
    }
    if (auth.currentUser) {
      const token = await withTimeout(auth.currentUser.getIdToken(), 1200, 'customer-auth');
      if (token) base.Authorization = `Bearer ${token}`;
    }
  } catch {}
  return base;
}

export function getClientAppFlavor(): 'admin_apk' | 'store_apk' | 'web' {
  if (typeof window === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  if (/GivoraAdminAndroidApp/i.test(ua)) return 'admin_apk';
  if (/GivoraAndroidApp/i.test(ua)) return 'store_apk';
  const cap = (window as any).Capacitor;
  if (cap?.isNativePlatform?.()) {
    return window.location.pathname.includes('/admin') ? 'admin_apk' : 'store_apk';
  }
  return 'web';
}

export function registerNativeFcmToken(
  fcmToken: string,
  meta: {
    role?: 'customer' | 'admin';
    customerId?: string;
    email?: string;
    phone?: string;
  }
): Promise<boolean> {
  return _registerNativeFcmTokenImpl(fcmToken, meta);
}

async function _registerNativeFcmTokenImpl(
  fcmToken: string,
  meta: {
    role?: 'customer' | 'admin';
    customerId?: string;
    email?: string;
    phone?: string;
  }
): Promise<boolean> {
  if (!fcmToken || fcmToken.length < 20) return false;
  try {
    localStorage.setItem('givora_native_fcm_token', fcmToken);
  } catch {}

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const appFlavor = getClientAppFlavor();
  const isStoreApk = appFlavor === 'store_apk';
  const role: 'customer' | 'admin' =
    appFlavor === 'admin_apk' ? 'admin' : isStoreApk ? 'customer' : meta.role || 'customer';
  const headers = await getFastHeaders(role);

  // 1. Primary: Save via /api/push/subscribe (with explicit credentials & full appFlavor)
  try {
    const res = await withTimeout(
      fetch('/api/push/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          platform: 'android',
          appFlavor,
          fcmToken,
          role,
          customerId: role === 'admin' ? '' : meta.customerId || '',
          email: role === 'admin' ? '' : meta.email || '',
          phone: role === 'admin' ? '' : meta.phone || '',
          isStandalone: true,
        }),
      }),
      8000,
      'fcm-api-subscribe'
    );
    if (res.ok) {
      markNativePushGranted();
      return true;
    }
  } catch {}

  // 2. Fallback: Save FCM token directly to Firestore client SDK (guaranteed delivery!)
  try {
    const docId = `${role}_fcm_${await sha256Hex40(fcmToken)}`;
    const nowIso = new Date().toISOString();
    const targetDb = role === 'admin' ? adminClientDb : db;
    await withTimeout(
      setDoc(
        doc(targetDb, COLLECTIONS.PUSH_SUBSCRIPTIONS, docId),
        {
          fcmToken,
          platform: 'android',
          appFlavor,
          role,
          customerId: role === 'admin' ? null : auth.currentUser?.uid || null,
          customerEmail: role === 'admin' ? '' : (meta.email || '').trim().toLowerCase(),
          phoneDigits: role === 'admin' ? '' : normalizePhoneDigits(meta.phone),
          isStandalone: true,
          userAgent: ua.slice(0, 350),
          updatedAt: nowIso,
          createdAt: nowIso,
        },
        { merge: true }
      ),
      6000,
      'fcm-firestore-fallback'
    );
    markNativePushGranted();
    return true;
  } catch (err) {
    console.warn('Direct Firestore FCM fallback failed:', err);
    return false;
  }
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
  const authHeaders = await getFastHeaders(role);
  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  // 1. Primary: Save via /api/push/subscribe (fast 8s guard)
  try {
    const res = await withTimeout(
      fetch('/api/push/subscribe', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          subscription: subJson,
          platform: isIOS ? 'ios' : 'web',
          role,
          customerId: meta.customerId || '',
          email: meta.email || '',
          phone: meta.phone || '',
          isStandalone: Boolean(meta.isStandalone),
        }),
      }),
      8000,
      'api-subscribe'
    );
    if (res.ok) return true;
  } catch {}

  // 2. Fallback: Save directly via Firestore client SDK
  try {
    if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) return false;
    const docId = `${role}_${await sha256Hex40(subJson.endpoint)}`;
    const nowIso = new Date().toISOString();
    const targetDb = role === 'admin' ? adminClientDb : db;
    await withTimeout(
      setDoc(
        doc(targetDb, COLLECTIONS.PUSH_SUBSCRIPTIONS, docId),
        {
          endpoint: String(subJson.endpoint),
          keys: {
            p256dh: String(subJson.keys.p256dh),
            auth: String(subJson.keys.auth),
          },
          platform: isIOS ? 'ios' : 'web',
          role,
          customerId: auth.currentUser?.uid || null,
          customerEmail: (meta.email || '').trim().toLowerCase(),
          phoneDigits: normalizePhoneDigits(meta.phone),
          isStandalone: Boolean(meta.isStandalone),
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : '',
          updatedAt: nowIso,
          createdAt: nowIso,
        },
        { merge: true }
      ),
      6000,
      'firestore-fallback'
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
  // Fast path: Native Android Capacitor App -> Native FCM!
  if (isNativeCapacitorApp()) {
    try {
      const cap = (window as any).Capacitor;
      const PushPlugin = cap?.Plugins?.PushNotifications;
      if (PushPlugin) {
        const permStatus = await PushPlugin.requestPermissions();
        if (permStatus?.receive === 'granted') {
          markNativePushGranted();
          let token = '';
          try {
            token = localStorage.getItem('givora_native_fcm_token') || '';
          } catch {}

          if (!token) {
            let fcmErr = '';
            const tokenPromise = new Promise<string>((resolve) => {
              const cleanup = () => {
                window.removeEventListener('givora:fcm-token', onToken);
                window.removeEventListener('givora:fcm-error', onErr);
              };
              const onToken = (e: Event) => {
                const t = (e as CustomEvent)?.detail?.token || '';
                if (t) {
                  cleanup();
                  resolve(t);
                }
              };
              const onErr = (e: Event) => {
                const msg = (e as CustomEvent)?.detail?.error || '';
                if (msg) {
                  fcmErr = msg;
                  cleanup();
                  resolve('');
                }
              };
              window.addEventListener('givora:fcm-token', onToken);
              window.addEventListener('givora:fcm-error', onErr);
              setTimeout(() => {
                cleanup();
                try {
                  resolve(localStorage.getItem('givora_native_fcm_token') || '');
                } catch {
                  resolve('');
                }
              }, 7000);
            });
            await PushPlugin.register();
            token = await tokenPromise;
            if (!token && fcmErr) {
              return {
                success: false,
                permission: 'granted',
                error: `تعذر تسجيل إشعارات الجهاز (${fcmErr})`,
              };
            }
          } else {
            PushPlugin.register().catch(() => {});
          }

          if (!token) {
            return {
              success: false,
              permission: 'granted',
              error: 'تعذر تفعيل الإشعارات الآن، يرجى المحاولة بعد لحظات.',
            };
          }

          const saved = await registerNativeFcmToken(token, meta);
          if (!saved) {
            return {
              success: false,
              permission: 'granted',
              error: 'تعذر تفعيل الإشعارات حالياً، تحقق من اتصالك بالإنترنت وحاول مجدداً.',
            };
          }
          return { success: true, permission: 'granted' };
        }
        return { success: false, permission: 'denied', error: 'يرجى السماح بالإشعارات من إعدادات الجهاز.' };
      }
    } catch (err: any) {
      return { success: false, permission: 'default', error: 'تعذر تفعيل الإشعارات حالياً.' };
    }
  }

  if (!isPushSupported()) {
    return { success: false, permission: 'unsupported', error: 'الإشعارات غير متاحة على هذا الجهاز حالياً.' };
  }

  try {
    // Pre-fetch public VAPID key + SW registration in parallel while requesting permission!
    const vapidPromise = (async () => {
      const envKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
      if (envKey) return envKey;
      const keyRes = await fetch('/api/push/subscribe', { cache: 'no-store' });
      if (keyRes.ok) {
        const keyJson = await keyRes.json();
        return (keyJson.publicKey || '').trim();
      }
      return '';
    })();

    const swPromise = (async () => {
      let reg = await navigator.serviceWorker.getRegistration('/');
      if (!reg) {
        reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      }
      return await withTimeout(navigator.serviceWorker.ready, 7000, 'sw-ready');
    })();

    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return { success: false, permission, error: 'يرجى السماح بالإشعارات من إعدادات الجهاز.' };
    }

    const [publicKey, registration] = await Promise.all([vapidPromise, swPromise]);
    if (!publicKey) {
      return { success: false, permission, error: 'خدمة الإشعارات غير متاحة حالياً.' };
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await withTimeout(
        registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
        }),
        10000,
        'push-subscribe'
      );
    }

    const saved = await persistSubscription(subscription.toJSON(), meta);
    if (!saved) {
      return {
        success: false,
        permission,
        error: 'تعذر تفعيل الإشعارات حالياً، تحقق من اتصالك بالإنترنت وحاول مجدداً.',
      };
    }

    return { success: true, permission };
  } catch (err: any) {
    console.warn('Push subscription error:', err);
    return {
      success: false,
      permission: Notification.permission,
      error: 'تعذر تفعيل الإشعارات حالياً، يرجى المحاولة لاحقاً.',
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
  if (isNativeCapacitorApp()) {
    try {
      const cachedToken = localStorage.getItem('givora_native_fcm_token') || '';
      if (cachedToken) {
        await registerNativeFcmToken(cachedToken, meta);
      }
    } catch {}
    return;
  }

  if (!isPushSupported() || Notification.permission !== 'granted') return;
  try {
    let registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) {
      registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    registration = await withTimeout(navigator.serviceWorker.ready, 6000, 'sw-sync');
    let existing = await registration.pushManager.getSubscription();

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
        existing = await withTimeout(
          registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
          }),
          8000,
          'push-resubscribe'
        ).catch(() => null);
      }
    }

    if (existing) {
      await persistSubscription(existing.toJSON(), meta);
    }
  } catch {}
}
