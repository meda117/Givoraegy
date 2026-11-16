'use client';
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';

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
  photoURL?: string;
  phone?: string;
  governorate?: string;
  city?: string;
  savedAddresses?: CustomerAddress[];
  createdAt?: string;
  lastLoginAt?: string;
  ordersCount?: number;
  totalSpent?: number;
}

interface CustomerAuthContextType {
  customer: CustomerProfile | null;
  firebaseUser: User | null;
  isLoading: boolean;
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  loginWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateProfile: (updates: Partial<CustomerProfile>) => Promise<boolean>;
  saveAddress: (address: Omit<CustomerAddress, 'id'>, editId?: string) => Promise<boolean>;
  deleteAddress: (id: string) => Promise<boolean>;
  setDefaultAddress: (id: string) => Promise<boolean>;
}

const CustomerAuthContext = createContext<CustomerAuthContextType | undefined>(undefined);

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

  // 2. Handle redirect login results (for mobile browsers where popup was blocked)
  useEffect(() => {
    import('firebase/auth').then(({ getRedirectResult }) => {
      getRedirectResult(auth)
        .then(async (result) => {
          if (result?.user) {
            const user = result.user;
            const docRef = doc(db, COLLECTIONS.CUSTOMERS, user.uid);
            const snap = await getDoc(docRef);

            let profileData: CustomerProfile;
            if (snap.exists()) {
              profileData = snap.data() as CustomerProfile;
              profileData.lastLoginAt = new Date().toISOString();
              if (user.photoURL) profileData.photoURL = user.photoURL;
              await updateDoc(docRef, {
                lastLoginAt: profileData.lastLoginAt,
                photoURL: profileData.photoURL || '',
              });
            } else {
              profileData = {
                uid: user.uid,
                email: user.email || '',
                displayName: user.displayName || 'عميل جيفورا',
                photoURL: user.photoURL || '',
                phone: user.phoneNumber || '',
                savedAddresses: [],
                createdAt: new Date().toISOString(),
                lastLoginAt: new Date().toISOString(),
                ordersCount: 0,
                totalSpent: 0,
              };
              await setDoc(docRef, profileData);
            }

            setCustomer(profileData);
            localStorage.setItem('givora_customer_session', JSON.stringify(profileData));
          }
        })
        .catch(() => {});
    });
  }, []);

  // 3. Sync with Firebase Auth state listener (Google Customers ONLY)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        // STRICT SEPARATION: Ensure this user is a genuine Google-authenticated customer
        const isGoogleAuth = user.providerData?.some((p) => p.providerId === 'google.com');
        const hasCustomerSession = typeof window !== 'undefined' && localStorage.getItem('givora_customer_session');

        if (!isGoogleAuth && !hasCustomerSession) {
          // Do NOT treat admin/password users as customers
          setCustomer(null);
          setIsLoading(false);
          return;
        }

        try {
          const docRef = doc(db, COLLECTIONS.CUSTOMERS, user.uid);
          const snap = await getDoc(docRef);

          if (snap.exists()) {
            const data = snap.data() as CustomerProfile;
            const updated: CustomerProfile = {
              ...data,
              uid: user.uid,
              email: user.email || data.email,
              displayName: data.displayName || user.displayName || 'عميل جيفورا',
              photoURL: user.photoURL || data.photoURL,
            };
            setCustomer(updated);
            localStorage.setItem('givora_customer_session', JSON.stringify(updated));

            // Silently update last login
            updateDoc(docRef, {
              lastLoginAt: new Date().toISOString(),
              photoURL: user.photoURL || data.photoURL || '',
            }).catch(() => {});
          } else {
            // First time user registered via Google
            const newCust: CustomerProfile = {
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || 'عميل جيفورا',
              photoURL: user.photoURL || '',
              phone: user.phoneNumber || '',
              savedAddresses: [],
              createdAt: new Date().toISOString(),
              lastLoginAt: new Date().toISOString(),
              ordersCount: 0,
              totalSpent: 0,
            };
            await setDoc(docRef, newCust);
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

  const loginWithGoogle = async (): Promise<{ success: boolean; error?: string }> => {
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope('email');
      provider.addScope('profile');
      provider.setCustomParameters({ prompt: 'select_account' });

      let user: User;
      try {
        const res = await signInWithPopup(auth, provider);
        user = res.user;
      } catch (popupErr: any) {
        // Fallback to redirect if popup is blocked by browser
        if (popupErr.code === 'auth/popup-blocked') {
          const { signInWithRedirect } = await import('firebase/auth');
          await signInWithRedirect(auth, provider);
          return { success: true };
        }
        throw popupErr;
      }

      const docRef = doc(db, COLLECTIONS.CUSTOMERS, user.uid);
      const snap = await getDoc(docRef);

      let profileData: CustomerProfile;
      if (snap.exists()) {
        profileData = snap.data() as CustomerProfile;
        profileData.lastLoginAt = new Date().toISOString();
        if (user.photoURL) profileData.photoURL = user.photoURL;
        await updateDoc(docRef, {
          lastLoginAt: profileData.lastLoginAt,
          photoURL: profileData.photoURL || '',
        });
      } else {
        profileData = {
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || 'عميل جيفورا',
          photoURL: user.photoURL || '',
          phone: user.phoneNumber || '',
          savedAddresses: [],
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
          ordersCount: 0,
          totalSpent: 0,
        };
        await setDoc(docRef, profileData);
      }

      setCustomer(profileData);
      localStorage.setItem('givora_customer_session', JSON.stringify(profileData));
      closeAuthModal();
      return { success: true };
    } catch (err: any) {
      console.error('Google Sign-In Error:', err);
      let errorMsg = 'تعذر تسجيل الدخول عبر Google. يرجى إعادة المحاولة.';
      if (err.code === 'auth/popup-closed-by-user') {
        errorMsg = 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
      } else if (err.code === 'auth/network-request-failed') {
        errorMsg = 'تعذر الاتصال بالشبكة. تحقق من اتصالك بالإنترنت.';
      } else if (err.code === 'auth/operation-not-allowed') {
        errorMsg = 'تسجيل الدخول عبر Google غير مفعل في إعدادات Firebase.';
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
      await updateDoc(docRef, {
        ...updates,
        updatedAt: new Date().toISOString(),
      });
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

      // If we deleted the default, set the first remaining one as default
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
