'use client';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { X } from 'lucide-react';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { isNativeCapacitorApp, registerNativeFcmToken, markNativePushGranted } from '@/lib/push/client';

interface ForegroundPushBanner {
  title: string;
  body: string;
  url?: string;
  image?: string;
  campaignId?: string;
}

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
  const nextIntlLocale = useLocale();
  const isAr = nextIntlLocale !== 'en' && !pathname.startsWith('/en');
  const { customer } = useCustomerAuth();
  const initializedRef = useRef(false);
  const customerRef = useRef(customer);
  customerRef.current = customer;
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const [fgPush, setFgPush] = useState<ForegroundPushBanner | null>(null);
  const fgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // STRICT APP SEPARATION:
  // Only GIVORA-Admin.apk (GivoraAdminAndroidApp UA) is the Admin App.
  // GIVORA.apk (GivoraAndroidApp UA) is ALWAYS the Customer Store App — never registers as admin!
  const isAdminApp =
    typeof window !== 'undefined' &&
    /GivoraAdminAndroidApp/i.test(navigator.userAgent || '');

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

    // Sync status bar with active Light/Dark theme (default Light)
    try {
      const isDark = document.documentElement.classList.contains('dark');
      StatusBarPlugin?.setBackgroundColor?.({ color: isDark ? '#09090B' : '#FFFFFF' }).catch?.(() => {});
      StatusBarPlugin?.setStyle?.({ style: isDark ? 'DARK' : 'LIGHT' }).catch?.(() => {});
    } catch {}

    // Native Android hardware Back button + Deep Link OAuth callback + Resume sync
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
            const ga = parsed.searchParams.get('ga') || '';
            const gi = parsed.searchParams.get('gi') || '';
            if (code || ga || gi) {
              const payload = { code, ga, gi };
              (window as any).__givoraNativeAuthInProgress = true;
              (window as any).__givoraPendingAuthPayload = payload;
              window.dispatchEvent(new CustomEvent('givora:native-auth-callback', { detail: payload }));
            }
          }
        } catch {}
      });

      AppPlugin.addListener('appStateChange', ({ isActive }: { isActive?: boolean }) => {
        if (!isActive) return;
        try {
          const curPath = pathnameRef.current || window.location.pathname || '';
          if (isAdminApp && curPath.includes('/admin/login')) return;
          const cached = localStorage.getItem('givora_native_fcm_token') || '';
          const c = customerRef.current;
          if (cached) {
            registerNativeFcmToken(cached, {
              role: isAdminApp ? 'admin' : 'customer',
              customerId: isAdminApp ? '' : c?.uid || '',
              email: isAdminApp ? '' : c?.email || '',
              phone: isAdminApp ? '' : c?.phone || '',
            });
          } else {
            PushPlugin?.register?.().catch?.(() => {});
          }
        } catch {}
      });
    }

    // Native Android FCM Push Registration & Tap Deep-Link Handler
    if (PushPlugin) {
      PushPlugin.addListener('registration', (tokenObj: { value?: string }) => {
        const token = tokenObj?.value?.trim();
        if (!token) return;
        // Always persist token immediately so retries & post-login sync ALWAYS have it
        try {
          localStorage.setItem('givora_native_fcm_token', token);
          sessionStorage.removeItem('givora_native_fcm_error');
        } catch {}
        window.dispatchEvent(new CustomEvent('givora:fcm-error', { detail: { error: '' } }));
        window.dispatchEvent(new CustomEvent('givora:fcm-token', { detail: { token } }));

        // On Admin APK login screen, wait until admin signs in before saving to server (avoids registering as customer!)
        const curPath = pathnameRef.current || window.location.pathname || '';
        if (isAdminApp && curPath.includes('/admin/login')) return;

        const c = customerRef.current;
        registerNativeFcmToken(token, {
          role: isAdminApp ? 'admin' : 'customer',
          customerId: isAdminApp ? '' : c?.uid || '',
          email: isAdminApp ? '' : c?.email || '',
          phone: isAdminApp ? '' : c?.phone || '',
        });
      });

      let regRetryDone = false;
      PushPlugin.addListener('registrationError', (err: any) => {
        console.warn('[GIVORA Android FCM] registrationError:', err);
        const errText =
          typeof err === 'string'
            ? err
            : String(err?.error || err?.message || JSON.stringify(err || 'registration_error')).slice(0, 180);
        try {
          sessionStorage.setItem('givora_native_fcm_error', errText);
        } catch {}
        window.dispatchEvent(new CustomEvent('givora:fcm-error', { detail: { error: errText } }));

        // Automatic single retry after 3s (handles cold-start Google Play Services hiccups on MIUI/Android)
        if (!regRetryDone) {
          regRetryDone = true;
          setTimeout(() => {
            PushPlugin?.register?.().catch?.(() => {});
          }, 3000);
        }
      });

      // Show a sleek in-app top notification banner when a push arrives while the Android app is open in foreground
      PushPlugin.addListener('pushNotificationReceived', (notification: any) => {
        const data = notification?.data || {};
        const title = String(notification?.title || data?.title || 'GIVORA').trim();
        const body = String(notification?.body || data?.body || '').trim();
        if (!title && !body) return;
        const url = typeof data?.url === 'string' && data.url.startsWith('/') ? data.url : '';
        const image = typeof data?.image === 'string' ? data.image : '';
        const campaignId = typeof data?.campaignId === 'string' ? data.campaignId : '';

        setFgPush({ title, body, url, image, campaignId });
        if (fgTimerRef.current) clearTimeout(fgTimerRef.current);
        fgTimerRef.current = setTimeout(() => setFgPush(null), 6500);
      });

      PushPlugin.addListener('pushNotificationActionPerformed', (action: any) => {
        const data = action?.notification?.data || action?.notification?.extra || {};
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
          // Use full navigation for order deep-links so fresh orders load & open immediately even on cold start
          if (targetUrl.includes('order=')) {
            window.location.assign(targetUrl);
          } else {
            router.push(targetUrl);
          }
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
            markNativePushGranted();
            await PushPlugin.register();
          }
        } catch {}
      })();
    }
  }, [isAdminApp, router]);

  // 2. Re-sync cached FCM token whenever customer signs in OR admin enters dashboard after login
  useEffect(() => {
    if (!isNativeCapacitorApp()) return;
    if (isAdminApp && pathname.includes('/admin/login')) return;
    try {
      const token = localStorage.getItem('givora_native_fcm_token') || '';
      if (token) {
        registerNativeFcmToken(token, {
          role: isAdminApp ? 'admin' : 'customer',
          customerId: isAdminApp ? '' : customer?.uid || '',
          email: isAdminApp ? '' : customer?.email || '',
          phone: isAdminApp ? '' : customer?.phone || '',
        });
      } else {
        // Only trigger fresh registration if permission is already granted (avoid racing with startup prompt)
        const PushPlugin = (window as any).Capacitor?.Plugins?.PushNotifications;
        PushPlugin?.checkPermissions?.()
          .then((p: any) => {
            if (p?.receive === 'granted') {
              PushPlugin?.register?.().catch?.(() => {});
            }
          })
          .catch?.(() => {});
      }
    } catch {}
  }, [isAdminApp, pathname, customer?.uid, customer?.email, customer?.phone]);

  if (!fgPush) return null;

  const handleBannerTap = () => {
    const target = fgPush.url;
    const cid = fgPush.campaignId;
    setFgPush(null);
    if (cid) {
      fetch('/api/push/track-click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: cid }),
        keepalive: true,
      }).catch(() => {});
    }
    if (target) {
      if (target.includes('order=')) {
        window.location.assign(target);
      } else {
        router.push(target);
      }
    }
  };

  return (
    <div
      className="fixed inset-x-3 z-[120] print:hidden animate-in fade-in slide-in-from-top-3 duration-250"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}
    >
      <div
        onClick={handleBannerTap}
        role="button"
        tabIndex={0}
        className="max-w-md mx-auto rounded-2xl bg-[#09090B]/95 text-white border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl p-3.5 flex items-start gap-3 cursor-pointer"
      >
        <div className="relative w-10 h-10 rounded-xl overflow-hidden border border-white/15 shrink-0">
          <Image src={fgPush.image || '/icon-192.png'} alt="GIVORA" fill unoptimized className="object-cover" />
        </div>
        <div className="flex-1 min-w-0 text-start">
          <p className="text-xs font-extrabold text-white line-clamp-1">{fgPush.title}</p>
          {fgPush.body && (
            <p className="text-[11px] text-neutral-300 mt-0.5 line-clamp-2 leading-snug">{fgPush.body}</p>
          )}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setFgPush(null);
          }}
          className="p-1 rounded-full text-neutral-400 hover:text-white shrink-0"
          aria-label={isAr ? 'إغلاق' : 'Close'}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
