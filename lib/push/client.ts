// ============================================================
// GIVORA — CLIENT-SIDE WEB PUSH SUBSCRIPTION HELPER
// ============================================================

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

export function isPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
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
      return { success: false, permission, error: 'لم يتم السماح بالإشعارات' };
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

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
      });
    }

    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        role: meta.role || 'customer',
        customerId: meta.customerId || '',
        email: meta.email || '',
        phone: meta.phone || '',
        isStandalone: Boolean(meta.isStandalone),
      }),
    });

    if (!res.ok) {
      return { success: false, permission, error: 'تعذر حفظ اشتراك الإشعارات' };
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
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    if (existing) {
      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: existing.toJSON(),
          role: meta.role || 'customer',
          customerId: meta.customerId || '',
          email: meta.email || '',
          phone: meta.phone || '',
          isStandalone: Boolean(meta.isStandalone),
        }),
      }).catch(() => {});
    }
  } catch {}
}
