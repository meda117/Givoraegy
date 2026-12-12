'use client';
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile as firebaseUpdateProfile,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { trackPixelCompleteRegistration } from '@/lib/marketing/pixels';

export interface CustomerAddress {
  id: string;
  title: string;
  fullName: string;
  phone: string;
  governorate: string;
  city: string;
  streetAddress: string;
  isDefault?: boolean;
}

export interface CustomerProfile {
  uid: string;
  email: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  photoURL?: string;
  phone?: string;
  whatsappNumber?: string;
  governorate?: string;
  city?: string;
  authProvider?: 'google' | 'password';
  registeredFromApp?: boolean;
  usedApp?: boolean;
  hasUsedAppFreeShipping?: boolean;
  lastOrderDate?: string;
  savedAddresses?: CustomerAddress[];
  createdAt?: string;
  lastLoginAt?: string;
  ordersCount?: number;
  totalSpent?: number;
}

export interface RegisterCustomerInput {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  phone: string;
  whatsappNumber: string;
  password: string;
  registeredFromApp?: boolean;
}

interface CustomerAuthContextType {
  customer: CustomerProfile | null;
  firebaseUser: User | null;
  isLoading: boolean;
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  loginWithGoogle: (fromApp?: boolean) => Promise<{ success: boolean; error?: string }>;
  loginWithCredentials: (identifier: string, password: string) => Promise<{ success: boolean; error?: string }>;
  registerWithEmail: (input: RegisterCustomerInput) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateProfile: (updates: Partial<CustomerProfile>) => Promise<boolean>;
  saveAddress: (address: Omit<CustomerAddress, 'id'>, editId?: string) => Promise<boolean>;
  deleteAddress: (id: string) => Promise<boolean>;
  setDefaultAddress: (id: string) => Promise<boolean>;
}

const CustomerAuthContext = createContext<CustomerAuthContextType | undefined>(undefined);

function detectIsAppContext(explicitFromApp = false): boolean {
  if (explicitFromApp) return true;
  if (typeof window === 'undefined') return false;
  try {
    const cap = (window as any).Capacitor;
    if (cap?.isNativePlatform?.()) return true;
    if (/GivoraAndroidApp|GivoraAdminAndroidApp/i.test(navigator.userAgent || '')) return true;
    if (window.matchMedia?.('(display-mode: standalone)')?.matches) return true;
    if ((window.navigator as any).standalone === true) return true;
    if (sessionStorage.getItem('givora_opened_as_pwa') === '1') return true;
    if (localStorage.getItem('givora_has_installed_app') === '1') return true;
    const params = new URLSearchParams(window.location.search);
    const src = params.get('source');
    if (src === 'pwa' || src === 'android-apk' || src === 'admin-apk') {
      sessionStorage.setItem('givora_opened_as_pwa', '1');
      localStorage.setItem('givora_has_installed_app', '1');
      return true;
    }
  } catch {}
  return false;
}

async function syncCustomerProfileServer(
  user: User,
  extra: Partial<CustomerProfile>
): Promise<CustomerProfile | null> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/customers/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        firstName: extra.firstName || '',
        lastName: extra.lastName || '',
        displayName: extra.displayName || user.displayName || '',
        username: extra.username || '',
        email: extra.email || user.email || '',
        phone: extra.phone || user.phoneNumber || '',
        whatsappNumber: extra.whatsappNumber || extra.phone || user.phoneNumber || '',
        photoURL: extra.photoURL || user.photoURL || '',
        authProvider: extra.authProvider || 'google',
        registeredFromApp: Boolean(extra.registeredFromApp),
      }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json?.profile) {
        return json.profile as CustomerProfile;
      }
    }
  } catch (err) {
    console.warn('Customer server sync skipped, using client Firestore:', err);
  }
  return null;
}

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // 1. Instant local storage hydration for 0ms initial render
  useEffect(() => {
    try {
      const cached = localStorage.getItem('givora_customer_session');
      if (cached) {
        setCustomer(JSON.parse(cached));
      }
    } catch (_) {}
  }, []);

  // 2. Handle redirect login results ONLY when returning from an actual Google redirect flow
  // (Prevents Firebase from loading the 93 KiB __/auth/iframe.js on every normal page visit!)
  useEffect(() => {
    let isPendingRedirect = false;
    try {
      isPendingRedirect = sessionStorage.getItem('givora_google_redirect_pending') === '1';
      if (isPendingRedirect) {
        sessionStorage.removeItem('givora_google_redirect_pending');
      }
    } catch {}
    if (!isPendingRedirect) return;

    import('firebase/auth').then(({ getRedirectResult, browserPopupRedirectResolver }) => {
      getRedirectResult(auth, browserPopupRedirectResolver)
        .then(async (result) => {
          if (result?.user) {
            const user = result.user;
            const isStandalone = detectIsAppContext();
            const synced = await syncCustomerProfileServer(user, {
              authProvider: 'google',
              registeredFromApp: isStandalone,
            });
            if (synced) {
              setCustomer(synced);
              localStorage.setItem('givora_customer_session', JSON.stringify(synced));
              return;
            }

            const docRef = doc(db, COLLECTIONS.CUSTOMERS, user.uid);
            const snap = await getDoc(docRef);
            let profileData: CustomerProfile;
            if (snap.exists()) {
              profileData = snap.data() as CustomerProfile;
              profileData.lastLoginAt = new Date().toISOString();
              if (user.photoURL) profileData.photoURL = user.photoURL;
              if (isStandalone) {
                profileData.registeredFromApp = true;
                profileData.usedApp = true;
              }
              await setDoc(
                docRef,
                {
                  lastLoginAt: profileData.lastLoginAt,
                  photoURL: profileData.photoURL || '',
                  ...(isStandalone ? { registeredFromApp: true, usedApp: true } : {}),
                },
                { merge: true }
              );
            } else {
              profileData = {
                uid: user.uid,
                email: user.email || '',
                displayName: user.displayName || 'عميل جيفورا',
                photoURL: user.photoURL || '',
                phone: user.phoneNumber || '',
                whatsappNumber: user.phoneNumber || '',
                authProvider: 'google',
                registeredFromApp: isStandalone,
                usedApp: isStandalone,
                savedAddresses: [],
                createdAt: new Date().toISOString(),
                lastLoginAt: new Date().toISOString(),
                ordersCount: 0,
                totalSpent: 0,
              };
              await setDoc(docRef, profileData, { merge: true });
            }

            setCustomer(profileData);
            localStorage.setItem('givora_customer_session', JSON.stringify(profileData));
          }
        })
        .catch(() => {});
    });
  }, []);

  // 2b. Handle Native Android Chrome Custom Tab Google Auth deep-link handoff (givora://auth-callback)
  useEffect(() => {
    const consumeNativeAuthPayload = async (payload: { code?: string; ga?: string; gi?: string }) => {
      const { code, ga, gi } = payload || {};
      if (!code && !ga && !gi) return;
      (window as any).__givoraNativeAuthInProgress = true;
      try {
        delete (window as any).__givoraPendingAuthPayload;
        let user: User | null = null;

        if (ga || gi) {
          const oauthCred = GoogleAuthProvider.credential(gi || null, ga || null);
          const cred = await signInWithCredential(auth, oauthCred);
          user = cred.user;
        } else if (code) {
          const res = await fetch('/api/auth/native-handoff', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'exchange', code }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.ok || !data?.customToken) {
            throw new Error(data?.error || 'Exchange failed');
          }
          const cred = await signInWithCustomToken(auth, data.customToken);
          user = cred.user;
        }

        if (!user) return;
        const nameParts = (user.displayName || '').trim().split(/\s+/);
        const nowIso = new Date().toISOString();
        const instantProfile: CustomerProfile = {
          uid: user.uid,
          email: user.email || '',
          firstName: nameParts[0] || '',
          lastName: nameParts.slice(1).join(' ') || '',
          displayName: user.displayName || 'عميل جيفورا',
          photoURL: user.photoURL || '',
          phone: user.phoneNumber || '',
          whatsappNumber: user.phoneNumber || '',
          authProvider: 'google',
          registeredFromApp: true,
          usedApp: true,
          savedAddresses: [],
          createdAt: nowIso,
          lastLoginAt: nowIso,
          ordersCount: 0,
          totalSpent: 0,
        };
        // Complete UI & dismiss modal immediately without blocking on Vercel CRM sync!
        setCustomer((prev) => (prev?.uid === user!.uid ? { ...prev, ...instantProfile, savedAddresses: prev.savedAddresses || [] } : instantProfile));
        try {
          localStorage.setItem('givora_customer_session', JSON.stringify(instantProfile));
        } catch {}
        setIsAuthModalOpen(false);
        window.dispatchEvent(new CustomEvent('givora:native-auth-complete', { detail: { ok: true } }));

        // Background CRM sync & full profile hydration
        syncCustomerProfileServer(user, {
          firstName: nameParts[0] || '',
          lastName: nameParts.slice(1).join(' ') || '',
          displayName: user.displayName || 'عميل جيفورا',
          email: user.email || '',
          photoURL: user.photoURL || '',
          phone: user.phoneNumber || '',
          whatsappNumber: user.phoneNumber || '',
          authProvider: 'google',
          registeredFromApp: true,
        })
          .then((synced) => {
            if (synced) {
              setCustomer(synced);
              try {
                localStorage.setItem('givora_customer_session', JSON.stringify(synced));
              } catch {}
            }
          })
          .catch(() => {});
      } catch (err) {
        console.error('Native Google handoff error:', err);
        window.dispatchEvent(new CustomEvent('givora:native-auth-complete', { detail: { ok: false } }));
      } finally {
        (window as any).__givoraNativeAuthInProgress = false;
      }
    };

    const onCallback = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail && (detail.code || detail.ga || detail.gi)) {
        consumeNativeAuthPayload(detail);
      }
    };
    window.addEventListener('givora:native-auth-callback', onCallback);

    const pending = (window as any).__givoraPendingAuthPayload;
    if (pending) {
      consumeNativeAuthPayload(pending);
    }

    return () => {
      window.removeEventListener('givora:native-auth-callback', onCallback);
    };
  }, []);

  // 3. Sync with Firebase Auth state listener (both Google & Email/Password storefront customers)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const docRef = doc(db, COLLECTIONS.CUSTOMERS, user.uid);
          const snap = await getDoc(docRef);

          if (snap.exists()) {
            const data = snap.data() as CustomerProfile;
            const isApp = detectIsAppContext();
            const updated: CustomerProfile = {
              ...data,
              uid: user.uid,
              email: user.email || data.email,
              displayName: data.displayName || user.displayName || 'عميل جيفورا',
              photoURL: user.photoURL || data.photoURL,
              registeredFromApp: Boolean(data.registeredFromApp || data.usedApp || isApp),
              usedApp: Boolean(data.usedApp || data.registeredFromApp || isApp),
            };
            setCustomer(updated);
            localStorage.setItem('givora_customer_session', JSON.stringify(updated));

            setDoc(
              docRef,
              {
                lastLoginAt: new Date().toISOString(),
                photoURL: user.photoURL || data.photoURL || '',
                ...(isApp ? { registeredFromApp: true, usedApp: true } : {}),
              },
              { merge: true }
            ).catch(() => {});
          } else {
            const isGoogle = user.providerData?.some((p) => p.providerId === 'google.com');
            const isApp = detectIsAppContext();
            const newCust: CustomerProfile = {
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || 'عميل جيفورا',
              photoURL: user.photoURL || '',
              phone: user.phoneNumber || '',
              whatsappNumber: user.phoneNumber || '',
              authProvider: isGoogle ? 'google' : 'password',
              registeredFromApp: isApp,
              usedApp: isApp,
              savedAddresses: [],
              createdAt: new Date().toISOString(),
              lastLoginAt: new Date().toISOString(),
              ordersCount: 0,
              totalSpent: 0,
            };
            await setDoc(docRef, newCust, { merge: true }).catch(() => {});
            syncCustomerProfileServer(user, newCust).catch(() => {});
            setCustomer(newCust);
            localStorage.setItem('givora_customer_session', JSON.stringify(newCust));
          }
        } catch (err) {
          console.warn('Failed to load customer profile from Firestore:', err);
        }
      } else {
        setCustomer(null);
        localStorage.removeItem('givora_customer_session');
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const openAuthModal = () => setIsAuthModalOpen(true);
  const closeAuthModal = () => setIsAuthModalOpen(false);

  const loginWithGoogle = async (fromApp = false): Promise<{ success: boolean; error?: string }> => {
    try {
      // Native Android Capacitor APK: Google strictly blocks embedded WebView OAuth (403 disallowed_useragent).
      // Use official Chrome Custom Tabs (@capacitor/browser) + deep-link handoff (givora://auth-callback) instead!
      const cap = typeof window !== 'undefined' ? (window as any).Capacitor : null;
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const isNativeAndroid = Boolean(
        cap?.isNativePlatform?.() || /GivoraAndroidApp|GivoraAdminAndroidApp/i.test(ua)
      );

      if (isNativeAndroid) {
        const BrowserPlugin = cap?.Plugins?.Browser;
        if (!BrowserPlugin?.open) {
          return {
            success: false,
            error:
              'يرجى تحديث تطبيق جيفورا لأحدث إصدار لتفعيل الدخول السريع بـ Google، أو سجّل الدخول بالبريد وكلمة المرور الآن.',
          };
        }

        const locale = window.location.pathname.startsWith('/en') ? 'en' : 'ar';
        const isAdminApp = /GivoraAdminAndroidApp/i.test(ua) || window.location.pathname.includes('/admin');
        const scheme = isAdminApp ? 'givora-admin' : 'givora';
        const handoffUrl = `${window.location.origin}/${locale}/auth/native-google?scheme=${scheme}`;

        return await new Promise<{ success: boolean; error?: string }>((resolve) => {
          let settled = false;
          let browserHandle: any = null;

          const finish = (result: { success: boolean; error?: string }) => {
            if (settled) return;
            settled = true;
            window.removeEventListener('givora:native-auth-complete', onComplete);
            try {
              browserHandle?.remove?.();
            } catch {}
            clearTimeout(timeoutId);
            resolve(result);
          };

          const onComplete = (e: Event) => {
            const ok = Boolean((e as CustomEvent)?.detail?.ok);
            if (ok) {
              closeAuthModal();
              finish({ success: true });
            } else {
              finish({
                success: false,
                error: 'تعذر إكمال تسجيل الدخول عبر Google. حاول مرة أخرى.',
              });
            }
          };

          const timeoutId = setTimeout(() => {
            finish({
              success: false,
              error: 'انتهى وقت انتظار تسجيل الدخول بحساب Google. حاول مرة أخرى.',
            });
          }, 120_000);

          window.addEventListener('givora:native-auth-complete', onComplete);

          if (BrowserPlugin.addListener) {
            Promise.resolve(
              BrowserPlugin.addListener('browserFinished', () => {
                // Wait cleanly for deep-link handoff & signInWithCredential to complete; never flash a false error!
                setTimeout(() => {
                  const inProgress = Boolean(
                    (window as any).__givoraNativeAuthInProgress ||
                      (window as any).__givoraPendingAuthPayload
                  );
                  if (settled || inProgress) return;
                  if (auth.currentUser) {
                    closeAuthModal();
                    finish({ success: true });
                    return;
                  }
                  // User dismissed Chrome without signing in — reset button quietly without flashing red error
                  finish({ success: false });
                }, 3000);
              })
            )
              .then((h) => {
                browserHandle = h;
              })
              .catch(() => {});
          }

          BrowserPlugin.open({
            url: handoffUrl,
            toolbarColor: '#09090B',
            presentationStyle: 'popover',
          }).catch(() => {
            finish({
              success: false,
              error: 'تعذر فتح متصفح Google لتسجيل الدخول. حاول مرة أخرى.',
            });
          });
        });
      }

      const provider = new GoogleAuthProvider();
      provider.addScope('email');
      provider.addScope('profile');
      provider.setCustomParameters({ prompt: 'select_account' });

      let user: User;
      try {
        const { browserPopupRedirectResolver } = await import('firebase/auth');
        const res = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
        user = res.user;
      } catch (popupErr: any) {
        if (popupErr.code === 'auth/popup-blocked') {
          try {
            sessionStorage.setItem('givora_google_redirect_pending', '1');
          } catch {}
          const { signInWithRedirect, browserPopupRedirectResolver } = await import('firebase/auth');
          await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
          return { success: true };
        }
        throw popupErr;
      }

      const isApp = detectIsAppContext(fromApp);
      const nameParts = (user.displayName || '').trim().split(/\s+/);
      const nowIso = new Date().toISOString();
      const instantProfile: CustomerProfile = {
        uid: user.uid,
        email: user.email || '',
        firstName: nameParts[0] || '',
        lastName: nameParts.slice(1).join(' ') || '',
        displayName: user.displayName || 'عميل جيفورا',
        photoURL: user.photoURL || '',
        phone: user.phoneNumber || '',
        whatsappNumber: user.phoneNumber || '',
        authProvider: 'google',
        registeredFromApp: isApp,
        usedApp: isApp,
        savedAddresses: [],
        createdAt: nowIso,
        lastLoginAt: nowIso,
        ordersCount: 0,
        totalSpent: 0,
      };

      // Instant optimistic sign-in: close modal immediately while full profile syncs in background!
      setCustomer((prev) => (prev?.uid === user.uid ? { ...prev, lastLoginAt: nowIso } : instantProfile));
      try {
        localStorage.setItem('givora_customer_session', JSON.stringify(instantProfile));
      } catch {}
      closeAuthModal();

      // Background CRM sync & Firestore hydration (non-blocking)
      syncCustomerProfileServer(user, {
        firstName: nameParts[0] || '',
        lastName: nameParts.slice(1).join(' ') || '',
        displayName: user.displayName || 'عميل جيفورا',
        email: user.email || '',
        photoURL: user.photoURL || '',
        phone: user.phoneNumber || '',
        whatsappNumber: user.phoneNumber || '',
        authProvider: 'google',
        registeredFromApp: isApp,
      })
        .then(async (synced) => {
          if (synced) {
            setCustomer(synced);
            try {
              localStorage.setItem('givora_customer_session', JSON.stringify(synced));
            } catch {}
            return;
          }
          const docRef = doc(db, COLLECTIONS.CUSTOMERS, user.uid);
          const snap = await getDoc(docRef).catch(() => null);
          if (snap?.exists()) {
            const loaded = {
              ...(snap.data() as CustomerProfile),
              lastLoginAt: nowIso,
              ...(user.photoURL ? { photoURL: user.photoURL } : {}),
              ...(isApp ? { registeredFromApp: true, usedApp: true } : {}),
            };
            setCustomer(loaded);
            try {
              localStorage.setItem('givora_customer_session', JSON.stringify(loaded));
            } catch {}
            setDoc(
              docRef,
              {
                lastLoginAt: nowIso,
                photoURL: loaded.photoURL || '',
                ...(isApp ? { registeredFromApp: true, usedApp: true } : {}),
              },
              { merge: true }
            ).catch(() => {});
          } else {
            setDoc(docRef, instantProfile, { merge: true }).catch(() => {});
          }
        })
        .catch(() => {});

      return { success: true };
    } catch (err: any) {
      console.error('Google Sign-In Error:', err);
      let errorMsg = 'تعذر تسجيل الدخول عبر Google. يرجى إعادة المحاولة.';
      if (err.code === 'auth/popup-closed-by-user') {
        errorMsg = 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
      } else if (err.code === 'auth/network-request-failed') {
        errorMsg = 'تعذر الاتصال بالشبكة. تحقق من اتصالك بالإنترنت.';
      } else if (err.code === 'auth/operation-not-allowed') {
        errorMsg = 'تعذر تسجيل الدخول عبر Google حالياً، يمكنك الدخول بالبريد الإلكتروني.';
      }
      return { success: false, error: errorMsg };
    }
  };

  const loginWithCredentials = async (
    identifier: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const cleanId = identifier.trim();
      if (!cleanId || !password) {
        return { success: false, error: 'يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور.' };
      }

      let resolvedEmail = cleanId.toLowerCase();
      if (!cleanId.includes('@')) {
        const normalizedUname = cleanId.toLowerCase().replace(/^@+/, '');
        // 1. Direct single-hop Firestore lookup (100-150ms vs slow serverless cold-start!)
        let directEmail = '';
        if (/^[a-z0-9._-]{3,40}$/.test(normalizedUname)) {
          try {
            const uSnap = await getDoc(doc(db, COLLECTIONS.USERNAMES, normalizedUname));
            if (uSnap.exists() && uSnap.data()?.email) {
              directEmail = String(uSnap.data().email).trim().toLowerCase();
            }
          } catch {}
        }

        if (directEmail) {
          resolvedEmail = directEmail;
        } else {
          const lookupRes = await fetch('/api/auth/resolve-username', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: cleanId }),
          });
          const lookupData = await lookupRes.json().catch(() => ({}));
          if (!lookupRes.ok || !lookupData?.found || !lookupData?.email) {
            return {
              success: false,
              error: 'اسم المستخدم غير مسجل. تأكد من كتابته بشكل صحيح أو أنشئ حساباً جديداً.',
            };
          }
          resolvedEmail = lookupData.email;
        }
      }

      const cred = await signInWithEmailAndPassword(auth, resolvedEmail, password);
      const user = cred.user;
      const isApp = detectIsAppContext();
      const nowIso = new Date().toISOString();

      // Instant optimistic profile so login completes in < 0.5s with ZERO server waterfall wait!
      const instantProfile: CustomerProfile = {
        uid: user.uid,
        email: resolvedEmail,
        displayName: user.displayName || 'عميل جيفورا',
        photoURL: user.photoURL || '',
        authProvider: 'password',
        registeredFromApp: isApp,
        usedApp: isApp,
        savedAddresses: [],
        createdAt: nowIso,
        lastLoginAt: nowIso,
        ordersCount: 0,
        totalSpent: 0,
      };
      setCustomer((prev) => (prev?.uid === user.uid ? { ...prev, lastLoginAt: nowIso } : instantProfile));
      try {
        localStorage.setItem('givora_customer_session', JSON.stringify(instantProfile));
      } catch {}
      closeAuthModal();

      // Hydrate full profile & sync CRM in background (non-blocking)
      syncCustomerProfileServer(user, {
        email: resolvedEmail,
        authProvider: 'password',
        registeredFromApp: isApp,
      })
        .then(async (synced) => {
          if (synced) {
            setCustomer(synced);
            try {
              localStorage.setItem('givora_customer_session', JSON.stringify(synced));
            } catch {}
            return;
          }
          const docRef = doc(db, COLLECTIONS.CUSTOMERS, user.uid);
          const snap = await getDoc(docRef).catch(() => null);
          if (snap?.exists()) {
            const loaded = {
              ...(snap.data() as CustomerProfile),
              ...(isApp ? { registeredFromApp: true, usedApp: true } : {}),
            };
            setCustomer(loaded);
            try {
              localStorage.setItem('givora_customer_session', JSON.stringify(loaded));
            } catch {}
            if (isApp) {
              setDoc(
                docRef,
                { registeredFromApp: true, usedApp: true, lastLoginAt: nowIso },
                { merge: true }
              ).catch(() => {});
            }
          } else {
            setDoc(docRef, instantProfile, { merge: true }).catch(() => {});
          }
        })
        .catch(() => {});

      return { success: true };
    } catch (err: any) {
      console.error('Credential Sign-In Error:', err);
      let errorMsg = 'بيانات الدخول غير صحيحة. تأكد من اسم المستخدم وكلمة المرور.';
      if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password') {
        errorMsg = 'اسم المستخدم أو كلمة المرور غير صحيحة.';
      } else if (err.code === 'auth/too-many-requests') {
        errorMsg = 'محاولات دخول كثيرة متتالية. انتظر دقيقة وحاول مرة أخرى.';
      } else if (err.code === 'auth/network-request-failed') {
        errorMsg = 'تعذر الاتصال بالإنترنت. تحقق من الشبكة وحاول مرة أخرى.';
      }
      return { success: false, error: errorMsg };
    }
  };

  const registerWithEmail = async (
    input: RegisterCustomerInput
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const firstName = input.firstName.trim();
      const lastName = input.lastName.trim();
      const username = input.username.trim().toLowerCase().replace(/^@+/, '');
      const email = input.email.trim().toLowerCase();
      const phone = input.phone.trim();
      const whatsappNumber = (input.whatsappNumber || phone).trim();
      const fullName = `${firstName} ${lastName}`.trim();

      if (!firstName || !lastName) {
        return { success: false, error: 'يرجى كتابة الاسم الأول واسم العائلة.' };
      }
      if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
        return {
          success: false,
          error: 'اسم المستخدم يجب أن يكون 3 أحرف إنجليزية أو أرقام على الأقل بدون مسافات.',
        };
      }

      // Direct single-hop username uniqueness check (instant, zero serverless round-trip!)
      try {
        const existingUnameSnap = await getDoc(doc(db, COLLECTIONS.USERNAMES, username));
        if (existingUnameSnap.exists()) {
          return {
            success: false,
            error: 'اسم المستخدم ده محجوز بالفعل، جرّب اسم مستخدم تاني.',
          };
        }
      } catch {
        const checkRes = await fetch(`/api/auth/resolve-username?check=${encodeURIComponent(username)}`).catch(() => null);
        if (checkRes?.ok) {
          const checkData = await checkRes.json().catch(() => ({}));
          if (checkData.available === false) {
            return {
              success: false,
              error: 'اسم المستخدم ده محجوز بالفعل، جرّب اسم مستخدم تاني.',
            };
          }
        }
      }

      const cred = await createUserWithEmailAndPassword(auth, email, input.password);
      const user = cred.user;

      const isApp = detectIsAppContext(Boolean(input.registeredFromApp));
      const nowIso = new Date().toISOString();
      const profileInput: CustomerProfile = {
        uid: user.uid,
        email,
        firstName,
        lastName,
        displayName: fullName,
        username,
        phone,
        whatsappNumber,
        authProvider: 'password',
        registeredFromApp: isApp,
        usedApp: isApp,
        savedAddresses: [],
        createdAt: nowIso,
        lastLoginAt: nowIso,
        ordersCount: 0,
        totalSpent: 0,
      };

      // Instant registration UX: set profile & dismiss modal right away while persisting in parallel!
      setCustomer(profileInput);
      try {
        localStorage.setItem('givora_customer_session', JSON.stringify(profileInput));
      } catch {}
      trackPixelCompleteRegistration('email', {
        email,
        phone,
        firstName,
        lastName,
        externalId: user.uid,
      });
      closeAuthModal();

      // Persist profile, displayName, username reservation & CRM sync in parallel in the background
      Promise.allSettled([
        firebaseUpdateProfile(user, { displayName: fullName }),
        setDoc(doc(db, COLLECTIONS.CUSTOMERS, user.uid), profileInput, { merge: true }),
        setDoc(
          doc(db, COLLECTIONS.USERNAMES, username),
          { uid: user.uid, username, email, updatedAt: nowIso },
          { merge: true }
        ),
        syncCustomerProfileServer(user, profileInput),
      ]).catch(() => {});

      return { success: true };
    } catch (err: any) {
      console.error('Register Error:', err);
      let errorMsg = 'تعذر إنشاء الحساب. يرجى المحاولة مرة أخرى.';
      if (err.code === 'auth/email-already-in-use') {
        errorMsg = 'هذا البريد الإلكتروني مسجل بالفعل — يمكنك تسجيل الدخول مباشرة.';
      } else if (err.code === 'auth/weak-password') {
        errorMsg = 'كلمة المرور ضعيفة، يجب أن تكون 6 أحرف أو أرقام على الأقل.';
      } else if (err.code === 'auth/invalid-email') {
        errorMsg = 'صيغة البريد الإلكتروني غير صحيحة.';
      } else if (err.code === 'auth/operation-not-allowed') {
        errorMsg = 'تعذر إنشاء الحساب حالياً، يرجى المحاولة لاحقاً.';
      }
      return { success: false, error: errorMsg };
    }
  };

  const logout = async () => {
    try {
      await firebaseSignOut(auth);
      setCustomer(null);
      setFirebaseUser(null);
      localStorage.removeItem('givora_customer_session');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const updateProfile = async (updates: Partial<CustomerProfile>): Promise<boolean> => {
    if (!customer?.uid) return false;
    try {
      const docRef = doc(db, COLLECTIONS.CUSTOMERS, customer.uid);
      await setDoc(
        docRef,
        {
          ...updates,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      const merged = { ...customer, ...updates };
      setCustomer(merged);
      localStorage.setItem('givora_customer_session', JSON.stringify(merged));
      return true;
    } catch (err) {
      console.error('Update profile error:', err);
      return false;
    }
  };

  const saveAddress = async (
    addrData: Omit<CustomerAddress, 'id'>,
    editId?: string
  ): Promise<boolean> => {
    if (!customer?.uid) return false;
    try {
      const existing = customer.savedAddresses || [];
      let nextAddresses: CustomerAddress[];

      if (editId) {
        nextAddresses = existing.map((a) =>
          a.id === editId ? { ...addrData, id: editId } : addrData.isDefault ? { ...a, isDefault: false } : a
        );
      } else {
        const newAddr: CustomerAddress = {
          ...addrData,
          id: `addr_${Date.now()}`,
          isDefault: existing.length === 0 || !!addrData.isDefault,
        };
        if (newAddr.isDefault) {
          nextAddresses = existing.map((a) => ({ ...a, isDefault: false }));
          nextAddresses.push(newAddr);
        } else {
          nextAddresses = [...existing, newAddr];
        }
      }

      await updateDoc(doc(db, COLLECTIONS.CUSTOMERS, customer.uid), {
        savedAddresses: nextAddresses,
      });

      const merged = { ...customer, savedAddresses: nextAddresses };
      setCustomer(merged);
      localStorage.setItem('givora_customer_session', JSON.stringify(merged));
      return true;
    } catch (err) {
      console.error('Save address error:', err);
      return false;
    }
  };

  const deleteAddress = async (id: string): Promise<boolean> => {
    if (!customer?.uid) return false;
    try {
      const existing = customer.savedAddresses || [];
      const nextAddresses = existing.filter((a) => a.id !== id);

      if (nextAddresses.length > 0 && !nextAddresses.some((a) => a.isDefault)) {
        nextAddresses[0].isDefault = true;
      }

      await updateDoc(doc(db, COLLECTIONS.CUSTOMERS, customer.uid), {
        savedAddresses: nextAddresses,
      });

      const merged = { ...customer, savedAddresses: nextAddresses };
      setCustomer(merged);
      localStorage.setItem('givora_customer_session', JSON.stringify(merged));
      return true;
    } catch (err) {
      console.error('Delete address error:', err);
      return false;
    }
  };

  const setDefaultAddress = async (id: string): Promise<boolean> => {
    if (!customer?.uid) return false;
    try {
      const existing = customer.savedAddresses || [];
      const nextAddresses = existing.map((a) => ({
        ...a,
        isDefault: a.id === id,
      }));

      await updateDoc(doc(db, COLLECTIONS.CUSTOMERS, customer.uid), {
        savedAddresses: nextAddresses,
      });

      const merged = { ...customer, savedAddresses: nextAddresses };
      setCustomer(merged);
      localStorage.setItem('givora_customer_session', JSON.stringify(merged));
      return true;
    } catch (err) {
      console.error('Set default address error:', err);
      return false;
    }
  };

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        firebaseUser,
        isLoading,
        isAuthModalOpen,
        openAuthModal,
        closeAuthModal,
        loginWithGoogle,
        loginWithCredentials,
        registerWithEmail,
        logout,
        updateProfile,
        saveAddress,
        deleteAddress,
        setDefaultAddress,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) {
    throw new Error('useCustomerAuth must be used within a CustomerAuthProvider');
  }
  return ctx;
}
