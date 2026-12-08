'use client';
import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { isNativeCapacitorApp, registerNativeFcmToken } from '@/lib/push/client';

/**
 * Native Capacitor Android Bridge:
 * Runs ONLY inside the real GIVORA.apk / GIVORA-Admin.apk native Android apps.
 * - Registers native Android FCM push token instantly (< 0.5s) for closed-app delivery
 * - Handles notification tap deep links & click analytics
 * - Handles native Android hardware Back button
 * - Sets luxury dark status bar
 */
export function NativeAndroidBridge() {
  const pathname = usePathname();
  const router = useRouter();
  const { customer } = useCustomerAuth();
  const initializedRef = useRef(false);

  const isAdminApp =
    typeof window !== 'undefined' &&
    (pathname.includes('/admin') || /GivoraAdminAndroidApp/i.test(navigator.userAgent || ''));

  // 1. Initialize native listeners once on app launch
  useEffect(() => {
    if (!isNativeCapacitorApp() || initializedRef.current) return;
    initializedRef.current = true;

    const cap = (window as any).Capacitor;
    const PushPlugin = cap?.Plugins?.PushNotifications;
    const AppPlugin = cap?.Plugins?.App;
    const BrowserPlugin = cap?.Plugins?.Browser;
    const StatusBarPlugin = cap?.Plugins?.StatusBar;
    const SplashPlugin = cap?.Plugins?.SplashScreen;

    // Hide native splash immediately once web app mounts
    SplashPlugin?.hide?.().catch?.(() => {});

    // Luxury dark status bar matching #09090B
    try {
      StatusBarPlugin?.setBackgroundColor?.({ color: '#09090B' }).catch?.(() => {});
      StatusBarPlugin?.setStyle?.({ style: 'DARK' }).catch?.(() => {});
    } catch {}

    // Native Android hardware Back button + Deep Link OAuth callback handler
    if (AppPlugin?.addListener) {
      AppPlugin.addListener('backButton', ({ canGoBack }: { canGoBack: boolean }) => {
        if (canGoBack || window.history.length > 1) {
          window.history.back();
        } else {
          AppPlugin.exitApp?.();
        }
      });

      AppPlugin.addListener('appUrlOpen', ({ url }: { url?: string }) => {
        if (!url) return;
        try {
          if (url.startsWith('givora://auth-callback') || url.startsWith('givora-admin://auth-callback')) {
            BrowserPlugin?.close?.().catch?.(() => {});
            const parsed = new URL(url);
            const code = parsed.searchParams.get('code') || '';
            if (code) {
              (window as any).__givoraPendingAuthCode = code;
              window.dispatchEvent(new CustomEvent('givora:native-auth-callback', { detail: { code } }));
            }
          }
        } catch {}
      });
    }

    // Native Android FCM Push Registration & Tap Deep-Link Handler
    if (PushPlugin) {
      PushPlugin.addListener('registration', (tokenObj: { value?: string }) => {
        const token = tokenObj?.value?.trim();
        if (!token) return;
        registerNativeFcmToken(token, {
          role: isAdminApp ? 'admin' : 'customer',
          customerId: customer?.uid || '',
          email: customer?.email || '',
          phone: customer?.phone || '',
        });
      });

      PushPlugin.addListener('pushNotificationActionPerformed', (action: any) => {
        const data = action?.notification?.data || {};
        const campaignId = typeof data.campaignId === 'string' ? data.campaignId : '';
        const targetUrl = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '';

        if (campaignId) {
          fetch('/api/push/track-click', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ campaignId }),
            keepalive: true,
          }).catch(() => {});
        }
        if (targetUrl) {
          router.push(targetUrl);
        }
      });

      // Request native Android 13+ notification permission immediately & register FCM token
      (async () => {
        try {
          let perm = await PushPlugin.checkPermissions();
          if (perm?.receive === 'prompt' || perm?.receive === 'prompt-with-rationale') {
            perm = await PushPlugin.requestPermissions();
          }
          if (perm?.receive === 'granted') {
            await PushPlugin.register();
          }
        } catch {}
      })();
    }
  }, [isAdminApp, router, customer?.uid, customer?.email, customer?.phone]);

  // 2. Re-sync cached FCM token whenever customer signs in or switches between store/admin
  useEffect(() => {
    if (!isNativeCapacitorApp()) return;
    try {
      const token = localStorage.getItem('givora_native_fcm_token') || '';
      if (token) {
        registerNativeFcmToken(token, {
          role: isAdminApp ? 'admin' : 'customer',
          customerId: customer?.uid || '',
          email: customer?.email || '',
          phone: customer?.phone || '',
        });
      }
    } catch {}
  }, [isAdminApp, customer?.uid, customer?.email, customer?.phone]);

  return null;
}
