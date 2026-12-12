'use client';
import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useLocale } from 'next-intl';
import {
  User,
  Package,
  MapPin,
  Heart,
  ShoppingBag,
  Plus,
  Trash2,
  Check,
  CheckCircle2,
  ExternalLink,
  LogOut,
  ShieldCheck,
  Clock,
  Phone,
  Mail,
  Home,
  Building,
  ChevronRight,
  MessageCircle,
  Eye,
  AlertCircle,
  Lock,
  Download,
  Smartphone,
  Truck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { formatPrice, isValidEgyptianPhone } from '@/lib/utils';
import { collection, getDocs, query, where, orderBy, limit, doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { useCustomerAuth, type CustomerAddress } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import { useWishlistStore } from '@/lib/store/wishlist';
import { useCartStore } from '@/lib/store/cart';
import { EGYPTIAN_GOVERNORATES } from '@/lib/data/egyptian-locations';
import { GivoraLogo } from '@/components/shared/givora-logo';
import { GivoraAuthForm } from '@/components/store/auth/auth-form';
import { DevicePushStatusCard } from '@/components/store/pwa/device-push-status-card';
import type { Locale, Order, Product } from '@/types';

export default function AccountPage() {
  const rawLocale = useLocale();
  const locale: Locale = rawLocale === 'en' ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const {
    customer,
    firebaseUser,
    isLoading: isAuthLoading,
    loginWithGoogle,
    logout,
    updateProfile,
    saveAddress,
    deleteAddress,
    setDefaultAddress,
  } = useCustomerAuth();

  const {
    isStandalone,
    isAppInstalled,
    appFirstOrderPromoEnabled,
    isEligibleForAppFreeShipping,
    triggerInstall,
  } = usePwa();

  const [activeTab, setActiveTab] = useState<'profile' | 'orders' | 'addresses' | 'wishlist'>('profile');

  // Profile form state
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedGovId, setSelectedGovId] = useState('');
  const [selectedCityId, setSelectedCityId] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState('');
  const [profileErrorMsg, setProfileErrorMsg] = useState('');

  // Orders state
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<Order | null>(null);

  // Address Modal state
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrTitle, setAddrTitle] = useState(isAr ? 'المنزل' : 'Home');
  const [addrFullName, setAddrFullName] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrGovId, setAddrGovId] = useState('cairo');
  const [addrCityId, setAddrCityId] = useState('nasr-city');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrBuilding, setAddrBuilding] = useState('');
  const [addrIsDefault, setAddrIsDefault] = useState(false);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [addressFormError, setAddressFormError] = useState('');

  // Wishlist state
  const wishlistIds = useWishlistStore((s) => s.itemIds);
  const removeFromWishlist = useWishlistStore((s) => s.removeItem);
  const addItemToCart = useCartStore((s) => s.addItem);
  const [wishlistProducts, setWishlistProducts] = useState<Product[]>([]);
  const [isLoadingWishlist, setIsLoadingWishlist] = useState(false);

  // Login action state
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Sync profile form when customer data changes
  useEffect(() => {
    if (customer) {
      setDisplayName(customer.displayName || '');
      setPhone(customer.phone || '');
      if (customer.governorate) setSelectedGovId(customer.governorate);
      if (customer.city) setSelectedCityId(customer.city);
    }
  }, [customer]);

  // Derived cities for Profile tab
  const profileCities = useMemo(() => {
    const gov = EGYPTIAN_GOVERNORATES.find((g) => g.id === selectedGovId);
    return gov?.cities || [];
  }, [selectedGovId]);

  // Derived cities for Address modal
  const addressCities = useMemo(() => {
    const gov = EGYPTIAN_GOVERNORATES.find((g) => g.id === addrGovId);
    return gov?.cities || [];
  }, [addrGovId]);

  // Auto-reset city if not in selected governorate
  useEffect(() => {
    if (addressCities.length > 0 && !addressCities.some((c) => c.id === addrCityId)) {
      setAddrCityId(addressCities[0].id);
    }
  }, [addrGovId, addressCities, addrCityId]);

  // Fetch Orders for Customer
  useEffect(() => {
    if (activeTab === 'orders' && customer?.email) {
      setIsLoadingOrders(true);
      const fetchCustomerOrders = async () => {
        try {
          const ordersRef = collection(db, COLLECTIONS.ORDERS);
          // Query by customerId or shippingAddress.email
          let fetched: Order[] = [];

          // Try customerId query
          if (customer.uid) {
            try {
              const q1 = query(ordersRef, where('customerId', '==', customer.uid), limit(25));
              const snap1 = await getDocs(q1);
              snap1.forEach((d) => {
                fetched.push({ id: d.id, ...d.data() } as Order);
              });
            } catch (_) {}
          }

          // Try shippingAddress.email query if none found or to supplement
          if (customer.email) {
            try {
              const q2 = query(ordersRef, where('shippingAddress.email', '==', customer.email), limit(25));
              const snap2 = await getDocs(q2);
              snap2.forEach((d) => {
                if (!fetched.some((item) => item.id === d.id)) {
                  fetched.push({ id: d.id, ...d.data() } as Order);
                }
              });
            } catch (_) {}
          }

          // Sort descending by createdAt
          fetched.sort((a, b) => {
            const dateA = new Date(a.createdAt || 0).getTime();
            const dateB = new Date(b.createdAt || 0).getTime();
            return dateB - dateA;
          });

          setOrders(fetched);
        } catch (err) {
          console.warn('Orders fetch error:', err);
        } finally {
          setIsLoadingOrders(false);
        }
      };
      fetchCustomerOrders();
    }
  }, [activeTab, customer]);

  // Fetch Wishlist Products
  useEffect(() => {
    if (activeTab === 'wishlist') {
      if (wishlistIds.length === 0) {
        setWishlistProducts([]);
        return;
      }
      setIsLoadingWishlist(true);
      const fetchWishlist = async () => {
        const items: Product[] = [];
        for (const id of wishlistIds) {
          try {
            const snap = await getDoc(doc(db, COLLECTIONS.PRODUCTS, id));
            if (snap.exists()) {
              items.push({ id: snap.id, ...snap.data() } as Product);
            }
          } catch (_) {}
        }
        setWishlistProducts(items);
        setIsLoadingWishlist(false);
      };
      fetchWishlist();
    }
  }, [activeTab, wishlistIds]);

  // Handle Save Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErrorMsg('');
    setProfileSuccessMsg('');

    if (phone && !isValidEgyptianPhone(phone)) {
      setProfileErrorMsg(isAr ? 'يرجى إدخال رقم موبايل مصري صحيح (010, 011, 012, 015)' : 'Please enter a valid Egyptian mobile number');
      return;
    }

    setIsSavingProfile(true);
    const success = await updateProfile({
      displayName: displayName.trim(),
      phone: phone.trim(),
      governorate: selectedGovId,
      city: selectedCityId,
    });
    setIsSavingProfile(false);

    if (success) {
      setProfileSuccessMsg(isAr ? 'تم تحديث بيانات ملفك الشخصي بنجاح' : 'Profile updated successfully');
      setTimeout(() => setProfileSuccessMsg(''), 4000);
    } else {
      setProfileErrorMsg(isAr ? 'حدث خطأ أثناء حفظ البيانات، يرجى المحاولة لاحقاً' : 'Failed to update profile');
    }
  };

  // Open Address Modal for New
  const handleOpenNewAddress = () => {
    setEditingAddressId(null);
    setAddrTitle(isAr ? 'المنزل' : 'Home');
    setAddrFullName(customer?.displayName || '');
    setAddrPhone(customer?.phone || '');
    setAddrGovId(customer?.governorate || 'cairo');
    setAddrCityId(customer?.city || 'nasr-city');
    setAddrStreet('');
    setAddrBuilding('');
    setAddrIsDefault((customer?.savedAddresses?.length || 0) === 0);
    setAddressFormError('');
    setIsAddressModalOpen(true);
  };

  // Open Address Modal for Edit
  const handleOpenEditAddress = (addr: CustomerAddress) => {
    setEditingAddressId(addr.id);
    setAddrTitle(addr.title);
    setAddrFullName(addr.fullName);
    setAddrPhone(addr.phone);
    setAddrGovId(addr.governorate);
    setAddrCityId(addr.city);
    setAddrStreet(addr.streetAddress);
    setAddrBuilding('');
    setAddrIsDefault(!!addr.isDefault);
    setAddressFormError('');
    setIsAddressModalOpen(true);
  };

  // Save Address from Modal
  const handleSaveAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddressFormError('');

    if (!addrFullName.trim()) {
      setAddressFormError(isAr ? 'يرجى إدخال اسم المستلم' : 'Recipient name required');
      return;
    }
    if (!addrPhone.trim() || !isValidEgyptianPhone(addrPhone)) {
      setAddressFormError(isAr ? 'يرجى إدخال رقم هاتف مصري صحيح' : 'Valid Egyptian phone required');
      return;
    }
    if (!addrStreet.trim()) {
      setAddressFormError(isAr ? 'يرجى كتابة تفاصيل العنوان والشارع' : 'Street address required');
      return;
    }

    setIsSavingAddress(true);
    const success = await saveAddress(
      {
        title: addrTitle.trim() || (isAr ? 'العنوان' : 'Address'),
        fullName: addrFullName.trim(),
        phone: addrPhone.trim(),
        governorate: addrGovId,
        city: addrCityId,
        streetAddress: addrStreet.trim() + (addrBuilding.trim() ? (isAr ? ` - عمارة ${addrBuilding.trim()}` : ` - Bldg ${addrBuilding.trim()}`) : ''),
        isDefault: addrIsDefault,
      },
      editingAddressId || undefined
    );
    setIsSavingAddress(false);

    if (success) {
      setIsAddressModalOpen(false);
    } else {
      setAddressFormError(isAr ? 'تعذر حفظ العنوان، يرجى المحاولة ثانية' : 'Failed to save address');
    }
  };

  // Handle Google Login
  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setLoginError('');
    const res = await loginWithGoogle();
    setIsLoggingIn(false);
    if (!res.success && res.error) {
      setLoginError(res.error);
    }
  };

  // Loading skeleton while checking Firebase Auth state
  if (isAuthLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-24 flex flex-col items-center justify-center">
        <div className="w-10 h-10 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full mb-4" />
        <p className="text-xs font-mono tracking-widest text-neutral-500 uppercase">
          {isAr ? 'جاري تحميل الحساب...' : 'Loading profile...'}
        </p>
      </div>
    );
  }

  // LOGGED OUT VIEW: Luxury Givora Google Authentication Portal
  if (!customer) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 md:py-24">
        <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-8 sm:p-12 shadow-sm text-center">
          {/* Givora Brand Monogram */}
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 mb-6">
            <GivoraLogo variant="icon" className="h-6 w-6 text-neutral-900 dark:text-white" />
          </div>

          <h1
            className="text-2xl sm:text-3xl font-light text-neutral-900 dark:text-white tracking-wide mb-3"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
          >
            {isAr ? 'تسجيل الدخول إلى حسابك في جيفورا' : 'Sign in to Your Givora Account'}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 max-w-lg mx-auto mb-8 leading-relaxed">
            {isAr
              ? 'سجل دخولك بنقرة واحدة بحساب Google لتتبع هداياك، مراجعة فواتيرك، حفظ عناوين الشحن، وإدارة قائمة رغباتك بكل خصوصية وأمان.'
              : 'Sign in seamlessly with Google to track your gift orders, manage saved delivery destinations, and access your private wishlist.'}
          </p>

          {/* Prominent Luxury App Download Ad inside Website Login Screen */}
          {!isStandalone && !isAppInstalled && (
            <div className="max-w-md mx-auto mb-6 p-4 rounded-xl bg-[#09090B] text-white border border-white/10 text-start relative overflow-hidden shadow-md">
              <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent opacity-85" />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-11 h-11 rounded-xl overflow-hidden border border-white/15 shrink-0">
                    <Image src="/icon-192.png" alt="GIVORA App" fill className="object-cover" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-white leading-snug">
                      {isAr ? 'حمّل تطبيق GIVORA على موبايلك' : 'Install the GIVORA App'}
                    </p>
                    <p className="text-[11px] text-[#E8C868] font-bold flex items-center gap-1 mt-0.5">
                      <Truck className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {appFirstOrderPromoEnabled
                          ? isAr
                            ? 'شحن مجاني 0 ج.م لأول أوردر بعد التحميل والتسجيل!'
                            : 'Free shipping on your 1st order via the app!'
                          : isAr
                          ? 'تسوق أسرع وإشعارات فورية بأحدث العروض'
                          : 'Faster checkout & exclusive drop alerts'}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerInstall('store')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-neutral-950 text-xs font-extrabold hover:bg-neutral-100 transition-colors shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{isAr ? 'تحميل' : 'Install'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Unified Luxury Sign-In & Sign-Up Form (Username/Email + Password + Google) */}
          <div className="max-w-md mx-auto mb-10">
            <GivoraAuthForm locale={locale} fromApp={isStandalone || isAppInstalled} />
          </div>

          {/* 3 Customer Benefits Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-8 border-t border-neutral-100 dark:border-neutral-800 text-start">
            <div className="p-4 rounded-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="w-8 h-8 rounded-full bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-neutral-800 dark:text-neutral-200 mb-3">
                <Package className="h-4 w-4" />
              </div>
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white mb-1">
                {isAr ? 'متابعة فورية للطلبات' : 'Real-time Tracking'}
              </h3>
              <p className="text-[11px] text-neutral-500 leading-relaxed">
                {isAr
                  ? 'راقب حالة تجهيز وتغليف وشحن هداياك لحظة بلحظة حتى وصولها إلى المستلم.'
                  : 'Monitor order preparation, packing, and dispatch in real-time until delivery.'}
              </p>
            </div>

            <div className="p-4 rounded-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="w-8 h-8 rounded-full bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-neutral-800 dark:text-neutral-200 mb-3">
                <MapPin className="h-4 w-4" />
              </div>
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white mb-1">
                {isAr ? 'عناوين شحن جاهزة' : 'Saved Addresses'}
              </h3>
              <p className="text-[11px] text-neutral-500 leading-relaxed">
                {isAr
                  ? 'احفظ عناوين أحبائك في أي محافظة بمصر لإتمام طلباتك القادمة بنقرة واحدة.'
                  : 'Save recipient addresses across Egyptian governorates for one-click checkout.'}
              </p>
            </div>

            <div className="p-4 rounded-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="w-8 h-8 rounded-full bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-neutral-800 dark:text-neutral-200 mb-3">
                <Heart className="h-4 w-4" />
              </div>
              <h3 className="text-xs font-bold text-neutral-900 dark:text-white mb-1">
                {isAr ? 'قائمة أمنيات خاصة' : 'Private Wishlist'}
              </h3>
              <p className="text-[11px] text-neutral-500 leading-relaxed">
                {isAr
                  ? 'احفظ بوكساتك وهداياك المفضلة لتجهيزها في مناسباتك وأعيادك الخاصة.'
                  : 'Bookmark your favorite boxes and personalized gifts for upcoming occasions.'}
              </p>
            </div>
          </div>

          {/* Security Guarantee */}
          <div className="mt-8 flex items-center justify-center gap-2 text-[11px] text-neutral-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{isAr ? 'تسجيل دخول آمن ومباشر بنظام Google الرسمي 100%' : '100% Secure Sign-In powered by Google'}</span>
          </div>

          {/* GIVORA App Download Card */}
          {!isStandalone && !isAppInstalled && (
            <div className="mt-6 p-4 rounded-lg bg-[#09090B] text-white border border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg overflow-hidden border border-white/15 shrink-0">
                  <Image src="/icon-192.png" alt="GIVORA" width={40} height={40} className="object-cover" />
                </div>
                <div className="text-start">
                  <p className="text-xs font-extrabold text-white">
                    {isAr ? 'حمّل تطبيق GIVORA على موبايلك' : 'Install GIVORA App'}
                  </p>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    {appFirstOrderPromoEnabled
                      ? isAr
                        ? 'ثبّت التطبيق وسجّل دخولك واحصل على شحن مجاني لأول أوردر!'
                        : 'Install & sign in for Free Shipping on your 1st order!'
                      : isAr
                      ? 'تسوق أسرع وتابع طلباتك لحظة بلحظة.'
                      : 'Faster shopping & real-time order tracking.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => triggerInstall('store')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-white text-neutral-950 text-xs font-extrabold hover:bg-neutral-100 transition-colors shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isAr ? 'تحميل التطبيق' : 'Install App'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // LOGGED IN VIEW: Full Dedicated Customer Profile Dashboard
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 md:py-14">
      {/* App Status / Install Banner */}
      {appFirstOrderPromoEnabled && isEligibleForAppFreeShipping && (
        <div className="mb-6 p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-3 text-xs font-bold text-emerald-900 dark:text-emerald-200">
          <Truck className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>
            {isAr
              ? 'مكافأة تطبيق GIVORA مفعّلة في حسابك — أول أوردر ليك هيتحسب بشحن مجاني 0 ج.م تلقائياً!'
              : 'Your GIVORA App Reward is active — Free shipping applies automatically to your 1st order!'}
          </span>
        </div>
      )}
      {!isStandalone && !isAppInstalled && (
        <div className="mb-6 p-4 rounded-lg bg-[#09090B] text-white border border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg overflow-hidden border border-white/15 shrink-0">
              <Image src="/icon-192.png" alt="GIVORA" width={40} height={40} className="object-cover" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-extrabold flex items-center gap-2 flex-wrap">
                <span>{isAr ? 'حمّل تطبيق GIVORA الرسمي' : 'Install the Official GIVORA App'}</span>
                {appFirstOrderPromoEnabled && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#E8C868] border border-[#D4AF37]/30">
                    {isAr ? 'شحن مجاني لأول أوردر' : 'Free 1st Shipping'}
                  </span>
                )}
              </p>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                {isAr
                  ? 'افتح التطبيق من شاشتك الرئيسية لتجربة أسرع وتفعيل مكافأة الشحن المجاني.'
                  : 'Launch directly from your home screen for faster checkout & app perks.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => triggerInstall('store')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-white text-neutral-950 text-xs font-extrabold hover:bg-neutral-100 transition-colors shrink-0 cursor-pointer"
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>{isAr ? 'تحميل التطبيق الآن' : 'Install App'}</span>
          </button>
        </div>
      )}

      {/* Mobile / Device Push Notification Status & 1-Tap Activation Card */}
      <DevicePushStatusCard locale={locale} />

      {/* Profile Header Bar */}
      <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-6 sm:p-8 mb-8 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4 sm:gap-5">
            {/* Google Profile Photo with fallback */}
            <div className="relative shrink-0">
              {customer.photoURL ? (
                <Image
                  src={customer.photoURL}
                  alt={customer.displayName}
                  width={64}
                  height={64}
                  unoptimized
                  className="w-16 h-16 rounded-full object-cover border-2 border-neutral-900 dark:border-white shadow-xs"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center font-bold text-xl uppercase">
                  {customer.displayName ? customer.displayName.charAt(0) : 'G'}
                </div>
              )}
              <div className="absolute -bottom-1 -end-1 w-5 h-5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#1A1A1A] flex items-center justify-center text-white" title={isAr ? 'نشط' : 'Active'}>
                <Check className="h-3 w-3 stroke-[3]" />
              </div>
            </div>

            {/* Customer identity details */}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-neutral-900 dark:text-white truncate">
                  {customer.displayName}
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
                  <svg className="w-3 h-3" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>{isAr ? 'حساب موثق' : 'Verified Google'}</span>
                </span>
              </div>
              <p className="text-xs text-neutral-500 font-mono mt-1 flex items-center gap-1.5" dir="ltr">
                <Mail className="h-3 w-3 shrink-0" />
                <span>{customer.email}</span>
              </p>
              {customer.phone && (
                <p className="text-xs text-neutral-500 font-mono mt-0.5 flex items-center gap-1.5" dir="ltr">
                  <Phone className="h-3 w-3 shrink-0" />
                  <span>{customer.phone}</span>
                </p>
              )}
            </div>
          </div>

          {/* Quick Metrics & Logout */}
          <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="px-3 py-2 rounded-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-center min-w-[70px]">
                <p className="text-[10px] text-neutral-500">{isAr ? 'الطلبات' : 'Orders'}</p>
                <p className="text-sm font-bold text-neutral-900 dark:text-white font-mono">
                  {orders.length || customer.ordersCount || 0}
                </p>
              </div>
              <div className="px-3 py-2 rounded-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-center min-w-[70px]">
                <p className="text-[10px] text-neutral-500">{isAr ? 'العناوين' : 'Addresses'}</p>
                <p className="text-sm font-bold text-neutral-900 dark:text-white font-mono">
                  {customer.savedAddresses?.length || 0}
                </p>
              </div>
              <div className="px-3 py-2 rounded-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-center min-w-[70px]">
                <p className="text-[10px] text-neutral-500">{isAr ? 'المفضلة' : 'Wishlist'}</p>
                <p className="text-sm font-bold text-neutral-900 dark:text-white font-mono">
                  {wishlistIds.length}
                </p>
              </div>
            </div>

            <button
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-sm border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-red-600 hover:border-red-200 dark:hover:border-red-900 transition-colors text-xs font-semibold cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{isAr ? 'خروج' : 'Logout'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid: Sidebar Tabs + Content Area */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Navigation Tabs Sidebar */}
        <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-3 space-y-1 h-fit">
          <button
            onClick={() => setActiveTab('profile')}
            className={`w-full flex items-center justify-between px-4 py-3 rounded-sm text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'profile'
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <div className="flex items-center gap-3">
              <User className="h-4 w-4" />
              <span>{isAr ? 'الملف الشخصي' : 'Personal Profile'}</span>
            </div>
            <ChevronRight className={`h-3.5 w-3.5 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          <button
            onClick={() => setActiveTab('orders')}
            className={`w-full flex items-center justify-between px-4 py-3 rounded-sm text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <div className="flex items-center gap-3">
              <Package className="h-4 w-4" />
              <span>{isAr ? 'سجل طلباتي' : 'Order History'}</span>
            </div>
            <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${activeTab === 'orders' ? 'bg-white/20 text-white dark:bg-neutral-900 dark:text-neutral-100' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'}`}>
              {orders.length || customer.ordersCount || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('addresses')}
            className={`w-full flex items-center justify-between px-4 py-3 rounded-sm text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'addresses'
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <div className="flex items-center gap-3">
              <MapPin className="h-4 w-4" />
              <span>{isAr ? 'عناوين التوصيل' : 'Saved Addresses'}</span>
            </div>
            <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${activeTab === 'addresses' ? 'bg-white/20 text-white dark:bg-neutral-900 dark:text-neutral-100' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'}`}>
              {customer.savedAddresses?.length || 0}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('wishlist')}
            className={`w-full flex items-center justify-between px-4 py-3 rounded-sm text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'wishlist'
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <div className="flex items-center gap-3">
              <Heart className="h-4 w-4" />
              <span>{isAr ? 'قائمة المفضلة' : 'My Wishlist'}</span>
            </div>
            <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${activeTab === 'wishlist' ? 'bg-white/20 text-white dark:bg-neutral-900 dark:text-neutral-100' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'}`}>
              {wishlistIds.length}
            </span>
          </button>
        </div>

        {/* Tab 1: Profile & Personal Details */}
        <div className="lg:col-span-3">
          {activeTab === 'profile' && (
            <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-6 sm:p-8">
              <div className="mb-6 pb-6 border-b border-neutral-100 dark:border-neutral-800">
                <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'البيانات الشخصية وإعدادات الحساب' : 'Personal Information & Account'}
                </h2>
                <p className="text-xs text-neutral-500 mt-1">
                  {isAr
                    ? 'بياناتك المحفوظة لتسهيل وسرعة تأكيد وتجهيز طلباتك وإرسال الإشعارات.'
                    : 'Manage your contact details to speed up checkout and order updates.'}
                </p>
              </div>

              {profileSuccessMsg && (
                <div className="mb-6 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-sm flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{profileSuccessMsg}</span>
                </div>
              )}

              {profileErrorMsg && (
                <div className="mb-6 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-sm flex items-center gap-2 text-red-600 dark:text-red-400 text-xs font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{profileErrorMsg}</span>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-6 max-w-xl">
                {/* Full Name */}
                <Input
                  label={isAr ? 'الاسم بالكامل' : 'Full Name'}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={isAr ? 'اسمك الكريم' : 'Your full name'}
                  required
                />

                {/* Verified Google Email (Read-Only) */}
                <div>
                  <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5">
                    {isAr ? 'البريد الإلكتروني المرتبط بـ Google' : 'Google Connected Email'}
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="email"
                      value={customer.email}
                      disabled
                      dir="ltr"
                      className="w-full h-11 px-3.5 pe-24 text-xs font-mono bg-neutral-100 dark:bg-neutral-900 text-neutral-500 border border-neutral-200 dark:border-neutral-800 rounded-sm cursor-not-allowed"
                    />
                    <span className="absolute end-3 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <Lock className="h-3 w-3" />
                      <span>{isAr ? 'موثق' : 'Verified'}</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-400 mt-1">
                    {isAr ? 'تم توثيق البريد الإلكتروني عبر حساب Google المسجل به.' : 'Email is verified through your Google Account.'}
                  </p>
                </div>

                {/* Egyptian Phone Number */}
                <Input
                  label={isAr ? 'رقم الموبايل المصري (010 / 011 / 012 / 015)' : 'Egyptian Mobile Number'}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="010XXXXXXXX"
                  dir="ltr"
                  hint={isAr ? 'يستخدم للتواصل وتأكيد الشحن والتسليم' : 'Used for shipping notifications and delivery'}
                />

                {/* Preferred Governorate & City */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5">
                      {isAr ? 'المحافظة المفضلة' : 'Preferred Governorate'}
                    </label>
                    <select
                      value={selectedGovId}
                      onChange={(e) => setSelectedGovId(e.target.value)}
                      className="w-full h-11 px-3 text-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
                    >
                      <option value="">{isAr ? 'اختر المحافظة...' : 'Select governorate...'}</option>
                      {EGYPTIAN_GOVERNORATES.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name[locale]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5">
                      {isAr ? 'المدينة / المركز' : 'City / Center'}
                    </label>
                    <select
                      value={selectedCityId}
                      onChange={(e) => setSelectedCityId(e.target.value)}
                      disabled={!selectedGovId || profileCities.length === 0}
                      className="w-full h-11 px-3 text-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white disabled:opacity-50"
                    >
                      <option value="">{isAr ? 'اختر المدينة...' : 'Select city...'}</option>
                      {profileCities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name[locale]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Member Since Note */}
                {customer.createdAt && (
                  <p className="text-[11px] text-neutral-400">
                    {isAr ? 'تاريخ الانضمام لعائلة جيفورا: ' : 'Member since: '}
                    <span className="font-mono text-neutral-600 dark:text-neutral-300">
                      {new Date(customer.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </span>
                  </p>
                )}

                <div className="pt-2">
                  <Button type="submit" isLoading={isSavingProfile}>
                    {isAr ? 'حفظ التعديلات' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* Tab 2: Order History */}
          {activeTab === 'orders' && (
            <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-6 sm:p-8">
              <div className="flex items-center justify-between mb-6 pb-6 border-b border-neutral-100 dark:border-neutral-800">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                    {isAr ? 'سجل طلباتك وهداياك' : 'Your Order History'}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    {isAr
                      ? 'متابعة تفاصيل وحالة تجهيز وشحن طلباتك السابقة والحالية.'
                      : 'Track the status and progress of all your placed orders.'}
                  </p>
                </div>
                <span className="text-xs font-mono font-bold px-2 py-1 rounded-sm bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
                  {orders.length} {isAr ? 'طلب' : 'Orders'}
                </span>
              </div>

              {isLoadingOrders ? (
                <div className="py-16 text-center text-xs text-neutral-500 flex flex-col items-center justify-center">
                  <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full mb-3" />
                  <span>{isAr ? 'جاري تحميل سجل الطلبات...' : 'Loading orders...'}</span>
                </div>
              ) : orders.length === 0 ? (
                <EmptyState
                  icon={<Package className="h-8 w-8 text-neutral-400" />}
                  title={isAr ? 'لا توجد طلبات سابقة حتى الآن' : 'No previous orders found'}
                  description={
                    isAr
                      ? 'لم تقم بإجراء أي طلبات حتى الآن. استكشف مجموعات بوكسات الهدايا والمصنوعات المخصصة وابدأ تجربة إهداء استثنائية.'
                      : 'You have not placed any orders yet. Discover our curated gift boxes and start your first order.'
                  }
                  action={
                    <Link href={`/${locale}/gift-boxes`}>
                      <Button>{isAr ? 'تصفح بوكسات الهدايا' : 'Browse Gift Boxes'}</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="space-y-4">
                  {orders.map((order) => {
                    const statusConfig: Record<string, { label: string; color: string }> = {
                      new: { label: isAr ? 'طلب جديد' : 'New', color: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border-blue-200 dark:border-blue-900' },
                      confirmed: { label: isAr ? 'تم التأكيد' : 'Confirmed', color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900' },
                      preparing: { label: isAr ? 'جاري التجهيز' : 'Preparing', color: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-900' },
                      ready_for_shipping: { label: isAr ? 'جاهز للشحن' : 'Ready', color: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border-sky-200 dark:border-sky-900' },
                      shipped: { label: isAr ? 'تم الشحن' : 'Shipped', color: 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border-purple-200 dark:border-purple-900' },
                      delivered: { label: isAr ? 'تم التسليم' : 'Delivered', color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900' },
                      cancelled: { label: isAr ? 'ملغي' : 'Cancelled', color: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border-red-200 dark:border-red-900' },
                      returned: { label: isAr ? 'مرتجع' : 'Returned', color: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200' },
                    };
                    const status = statusConfig[order.status || 'new'] || { label: order.status || 'new', color: 'bg-neutral-100 text-neutral-700 border-neutral-200' };

                    return (
                      <div
                        key={order.id}
                        className="border border-neutral-200 dark:border-neutral-800 rounded-sm p-5 hover:border-neutral-400 dark:hover:border-neutral-700 transition-all"
                      >
                        {/* Order Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-100 dark:border-neutral-800">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-neutral-900 dark:text-white">
                                {order.orderNumber || order.id}
                              </span>
                              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${status.color}`}>
                                {status.label}
                              </span>
                            </div>
                            <p className="text-[11px] text-neutral-500 mt-1">
                              {order.createdAt ? new Date(order.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              }) : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-start sm:text-end">
                              <p className="text-xs text-neutral-500">{isAr ? 'الإجمالي' : 'Total'}</p>
                              <p className="text-sm font-bold text-neutral-900 dark:text-white font-mono">
                                {formatPrice(order.total, 'EGP', locale)}
                              </p>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedOrderDetails(order)}
                            >
                              <Eye className="h-3.5 w-3.5 me-1" />
                              <span>{isAr ? 'التفاصيل' : 'Details'}</span>
                            </Button>
                          </div>
                        </div>

                        {/* Order Items Preview */}
                        <div className="py-3 space-y-2">
                          {order.items?.map((item: any, idx: number) => (
                            <div key={idx} className="flex items-center justify-between text-xs">
                              <div className="flex items-center gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 shrink-0" />
                                <span className="text-neutral-800 dark:text-neutral-200 font-medium">
                                  {typeof item.name === 'object' ? (item.name[locale] || item.name.ar || item.name.en) : item.name}
                                </span>
                                <span className="text-neutral-400 text-[11px] font-mono">
                                  × {item.quantity}
                                </span>
                              </div>
                              <span className="font-mono text-neutral-600 dark:text-neutral-400">
                                {formatPrice((item.unitPrice || 0) * item.quantity, 'EGP', locale)}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Order Footer Info */}
                        <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-neutral-500 gap-2">
                          <div className="flex items-center gap-1.5 truncate">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {order.shippingAddress?.cityName || order.shippingAddress?.governorateName
                                ? `${order.shippingAddress.governorateName} - ${order.shippingAddress.cityName}`
                                : (order.shippingAddress?.street || (isAr ? 'العنوان المسجل' : 'Saved Address'))}
                            </span>
                          </div>

                          {/* Quick WhatsApp Inquiry */}
                          <a
                            href={`https://wa.me/201017772647?text=${encodeURIComponent(
                              isAr
                                ? `مرحباً جيفورا، استفسر بخصوص طلبي رقم (${order.orderNumber || order.id})`
                                : `Hello Givora, I'm inquiring about my order #${order.orderNumber || order.id}`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-600 hover:text-emerald-700 font-medium transition-colors"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>{isAr ? 'استفسار عبر واتساب' : 'Inquire on WhatsApp'}</span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Saved Delivery Addresses */}
          {activeTab === 'addresses' && (
            <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-6 sm:p-8">
              <div className="flex items-center justify-between mb-6 pb-6 border-b border-neutral-100 dark:border-neutral-800">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                    {isAr ? 'عناوين التوصيل المسجلة' : 'Saved Delivery Destinations'}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    {isAr
                      ? 'إدارة عناوينك في محافظات مصر لملء تفاصيل الشحن تلقائياً عند إتمام أي طلب.'
                      : 'Saved addresses are auto-applied at checkout for lightning-fast orders.'}
                  </p>
                </div>
                <Button size="sm" onClick={handleOpenNewAddress}>
                  <Plus className="h-3.5 w-3.5 me-1" />
                  <span>{isAr ? 'إضافة عنوان' : 'Add Address'}</span>
                </Button>
              </div>

              {!customer.savedAddresses || customer.savedAddresses.length === 0 ? (
                <EmptyState
                  icon={<MapPin className="h-8 w-8 text-neutral-400" />}
                  title={isAr ? 'لم تحفظ أي عناوين توصيل بعد' : 'No saved addresses yet'}
                  description={
                    isAr
                      ? 'أضف عنوانك المفضل (المنزل، العمل، أو عنوان إهداء مباشر) لملء بيانات الشحن بضغطة زر واحدة.'
                      : 'Add your preferred delivery destinations for instant checkout.'
                  }
                  action={
                    <Button onClick={handleOpenNewAddress}>
                      <Plus className="h-4 w-4 me-1" />
                      <span>{isAr ? 'إضافة عنوانك الأول' : 'Add First Address'}</span>
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {customer.savedAddresses.map((addr) => {
                    const govObj = EGYPTIAN_GOVERNORATES.find((g) => g.id === addr.governorate);
                    const cityObj = govObj?.cities.find((c) => c.id === addr.city);

                    return (
                      <div
                        key={addr.id}
                        className={`p-5 rounded-sm border transition-all ${
                          addr.isDefault
                            ? 'border-neutral-900 dark:border-white bg-neutral-50/50 dark:bg-neutral-900/50 shadow-xs'
                            : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-700'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-neutral-900 dark:text-white">
                              {addr.title}
                            </span>
                            {addr.isDefault && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-950">
                                {isAr ? 'افتراضي' : 'Default'}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleOpenEditAddress(addr)}
                              className="text-xs text-neutral-500 hover:text-black dark:hover:text-white transition-colors"
                            >
                              {isAr ? 'تعديل' : 'Edit'}
                            </button>
                            <span className="text-neutral-300 dark:text-neutral-700">|</span>
                            <button
                              onClick={() => deleteAddress(addr.id)}
                              className="text-xs text-neutral-500 hover:text-red-600 transition-colors"
                            >
                              {isAr ? 'حذف' : 'Delete'}
                            </button>
                          </div>
                        </div>

                        <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                          {addr.fullName}
                        </p>
                        <p className="text-xs text-neutral-500 font-mono mt-0.5" dir="ltr">
                          {addr.phone}
                        </p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-2 leading-relaxed">
                          {govObj?.name[locale] || addr.governorate} - {cityObj?.name[locale] || addr.city}
                          <br />
                          {addr.streetAddress}
                        </p>

                        {!addr.isDefault && (
                          <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                            <button
                              onClick={() => setDefaultAddress(addr.id)}
                              className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="h-3 w-3" />
                              <span>{isAr ? 'تعيين كعنوان افتراضي' : 'Set as Default'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Wishlist */}
          {activeTab === 'wishlist' && (
            <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-6 sm:p-8">
              <div className="flex items-center justify-between mb-6 pb-6 border-b border-neutral-100 dark:border-neutral-800">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                    {isAr ? 'قائمة أمنياتك وهداياك المفضلة' : 'My Givora Wishlist'}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    {isAr
                      ? 'الهدايا والبوكسات التي قمت بحفظها للرجوع إليها في أي وقت.'
                      : 'Saved gift items and customizable boxes for future celebrations.'}
                  </p>
                </div>
                <span className="text-xs font-mono font-bold px-2 py-1 rounded-sm bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
                  {wishlistIds.length} {isAr ? 'عنصر' : 'Items'}
                </span>
              </div>

              {isLoadingWishlist ? (
                <div className="py-16 text-center text-xs text-neutral-500 flex flex-col items-center justify-center">
                  <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full mb-3" />
                  <span>{isAr ? 'جاري تحميل قائمة المفضلة...' : 'Loading wishlist...'}</span>
                </div>
              ) : wishlistProducts.length === 0 ? (
                <EmptyState
                  icon={<Heart className="h-8 w-8 text-neutral-400" />}
                  title={isAr ? 'قائمة المفضلة فارغة حالياً' : 'Your wishlist is empty'}
                  description={
                    isAr
                      ? 'تصفح بوكسات الهدايا والتصاميم المخصصة واضغط على رمز القلب لحفظها في قائمتك.'
                      : 'Explore our gift collections and tap the heart icon to save items here.'
                  }
                  action={
                    <Link href={`/${locale}/gift-boxes`}>
                      <Button>{isAr ? 'اكتشف الهدايا' : 'Explore Gifts'}</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
                  {wishlistProducts.map((prod) => {
                    const cover = prod.images?.find((img) => img.isCover) || prod.images?.[0];
                    const name = prod.name[locale] || prod.name.ar || prod.name.en;
                    const slug = prod.slug ? (prod.slug[locale] || prod.slug.ar || prod.slug.en) : prod.id;

                    return (
                      <div
                        key={prod.id}
                        className="group border border-neutral-200 dark:border-neutral-800 rounded-sm overflow-hidden bg-white dark:bg-[#1A1A1A] flex flex-col"
                      >
                        <div className="relative aspect-square bg-neutral-100 dark:bg-neutral-800">
                          {cover?.url ? (
                            <Image
                              src={cover.url}
                              alt={name}
                              fill
                              className="object-cover group-hover:scale-105 transition-transform duration-500"
                              sizes="(max-width: 640px) 100vw, 33vw"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-3xl">🎁</div>
                          )}
                          <button
                            onClick={() => removeFromWishlist(prod.id)}
                            className="absolute top-2 end-2 p-1.5 rounded-full bg-white/90 dark:bg-neutral-900/90 text-red-500 hover:scale-110 transition-transform shadow-xs cursor-pointer"
                            title={isAr ? 'إزالة من المفضلة' : 'Remove from wishlist'}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="p-4 flex-1 flex flex-col justify-between">
                          <div>
                            <Link href={`/${locale}/products/${slug}`}>
                              <h3 className="text-xs font-bold text-neutral-900 dark:text-white line-clamp-1 hover:underline">
                                {name}
                              </h3>
                            </Link>
                            <p className="text-xs font-bold text-neutral-900 dark:text-white font-mono mt-1">
                              {formatPrice(prod.discountedPrice || prod.basePrice, 'EGP', locale)}
                            </p>
                          </div>

                          <div className="pt-3 mt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-2">
                            <Link href={`/${locale}/products/${slug}`} className="flex-1">
                              <Button variant="outline" size="sm" fullWidth>
                                {isAr ? 'عرض التفاصيل' : 'View'}
                              </Button>
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Address Form Modal */}
      <Modal
        isOpen={isAddressModalOpen}
        onClose={() => setIsAddressModalOpen(false)}
        title={editingAddressId ? (isAr ? 'تعديل عنوان التوصيل' : 'Edit Delivery Address') : (isAr ? 'إضافة عنوان توصيل جديد' : 'Add New Delivery Address')}
        size="lg"
      >
        <form onSubmit={handleSaveAddressSubmit} className="space-y-4">
          {addressFormError && (
            <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-sm text-red-600 dark:text-red-400 text-xs font-semibold">
              {addressFormError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={isAr ? 'تسمية العنوان (مثل: المنزل، المكتب)' : 'Address Label'}
              value={addrTitle}
              onChange={(e) => setAddrTitle(e.target.value)}
              placeholder={isAr ? 'المنزل' : 'Home'}
              required
            />
            <Input
              label={isAr ? 'اسم المستلم بالكامل' : 'Recipient Full Name'}
              value={addrFullName}
              onChange={(e) => setAddrFullName(e.target.value)}
              placeholder={isAr ? 'اسم المستلم' : 'Recipient Name'}
              required
            />
          </div>

          <Input
            label={isAr ? 'رقم موبايل المستلم (مصري)' : 'Recipient Egyptian Phone'}
            value={addrPhone}
            onChange={(e) => setAddrPhone(e.target.value)}
            placeholder="010XXXXXXXX"
            dir="ltr"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5">
                {isAr ? 'المحافظة' : 'Governorate'} *
              </label>
              <select
                value={addrGovId}
                onChange={(e) => setAddrGovId(e.target.value)}
                className="w-full h-11 px-3 text-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
                required
              >
                {EGYPTIAN_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name[locale]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5">
                {isAr ? 'المدينة / المركز' : 'City / Center'} *
              </label>
              <select
                value={addrCityId}
                onChange={(e) => setAddrCityId(e.target.value)}
                className="w-full h-11 px-3 text-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
                required
              >
                {addressCities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name[locale]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Input
            label={isAr ? 'اسم الشارع وتفاصيل العنوان' : 'Street & Detailed Address'}
            value={addrStreet}
            onChange={(e) => setAddrStreet(e.target.value)}
            placeholder={isAr ? 'اسم الشارع، علامة مميزة' : 'Street name, landmark'}
            required
          />

          <Input
            label={isAr ? 'رقم العمارة / الطابق / الشقة (اختياري)' : 'Building / Floor / Apt (Optional)'}
            value={addrBuilding}
            onChange={(e) => setAddrBuilding(e.target.value)}
            placeholder={isAr ? 'عمارة 12، الدور 3، شقة 5' : 'Bldg 12, Floor 3, Apt 5'}
          />

          <label className="flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={addrIsDefault}
              onChange={(e) => setAddrIsDefault(e.target.checked)}
              className="accent-black dark:accent-white h-4 w-4 rounded-xs"
            />
            <span>{isAr ? 'تعيين هذا العنوان كعنوان افتراضي لطلباتي القادمة' : 'Set as default address for future orders'}</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-100 dark:border-neutral-800">
            <Button variant="outline" type="button" onClick={() => setIsAddressModalOpen(false)}>
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" isLoading={isSavingAddress}>
              {editingAddressId ? (isAr ? 'حفظ التعديلات' : 'Save Changes') : (isAr ? 'إضافة العنوان' : 'Add Address')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Order Details Modal */}
      {selectedOrderDetails && (
        <Modal
          isOpen={!!selectedOrderDetails}
          onClose={() => setSelectedOrderDetails(null)}
          title={`${isAr ? 'تفاصيل الطلب رقم' : 'Order Details'} #${selectedOrderDetails.orderNumber || selectedOrderDetails.id}`}
          size="xl"
        >
          <div className="space-y-6">
            {/* Status & Date */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-sm gap-3">
              <div>
                <p className="text-[11px] text-neutral-500">{isAr ? 'تاريخ التسجيل' : 'Date Placed'}</p>
                <p className="text-xs font-semibold text-neutral-900 dark:text-white font-mono">
                  {selectedOrderDetails.createdAt ? new Date(selectedOrderDetails.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US') : ''}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-neutral-500">{isAr ? 'حالة الطلب' : 'Status'}</p>
                <span className="inline-block mt-0.5 text-xs font-bold px-2.5 py-0.5 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 font-mono">
                  {({
                    new: isAr ? 'طلب جديد' : 'New',
                    confirmed: isAr ? 'تم التأكيد' : 'Confirmed',
                    preparing: isAr ? 'جاري التجهيز' : 'Preparing',
                    ready_for_shipping: isAr ? 'جاهز للشحن' : 'Ready for Shipping',
                    shipped: isAr ? 'تم الشحن' : 'Shipped',
                    delivered: isAr ? 'تم التسليم' : 'Delivered',
                    cancelled: isAr ? 'ملغي' : 'Cancelled',
                    returned: isAr ? 'مرتجع' : 'Returned',
                  } as Record<string, string>)[selectedOrderDetails.status || 'new'] || selectedOrderDetails.status || (isAr ? 'طلب جديد' : 'New')}
                </span>
              </div>
              <div>
                <p className="text-[11px] text-neutral-500">{isAr ? 'طريقة الدفع' : 'Payment Method'}</p>
                <span className="inline-block mt-0.5 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  {(selectedOrderDetails.paymentMethod as string) === 'cash_on_delivery'
                    ? (isAr ? 'الدفع عند الاستلام' : 'Cash on Delivery')
                    : (selectedOrderDetails.paymentMethod as string) === 'instapay'
                    ? (isAr ? 'إنستاباي InstaPay' : 'InstaPay')
                    : (selectedOrderDetails.paymentMethod as string) === 'wallets'
                    ? (isAr ? 'محفظة إلكترونية' : 'Mobile Wallet')
                    : (selectedOrderDetails.paymentMethod as string) === 'manual_transfer'
                    ? (isAr ? 'تحويل بنكي' : 'Bank Transfer')
                    : selectedOrderDetails.paymentMethod}
                </span>
              </div>
            </div>

            {/* Products List */}
            <div>
              <h4 className="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider mb-3">
                {isAr ? 'المنتجات المطلوبة' : 'Ordered Items'}
              </h4>
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-sm divide-y divide-neutral-100 dark:divide-neutral-800">
                {selectedOrderDetails.items?.map((item: any, i: number) => (
                  <div key={i} className="p-3 sm:p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      {item.productImage ? (
                        <div className="relative w-12 h-12 rounded-xs overflow-hidden bg-neutral-100 dark:bg-neutral-800 shrink-0">
                          <Image src={item.productImage} alt="" fill className="object-cover" />
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-lg shrink-0">
                          🎁
                        </div>
                      )}
                      <div>
                        <p className="text-xs font-bold text-neutral-900 dark:text-white">
                          {typeof item.name === 'object' ? (item.name[locale] || item.name.ar || item.name.en) : item.name}
                        </p>
                        <p className="text-[11px] text-neutral-500 font-mono mt-0.5">
                          {formatPrice(item.unitPrice || 0, 'EGP', locale)} × {item.quantity}
                        </p>
                        {item.customizationSnapshot?.nameToEngrave && (
                          <p className="text-[10px] text-neutral-500 mt-0.5">
                            {isAr ? 'حفر بالاسم: ' : 'Engraved: '}
                            <span className="font-semibold text-neutral-900 dark:text-white">{item.customizationSnapshot.nameToEngrave}</span>
                          </p>
                        )}
                        {item.customizationSnapshot?.uploadedImages?.length > 0 && (
                          <p className="text-[10px] text-neutral-500 mt-0.5">
                            {isAr ? 'صور مرفقة للطباعة: ' : 'Uploaded photos: '}
                            <span className="font-semibold text-neutral-900 dark:text-white">
                              {item.customizationSnapshot.uploadedImages.length} {isAr ? 'صور' : 'photos'}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                    <p className="text-xs font-bold text-neutral-900 dark:text-white font-mono shrink-0">
                      {formatPrice((item.unitPrice || 0) * item.quantity, 'EGP', locale)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Shipping Address Details */}
            {selectedOrderDetails.shippingAddress && (
              <div className="p-4 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-sm">
                <h4 className="text-xs font-bold text-neutral-900 dark:text-white mb-2">
                  {isAr ? 'عنوان التوصيل المسجل بالطلب' : 'Delivery Address'}
                </h4>
                <p className="text-xs text-neutral-800 dark:text-neutral-200 font-semibold">
                  {selectedOrderDetails.shippingAddress.fullName}
                </p>
                <p className="text-xs text-neutral-500 font-mono mt-0.5" dir="ltr">
                  {selectedOrderDetails.shippingAddress.phone}
                </p>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                  {selectedOrderDetails.shippingAddress.governorateName} - {selectedOrderDetails.shippingAddress.cityName}
                  <br />
                  {selectedOrderDetails.shippingAddress.street}
                  {selectedOrderDetails.shippingAddress.buildingNumber ? (isAr ? ` - عمارة ${selectedOrderDetails.shippingAddress.buildingNumber}` : ` - Bldg ${selectedOrderDetails.shippingAddress.buildingNumber}`) : ''}
                  {selectedOrderDetails.shippingAddress.apartmentNumber ? (isAr ? ` - شقة ${selectedOrderDetails.shippingAddress.apartmentNumber}` : ` - Apt ${selectedOrderDetails.shippingAddress.apartmentNumber}`) : ''}
                </p>
              </div>
            )}

            {/* Price Summary Breakdown */}
            <div className="p-4 border border-neutral-200 dark:border-neutral-800 rounded-sm space-y-2 text-xs">
              <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                <span>{isAr ? 'المجموع الفرعي' : 'Subtotal'}</span>
                <span className="font-mono">{formatPrice(selectedOrderDetails.subtotal || 0, 'EGP', locale)}</span>
              </div>
              <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                <span>{isAr ? 'رسوم الشحن' : 'Shipping'}</span>
                <span className="font-mono">{formatPrice(selectedOrderDetails.shippingAmount || 0, 'EGP', locale)}</span>
              </div>
              {selectedOrderDetails.discountAmount ? (
                <div className="flex justify-between text-emerald-600">
                  <span>{isAr ? 'الخصم' : 'Discount'}</span>
                  <span className="font-mono">-{formatPrice(selectedOrderDetails.discountAmount, 'EGP', locale)}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-sm font-bold text-neutral-900 dark:text-white pt-2 border-t border-neutral-100 dark:border-neutral-800">
                <span>{isAr ? 'الإجمالي النهائي' : 'Total'}</span>
                <span className="font-mono">{formatPrice(selectedOrderDetails.total || 0, 'EGP', locale)}</span>
              </div>
            </div>

            {/* Close button */}
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setSelectedOrderDetails(null)}>
                {isAr ? 'إغلاق' : 'Close'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
