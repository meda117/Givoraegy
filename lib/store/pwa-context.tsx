'use client';
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { doc, onSnapshot, collection, getDocs, query, where, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { useCustomerAuth } from './customer-auth-context';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaContextValue {
  /** True when opened from the installed Home Screen app (standalone mode) */
  isStandalone: boolean;
  /** True on iPhone / iPad Safari */
  isIOS: boolean;
  /** True when native 1-click browser install prompt is ready */
  canNativeInstall: boolean;
  /** True once the user accepted installation during this session or is already in standalone */
  isAppInstalled: boolean;
  /** Whether Admin enabled the App First-Order Free Shipping offer */
  appFirstOrderPromoEnabled: boolean;
  /** True when customer is in standalone app + signed in + has 0 prior orders + promo enabled */
  isEligibleForAppFreeShipping: boolean;
  /** True while checking customer's first-order eligibility */
  checkingEligibility: boolean;
  /** True if customer has 0 previous orders (even before checking standalone) */
  hasZeroPriorOrders: boolean;
  /** Re-check eligibility (e.g. when customer enters phone in checkout) */
  recheckEligibility: (extraPhone?: string) => Promise<void>;
  /** Triggers native install prompt on Android/Desktop, or opens iOS/manual guide modal */
  triggerInstall: (mode?: 'store' | 'admin') => Promise<'accepted' | 'dismissed' | 'guide'>;
  /** Install Guide Modal state */
  installGuideMode: 'store' | 'admin' | null;
  openInstallGuide: (mode?: 'store' | 'admin') => void;
  closeInstallGuide: () => void;
}

const PwaContext = createContext<PwaContextValue>({
  isStandalone: false,
  isIOS: false,
  canNativeInstall: false,
  isAppInstalled: false,
  appFirstOrderPromoEnabled: true,
  isEligibleForAppFreeShipping: false,
  checkingEligibility: false,
  hasZeroPriorOrders: false,
  recheckEligibility: async () => {},
  triggerInstall: async () => 'guide',
  installGuideMode: null,
  openInstallGuide: () => {},
  closeInstallGuide: () => {},
});

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const { customer, firebaseUser, updateProfile } = useCustomerAuth();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAppInstalled, setIsAppInstalled] = useState(false);
  const [appFirstOrderPromoEnabled, setAppFirstOrderPromoEnabled] = useState(true);
  const [hasZeroPriorOrders, setHasZeroPriorOrders] = useState(false);
  const [checkingEligibility, setCheckingEligibility] = useState(false);
  const [installGuideMode, setInstallGuideMode] = useState<'store' | 'admin' | null>(null);

  // 1. Register Service Worker + detect standalone / iOS + capture beforeinstallprompt
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Register lightweight pass-through SW for PWA installability
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
        console.warn('SW registration skipped:', err);
      });
    }

    // Detect standalone app mode (Android, iOS, Desktop installed PWA + ?source=pwa start_url)
    const checkStandalone = () => {
      const mql = window.matchMedia?.('(display-mode: standalone)');
      let fromPwaQuery = false;
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('source') === 'pwa') {
          fromPwaQuery = true;
          sessionStorage.setItem('givora_opened_as_pwa', '1');
          localStorage.setItem('givora_has_installed_app', '1');
        } else if (sessionStorage.getItem('givora_opened_as_pwa') === '1') {
          fromPwaQuery = true;
        }
      } catch {}

      const standalone = Boolean(
        mql?.matches || (window.navigator as any).standalone === true || fromPwaQuery
      );
      setIsStandalone(standalone);
      if (standalone) {
        setIsAppInstalled(true);
        try {
          localStorage.setItem('givora_has_installed_app', '1');
        } catch {}
      } else {
        try {
          if (localStorage.getItem('givora_has_installed_app') === '1') {
            setIsAppInstalled(true);
          }
        } catch {}
      }
    };
    checkStandalone();

    const mql = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = () => checkStandalone();
    mql?.addEventListener?.('change', handleDisplayChange);

    // Detect iOS / iPadOS
    const ua = window.navigator.userAgent || '';
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);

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

  // 2. Listen to Admin setting: appFirstOrderFreeShippingEnabled
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.appFirstOrderFreeShippingEnabled === 'boolean') {
            setAppFirstOrderPromoEnabled(data.appFirstOrderFreeShippingEnabled);
          } else {
            setAppFirstOrderPromoEnabled(true);
          }
        }
      },
      () => {}
    );
    return () => unsub();
  }, []);

  // 3. Check signed-in customer's first-order eligibility strictly (1st order ONLY!)
  const recheckEligibility = useCallback(
    async (extraPhone?: string) => {
      if (!customer?.uid) {
        setHasZeroPriorOrders(false);
        return;
      }

      // Fast local & profile checks first — if customer already placed ANY order, immediately revoke free shipping!
      try {
        if (localStorage.getItem(`givora_app_first_order_used_${customer.uid}`) === '1') {
          setHasZeroPriorOrders(false);
          return;
        }
      } catch {}

      if (
        customer.hasUsedAppFreeShipping === true ||
        (customer.ordersCount ?? 0) > 0 ||
        Boolean(customer.lastOrderDate)
      ) {
        setHasZeroPriorOrders(false);
        return;
      }

      setCheckingEligibility(true);
      try {
        // A. Direct authenticated Firestore check on customer's own orders (always works without Admin SDK!)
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
          try {
            localStorage.setItem(`givora_app_first_order_used_${customer.uid}`, '1');
          } catch {}
          return;
        }

        // B. Server API verification (with customer's Firebase ID token) for email/phone/UID cross-check
        const params = new URLSearchParams();
        params.set('uid', customer.uid);
        if (customer.email) params.set('email', customer.email);
        const phoneToCheck = extraPhone || customer.phone || '';
        if (phoneToCheck) params.set('phone', phoneToCheck);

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
          if (json?.fallbackToClient) {
            setHasZeroPriorOrders(clientOrderCount === 0);
          } else {
            const isEligible = Boolean(json?.eligible);
            setHasZeroPriorOrders(isEligible);
            if (!isEligible) {
              try {
                localStorage.setItem(`givora_app_first_order_used_${customer.uid}`, '1');
              } catch {}
            }
          }
        } else {
          setHasZeroPriorOrders(clientOrderCount === 0);
        }
      } catch {
        setHasZeroPriorOrders(false);
      } finally {
        setCheckingEligibility(false);
      }
    },
    [
      customer?.uid,
      customer?.email,
      customer?.phone,
      customer?.ordersCount,
      customer?.hasUsedAppFreeShipping,
      customer?.lastOrderDate,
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
      // iOS Safari or browser without beforeinstallprompt: show sleek visual 2-step guide
      setInstallGuideMode(mode);
      return 'guide';
    },
    [deferredPrompt]
  );

  // Strict reward condition: Promo enabled + Installed App (standalone) + Signed-In Customer + 0 prior orders
  const isEligibleForAppFreeShipping =
    appFirstOrderPromoEnabled && isStandalone && Boolean(customer?.uid) && hasZeroPriorOrders;

  return (
    <PwaContext.Provider
      value={{
        isStandalone,
        isIOS,
        canNativeInstall: Boolean(deferredPrompt),
        isAppInstalled,
        appFirstOrderPromoEnabled,
        isEligibleForAppFreeShipping,
        checkingEligibility,
        hasZeroPriorOrders,
        recheckEligibility,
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
