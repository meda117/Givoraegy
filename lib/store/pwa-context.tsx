'use client';
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { doc, getDoc, collection, getDocs, query, where, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { useCustomerAuth } from './customer-auth-context';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface EligibilityExtraSignals {
  phone?: string;
  whatsapp?: string;
  email?: string;
  governorateId?: string;
  cityId?: string;
  street?: string;
  buildingNumber?: string;
}

export const STORE_APK_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_STORE_APK_URL ||
  'https://github.com/meda117/Givoraegy/releases/latest/download/GIVORA.apk';

export const ADMIN_APK_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_ADMIN_APK_URL ||
  'https://github.com/meda117/Givoraegy/releases/latest/download/GIVORA-Admin.apk';

interface PwaContextValue {
  /** True when opened from the installed app (Native Android APK OR iOS Home Screen PWA) */
  isStandalone: boolean;
  /** True when running inside the real Native Android APK (Capacitor) */
  isNativeAndroidApp: boolean;
  /** True on Android mobile devices */
  isAndroid: boolean;
  /** True on iPhone / iPad Safari */
  isIOS: boolean;
  /** Direct download URLs for real native Android APKs */
  storeApkDownloadUrl: string;
  adminApkDownloadUrl: string;
  /** True when native 1-click browser install prompt is ready */
  canNativeInstall: boolean;
  /** True once the user accepted installation during this session or is already in standalone */
  isAppInstalled: boolean;
  /** Persistent device ID for anti-abuse 1st-order enforcement */
  deviceId: string;
  /** Human-readable Arabic explanation if 1st-order free shipping was already claimed */
  eligibilityDenialReason: string | null;
  /** Whether Admin enabled the App First-Order Free Shipping offer */
  appFirstOrderPromoEnabled: boolean;
  /** True when customer is in standalone app + signed in + has 0 prior orders + promo enabled */
  isEligibleForAppFreeShipping: boolean;
  /** True while checking customer's first-order eligibility */
  checkingEligibility: boolean;
  /** True if customer has 0 previous orders (even before checking standalone) */
  hasZeroPriorOrders: boolean;
  /** Re-check eligibility (e.g. when customer enters phone/WhatsApp/address in checkout) */
  recheckEligibility: (extra?: string | EligibilityExtraSignals) => Promise<void>;
  /** Synchronously mark 1st-order free shipping as consumed right after order placement */
  markAppFreeShippingUsed: () => void;
  /** Triggers native install prompt on Android/Desktop, or opens iOS/manual guide modal */
  triggerInstall: (mode?: 'store' | 'admin') => Promise<'accepted' | 'dismissed' | 'guide'>;
  /** Install Guide Modal state */
  installGuideMode: 'store' | 'admin' | null;
  openInstallGuide: (mode?: 'store' | 'admin') => void;
  closeInstallGuide: () => void;
}

const PwaContext = createContext<PwaContextValue>({
  isStandalone: false,
  isNativeAndroidApp: false,
  isAndroid: false,
  isIOS: false,
  storeApkDownloadUrl: STORE_APK_DOWNLOAD_URL,
  adminApkDownloadUrl: ADMIN_APK_DOWNLOAD_URL,
  canNativeInstall: false,
  isAppInstalled: false,
  deviceId: '',
  eligibilityDenialReason: null,
  appFirstOrderPromoEnabled: false,
  isEligibleForAppFreeShipping: false,
  checkingEligibility: false,
  hasZeroPriorOrders: false,
  recheckEligibility: async () => {},
  markAppFreeShippingUsed: () => {},
  triggerInstall: async () => 'guide',
  installGuideMode: null,
  openInstallGuide: () => {},
  closeInstallGuide: () => {},
});

function getOrCreatePersistentDeviceId(): string {
  if (typeof window === 'undefined') return '';
  const KEY = 'givora_device_fp_v1';
  try {
    let id = localStorage.getItem(KEY) || '';
    if (!id) {
      const cookieMatch = document.cookie.match(/(?:^|;\s*)givora_dev_id=([a-zA-Z0-9_-]{12,64})/);
      if (cookieMatch?.[1]) id = cookieMatch[1];
    }
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `dev_${crypto.randomUUID().replace(/-/g, '')}`
          : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    }
    localStorage.setItem(KEY, id);
    document.cookie = `givora_dev_id=${encodeURIComponent(id)}; path=/; max-age=63072000; SameSite=Lax`;
    return id;
  } catch {
    return '';
  }
}

export function PwaProvider({
  children,
  initialAppPromoEnabled,
}: {
  children: React.ReactNode;
  initialAppPromoEnabled?: boolean;
}) {
  const { customer, firebaseUser, updateProfile } = useCustomerAuth();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isNativeAndroidApp, setIsNativeAndroidApp] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAppInstalled, setIsAppInstalled] = useState(false);
  const [deviceId, setDeviceId] = useState('');
  const [eligibilityDenialReason, setEligibilityDenialReason] = useState<string | null>(null);
  const [globalAppPromoEnabled, setGlobalAppPromoEnabled] = useState(Boolean(initialAppPromoEnabled));
  const [shippingAppPromoDisabled, setShippingAppPromoDisabled] = useState(false);
  const appFirstOrderPromoEnabled = globalAppPromoEnabled && !shippingAppPromoDisabled;
  const [hasZeroPriorOrders, setHasZeroPriorOrders] = useState(false);
  const [checkingEligibility, setCheckingEligibility] = useState(false);
  const [installGuideMode, setInstallGuideMode] = useState<'store' | 'admin' | null>(null);

  // 1. Register Service Worker + detect standalone / iOS + capture beforeinstallprompt
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setDeviceId(getOrCreatePersistentDeviceId());

    // Detect Native Android APK + iOS/Android OS + standalone mode
    const ua = window.navigator.userAgent || '';
    const cap = (window as any).Capacitor;
    const isNativeApk = Boolean(
      cap?.isNativePlatform?.() || /GivoraAndroidApp|GivoraAdminAndroidApp/i.test(ua)
    );

    // Register lightweight pass-through SW ONLY in web browsers (not inside Native Android APK where SW adds navigation latency)
    if ('serviceWorker' in navigator) {
      if (isNativeApk) {
        // Unregister any stale SW inside the native Android WebView for maximum speed
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((r) => r.unregister().catch(() => {}));
        }).catch(() => {});
      } else {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/', updateViaCache: 'none' })
          .then((reg) => {
            reg.update().catch(() => {});
          })
          .catch((err) => {
            console.warn('SW registration skipped:', err);
          });
      }
    }

    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const androidDevice = /Android/i.test(ua);
    setIsIOS(iosDevice);
    setIsAndroid(androidDevice);

    const checkStandalone = () => {
      const capNow = (window as any).Capacitor;
      const nativeApk = Boolean(
        capNow?.isNativePlatform?.() || /GivoraAndroidApp|GivoraAdminAndroidApp/i.test(ua)
      );
      setIsNativeAndroidApp(nativeApk);

      const mql = window.matchMedia?.('(display-mode: standalone)');
      let fromAppQuery = false;
      try {
        const params = new URLSearchParams(window.location.search);
        const src = params.get('source');
        if (src === 'pwa' || src === 'android-apk' || src === 'admin-apk') {
          fromAppQuery = true;
          sessionStorage.setItem('givora_opened_as_pwa', '1');
        } else if (sessionStorage.getItem('givora_opened_as_pwa') === '1') {
          fromAppQuery = true;
        }
      } catch {}

      const standalone = Boolean(
        nativeApk || mql?.matches || (window.navigator as any).standalone === true || fromAppQuery
      );
      setIsStandalone(standalone);
      // Only mark installed when ACTUALLY running inside the installed app.
      // Never hide the APK download prompt in regular mobile browsers due to old cached PWA flags!
      setIsAppInstalled(standalone);
    };
    checkStandalone();

    const mql = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = () => checkStandalone();
    mql?.addEventListener?.('change', handleDisplayChange);

    // Capture native install prompt event
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsAppInstalled(true);
      try {
        localStorage.setItem('givora_has_installed_app', '1');
      } catch {}
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mql?.removeEventListener?.('change', handleDisplayChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // 2. Sync Admin promo flag from SSR (zero persistent Firestore Listen/channel streams on public storefront!)
  useEffect(() => {
    if (typeof initialAppPromoEnabled === 'boolean') {
      setGlobalAppPromoEnabled(initialAppPromoEnabled);
      setShippingAppPromoDisabled(false);
      return;
    }
    let cancelled = false;
    Promise.all([
      getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global')).catch(() => null),
      getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'shipping')).catch(() => null),
    ]).then(([gSnap, sSnap]) => {
      if (cancelled) return;
      const gData = gSnap?.exists() ? gSnap.data() : null;
      const sData = sSnap?.exists() ? sSnap.data() : null;
      setGlobalAppPromoEnabled(gData?.appFirstOrderFreeShippingEnabled === true);
      setShippingAppPromoDisabled(sData?.appFirstOrderFreeShippingEnabled === false);
    });
    return () => {
      cancelled = true;
    };
  }, [initialAppPromoEnabled]);

  // Immediately clear eligibility whenever Admin turns the promo OFF
  useEffect(() => {
    if (!appFirstOrderPromoEnabled) {
      setHasZeroPriorOrders(false);
      setEligibilityDenialReason(null);
    }
  }, [appFirstOrderPromoEnabled]);

  const markAppFreeShippingUsed = useCallback(() => {
    setHasZeroPriorOrders(false);
    setEligibilityDenialReason('تم استخدام عرض الشحن المجاني لأول طلب من التطبيق مسبقاً على هذا الحساب أو الجهاز.');
    try {
      if (customer?.uid) {
        localStorage.setItem(`givora_app_first_order_used_${customer.uid}`, '1');
        sessionStorage.removeItem(`givora_elig_cache_${customer.uid}`);
      }
      localStorage.setItem('givora_app_first_order_used_device', '1');
    } catch {}
  }, [customer?.uid]);

  // 3. Check signed-in customer's first-order eligibility strictly across ALL 6 anti-abuse signals
  const recheckEligibility = useCallback(
    async (extra?: string | EligibilityExtraSignals) => {
      if (!appFirstOrderPromoEnabled) {
        setHasZeroPriorOrders(false);
        setEligibilityDenialReason(null);
        return;
      }

      if (!customer?.uid) {
        setHasZeroPriorOrders(false);
        setEligibilityDenialReason(null);
        return;
      }

      const activeDeviceId = deviceId || getOrCreatePersistentDeviceId();

      // Fast local & profile checks first — if customer or this device already used 1st-order free shipping!
      try {
        if (
          localStorage.getItem(`givora_app_first_order_used_${customer.uid}`) === '1' ||
          localStorage.getItem('givora_app_first_order_used_device') === '1'
        ) {
          setHasZeroPriorOrders(false);
          setEligibilityDenialReason('تم استخدام عرض الشحن المجاني لأول طلب من التطبيق مسبقاً على هذا الحساب أو الجهاز.');
          return;
        }
      } catch {}

      if (
        customer.hasUsedAppFreeShipping === true ||
        (customer.ordersCount ?? 0) > 0 ||
        Boolean(customer.lastOrderDate)
      ) {
        setHasZeroPriorOrders(false);
        setEligibilityDenialReason('تم استخدام عرض الشحن المجاني لأول طلب من التطبيق مسبقاً لهذا الحساب.');
        return;
      }

      const extraObj: EligibilityExtraSignals =
        typeof extra === 'string' ? { phone: extra } : extra || {};

      // NEVER cache `eligible: true` across orders! Always verify live with the server.
      setCheckingEligibility(true);
      try {
        // A. Direct authenticated Firestore check on customer's own orders
        let clientOrderCount = 0;
        try {
          const ownOrdersSnap = await getDocs(
            query(
              collection(db, COLLECTIONS.ORDERS),
              where('customerId', '==', customer.uid),
              limit(5)
            )
          );
          ownOrdersSnap.forEach((d) => {
            if (d.data()?.status !== 'cancelled') clientOrderCount += 1;
          });
        } catch {}

        if (clientOrderCount > 0) {
          setHasZeroPriorOrders(false);
          setEligibilityDenialReason('لديك طلب سابق مسجل على هذا الحساب — عرض الشحن المجاني لأول طلب فقط.');
          try {
            localStorage.setItem(`givora_app_first_order_used_${customer.uid}`, '1');
            localStorage.setItem('givora_app_first_order_used_device', '1');
          } catch {}
          return;
        }

        // B. Server API authoritative check (Live Admin Promo Flag + 6-Signal Claims + Orders History)
        const params = new URLSearchParams();
        params.set('uid', customer.uid);
        const emailToCheck = extraObj.email || customer.email || '';
        if (emailToCheck) params.set('email', emailToCheck);
        const phoneToCheck = extraObj.phone || customer.phone || '';
        if (phoneToCheck) params.set('phone', phoneToCheck);
        const waToCheck = extraObj.whatsapp || customer.whatsappNumber || '';
        if (waToCheck) params.set('whatsapp', waToCheck);
        if (activeDeviceId) params.set('deviceId', activeDeviceId);
        if (extraObj.governorateId) params.set('governorateId', extraObj.governorateId);
        if (extraObj.cityId) params.set('cityId', extraObj.cityId);
        if (extraObj.street) params.set('street', extraObj.street);
        if (extraObj.buildingNumber) params.set('buildingNumber', extraObj.buildingNumber);

        const headers: Record<string, string> = {};
        if (firebaseUser) {
          const token = await firebaseUser.getIdToken().catch(() => '');
          if (token) headers.Authorization = `Bearer ${token}`;
        }

        const res = await fetch(`/api/orders/first-order-eligibility?${params.toString()}`, {
          cache: 'no-store',
          headers,
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.promoEnabled === false) {
            setGlobalAppPromoEnabled(false);
            setHasZeroPriorOrders(false);
            setEligibilityDenialReason(null);
            return;
          }
          const isEligible = Boolean(json?.eligible) && json?.promoEnabled === true;
          setHasZeroPriorOrders(isEligible);
          if (!isEligible) {
            const reason =
              json?.messageAr || 'تم استخدام عرض الشحن المجاني لأول طلب مسبقاً لهذه البيانات.';
            setEligibilityDenialReason(reason);
            if (json?.matchedBy === 'uid' || json?.matchedBy === 'device' || json?.reason === 'previous_orders') {
              try {
                if (customer?.uid) {
                  localStorage.setItem(`givora_app_first_order_used_${customer.uid}`, '1');
                }
                if (json?.matchedBy === 'device') {
                  localStorage.setItem('givora_app_first_order_used_device', '1');
                }
              } catch {}
            }
          } else {
            setEligibilityDenialReason(null);
          }
        } else {
          setHasZeroPriorOrders(false);
        }
      } catch {
        setHasZeroPriorOrders(false);
      } finally {
        setCheckingEligibility(false);
      }
    },
    [
      appFirstOrderPromoEnabled,
      customer?.uid,
      customer?.email,
      customer?.phone,
      customer?.whatsappNumber,
      customer?.ordersCount,
      customer?.hasUsedAppFreeShipping,
      customer?.lastOrderDate,
      deviceId,
      firebaseUser,
    ]
  );

  useEffect(() => {
    recheckEligibility();
  }, [recheckEligibility]);

  // 4. Automatically tag customer as an App Customer whenever signed in inside installed app or right after installing
  useEffect(() => {
    if ((!isStandalone && !isAppInstalled) || !firebaseUser || !customer?.uid) return;
    if (customer.registeredFromApp) return;
    const syncKey = `givora_app_tagged_${customer.uid}`;
    try {
      if (sessionStorage.getItem(syncKey) === '1') return;
      sessionStorage.setItem(syncKey, '1');
    } catch {}

    // Direct client Firestore write (works immediately with 0 server dependencies)
    updateProfile({ registeredFromApp: true, usedApp: true }).catch(() => {});

    // Also sync via server route for username/CRM consistency
    firebaseUser
      .getIdToken()
      .then((token) =>
        fetch('/api/customers/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            registeredFromApp: true,
          }),
        })
      )
      .catch(() => {});
  }, [isStandalone, isAppInstalled, firebaseUser, customer?.uid, customer?.registeredFromApp, updateProfile]);

  const triggerInstall = useCallback(
    async (mode: 'store' | 'admin' = 'store'): Promise<'accepted' | 'dismissed' | 'guide'> => {
      // Android devices -> download the REAL Native Android APK directly + show quick 2-step install guide!
      if (isAndroid || mode === 'admin') {
        if (!isIOS) {
          const apkUrl = mode === 'admin' ? ADMIN_APK_DOWNLOAD_URL : STORE_APK_DOWNLOAD_URL;
          try {
            const a = document.createElement('a');
            a.href = apkUrl;
            a.download = mode === 'admin' ? 'GIVORA-Admin.apk' : 'GIVORA.apk';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          } catch {
            window.location.href = apkUrl;
          }
          setInstallGuideMode(mode);
          return 'guide';
        }
      }

      // iPhone / iPad -> show sleek 2-step iOS PWA Add-to-Home-Screen guide!
      if (isIOS) {
        setInstallGuideMode(mode);
        return 'guide';
      }

      // Desktop Chrome/Edge fallback
      if (deferredPrompt) {
        try {
          await deferredPrompt.prompt();
          const choice = await deferredPrompt.userChoice;
          if (choice.outcome === 'accepted') {
            setDeferredPrompt(null);
            setIsAppInstalled(true);
            return 'accepted';
          }
          return 'dismissed';
        } catch {
          setInstallGuideMode(mode);
          return 'guide';
        }
      }
      setInstallGuideMode(mode);
      return 'guide';
    },
    [deferredPrompt, isAndroid, isIOS]
  );

  // Strict reward condition: Promo enabled + Installed App (standalone) + Signed-In Customer + 0 prior orders
  const isEligibleForAppFreeShipping =
    appFirstOrderPromoEnabled && isStandalone && Boolean(customer?.uid) && hasZeroPriorOrders;

  return (
    <PwaContext.Provider
      value={{
        isStandalone,
        isNativeAndroidApp,
        isAndroid,
        isIOS,
        storeApkDownloadUrl: STORE_APK_DOWNLOAD_URL,
        adminApkDownloadUrl: ADMIN_APK_DOWNLOAD_URL,
        canNativeInstall: Boolean(deferredPrompt),
        isAppInstalled,
        deviceId,
        eligibilityDenialReason,
        appFirstOrderPromoEnabled,
        isEligibleForAppFreeShipping,
        checkingEligibility,
        hasZeroPriorOrders,
        recheckEligibility,
        markAppFreeShippingUsed,
        triggerInstall,
        installGuideMode,
        openInstallGuide: (mode = 'store') => setInstallGuideMode(mode),
        closeInstallGuide: () => setInstallGuideMode(null),
      }}
    >
      {children}
    </PwaContext.Provider>
  );
}

export function usePwa() {
  return useContext(PwaContext);
}
