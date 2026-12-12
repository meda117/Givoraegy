'use client';
import { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Truck,
  Wallet,
  ShieldCheck,
  MessageCircle,
  Copy,
  Check,
  AlertCircle,
  Clock,
  MapPin,
  FileCheck,
  Edit2,
  Search,
  Gift,
  ArrowRight,
  Lock,
  Upload,
  Trash2,
  SlidersHorizontal,
  Printer,
  Phone,
  ExternalLink,
  Download,
  Maximize2,
  X,
  Share2,
  Smartphone,
  Banknote,
} from 'lucide-react';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { ReceiptUploader } from './receipt-uploader';
import { OrderStatusTracker } from '@/components/store/track/order-status-tracker';
import { generateOrderNumber, formatPrice, isValidEgyptianPhone } from '@/lib/utils';
import {
  trackPixelInitiateCheckout,
  trackPixelAddShippingInfo,
  trackPixelAddPaymentInfo,
  trackPixelPurchase,
  getPurchaseEventId,
} from '@/lib/marketing/pixels';
import { getAttributionSnapshot } from '@/lib/marketing/attribution';
import {
  ABANDONED_CART_STORAGE_KEY,
  getOrCreateAbandonedCartId,
} from '@/components/store/analytics/abandoned-cart-tracker';
import { useCartStore } from '@/lib/store/cart';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import {
  mergePaymentSettings,
  listenPaymentSettings,
  type PaymentSettings,
} from '@/lib/payment/config';
import {
  resolveShippingConfig,
  listenShippingConfig,
  type ShippingSettingsDoc,
  type ResolvedShippingConfig,
} from '@/lib/shipping/config';
import type { Locale, LocalizedString } from '@/types';

export interface PlacedOrderItemSnapshot {
  id: string;
  productId: string;
  name: LocalizedString | string;
  slug: string;
  productImage?: string;
  productType?: string;
  unitPrice: number;
  customizationPrice: number;
  quantity: number;
  totalPrice: number;
  customizationSnapshot?: {
    uploadedImages?: Array<{ url: string; fileName?: string; fileId?: string }>;
    nameToEngrave?: string;
    customerText?: string;
    engravingDate?: string;
    selectedColor?: string;
    selectedSize?: string;
    selectedShape?: string;
    selectedMaterial?: string;
    specialInstructions?: string;
    [key: string]: any;
  };
  selectedVariants?: Array<{ label: LocalizedString | string; value: LocalizedString | string }>;
}

export interface PlacedOrderSnapshot {
  orderNumber: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  customerWhatsApp: string;
  customerEmail: string;
  recipientName?: string;
  giftMessage?: string;
  orderNotes?: string;
  paymentMethod: 'cash_on_delivery' | 'instapay' | 'wallets' | 'manual_transfer';
  paymentMethodLabel: string;
  isCodWithAdvance: boolean;
  subtotal: number;
  shippingFee: number;
  discountAmount: number;
  total: number;
  advanceAmountRequired: number;
  remainingDueOnDelivery: number;
  shippingAddress: {
    governorateName: string;
    cityName: string;
    districtName?: string;
    street: string;
    buildingNumber?: string;
    floor?: string;
    apartmentNumber?: string;
    landmark?: string;
  };
  deliveryEstimateDays: { min: number; max: number };
  items: PlacedOrderItemSnapshot[];
  paymentReceipt?: {
    url: string;
    fileName: string;
    transferMethod?: string;
    walletProvider?: string;
    uploadedAt?: string;
  } | null;
}

function buildCheckoutSchema(isAr: boolean) {
  return z.object({
    fullName: z.string().min(2, isAr ? 'الاسم مطلوب بالكامل' : 'Full name is required'),
    phone: z.string().refine(isValidEgyptianPhone, {
      message: isAr
        ? 'رقم الموبايل لازم يكون رقم مصري صحيح (010، 011، 012، 015)'
        : 'Please enter a valid Egyptian mobile number (010, 011, 012, 015)',
    }),
    useSameWhatsApp: z.boolean(),
    whatsappNumber: z.string().optional(),
    email: z.string().email(isAr ? 'بريد إلكتروني غير صالح' : 'Invalid email address').optional().or(z.literal('')),
    governorateId: z.string().min(1, isAr ? 'اختار المحافظة' : 'Please select a governorate'),
    cityId: z.string().min(1, isAr ? 'اختار المدينة أو المركز' : 'Please select a city or district'),
    districtId: z.string().optional(),
    street: z.string().min(5, isAr ? 'اكتب اسم الشارع بالتفصيل' : 'Please enter your street address'),
    buildingNumber: z.string().optional(),
    floor: z.string().optional(),
    apartmentNumber: z.string().optional(),
    landmark: z.string().optional(),
    recipientName: z.string().optional(),
    giftMessage: z.string().optional(),
    orderNotes: z.string().optional(),
    paymentMethod: z.enum(['cash_on_delivery', 'instapay', 'wallets', 'manual_transfer']),
  }).refine((data) => {
    if (!data.useSameWhatsApp && data.whatsappNumber) {
      return isValidEgyptianPhone(data.whatsappNumber);
    }
    return true;
  }, {
    message: isAr ? 'رقم الواتساب غير صحيح' : 'Invalid WhatsApp number',
    path: ['whatsappNumber'],
  });
}

type CheckoutFormData = z.infer<ReturnType<typeof buildCheckoutSchema>>;

interface CheckoutClientProps {
  locale: Locale;
  initialPaymentDoc?: Partial<PaymentSettings> | null;
  initialShippingDoc?: ShippingSettingsDoc | null;
  initialGlobalDoc?: Record<string, any> | null;
}

export function CheckoutClient({
  locale,
  initialPaymentDoc,
  initialShippingDoc,
  initialGlobalDoc,
}: CheckoutClientProps) {
  const isAr = locale === 'ar';
  const { customer, firebaseUser, openAuthModal, updateProfile } = useCustomerAuth();
  const {
    isStandalone,
    deviceId,
    eligibilityDenialReason,
    isEligibleForAppFreeShipping,
    appFirstOrderPromoEnabled,
    recheckEligibility,
    markAppFreeShippingUsed,
    triggerInstall,
  } = usePwa();
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [paymentMethodChosen, setPaymentMethodChosen] = useState(false);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [showOptionalGiftNotes, setShowOptionalGiftNotes] = useState(false);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(() =>
    mergePaymentSettings(initialPaymentDoc)
  );
  const [shippingConfig, setShippingConfig] = useState<ResolvedShippingConfig>(() =>
    resolveShippingConfig(initialShippingDoc)
  );
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [orderNumber, setOrderNumber] = useState('');
  const [placedOrder, setPlacedOrder] = useState<PlacedOrderSnapshot | null>(null);
  const [isReceiptCopied, setIsReceiptCopied] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [citySearchQuery, setCitySearchQuery] = useState('');

  // Abandoned cart recovery & live capture state
  const abandonedCartIdRef = useRef<string>('');
  const isRecoveredSessionRef = useRef<boolean>(false);
  const orderSubmittedRef = useRef<boolean>(false);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRecoveredCityRef = useRef<{ cityId?: string; districtId?: string } | null>(null);
  const lastCapturedHashRef = useRef<string>('');
  const latestPayloadRef = useRef<Record<string, any> | null>(null);
  const [recoveredBannerName, setRecoveredBannerName] = useState<string | null>(null);
  const [isRecoveringCart, setIsRecoveringCart] = useState(false);

  // Store support contact settings (hydrated via SSR + synced live from Firestore)
  const [storeContact, setStoreContact] = useState<{
    whatsapp: string;
    contactPhone: string;
    siteNameAr: string;
    siteNameEn: string;
  }>({
    whatsapp: initialGlobalDoc?.whatsapp || initialGlobalDoc?.contactPhone || '01026027582',
    contactPhone: initialGlobalDoc?.contactPhone || initialGlobalDoc?.whatsapp || '01026027582',
    siteNameAr: initialGlobalDoc?.siteNameAr || 'جيفورا',
    siteNameEn: initialGlobalDoc?.siteNameEn || 'Givora',
  });

  // Advance shipping transfer choice for COD
  const [codAdvanceMethod, setCodAdvanceMethod] = useState<'instapay' | 'wallet'>('instapay');
  const [selectedWalletId, setSelectedWalletId] = useState<string>(() => {
    const initial = mergePaymentSettings(initialPaymentDoc);
    const firstActive = initial.wallets.walletsList.find((w) => w.isActive !== false && w.number?.trim());
    return firstActive?.id || initial.wallets.walletsList[0]?.id || 'w1';
  });

  // Uploaded receipt state
  const [receipt, setReceipt] = useState<{
    url: string;
    fileId: string;
    fileName: string;
    size: number;
  } | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const receiptSectionRef = useRef<HTMLDivElement | null>(null);

  // Customer custom uploads & text per item during checkout
  const [itemCustomizations, setItemCustomizations] = useState<
    Record<string, {
      uploadedImages: Array<{ url: string; fileName: string; fileId?: string }>;
      engravingText: string;
      engravingDate?: string;
    }>
  >({});
  const [uploadingItemIds, setUploadingItemIds] = useState<Record<string, boolean>>({});
  const [liveOrderStatus, setLiveOrderStatus] = useState<string>('new');
  const [liveOrderUpdatedAt, setLiveOrderUpdatedAt] = useState<string>('');
  const [livePaymentVerification, setLivePaymentVerification] = useState<string | null>(null);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);

  // Fire InitiateCheckout once on mount across Meta / TikTok / Google Pixels
  useEffect(() => {
    try {
      const store = useCartStore.getState();
      if (store.items.length > 0) {
        trackPixelInitiateCheckout(
          store.items.map((it) => ({
            id: it.productId,
            name:
              typeof it.productName === 'object'
                ? it.productName?.ar || it.productName?.en || 'منتج جيفورا'
                : String(it.productName || 'منتج جيفورا'),
            price: (Number(it.unitPrice) || 0) + (Number(it.customizationPrice) || 0),
            quantity: Number(it.quantity) || 1,
          })),
          store.getSubtotal()
        );
      }
    } catch {}
  }, []);

  // Real-time Firestore subscriptions for payment methods, shipping/governorates, and global store info
  useEffect(() => {
    const unsubPayment = listenPaymentSettings((res) => {
      setPaymentSettings(res);
    });

    const unsubShipping = listenShippingConfig((cfg) => {
      setShippingConfig(cfg);
    });

    const unsubGlobal = onSnapshot(
      doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setStoreContact({
            whatsapp: data.whatsapp || data.contactPhone || '01026027582',
            contactPhone: data.contactPhone || data.whatsapp || '01026027582',
            siteNameAr: data.siteNameAr || 'جيفورا',
            siteNameEn: data.siteNameEn || 'Givora',
          });
        }
      },
      (err) => {
        console.warn('Failed to listen to store settings:', err);
      }
    );

    return () => {
      unsubPayment();
      unsubShipping();
      unsubGlobal();
    };
  }, []);

  const initialDefaultGov = shippingConfig.activeGovernorates[0];
  const initialDefaultPayment: 'cash_on_delivery' | 'instapay' | 'wallets' = paymentSettings.cod.isEnabled
    ? 'cash_on_delivery'
    : paymentSettings.instapay.isEnabled
    ? 'instapay'
    : 'wallets';

  const checkoutSchema = useMemo(() => buildCheckoutSchema(isAr), [isAr]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutFormData>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      paymentMethod: initialDefaultPayment,
      useSameWhatsApp: true,
      governorateId: initialDefaultGov?.id || 'cairo',
      cityId: initialDefaultGov?.cities?.[0]?.id || 'nasr-city',
    },
  });

  const selectedGovId = watch('governorateId');
  const selectedCityId = watch('cityId');
  const selectedDistrictId = watch('districtId');
  const useSameWhatsApp = watch('useSameWhatsApp');
  const phoneValue = watch('phone');
  const whatsappNumberValue = watch('whatsappNumber');
  const emailValue = watch('email');
  const selectedPaymentMethod = watch('paymentMethod');
  const fullNameValue = watch('fullName');
  const streetValue = watch('street');
  const buildingNumberValue = watch('buildingNumber');
  const floorValue = watch('floor');
  const apartmentNumberValue = watch('apartmentNumber');
  const landmarkValue = watch('landmark');
  const giftMessageValue = watch('giftMessage');
  const recipientNameValue = watch('recipientName');
  const orderNotesValue = watch('orderNotes');

  // Active governorates list (live from Admin Shipping settings — disabled governorates excluded)
  const availableGovernorates = shippingConfig.activeGovernorates;

  // Live 6-signal anti-abuse eligibility recheck whenever phone, WhatsApp, email, or delivery address changes!
  useEffect(() => {
    if (!isStandalone || !customer?.uid) return;
    const cleanPhone = (phoneValue || '').replace(/\D/g, '');
    const cleanWa = (whatsappNumberValue || '').replace(/\D/g, '');
    if (cleanPhone.length < 10 && cleanWa.length < 10 && !streetValue && !emailValue) return;

    const timer = setTimeout(() => {
      recheckEligibility({
        phone: phoneValue || '',
        whatsapp: useSameWhatsApp ? phoneValue || '' : whatsappNumberValue || '',
        email: emailValue || customer?.email || '',
        governorateId: selectedGovId || '',
        cityId: selectedCityId || '',
        street: streetValue || '',
        buildingNumber: buildingNumberValue || '',
      });
    }, 550);
    return () => clearTimeout(timer);
  }, [
    isStandalone,
    customer?.uid,
    customer?.email,
    phoneValue,
    whatsappNumberValue,
    useSameWhatsApp,
    emailValue,
    selectedGovId,
    selectedCityId,
    streetValue,
    buildingNumberValue,
    recheckEligibility,
  ]);

  // Auto-switch governorate if admin disables the currently selected one
  useEffect(() => {
    if (availableGovernorates.length > 0 && !availableGovernorates.some((g) => g.id === selectedGovId)) {
      setValue('governorateId', availableGovernorates[0].id, { shouldValidate: false });
    }
  }, [availableGovernorates, selectedGovId, setValue]);

  // Active wallets filtered from live Admin Payment settings
  const activeWallets = useMemo(
    () => (paymentSettings.wallets.walletsList || []).filter((w) => w.isActive !== false && w.number?.trim()),
    [paymentSettings.wallets.walletsList]
  );

  // Keep selected payment method, advance channel, and selected wallet in sync with live Admin settings
  useEffect(() => {
    const canCod = paymentSettings.cod.isEnabled;
    const canInsta = paymentSettings.instapay.isEnabled;
    const canWallets = paymentSettings.wallets.isEnabled && activeWallets.length > 0;

    if (selectedPaymentMethod === 'cash_on_delivery' && !canCod) {
      if (canInsta) setValue('paymentMethod', 'instapay');
      else if (canWallets) setValue('paymentMethod', 'wallets');
    } else if (selectedPaymentMethod === 'instapay' && !canInsta) {
      if (canCod) setValue('paymentMethod', 'cash_on_delivery');
      else if (canWallets) setValue('paymentMethod', 'wallets');
    } else if (selectedPaymentMethod === 'wallets' && !canWallets) {
      if (canCod) setValue('paymentMethod', 'cash_on_delivery');
      else if (canInsta) setValue('paymentMethod', 'instapay');
    }

    if (codAdvanceMethod === 'instapay' && !canInsta && canWallets) {
      setCodAdvanceMethod('wallet');
    } else if (codAdvanceMethod === 'wallet' && !canWallets && canInsta) {
      setCodAdvanceMethod('instapay');
    }

    if (activeWallets.length > 0 && !activeWallets.some((w) => w.id === selectedWalletId)) {
      setSelectedWalletId(activeWallets[0].id);
    }
  }, [paymentSettings, activeWallets, selectedPaymentMethod, codAdvanceMethod, selectedWalletId, setValue]);

  // Find active governorate details (with live Admin shipping fee & delivery days)
  const activeGovernorate = useMemo(() => {
    return availableGovernorates.find((g) => g.id === selectedGovId) || availableGovernorates[0];
  }, [availableGovernorates, selectedGovId]);

  // Cities for the selected governorate
  const cities = useMemo(() => activeGovernorate?.cities || [], [activeGovernorate]);

  // Auto-reset city when governorate changes to prevent stale selections (preserving recovered city if pending)
  useEffect(() => {
    if (cities.length > 0) {
      if (pendingRecoveredCityRef.current?.cityId) {
        const wantedCity = pendingRecoveredCityRef.current.cityId;
        const wantedDistrict = pendingRecoveredCityRef.current.districtId || '';
        if (cities.some((c) => c.id === wantedCity)) {
          setValue('cityId', wantedCity, { shouldValidate: false });
          if (wantedDistrict) setValue('districtId', wantedDistrict, { shouldValidate: false });
          pendingRecoveredCityRef.current = null;
          return;
        }
      }
      const exists = cities.some((c) => c.id === selectedCityId);
      if (!exists) {
        setValue('cityId', cities[0].id, { shouldValidate: true });
        setValue('districtId', '');
      }
    }
  }, [selectedGovId, cities, selectedCityId, setValue]);

  // Auto-fill from authenticated customer profile and saved default address
  useEffect(() => {
    if (customer) {
      if (customer.displayName) setValue('fullName', customer.displayName);
      if (customer.phone) setValue('phone', customer.phone);
      if (customer.email) setValue('email', customer.email);

      const defaultAddr = customer.savedAddresses?.find((a) => a.isDefault) || customer.savedAddresses?.[0];
      if (defaultAddr) {
        if (defaultAddr.fullName) setValue('fullName', defaultAddr.fullName);
        if (defaultAddr.phone) setValue('phone', defaultAddr.phone);
        if (defaultAddr.governorate) setValue('governorateId', defaultAddr.governorate);
        if (defaultAddr.city) setValue('cityId', defaultAddr.city);
        if (defaultAddr.streetAddress) setValue('street', defaultAddr.streetAddress);
      }
    }
  }, [customer, setValue]);

  // Filtered cities based on quick search
  const filteredCities = useMemo(() => {
    if (!citySearchQuery.trim()) return cities;
    const q = citySearchQuery.trim().toLowerCase();
    return cities.filter(
      (c) =>
        c.name.ar.toLowerCase().includes(q) ||
        c.name.en.toLowerCase().includes(q)
    );
  }, [cities, citySearchQuery]);

  // Find active city details
  const activeCity = useMemo(() => {
    return cities.find((c) => c.id === selectedCityId) || cities[0];
  }, [cities, selectedCityId]);

  const districts = activeCity?.districts || [];

  const cartItems = useCartStore((s) => s.items);
  const setCartItems = useCartStore((s) => s.setItems);
  const cartGiftMessage = useCartStore((s) => s.giftMessage);
  const setCartGiftMessage = useCartStore((s) => s.setGiftMessage);
  const cartHidePrice = useCartStore((s) => s.hidePrice);
  const setCartHidePrice = useCartStore((s) => s.setHidePrice);
  const couponCode = useCartStore((s) => s.couponCode);
  const applyCoupon = useCartStore((s) => s.applyCoupon);
  const discountAmount = useCartStore((s) => s.discountAmount);
  const clearCart = useCartStore((s) => s.clearCart);

  // Cart pricing calculation
  const subtotal = useMemo(() => {
    return cartItems.reduce(
      (acc, it) => acc + ((it.unitPrice || 0) + (it.customizationPrice || 0)) * it.quantity,
      0
    );
  }, [cartItems]);

  // Re-verify app first-order eligibility if shopper enters a valid Egyptian phone number
  useEffect(() => {
    if (customer?.uid && isStandalone && phoneValue && isValidEgyptianPhone(phoneValue)) {
      recheckEligibility(phoneValue);
    }
  }, [customer?.uid, isStandalone, phoneValue, recheckEligibility]);

  const isStoreFreeShipping = shippingConfig.freeShippingEnabled && subtotal >= shippingConfig.globalThreshold;
  const isFreeShipping = isStoreFreeShipping || isEligibleForAppFreeShipping;
  const govFee = typeof activeGovernorate?.shippingFee === 'number' ? activeGovernorate.shippingFee : 50;
  const shippingFee = isFreeShipping ? 0 : govFee;
  const total = Math.max(0, subtotal + shippingFee - (discountAmount || 0));

  // ── 1. Initialize Abandoned Cart Session ID OR Restore from ?recover=<cartId> ──
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const recoverId = params.get('recover')?.trim();

    if (recoverId && recoverId.length >= 16) {
      abandonedCartIdRef.current = recoverId;
      isRecoveredSessionRef.current = true;
      try {
        localStorage.setItem(ABANDONED_CART_STORAGE_KEY, recoverId);
      } catch (_) {}

      setIsRecoveringCart(true);
      (async () => {
        try {
          let recovered: any = null;
          const res = await fetch(`/api/abandoned-carts?id=${encodeURIComponent(recoverId)}`);
          if (res.ok) {
            const json = await res.json();
            if (json?.success && json?.cart) recovered = json.cart;
          }
          if (!recovered) {
            const snap = await getDoc(doc(db, COLLECTIONS.ABANDONED_CARTS, recoverId));
            if (snap.exists()) recovered = { ...snap.data(), id: snap.id };
          }

          if (recovered) {
            if (Array.isArray(recovered.items) && recovered.items.length > 0) {
              setCartItems(recovered.items);
              // Restore any per-item customization uploads/engraving texts
              const restoredCust: Record<string, any> = {};
              for (const it of recovered.items) {
                const snap = it?.customizationSnapshot;
                if (snap && (snap.uploadedImages?.length || snap.nameToEngrave || snap.customerText || snap.engravingDate)) {
                  restoredCust[it.id] = {
                    uploadedImages: snap.uploadedImages || [],
                    engravingText: snap.nameToEngrave || snap.customerText || '',
                    engravingDate: snap.engravingDate || '',
                  };
                }
              }
              if (Object.keys(restoredCust).length > 0) {
                setItemCustomizations(restoredCust);
              }
            }

            if (recovered.customerName) setValue('fullName', recovered.customerName);
            if (recovered.phone) setValue('phone', recovered.phone);
            if (typeof recovered.useSameWhatsApp === 'boolean') setValue('useSameWhatsApp', recovered.useSameWhatsApp);
            if (recovered.whatsapp) setValue('whatsappNumber', recovered.whatsapp);
            if (recovered.email) setValue('email', recovered.email);
            if (recovered.governorateId) {
              pendingRecoveredCityRef.current = {
                cityId: recovered.cityId || '',
                districtId: recovered.districtId || '',
              };
              setValue('governorateId', recovered.governorateId);
            }
            if (recovered.street) setValue('street', recovered.street);
            if (recovered.buildingNumber) setValue('buildingNumber', recovered.buildingNumber);
            if (recovered.floor) setValue('floor', recovered.floor);
            if (recovered.apartmentNumber) setValue('apartmentNumber', recovered.apartmentNumber);
            if (recovered.landmark) setValue('landmark', recovered.landmark);
            if (recovered.recipientName) setValue('recipientName', recovered.recipientName);
            if (recovered.giftMessage) {
              setValue('giftMessage', recovered.giftMessage);
              setCartGiftMessage(recovered.giftMessage);
            }
            if (recovered.orderNotes) setValue('orderNotes', recovered.orderNotes);
            if (typeof recovered.hidePrice === 'boolean') setCartHidePrice(recovered.hidePrice);
            if (recovered.couponCode && recovered.discountAmount) {
              applyCoupon(recovered.couponCode, Number(recovered.discountAmount) || 0);
            }
            if (
              recovered.paymentMethod &&
              ['cash_on_delivery', 'instapay', 'wallets', 'manual_transfer'].includes(recovered.paymentMethod)
            ) {
              setValue('paymentMethod', recovered.paymentMethod);
            }
            setRecoveredBannerName(recovered.customerName || '');
          }
        } catch (err) {
          console.warn('Failed to recover abandoned cart:', err);
        } finally {
          setIsRecoveringCart(false);
        }
      })();
      return;
    }

    // Normal checkout session: reuse or generate an unguessable session cart ID
    abandonedCartIdRef.current = getOrCreateAbandonedCartId();
  }, [setCartItems, setValue, setCartGiftMessage, setCartHidePrice, applyCoupon]);

  // ── 2. Auto-Capture Abandoned Checkout Data (Debounced + Keepalive + SendBeacon on Tab Close) ──
  useEffect(() => {
    if (orderSuccess || orderSubmittedRef.current || cartItems.length === 0) {
      latestPayloadRef.current = null;
      if (captureTimerRef.current) {
        clearTimeout(captureTimerRef.current);
        captureTimerRef.current = null;
      }
      return;
    }

    const cleanName = (fullNameValue || customer?.displayName || '').trim();
    const cleanPhone = (phoneValue || customer?.phone || '').trim();
    const cleanWa = useSameWhatsApp ? cleanPhone : (whatsappNumberValue || customer?.whatsappNumber || cleanPhone).trim();
    const cleanEmail = (emailValue || customer?.email || '').trim();

    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const waDigits = cleanWa.replace(/\D/g, '');
    const hasContactLead =
      phoneDigits.length >= 5 ||
      waDigits.length >= 5 ||
      cleanName.length >= 2 ||
      cleanEmail.includes('@') ||
      Boolean(customer?.uid);

    if (!hasContactLead) return;

    if (!abandonedCartIdRef.current || abandonedCartIdRef.current.length < 16) {
      abandonedCartIdRef.current = getOrCreateAbandonedCartId();
    }
    if (!abandonedCartIdRef.current) return;

    // Merge any in-progress customization inputs/images into captured cart items
    const enrichedItems = cartItems.map((it) => {
      const cust = itemCustomizations[it.id];
      if (!cust) return it;
      return {
        ...it,
        customizationSnapshot: {
          ...(it.customizationSnapshot || {}),
          ...(cust.uploadedImages?.length ? { uploadedImages: cust.uploadedImages } : {}),
          ...(cust.engravingText ? { nameToEngrave: cust.engravingText, customerText: cust.engravingText } : {}),
          ...(cust.engravingDate ? { engravingDate: cust.engravingDate } : {}),
        },
      };
    });

    const activeDistrictObj = districts.find((d) => d.id === selectedDistrictId);

    const payload = {
      id: abandonedCartIdRef.current,
      status: 'abandoned',
      customerId: customer?.uid || '',
      customerName: cleanName,
      phone: cleanPhone,
      whatsapp: cleanWa,
      useSameWhatsApp,
      email: cleanEmail,
      governorateId: selectedGovId || '',
      governorateName: activeGovernorate?.name?.ar || '',
      cityId: selectedCityId || '',
      cityName: activeCity?.name?.ar || '',
      districtId: selectedDistrictId || '',
      districtName: activeDistrictObj?.name?.ar || selectedDistrictId || '',
      street: (streetValue || '').trim(),
      buildingNumber: (buildingNumberValue || '').trim(),
      floor: (floorValue || '').trim(),
      apartmentNumber: (apartmentNumberValue || '').trim(),
      landmark: (landmarkValue || '').trim(),
      recipientName: (recipientNameValue || '').trim(),
      giftMessage: (giftMessageValue || cartGiftMessage || '').trim(),
      orderNotes: (orderNotesValue || '').trim(),
      hidePrice: cartHidePrice,
      paymentMethod: selectedPaymentMethod || 'cash_on_delivery',
      couponCode: couponCode || '',
      discountAmount: discountAmount || 0,
      items: enrichedItems,
      subtotal,
      shippingFee,
      total,
      locale,
      currentStep,
    };

    latestPayloadRef.current = payload;
    const hash = JSON.stringify(payload);
    if (hash === lastCapturedHashRef.current) return;

    const timer = setTimeout(() => {
      if (orderSubmittedRef.current) return;
      fetch('/api/abandoned-carts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: hash,
        keepalive: true,
      })
        .then((res) => {
          if (res.ok) {
            lastCapturedHashRef.current = hash;
          }
        })
        .catch(() => {});
    }, 750);
    captureTimerRef.current = timer;

    return () => {
      clearTimeout(timer);
      if (captureTimerRef.current === timer) captureTimerRef.current = null;
    };
  }, [
    orderSuccess,
    cartItems,
    itemCustomizations,
    fullNameValue,
    phoneValue,
    whatsappNumberValue,
    useSameWhatsApp,
    emailValue,
    selectedGovId,
    selectedCityId,
    selectedDistrictId,
    streetValue,
    buildingNumberValue,
    floorValue,
    apartmentNumberValue,
    landmarkValue,
    recipientNameValue,
    giftMessageValue,
    orderNotesValue,
    selectedPaymentMethod,
    currentStep,
    subtotal,
    shippingFee,
    total,
    couponCode,
    discountAmount,
    cartGiftMessage,
    cartHidePrice,
    activeGovernorate,
    activeCity,
    districts,
    customer,
    locale,
  ]);

  // Guaranteed flush when the user closes or switches away from the checkout tab
  useEffect(() => {
    const flushOnLeave = () => {
      const payload = latestPayloadRef.current;
      if (!payload || orderSuccess || orderSubmittedRef.current) return;
      const serialized = JSON.stringify(payload);
      if (serialized === lastCapturedHashRef.current) return;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const ok = navigator.sendBeacon(
            '/api/abandoned-carts',
            new Blob([serialized], { type: 'application/json' })
          );
          if (ok) lastCapturedHashRef.current = serialized;
        }
      } catch (_) {}
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushOnLeave();
    };

    window.addEventListener('pagehide', flushOnLeave);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', flushOnLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [orderSuccess]);

  const markAbandonedCartRecovered = (completedOrderNum: string) => {
    const id = abandonedCartIdRef.current;
    latestPayloadRef.current = null;
    orderSubmittedRef.current = true;
    if (captureTimerRef.current) {
      clearTimeout(captureTimerRef.current);
      captureTimerRef.current = null;
    }
    if (id && id.length >= 16) {
      fetch('/api/abandoned-carts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          recoveredOrderNumber: completedOrderNum,
          wasRecoveredSession: isRecoveredSessionRef.current,
        }),
        keepalive: true,
      }).catch(() => {});
    }
    try {
      localStorage.removeItem(ABANDONED_CART_STORAGE_KEY);
    } catch (_) {}
    abandonedCartIdRef.current = '';
  };

  // Determine advance payment requirement
  const isCodWithAdvance = selectedPaymentMethod === 'cash_on_delivery' && paymentSettings.cod.requireAdvanceShipping && shippingFee > 0;
  const requiresTransferReceipt =
    isCodWithAdvance || selectedPaymentMethod === 'instapay' || selectedPaymentMethod === 'wallets';
  const advanceAmountRequired = isCodWithAdvance
    ? shippingFee
    : (selectedPaymentMethod === 'instapay' || selectedPaymentMethod === 'wallets' ? total : 0);
  const remainingDueOnDelivery = isCodWithAdvance ? Math.max(0, total - shippingFee) : (selectedPaymentMethod === 'cash_on_delivery' ? total : 0);

  const activeWallet = activeWallets.find((w) => w.id === selectedWalletId) || activeWallets[0];

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  // Check customizable items in cart
  const customizableItems = useMemo(() => {
    return cartItems.filter((it) => {
      const snap = it.customizationSnapshot;
      return !!(
        snap?.isPrintable ||
        snap?.isEngravable ||
        it.productType === 'printed' ||
        it.productType === 'engraved' ||
        (it as any).isPrintable ||
        (it as any).isEngravable
      );
    });
  }, [cartItems]);

  const handleItemImageUpload = async (
    itemId: string,
    maxAllowed: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const currentImages = itemCustomizations[itemId]?.uploadedImages || [];
    if (currentImages.length >= maxAllowed) {
      alert(isAr ? `الحد الأقصى لرفع الصور لهذا المنتج هو ${maxAllowed} صور` : `Maximum ${maxAllowed} images allowed`);
      return;
    }

    setUploadingItemIds((prev) => ({ ...prev, [itemId]: true }));
    try {
      const file = files[0];
      const { uploadToImageKit } = await import('@/lib/imagekit/service');
      const uploaded = await uploadToImageKit(
        file,
        '/givora/customizations',
        `order-${Date.now()}-${file.name}`,
        { maxDimension: 1400, quality: 0.8 }
      );

      setItemCustomizations((prev) => ({
        ...prev,
        [itemId]: {
          uploadedImages: [
            ...(prev[itemId]?.uploadedImages || []),
            { url: uploaded.url, fileName: file.name, fileId: uploaded.fileId },
          ],
          engravingText: prev[itemId]?.engravingText || '',
          engravingDate: prev[itemId]?.engravingDate || '',
        },
      }));
    } catch (err) {
      console.warn('Image upload error:', err);
    } finally {
      setUploadingItemIds((prev) => ({ ...prev, [itemId]: false }));
      e.target.value = '';
    }
  };

  const handleRemoveItemImage = (itemId: string, index: number) => {
    setItemCustomizations((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        uploadedImages: (prev[itemId]?.uploadedImages || []).filter((_, i) => i !== index),
        engravingText: prev[itemId]?.engravingText || '',
      },
    }));
  };

  const handleItemEngravingChange = (itemId: string, text: string) => {
    setItemCustomizations((prev) => ({
      ...prev,
      [itemId]: {
        uploadedImages: prev[itemId]?.uploadedImages || [],
        engravingText: text,
        engravingDate: prev[itemId]?.engravingDate || '',
      },
    }));
  };

  // Step 1 -> Step 2 validation handler
  const handleProceedToPayment = async () => {
    const valid = await trigger([
      'fullName',
      'phone',
      'governorateId',
      'cityId',
      'street',
      ...(useSameWhatsApp ? [] : (['whatsappNumber'] as const)),
    ]);
    if (valid) {
      try {
        trackPixelAddShippingInfo(
          cartItems.map((it) => ({
            id: it.productId,
            name:
              typeof it.productName === 'object'
                ? it.productName?.ar || it.productName?.en || 'منتج جيفورا'
                : String(it.productName || 'منتج جيفورا'),
            price: (Number(it.unitPrice) || 0) + (Number(it.customizationPrice) || 0),
            quantity: Number(it.quantity) || 1,
          })),
          total,
          activeGovernorate?.name?.ar || selectedGovId || 'standard',
          couponCode || undefined
        );
      } catch {}
      setPaymentMethodChosen(false);
      setCurrentStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Step 2 -> Step 3 handler (Strictly enforces mandatory transfer receipt when shipping/payment transfer is required!)
  const handleProceedToReview = () => {
    if (requiresTransferReceipt && !receipt?.url) {
      setReceiptError(
        isAr
          ? isCodWithAdvance
            ? `إرفاق صورة إيصال تحويل مصاريف الشحن (${formatPrice(shippingFee, 'EGP', locale)}) إجباري قبل متابعة الطلب.`
            : 'إرفاق صورة إيصال التحويل إجباري قبل متابعة وتأكيد الطلب.'
          : isCodWithAdvance
          ? `Uploading the shipping transfer screenshot (${formatPrice(shippingFee, 'EGP', locale)}) is required before continuing.`
          : 'Please upload your transfer screenshot before continuing.'
      );
      setTimeout(() => {
        receiptSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }
    try {
      trackPixelAddPaymentInfo(
        cartItems.map((it) => ({
          id: it.productId,
          name:
            typeof it.productName === 'object'
              ? it.productName?.ar || it.productName?.en || 'منتج جيفورا'
              : String(it.productName || 'منتج جيفورا'),
          price: (Number(it.unitPrice) || 0) + (Number(it.customizationPrice) || 0),
          quantity: Number(it.quantity) || 1,
        })),
        total,
        selectedPaymentMethod || 'cash_on_delivery',
        couponCode || undefined
      );
    } catch {}
    setReceiptError(null);
    setCurrentStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const paymentMethodLabels: Record<string, { ar: string; en: string }> = {
    cash_on_delivery: {
      ar: isCodWithAdvance ? 'الدفع عند الاستلام (مع سداد عربون الشحن)' : 'الدفع عند الاستلام',
      en: isCodWithAdvance ? 'Cash on Delivery (with advance shipping)' : 'Cash on Delivery',
    },
    instapay: { ar: 'انستاباي (InstaPay)', en: 'InstaPay' },
    wallets: { ar: 'محفظة إلكترونية كاش', en: 'Mobile Wallet' },
    manual_transfer: { ar: 'تحويل بنكي / يدوي', en: 'Manual Transfer' },
  };

  const onSubmit = async (data: CheckoutFormData) => {
    // STRICT CLIENT-SIDE MANDATORY RECEIPT CHECK before submitting!
    if (requiresTransferReceipt && !receipt?.url) {
      setPaymentMethodChosen(true);
      setCurrentStep(2);
      setReceiptError(
        isAr
          ? isCodWithAdvance
            ? `لا يمكن إرسال الطلب بدون إرفاق صورة إيصال تحويل مصاريف الشحن (${formatPrice(shippingFee, 'EGP', locale)}).`
            : 'لا يمكن إرسال الطلب بدون إرفاق صورة إيصال التحويل أولاً.'
          : isCodWithAdvance
          ? `Cannot submit order without uploading the shipping transfer screenshot (${formatPrice(shippingFee, 'EGP', locale)}).`
          : 'Transfer receipt screenshot is required before placing this order.'
      );
      setTimeout(() => {
        receiptSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      return;
    }

    // Freeze abandoned-cart auto-capture immediately as submission starts so no late POST re-creates it!
    orderSubmittedRef.current = true;
    latestPayloadRef.current = null;
    if (captureTimerRef.current) {
      clearTimeout(captureTimerRef.current);
      captureTimerRef.current = null;
    }

    // 1. Calculate and capture all snapshot values while cartItems is still populated!
    const currentSubtotal = subtotal;
    const currentShippingFee = shippingFee;
    const currentDiscount = discountAmount || 0;
    const currentTotal = total;
    const currentIsCodWithAdvance = isCodWithAdvance;
    const currentAdvanceAmount = advanceAmountRequired;
    const currentRemainingDue = remainingDueOnDelivery;

    const snapshotItems: PlacedOrderItemSnapshot[] = (cartItems.length > 0 ? cartItems : []).map((it) => {
      const itemCust = itemCustomizations[it.id];
      const mergedSnapshot = {
        ...(it.customizationSnapshot || {}),
        uploadedImages: itemCust?.uploadedImages?.length
          ? itemCust.uploadedImages
          : (it.customizationSnapshot?.uploadedImages || []),
        nameToEngrave: itemCust?.engravingText
          ? itemCust.engravingText
          : (it.customizationSnapshot?.nameToEngrave || undefined),
        customerText: itemCust?.engravingText
          ? itemCust.engravingText
          : (it.customizationSnapshot?.customerText || undefined),
        engravingDate: itemCust?.engravingDate
          ? itemCust.engravingDate
          : (it.customizationSnapshot?.engravingDate || undefined),
      };

      let slugStr = '';
      if (typeof it.productSlug === 'string') {
        slugStr = it.productSlug;
      } else if (it.productSlug) {
        slugStr = (it.productSlug as any)[locale] || (it.productSlug as any)['ar'] || (it.productSlug as any)['en'] || '';
      }
      if (!slugStr) {
        slugStr = it.productId;
      }

      const itemTotal = ((it.unitPrice || 0) + (it.customizationPrice || 0)) * it.quantity;

      return {
        id: it.id,
        productId: it.productId,
        name: it.productName,
        slug: slugStr,
        productImage: it.productImage || '',
        productType: it.productType || 'standard',
        unitPrice: it.unitPrice || 0,
        customizationPrice: it.customizationPrice || 0,
        quantity: it.quantity,
        totalPrice: itemTotal,
        customizationSnapshot: mergedSnapshot,
        selectedVariants: it.selectedVariants as any,
      };
    });

    if (snapshotItems.length === 0) {
      snapshotItems.push({
        id: `item_${Date.now()}`,
        productId: 'gift-order',
        name: isAr ? 'طلب هدية جيفورا' : 'Givora Gift Order',
        slug: '',
        productType: 'gift_box',
        unitPrice: currentSubtotal || 650,
        customizationPrice: 0,
        quantity: 1,
        totalPrice: currentSubtotal || 650,
        customizationSnapshot: {
          specialInstructions: data.giftMessage || '',
        },
      });
    }

    const effectiveEmail = customer?.email || data.email || '';
    const activeGovName = activeGovernorate?.name[locale] || data.governorateId;
    const activeCityName = activeCity?.name[locale] || data.cityId;
    const activeDistrict = districts.find((d) => d.id === data.districtId);
    const activeDistrictName = activeDistrict?.name?.[locale] || data.districtId || '';

    try {
      const itemsPayload = cartItems.length > 0
        ? cartItems.map((it) => {
            const itemCust = itemCustomizations[it.id];
            const mergedSnapshot = {
              ...(it.customizationSnapshot || {}),
              uploadedImages: itemCust?.uploadedImages?.length
                ? itemCust.uploadedImages
                : (it.customizationSnapshot?.uploadedImages || []),
              nameToEngrave: itemCust?.engravingText
                ? itemCust.engravingText
                : (it.customizationSnapshot?.nameToEngrave || undefined),
              customerText: itemCust?.engravingText
                ? itemCust.engravingText
                : (it.customizationSnapshot?.customerText || undefined),
              engravingDate: itemCust?.engravingDate
                ? itemCust.engravingDate
                : (it.customizationSnapshot?.engravingDate || undefined),
            };
            return {
              id: it.id,
              productId: it.productId,
              name: it.productName,
              productType: it.productType || 'standard',
              unitPrice: it.unitPrice,
              customizationPrice: it.customizationPrice || 0,
              quantity: it.quantity,
              productImage: it.productImage || '',
              customizationSnapshot: mergedSnapshot,
            };
          })
        : [
            {
              id: `item_${Date.now()}`,
              name: { ar: 'طلب هدية جيفورا', en: 'Givora Gift Order' },
              productType: 'gift_box',
              unitPrice: currentSubtotal || 650,
              quantity: 1,
              customizationSnapshot: {
                specialInstructions: data.giftMessage || '',
              },
            },
          ];

      let storedViews: any[] = [];
      try {
        const rawViews = localStorage.getItem('givora_viewed_products');
        if (rawViews) storedViews = JSON.parse(rawViews);
      } catch (_) {}

      const payload = {
        customerId: customer?.uid || '',
        customerEmail: effectiveEmail,
        email: effectiveEmail,
        customerName: customer?.displayName || data.fullName,
        phone: data.phone,
        whatsappNumber: useSameWhatsApp ? data.phone : (data.whatsappNumber || data.phone),
        governorateName: activeGovName,
        cityName: activeCityName,
        viewedProducts: storedViews.slice(0, 30),
        items: itemsPayload,
        shippingAddress: {
          fullName: data.fullName,
          phone: data.phone,
          whatsappNumber: useSameWhatsApp ? data.phone : (data.whatsappNumber || data.phone),
          email: effectiveEmail,
          governorateId: data.governorateId,
          governorateName: activeGovName,
          cityId: data.cityId,
          cityName: activeCityName,
          districtId: data.districtId || '',
          street: data.street,
          buildingNumber: data.buildingNumber || '',
          apartmentNumber: data.apartmentNumber || '',
          floor: data.floor || '',
          landmark: data.landmark || '',
        },
        recipientName: data.recipientName || '',
        giftMessage: data.giftMessage || cartGiftMessage || '',
        orderNotes: data.orderNotes || (cartHidePrice ? (isAr ? 'ملاحظة خاصة: إخفاء الأسعار من الفاتورة المرفقة' : 'Special note: Hide prices from attached packing slip') : ''),
        paymentMethod: data.paymentMethod,
        subtotal: currentSubtotal || 650,
        shippingAmount: currentShippingFee,
        discountAmount: currentDiscount,
        total: currentTotal || (650 + currentShippingFee),
        advanceShippingRequired: currentIsCodWithAdvance,
        advanceShippingAmount: currentAdvanceAmount,
        remainingAmountDue: currentRemainingDue,
        orderedFromApp: isStandalone,
        appFirstOrderFreeShippingApplied: isEligibleForAppFreeShipping,
        deviceId: deviceId || '',
        abandonedCartId: abandonedCartIdRef.current || '',
        wasRecoveredSession: isRecoveredSessionRef.current,
        attribution: getAttributionSnapshot(),
        eventSourceUrl: typeof window !== 'undefined' ? window.location.href : '',
        paymentReceipt: receipt
          ? {
              url: receipt.url,
              fileId: receipt.fileId,
              fileName: receipt.fileName,
              size: receipt.size,
              uploadedAt: new Date().toISOString(),
              transferMethod: data.paymentMethod === 'cash_on_delivery' ? codAdvanceMethod : (data.paymentMethod as any),
              walletProvider: data.paymentMethod === 'wallets' || codAdvanceMethod === 'wallet' ? activeWallet?.provider : undefined,
            }
          : null,
      };

      const orderHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (firebaseUser) {
        const idToken = await firebaseUser.getIdToken().catch(() => '');
        if (idToken) orderHeaders.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: orderHeaders,
        body: JSON.stringify(payload),
      });

      const resData = await res.json().catch(() => ({}));
      let num = resData?.orderNumber;

      // STRICT RECEIPT REJECTION FROM SERVER: never bypass via client fallback!
      if (res.status === 400 && resData?.code === 'RECEIPT_REQUIRED') {
        orderSubmittedRef.current = false;
        setPaymentMethodChosen(true);
        setCurrentStep(2);
        setReceiptError(
          resData?.error ||
            (isAr ? 'يرجى إرفاق صورة إيصال التحويل أولاً قبل تأكيد الطلب.' : 'Please upload transfer receipt first.')
        );
        return;
      }

      // STRICT ANTI-ABUSE / PROMO-DISABLED REJECTION:
      // NEVER bypass via Firestore fallback — immediately lock out free shipping, refresh real fee & move to payment step!
      if (
        res.status === 409 &&
        (resData?.code === 'APP_FREE_SHIPPING_ALREADY_USED' ||
          resData?.code === 'APP_FREE_SHIPPING_DISABLED')
      ) {
        orderSubmittedRef.current = false;
        if (resData?.code === 'APP_FREE_SHIPPING_ALREADY_USED') {
          markAppFreeShippingUsed();
        }
        await recheckEligibility({
          phone: data.phone,
          whatsapp: useSameWhatsApp ? data.phone : (data.whatsappNumber || data.phone),
          email: effectiveEmail,
          governorateId: data.governorateId,
          cityId: data.cityId,
          street: data.street,
          buildingNumber: data.buildingNumber,
        });
        setCurrentStep(2);
        alert(
          resData?.error ||
            (resData?.code === 'APP_FREE_SHIPPING_DISABLED'
              ? isAr
                ? 'عرض الشحن المجاني للتطبيق غير مفعل حالياً — تم تحديث الطلب برسوم الشحن الطبيعية للمحافظة.'
                : 'The App free shipping offer is currently disabled. Standard shipping fee now applies.'
              : isAr
              ? 'تم استخدام عرض الشحن المجاني لأول طلب من التطبيق مسبقاً لهذا الحساب أو رقم الموبايل أو العنوان — تم تحديث الطلب برسوم الشحن الطبيعية.'
              : 'App first-order free shipping has already been claimed for this account, phone, or address. Standard shipping fee now applies.')
        );
        return;
      }

      // Safety fallback: if /api/orders failed for any reason, write order directly to Firestore (orders allows guest create)
      if (!res.ok || !resData?.success) {
        console.warn('/api/orders returned error, attempting direct Firestore fallback:', resData);
        const { setDoc } = await import('firebase/firestore');
        const { COLLECTIONS } = await import('@/lib/firebase/collections');
        const fallbackOrderId = `order_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const fallbackOrderNum = generateOrderNumber();
        const nowIso = new Date().toISOString();
        const cleanFallback = JSON.parse(
          JSON.stringify({
            id: fallbackOrderId,
            orderNumber: fallbackOrderNum,
            ...payload,
            status: 'new',
            paymentStatus: 'pending',
            paymentVerificationStatus: payload.paymentReceipt?.url
              ? 'receipt_submitted'
              : payload.advanceShippingRequired
              ? 'awaiting_receipt'
              : 'pending',
            timeline: [
              {
                id: `evt_${Date.now()}`,
                status: 'new',
                note: 'Order placed directly',
                isInternal: false,
                createdAt: nowIso,
                createdBy: 'customer',
              },
            ],
            createdAt: nowIso,
            updatedAt: nowIso,
          })
        );
        await setDoc(doc(db, COLLECTIONS.ORDERS, fallbackOrderId), cleanFallback);
        // Also write privacy-safe tracking mirror so customer can track immediately
        try {
          const { buildPublicTrackingDoc } = await import('@/lib/firebase/order-tracking');
          const trackingDoc = JSON.parse(
            JSON.stringify(buildPublicTrackingDoc(fallbackOrderId, cleanFallback))
          );
          await setDoc(doc(db, COLLECTIONS.ORDER_TRACKING, trackingDoc.orderNumber), trackingDoc);
        } catch {}
        num = fallbackOrderNum;
      }

      if (!num) num = generateOrderNumber();

      const orderSnapshot: PlacedOrderSnapshot = {
        orderNumber: num,
        createdAt: new Date().toISOString(),
        customerName: customer?.displayName || data.fullName,
        customerPhone: data.phone,
        customerWhatsApp: useSameWhatsApp ? data.phone : (data.whatsappNumber || data.phone),
        customerEmail: effectiveEmail,
        recipientName: data.recipientName || undefined,
        giftMessage: data.giftMessage || cartGiftMessage || undefined,
        orderNotes: data.orderNotes || (cartHidePrice ? (isAr ? 'ملاحظة خاصة: إخفاء الأسعار من الفاتورة المرفقة' : 'Special note: Hide prices from attached packing slip') : undefined),
        paymentMethod: data.paymentMethod,
        paymentMethodLabel: paymentMethodLabels[data.paymentMethod]?.[locale] || data.paymentMethod,
        isCodWithAdvance: currentIsCodWithAdvance,
        subtotal: currentSubtotal || 650,
        shippingFee: currentShippingFee,
        discountAmount: currentDiscount,
        total: currentTotal || (650 + currentShippingFee),
        advanceAmountRequired: currentAdvanceAmount,
        remainingDueOnDelivery: currentRemainingDue,
        shippingAddress: {
          governorateName: activeGovName,
          cityName: activeCityName,
          districtName: activeDistrictName,
          street: data.street,
          buildingNumber: data.buildingNumber || undefined,
          apartmentNumber: data.apartmentNumber || undefined,
          floor: data.floor || undefined,
          landmark: data.landmark || undefined,
        },
        deliveryEstimateDays: activeGovernorate?.deliveryEstimateDays || { min: 2, max: 4 },
        items: snapshotItems,
        paymentReceipt: receipt
          ? {
              url: receipt.url,
              fileName: receipt.fileName,
              transferMethod: data.paymentMethod === 'cash_on_delivery' ? codAdvanceMethod : (data.paymentMethod as any),
              walletProvider: data.paymentMethod === 'wallets' || codAdvanceMethod === 'wallet' ? activeWallet?.provider : undefined,
              uploadedAt: new Date().toISOString(),
            }
          : null,
      };

      setPlacedOrder(orderSnapshot);
      setOrderNumber(num);
      setLiveOrderStatus('new');
      setLiveOrderUpdatedAt(orderSnapshot.createdAt);
      setLivePaymentVerification(
        orderSnapshot.paymentReceipt
          ? 'receipt_submitted'
          : orderSnapshot.isCodWithAdvance
          ? 'awaiting_receipt'
          : null
      );
      try {
        const stored = localStorage.getItem('givora_recent_order_codes');
        const prevCodes: string[] = stored ? JSON.parse(stored) : [];
        const updatedCodes = [num, ...prevCodes.filter((c) => c !== num)].slice(0, 6);
        localStorage.setItem('givora_recent_order_codes', JSON.stringify(updatedCodes));
        if (customer?.uid) {
          localStorage.setItem(`givora_app_first_order_used_${customer.uid}`, '1');
          sessionStorage.removeItem(`givora_elig_cache_${customer.uid}`);
        }
        localStorage.setItem('givora_app_first_order_used_device', '1');
      } catch {}
      // Synchronously lock out 1st-order free shipping right away before any second order can be started!
      markAppFreeShippingUsed();
      // Permanently mark 1st-order free shipping as consumed on customer profile so 2nd order charges normal shipping!
      if (customer?.uid) {
        updateProfile({
          hasUsedAppFreeShipping: true,
          lastOrderDate: new Date().toISOString(),
        })
          .then(() => recheckEligibility())
          .catch(() => recheckEligibility());
      } else {
        recheckEligibility();
      }
      markAbandonedCartRecovered(num);
      // Fire deduplicated Purchase conversion across Meta, TikTok, GA4 & Google Ads
      // Uses the EXACT same purchaseEventId as server-side Meta CAPI & TikTok Events API 2.0!
      const orderNameParts = String(orderSnapshot.customerName || '').trim().split(/\s+/);
      trackPixelPurchase({
        orderNumber: num,
        eventId: resData?.purchaseEventId || getPurchaseEventId(num),
        skipServerMirror: Boolean(res.ok && resData?.success),
        totalValue: orderSnapshot.total,
        shipping: orderSnapshot.shippingFee,
        coupon: couponCode || undefined,
        customer: {
          email: orderSnapshot.customerEmail,
          phone: orderSnapshot.customerPhone,
          firstName: orderNameParts[0] || '',
          lastName: orderNameParts.slice(1).join(' '),
          city: orderSnapshot.shippingAddress.cityName || orderSnapshot.shippingAddress.governorateName,
          externalId: customer?.uid || '',
        },
        items: orderSnapshot.items.map((it: any) => ({
          id: it.productId || it.id,
          name:
            typeof it.productName === 'object'
              ? it.productName?.ar || it.productName?.en || 'منتج جيفورا'
              : String(it.productName || 'منتج جيفورا'),
          price: (Number(it.unitPrice) || 0) + (Number(it.customizationPrice) || 0),
          quantity: Number(it.quantity) || 1,
        })),
      });
      clearCart();
      setOrderSuccess(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      orderSubmittedRef.current = false;
      console.error('Order submission failed completely:', err);
      alert(
        isAr
          ? 'حصل خطأ في الاتصال أثناء تسجيل طلبك. من فضلك اضغط تأكيد الطلب مرة تانية أو تواصل معانا واتساب.'
          : 'A connection error occurred while placing your order. Please try submitting again.'
      );
    }
  };

  // Store WhatsApp & Call Contact Info
  const cleanStoreWa = (storeContact.whatsapp || '').replace(/\D/g, '');
  const formattedStoreWa = cleanStoreWa.startsWith('0')
    ? '2' + cleanStoreWa
    : cleanStoreWa.startsWith('2')
    ? cleanStoreWa
    : '20' + cleanStoreWa;

  const currentOrderNum = placedOrder?.orderNumber || orderNumber;
  const storeWaText = encodeURIComponent(
    isAr
      ? `أهلاً فريق ${storeContact.siteNameAr || 'جيفورا'}، بخصوص طلبي رقم #${currentOrderNum}
الاسم: ${placedOrder?.customerName || fullNameValue || ''}
الإجمالي: ${placedOrder?.total || total} ج.م
${placedOrder?.isCodWithAdvance ? `المتبقي للدفع كاش عند الاستلام: ${placedOrder.remainingDueOnDelivery} ج.م` : ''}
حابب أتابع حالة الطلب وموعد التوصيل.`
      : `Hello ${storeContact.siteNameEn || 'Givora'}, regarding my order #${currentOrderNum}
Name: ${placedOrder?.customerName || fullNameValue || ''}
Total: ${placedOrder?.total || total} EGP
I would like to follow up on order status and delivery.`
  );
  const storeWhatsAppUrl = `https://wa.me/${formattedStoreWa || '201000000000'}?text=${storeWaText}`;
  const storePhoneTel = `tel:${storeContact.contactPhone || storeContact.whatsapp || ''}`;

  const handlePrintReceipt = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleCopyReceipt = () => {
    if (!placedOrder) return;
    const storeName = isAr ? (storeContact.siteNameAr || 'جيفورا') : (storeContact.siteNameEn || 'Givora');
    const lines = [
      isAr ? `🧾 *إيصال طلب من ${storeName}*` : `🧾 *Order Receipt — ${storeName}*`,
      `${isAr ? 'رقم الطلب:' : 'Order #:'} #${placedOrder.orderNumber}`,
      `${isAr ? 'تاريخ الطلب:' : 'Order Date:'} ${new Date(placedOrder.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })}`,
      `--------------------------------`,
      isAr ? `👤 *بيانات العميل:*` : `👤 *Customer Details:*`,
      `${isAr ? 'الاسم:' : 'Name:'} ${placedOrder.customerName}`,
      `${isAr ? 'الهاتف:' : 'Phone:'} ${placedOrder.customerPhone}`,
      placedOrder.customerWhatsApp && placedOrder.customerWhatsApp !== placedOrder.customerPhone ? `${isAr ? 'واتساب:' : 'WhatsApp:'} ${placedOrder.customerWhatsApp}` : '',
      placedOrder.customerEmail ? `${isAr ? 'البريد:' : 'Email:'} ${placedOrder.customerEmail}` : '',
      isAr ? `📍 *عنوان التوصيل:*` : `📍 *Delivery Address:*`,
      `${placedOrder.shippingAddress.governorateName} - ${placedOrder.shippingAddress.cityName} - ${placedOrder.shippingAddress.street}`,
      [
        placedOrder.shippingAddress.buildingNumber ? (isAr ? `عمارة رقم: ${placedOrder.shippingAddress.buildingNumber}` : `Bldg: ${placedOrder.shippingAddress.buildingNumber}`) : '',
        placedOrder.shippingAddress.floor ? (isAr ? `الدور: ${placedOrder.shippingAddress.floor}` : `Floor: ${placedOrder.shippingAddress.floor}`) : '',
        placedOrder.shippingAddress.apartmentNumber ? (isAr ? `شقة: ${placedOrder.shippingAddress.apartmentNumber}` : `Apt: ${placedOrder.shippingAddress.apartmentNumber}`) : '',
      ]
        .filter(Boolean)
        .join(' - '),
      placedOrder.shippingAddress.landmark ? `${isAr ? 'علامة مميزة:' : 'Landmark:'} ${placedOrder.shippingAddress.landmark}` : '',
      placedOrder.recipientName ? `${isAr ? '🎁 اسم المستلم:' : '🎁 Recipient:'} ${placedOrder.recipientName}` : '',
      placedOrder.giftMessage ? `${isAr ? '💌 رسالة الهدية:' : '💌 Gift Message:'} "${placedOrder.giftMessage}"` : '',
      placedOrder.orderNotes ? `${isAr ? '📝 ملاحظات خاصة:' : '📝 Notes:'} ${placedOrder.orderNotes}` : '',
      `--------------------------------`,
      isAr ? `🛍️ *المنتجات المطلوبة:*` : `🛍️ *Ordered Items:*`,
      ...placedOrder.items.map((it, idx) => {
        const pName = typeof it.name === 'string' ? it.name : (it.name?.[locale] || it.name?.ar || it.name?.en || (isAr ? 'منتج' : 'Product'));
        const extras: string[] = [];
        if (it.customizationSnapshot?.nameToEngrave) extras.push(`${isAr ? 'حفر:' : 'Engraving:'} ${it.customizationSnapshot.nameToEngrave}`);
        if (it.customizationSnapshot?.customerText) extras.push(`${isAr ? 'عبارة:' : 'Text:'} ${it.customizationSnapshot.customerText}`);
        if (it.customizationSnapshot?.selectedColor) extras.push(`${isAr ? 'لون:' : 'Color:'} ${it.customizationSnapshot.selectedColor}`);
        if (it.customizationSnapshot?.selectedSize) extras.push(`${isAr ? 'مقاس:' : 'Size:'} ${it.customizationSnapshot.selectedSize}`);
        if (it.customizationSnapshot?.selectedMaterial) extras.push(`${isAr ? 'خامة:' : 'Material:'} ${it.customizationSnapshot.selectedMaterial}`);
        if (it.customizationSnapshot?.selectedShape) extras.push(`${isAr ? 'شكل:' : 'Shape:'} ${it.customizationSnapshot.selectedShape}`);
        if (it.customizationSnapshot?.uploadedImages?.length) extras.push(isAr ? `صور طباعة: ${it.customizationSnapshot.uploadedImages.length} صور` : `Print photos: ${it.customizationSnapshot.uploadedImages.length}`);
        const extrasStr = extras.length > 0 ? ` (${extras.join(' | ')})` : '';
        return `${idx + 1}. ${pName} × ${it.quantity} = ${formatPrice(it.totalPrice, 'EGP', locale)}${extrasStr}`;
      }),
      `--------------------------------`,
      isAr ? `💰 *تفاصيل الحساب والدفع:*` : `💰 *Payment Summary:*`,
      `${isAr ? 'طريقة الدفع:' : 'Payment Method:'} ${placedOrder.paymentMethodLabel}`,
      `${isAr ? 'إجمالي المنتجات:' : 'Subtotal:'} ${formatPrice(placedOrder.subtotal, 'EGP', locale)}`,
      `${isAr ? 'رسوم الشحن والتوصيل:' : 'Shipping:'} ${placedOrder.shippingFee === 0 ? (isAr ? 'مجاني' : 'Free') : formatPrice(placedOrder.shippingFee, 'EGP', locale)}`,
      placedOrder.discountAmount > 0 ? `${isAr ? 'الخصم:' : 'Discount:'} -${formatPrice(placedOrder.discountAmount, 'EGP', locale)}` : '',
      `*${isAr ? 'الإجمالي الكلي:' : 'Grand Total:'} ${formatPrice(placedOrder.total, 'EGP', locale)}*`,
      placedOrder.isCodWithAdvance ? (isAr ? `عربون الشحن المحول مسبقاً: ${formatPrice(placedOrder.advanceAmountRequired, 'EGP', locale)} (تم التحويل بنجاح)` : `Advance shipping transferred: ${formatPrice(placedOrder.advanceAmountRequired, 'EGP', locale)} (Transferred)`) : '',
      placedOrder.isCodWithAdvance ? `*${isAr ? 'المتبقي دفعه كاش للمندوب عند الاستلام:' : 'Remaining cash due to courier on delivery:'} ${formatPrice(placedOrder.remainingDueOnDelivery, 'EGP', locale)}*` : '',
      placedOrder.paymentReceipt ? (isAr ? `إيصال التحويل: مرفق ومُسجل بالنظام` : `Transfer receipt: Attached & logged`) : '',
      `--------------------------------`,
      `${isAr ? 'لأي استفسار تواصل معنا واتساب:' : 'For any inquiries, WhatsApp us:'} ${storeContact.whatsapp}`,
      storeContact.contactPhone ? `${isAr ? 'أو اتصل بنا:' : 'Or call us:'} ${storeContact.contactPhone}` : '',
      isAr ? `شكراً لاختياركم ${storeName}` : `Thank you for choosing ${storeName}`,
    ].filter(Boolean).join('\n');

    navigator.clipboard.writeText(lines);
    setIsReceiptCopied(true);
    setTimeout(() => setIsReceiptCopied(false), 3000);
  };

  // Poll live order status from server while customer is on the confirmation screen
  const refreshLiveOrderStatus = async (codeToFetch?: string) => {
    const code = codeToFetch || placedOrder?.orderNumber || orderNumber;
    if (!code) return;
    setIsRefreshingStatus(true);
    try {
      const res = await fetch(`/api/orders/track?q=${encodeURIComponent(code)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        const found = Array.isArray(data.orders) ? data.orders[0] : null;
        if (found) {
          setLiveOrderStatus(found.status || 'new');
          setLiveOrderUpdatedAt(found.updatedAt || found.createdAt || '');
          setLivePaymentVerification(found.paymentVerificationStatus || null);
        }
      }
    } catch {}
    finally {
      setIsRefreshingStatus(false);
    }
  };

  // Real-time Firestore listener on `order_tracking/{orderCode}` + fallback API polling
  useEffect(() => {
    if (!orderSuccess || !placedOrder?.orderNumber) return;
    const rawCode = placedOrder.orderNumber;
    const normalizedCode = rawCode.trim().replace(/^#+/, '').toUpperCase();
    let unsub: (() => void) | null = null;

    import('firebase/firestore')
      .then(({ onSnapshot }) => {
        unsub = onSnapshot(
          doc(db, 'order_tracking', normalizedCode),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as any;
              if (data.status) setLiveOrderStatus(data.status);
              if (data.updatedAt || data.createdAt) {
                setLiveOrderUpdatedAt(data.updatedAt || data.createdAt);
              }
              if (data.paymentVerificationStatus !== undefined) {
                setLivePaymentVerification(data.paymentVerificationStatus || null);
              }
            }
          },
          () => {}
        );
      })
      .catch(() => {});

    const interval = setInterval(() => {
      refreshLiveOrderStatus(rawCode);
    }, 12000);

    return () => {
      if (unsub) unsub();
      clearInterval(interval);
    };
  }, [orderSuccess, placedOrder?.orderNumber]);

  if (orderSuccess && placedOrder) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 sm:py-10 space-y-6">
        {/* Print Stylesheet for clean invoice printing */}
        <style jsx global>{`
          @media print {
            body * {
              visibility: hidden !important;
            }
            #printable-order-receipt, #printable-order-receipt * {
              visibility: visible !important;
            }
            #printable-order-receipt {
              position: absolute !important;
              left: 0 !important;
              top: 0 !important;
              width: 100% !important;
              margin: 0 !important;
              padding: 24px !important;
              background: white !important;
              color: #111 !important;
              border: none !important;
              box-shadow: none !important;
            }
            .no-print {
              display: none !important;
            }
          }
        `}</style>

        {/* Top Header & Confirmation Banner */}
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4 border border-emerald-200 dark:border-emerald-800 shadow-xs">
            <CheckCircle2 className="h-9 w-9" />
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] mb-2">
            {isAr ? 'تم استلام طلبك بنجاح وهو الآن قيد المراجعة' : 'Order Received & Under Review'}
          </h1>

          <p className="text-[var(--text-secondary)] text-sm max-w-lg mx-auto leading-relaxed">
            {placedOrder.paymentReceipt
              ? (isAr
                  ? 'شكراً لاختيارك جيفورا. تم استلام طلبك وإيصال التحويل بنجاح، وطلبك الآن قيد المراجعة وهتتحدث حالته هنا تلقائياً فور تأكيده.'
                  : 'Thank you for choosing Givora. Your order and transfer receipt are now under review.')
              : (isAr
                  ? 'شكراً لاختيارك جيفورا. تم تسجيل طلبك بنجاح وهو الآن قيد المراجعة من فريقنا وهتتحدث حالته هنا تلقائياً أول بأول.'
                  : 'Thank you for choosing Givora. Your order has been registered and is now under review.')}
          </p>
        </div>

        {/* IMPORTANT ALERT: Save Your Order Code Card */}
        <div className="no-print rounded-md border-2 border-amber-500/40 bg-amber-500/10 p-4 sm:p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-amber-900 dark:text-amber-200">
                {isAr ? 'تنبيه مهم: احتفظ بكود طلبك!' : 'Important: Save Your Order Code!'}
              </h2>
              <p className="text-xs sm:text-sm text-amber-900/80 dark:text-amber-200/80 mt-0.5 leading-relaxed">
                {isAr
                  ? 'احفظ كود الطلب ده (أو خُد سكرين شوت) عشان تقدر تتابع حالة شحنتك لحظة بلحظة من صفحة «تتبع طلبك» بكود الطلب أو برقم تليفونك.'
                  : 'Keep this order code (or take a screenshot) so you can track your shipment anytime from the Track Order page using your code or phone number.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-amber-500/25">
            <div className="flex items-center justify-between sm:justify-start gap-3 px-3.5 py-2.5 rounded-sm bg-white dark:bg-neutral-900 border border-amber-500/30">
              <span className="text-xs font-bold text-neutral-500">
                {isAr ? 'كود الطلب:' : 'Order Code:'}
              </span>
              <span className="font-mono text-base sm:text-lg font-black text-neutral-950 dark:text-white tracking-wider" dir="ltr">
                {placedOrder.orderNumber}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyToClipboard(placedOrder.orderNumber, 'save-order-code')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-sm bg-neutral-950 text-white dark:bg-white dark:text-black text-xs font-extrabold hover:opacity-90 transition-opacity cursor-pointer"
              >
                {copiedKey === 'save-order-code' ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400 dark:text-emerald-600" />
                    <span>{isAr ? 'تم النسخ!' : 'Copied!'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>{isAr ? 'نسخ كود الطلب' : 'Copy Code'}</span>
                  </>
                )}
              </button>

              <Link
                href={`/${locale}/track-order?q=${encodeURIComponent(placedOrder.orderNumber)}`}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-sm border border-neutral-900 dark:border-white bg-white/80 dark:bg-neutral-900 text-neutral-950 dark:text-white text-xs font-extrabold hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              >
                <Truck className="h-4 w-4" />
                <span>{isAr ? 'تتبع طلبك' : 'Track Order'}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* LIVE ORDER STATUS TRACKER (Auto-updates when Admin changes status!) */}
        <div className="no-print">
          <OrderStatusTracker
            status={liveOrderStatus}
            updatedAt={liveOrderUpdatedAt || placedOrder.createdAt}
            locale={locale}
            isRefreshing={isRefreshingStatus}
            onRefresh={() => refreshLiveOrderStatus(placedOrder.orderNumber)}
            paymentVerificationStatus={livePaymentVerification}
          />
        </div>

        {/* Quick Action Buttons Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-center gap-2.5">
          {/* Save / Print Receipt */}
          <button
            type="button"
            onClick={handlePrintReceipt}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sm bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-900 text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>{isAr ? 'حفظ / طباعة الإيصال (PDF)' : 'Print / Save Receipt'}</span>
          </button>

          {/* Copy Full Receipt Text */}
          <button
            type="button"
            onClick={handleCopyReceipt}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] text-[var(--text-main)] text-xs font-semibold transition-all shadow-xs cursor-pointer"
          >
            {isReceiptCopied ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-600">{isAr ? 'تم نسخ الإيصال بنجاح' : 'Receipt Copied!'}</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>{isAr ? 'نسخ تفاصيل الإيصال لواتساب' : 'Copy Receipt for WhatsApp'}</span>
              </>
            )}
          </button>

          {/* WhatsApp Contact */}
          <a
            href={storeWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sm bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{isAr ? 'تواصل معنا واتساب' : 'WhatsApp Support'}</span>
          </a>

          {/* Phone Call */}
          {storeContact.contactPhone && (
            <a
              href={storePhoneTel}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sm border border-neutral-300 dark:border-neutral-700 bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] text-[var(--text-main)] text-xs font-semibold transition-all cursor-pointer"
            >
              <Phone className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />
              <span>{isAr ? 'اتصال بالمتجر' : 'Call Store'}</span>
            </a>
          )}
        </div>

        {/* Printable Receipt Wrapper */}
        <div
          id="printable-order-receipt"
          className="rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] p-5 sm:p-7 shadow-xs space-y-6"
        >
          {/* Receipt Top Identity Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-[var(--border-color)]">
            <div>
              <span className="text-xl font-extrabold tracking-wider text-[var(--text-main)] uppercase">
                {isAr ? (storeContact.siteNameAr || 'GIVORA') : (storeContact.siteNameEn || 'GIVORA')}
              </span>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isAr ? 'متجر المنتجات التريندي وبوكسات الهدايا' : 'Trendy Lifestyle & Gift Boxes Store'}
              </p>
            </div>

            <div className="text-start sm:text-end">
              <div className="flex items-center sm:justify-end gap-2">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? 'رقم الطلب:' : 'Order ID:'}</span>
                <span className="font-mono text-base font-extrabold text-[var(--text-main)]">
                  #{placedOrder.orderNumber}
                </span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(placedOrder.orderNumber, 'order-num')}
                  className="no-print p-1 hover:bg-[var(--bg-secondary)] rounded-xs text-[var(--text-secondary)]"
                  title={isAr ? 'نسخ رقم الطلب' : 'Copy'}
                >
                  {copiedKey === 'order-num' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {new Date(placedOrder.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </div>
          </div>

          {/* SECTION 1: DETAILED FINANCIAL BREAKDOWN (الطلب والدفع عند الاستلام) */}
          <div className="p-4 sm:p-5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border-color)]">
              <span className="text-sm font-bold text-[var(--text-main)]">
                {isAr ? 'تفاصيل الحساب ومستحقات الدفع' : 'Financial Breakdown'}
              </span>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-xs bg-neutral-200 dark:bg-neutral-800 text-[var(--text-main)]">
                {placedOrder.paymentMethodLabel}
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{isAr ? `إجمالي المنتجات (${placedOrder.items.length} منتج):` : `Subtotal (${placedOrder.items.length} ${placedOrder.items.length === 1 ? 'item' : 'items'}):`}</span>
                <span className="font-semibold text-[var(--text-main)]">{formatPrice(placedOrder.subtotal, 'EGP', locale)}</span>
              </div>

              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{isAr ? 'رسوم الشحن والتوصيل:' : 'Shipping Fee:'}</span>
                <span className="font-semibold text-[var(--text-main)]">
                  {placedOrder.shippingFee === 0 ? (isAr ? 'شحن مجاني' : 'Free Shipping') : formatPrice(placedOrder.shippingFee, 'EGP', locale)}
                </span>
              </div>

              {placedOrder.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>{isAr ? 'خصم الكوبون والعروض:' : 'Discount:'}</span>
                  <span className="font-bold">-{formatPrice(placedOrder.discountAmount, 'EGP', locale)}</span>
                </div>
              )}

              {/* Total Order Amount */}
              <div className="pt-2 border-t border-[var(--border-color)] flex justify-between items-center text-sm font-extrabold text-[var(--text-main)]">
                <span>{isAr ? 'الإجمالي الكلي للطلب:' : 'Total Order Amount:'}</span>
                <span className="text-base">{formatPrice(placedOrder.total, 'EGP', locale)}</span>
              </div>

              {/* Cash On Delivery Advance Breakdown */}
              {placedOrder.isCodWithAdvance ? (
                <div className="mt-3 p-3.5 rounded-sm bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{isAr ? 'مصاريف الشحن المحولة مسبقاً (عربون الشحن):' : 'Advance Shipping Fee Transferred:'}</span>
                    </span>
                    <span className="font-bold">{formatPrice(placedOrder.advanceAmountRequired, 'EGP', locale)}</span>
                  </div>

                  <div className="pt-2.5 border-t border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div className="flex flex-col">
                      <span className="text-sm font-extrabold text-amber-900 dark:text-amber-200">
                        {isAr ? 'المتبقي دفعه نقداً للمندوب عند الاستلام:' : 'Remaining Due to Courier Upon Delivery:'}
                      </span>
                      <span className="text-[11px] text-amber-800 dark:text-amber-300">
                        {isAr
                          ? `(مخصوم منه ${formatPrice(placedOrder.advanceAmountRequired, 'EGP', locale)} رسوم الشحن التي قمت بتحويلها مسبقاً)`
                          : `(Deducted ${formatPrice(placedOrder.advanceAmountRequired, 'EGP', locale)} advance shipping fee already transferred)`}
                      </span>
                    </div>
                    <span className="text-lg sm:text-xl font-extrabold text-amber-950 dark:text-amber-100">
                      {formatPrice(placedOrder.remainingDueOnDelivery, 'EGP', locale)}
                    </span>
                  </div>
                </div>
              ) : placedOrder.paymentMethod === 'cash_on_delivery' ? (
                <div className="mt-3 p-3 rounded-sm bg-neutral-100 dark:bg-neutral-800 border border-[var(--border-color)] flex justify-between items-center text-xs font-bold text-[var(--text-main)]">
                  <span>{isAr ? 'المبلغ المطلوب دفعه للمندوب عند الاستلام:' : 'Amount Due Upon Delivery:'}</span>
                  <span className="text-sm">{formatPrice(placedOrder.total, 'EGP', locale)}</span>
                </div>
              ) : (
                <div className="mt-3 p-3 rounded-sm bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex justify-between items-center text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                  <span>{isAr ? 'المبلغ المسدد بالكامل بالإيصال المرفق:' : 'Fully Paid via Transfer Receipt:'}</span>
                  <span className="text-sm font-bold">{formatPrice(placedOrder.total, 'EGP', locale)}</span>
                </div>
              )}
            </div>
          </div>

          {/* SECTION 2: ORDERED PRODUCTS WITH DIRECT CLICKABLE LINKS */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-[var(--text-main)] flex items-center justify-between">
              <span>{isAr ? `المنتجات والخدمات المطلوبة (${placedOrder.items.length})` : `Ordered Products (${placedOrder.items.length})`}</span>
              <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                {isAr ? 'اضغط على اسم أو صورة أي منتج لفتح صفحته' : 'Click product to view page'}
              </span>
            </h2>

            <div className="divide-y divide-[var(--border-color)] border border-[var(--border-color)] rounded-sm overflow-hidden">
              {placedOrder.items.map((item) => {
                const pName = typeof item.name === 'string' ? item.name : (item.name?.[locale] || item.name?.ar || item.name?.en || (isAr ? 'منتج' : 'Product'));
                const productHref = item.slug ? `/${locale}/products/${item.slug}` : `/${locale}`;
                const snap = item.customizationSnapshot;

                return (
                  <div key={item.id} className="p-4 bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)]/50 transition-colors flex flex-col sm:flex-row gap-4 items-start">
                    {/* Clickable Product Image */}
                    <Link
                      href={productHref}
                      target="_blank"
                      className="relative w-16 h-16 rounded-sm border border-[var(--border-color)] bg-neutral-100 dark:bg-neutral-800 overflow-hidden shrink-0 group block"
                      title={isAr ? 'فتح صفحة المنتج في نافذة جديدة' : 'Open product page'}
                    >
                      {item.productImage ? (
                        <Image
                          src={item.productImage}
                          alt={pName}
                          fill
                          className="object-cover group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xl">🎁</div>
                      )}
                    </Link>

                    {/* Details & Link */}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <Link
                          href={productHref}
                          target="_blank"
                          className="text-sm font-bold text-[var(--text-main)] hover:underline inline-flex items-center gap-1.5 group"
                        >
                          <span className="line-clamp-1">{pName}</span>
                          <ExternalLink className="h-3.5 w-3.5 opacity-50 group-hover:opacity-100 shrink-0" />
                        </Link>
                        <span className="text-sm font-extrabold text-[var(--text-main)] shrink-0">
                          {formatPrice(item.totalPrice, 'EGP', locale)}
                        </span>
                      </div>

                      {/* Quantity & Unit Price */}
                      <div className="text-xs text-[var(--text-secondary)] flex flex-wrap gap-x-4 gap-y-0.5">
                        <span>{isAr ? 'الكمية:' : 'Qty:'} <strong className="text-[var(--text-main)]">{item.quantity}</strong></span>
                        <span>{isAr ? 'سعر الوحدة:' : 'Unit Price:'} <strong className="text-[var(--text-main)]">{formatPrice(item.unitPrice + item.customizationPrice, 'EGP', locale)}</strong></span>
                      </div>

                      {/* Selected Variants */}
                      {((snap as any)?.selectedAttributes && Object.keys((snap as any).selectedAttributes).length > 0) ? (
                        <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                          {Object.entries((snap as any).selectedAttributes as Record<string, string>).map(([k, v]) => (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded-xs bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)] border border-[var(--border-color)]"
                            >
                              {k}: <strong>{v}</strong>
                            </span>
                          ))}
                        </div>
                      ) : (
                        (snap?.selectedColor || snap?.selectedSize || snap?.selectedMaterial || snap?.selectedShape) && (
                          <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                            {snap.selectedColor && (
                              <span className="px-2 py-0.5 rounded-xs bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)] border border-[var(--border-color)]">
                                {isAr ? 'اللون:' : 'Color:'} {snap.selectedColor}
                              </span>
                            )}
                            {snap.selectedSize && (
                              <span className="px-2 py-0.5 rounded-xs bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)] border border-[var(--border-color)]">
                                {isAr ? 'المقاس:' : 'Size:'} {snap.selectedSize}
                              </span>
                            )}
                            {snap.selectedMaterial && (
                              <span className="px-2 py-0.5 rounded-xs bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)] border border-[var(--border-color)]">
                                {isAr ? 'الخامة:' : 'Material:'} {snap.selectedMaterial}
                              </span>
                            )}
                            {snap.selectedShape && (
                              <span className="px-2 py-0.5 rounded-xs bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)] border border-[var(--border-color)]">
                                {isAr ? 'الشكل:' : 'Shape:'} {snap.selectedShape}
                              </span>
                            )}
                          </div>
                        )
                      )}

                      {/* Engraving / Custom Text */}
                      {(snap?.nameToEngrave || snap?.customerText) && (
                        <div className="mt-1.5 p-2 rounded-xs bg-neutral-50 dark:bg-neutral-900 border border-[var(--border-color)] text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[var(--text-secondary)] font-medium">
                              {isAr ? 'نص الحفر / العبارة المطلوبة:' : 'Engraving / Custom Text:'}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(snap.nameToEngrave || snap.customerText || '', `engrave-${item.id}`)}
                              className="no-print p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-main)]"
                              title={isAr ? 'نسخ النص' : 'Copy text'}
                            >
                              {copiedKey === `engrave-${item.id}` ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                            </button>
                          </div>
                          <p className="font-semibold text-[var(--text-main)] font-mono">
                            {snap.nameToEngrave || snap.customerText}
                          </p>
                          {snap.engravingDate && (
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              {isAr ? 'التاريخ:' : 'Date:'} {snap.engravingDate}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Attached Print Photos */}
                      {snap?.uploadedImages && snap.uploadedImages.length > 0 && (
                        <div className="mt-2 space-y-1">
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            {isAr ? `الصور المرفقة للطباعة (${snap.uploadedImages.length} صور):` : `Attached Photos for Printing (${snap.uploadedImages.length}):`}
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {snap.uploadedImages.map((img, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setPreviewImageUrl(img.url)}
                                className="relative w-12 h-12 rounded-xs border border-[var(--border-color)] overflow-hidden group/img cursor-pointer"
                                title={isAr ? 'اضغط للتكبير' : 'Click to zoom'}
                              >
                                <Image
                                  src={img.url}
                                  alt={img.fileName || `Photo ${idx + 1}`}
                                  fill
                                  className="object-cover group-hover/img:scale-110 transition-transform"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 flex items-center justify-center transition-opacity text-white">
                                  <Maximize2 className="h-3 w-3" />
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION 3: TRANSFER PROOF SCREENSHOT (اسكرين التحويل) */}
          {placedOrder.paymentReceipt?.url && (
            <div className="p-4 sm:p-5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
                <span className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
                  <FileCheck className="h-4 w-4 text-emerald-600" />
                  <span>{isAr ? 'إيصال التحويل البنكي / المحفظة المرفق' : 'Uploaded Transfer Proof'}</span>
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-xs border border-emerald-200 dark:border-emerald-800">
                  {isAr ? 'قيد مراجعة الإدارة' : 'Under Review'}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div
                  onClick={() => setPreviewImageUrl(placedOrder.paymentReceipt!.url)}
                  className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-sm border border-[var(--border-color)] overflow-hidden bg-neutral-100 dark:bg-neutral-800 shrink-0 cursor-pointer group"
                >
                  <Image
                    src={placedOrder.paymentReceipt.url}
                    alt={placedOrder.paymentReceipt.fileName || 'Transfer Receipt'}
                    fill
                    className="object-cover group-hover:scale-105 transition-transform"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white">
                    <Maximize2 className="h-5 w-5" />
                  </div>
                </div>

                <div className="flex-1 space-y-2 text-center sm:text-start">
                  <p className="text-xs text-[var(--text-main)] font-semibold">
                    {placedOrder.paymentReceipt.fileName || (isAr ? 'صورة إيصال التحويل' : 'Receipt Image')}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {isAr
                      ? 'تم تسجيل وحفظ إيصال التحويل بنجاح، ويمكن للإدارة مراجعته مباشرة لتأكيد وإرسال شحنتك.'
                      : 'The transfer screenshot is securely logged for admin verification.'}
                  </p>
                  <div className="no-print flex flex-wrap gap-2 pt-1 justify-center sm:justify-start">
                    <button
                      type="button"
                      onClick={() => setPreviewImageUrl(placedOrder.paymentReceipt!.url)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] text-xs font-medium cursor-pointer"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>{isAr ? 'معاينة الإيصال مكبراً' : 'Zoom Preview'}</span>
                    </button>
                    <a
                      href={placedOrder.paymentReceipt.url}
                      target="_blank"
                      download
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] text-xs font-medium cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{isAr ? 'تحميل الصورة' : 'Download'}</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: DELIVERY ADDRESS & DETAILS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Shipping Address */}
            <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-[var(--text-main)] pb-1.5 border-b border-[var(--border-color)]">
                <MapPin className="h-4 w-4 text-neutral-600 dark:text-neutral-400" />
                <span>{isAr ? 'عنوان وتفاصيل التوصيل' : 'Shipping Destination'}</span>
              </div>
              <p className="font-semibold text-[var(--text-main)]">
                {placedOrder.shippingAddress.governorateName} - {placedOrder.shippingAddress.cityName}
                {placedOrder.shippingAddress.districtName ? ` - ${placedOrder.shippingAddress.districtName}` : ''}
              </p>
              <p className="text-[var(--text-secondary)]">
                {placedOrder.shippingAddress.street}
                {placedOrder.shippingAddress.buildingNumber ? (isAr ? `، عمارة ${placedOrder.shippingAddress.buildingNumber}` : `, Bldg ${placedOrder.shippingAddress.buildingNumber}`) : ''}
                {placedOrder.shippingAddress.floor ? (isAr ? `، الدور ${placedOrder.shippingAddress.floor}` : `, Floor ${placedOrder.shippingAddress.floor}`) : ''}
                {placedOrder.shippingAddress.apartmentNumber ? (isAr ? `، شقة ${placedOrder.shippingAddress.apartmentNumber}` : `, Apt ${placedOrder.shippingAddress.apartmentNumber}`) : ''}
              </p>
              {placedOrder.shippingAddress.landmark && (
                <p className="text-[var(--text-secondary)]">
                  {isAr ? 'علامة مميزة:' : 'Landmark:'} {placedOrder.shippingAddress.landmark}
                </p>
              )}
              <div className="pt-2 border-t border-[var(--border-color)] flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                <Truck className="h-3.5 w-3.5" />
                <span>
                  {isAr
                    ? `الموعد المتوقع للتسليم: ${placedOrder.deliveryEstimateDays.min} إلى ${placedOrder.deliveryEstimateDays.max} أيام عمل`
                    : `Est. Delivery: ${placedOrder.deliveryEstimateDays.min} - ${placedOrder.deliveryEstimateDays.max} business days`}
                </span>
              </div>
            </div>

            {/* Customer & Recipient Info */}
            <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-[var(--text-main)] pb-1.5 border-b border-[var(--border-color)]">
                <ShieldCheck className="h-4 w-4 text-neutral-600 dark:text-neutral-400" />
                <span>{isAr ? 'بيانات التواصل والمستلم' : 'Contact & Recipient'}</span>
              </div>
              <p>
                <span className="text-[var(--text-secondary)]">{isAr ? 'اسم العميل:' : 'Customer:'} </span>
                <strong className="text-[var(--text-main)]">{placedOrder.customerName}</strong>
              </p>
              <p>
                <span className="text-[var(--text-secondary)]">{isAr ? 'رقم الهاتف:' : 'Phone:'} </span>
                <strong className="text-[var(--text-main)] font-mono">{placedOrder.customerPhone}</strong>
              </p>
              {placedOrder.customerWhatsApp && placedOrder.customerWhatsApp !== placedOrder.customerPhone && (
                <p>
                  <span className="text-[var(--text-secondary)]">{isAr ? 'واتساب:' : 'WhatsApp:'} </span>
                  <strong className="text-[var(--text-main)] font-mono">{placedOrder.customerWhatsApp}</strong>
                </p>
              )}
              {placedOrder.customerEmail && (
                <p>
                  <span className="text-[var(--text-secondary)]">{isAr ? 'البريد:' : 'Email:'} </span>
                  <strong className="text-[var(--text-main)]">{placedOrder.customerEmail}</strong>
                </p>
              )}
              {placedOrder.recipientName && (
                <p className="pt-1 text-emerald-700 dark:text-emerald-400 font-medium">
                  <span>{isAr ? '🎁 الهدية مهداة إلى:' : 'Recipient:'} </span>
                  <strong>{placedOrder.recipientName}</strong>
                </p>
              )}
              {placedOrder.giftMessage && (
                <div className="mt-1 p-2 rounded-xs bg-neutral-100 dark:bg-neutral-800 text-[11px] italic">
                  &ldquo;{placedOrder.giftMessage}&rdquo;
                </div>
              )}
              {placedOrder.orderNotes && (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  <strong>{isAr ? 'ملاحظة:' : 'Note:'}</strong> {placedOrder.orderNotes}
                </p>
              )}
            </div>
          </div>

          {/* SECTION 5: STORE CONTACT & SUPPORT (أرقام التواصل معنا واتساب واتصال) */}
          <div className="p-4 sm:p-5 rounded-sm border border-[var(--border-color)] bg-neutral-50 dark:bg-neutral-900/50 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-color)]">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-main)]">
                  {isAr ? 'خدمة العملاء والدعم المباشر' : 'Customer Support & Inquiries'}
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  {isAr
                    ? 'فريق جيفورا متاح للرد على أي استفسار وتأكيد الملاحظات أو موعد التسليم'
                    : 'Feel free to reach out to us directly regarding your order'}
                </p>
              </div>
            </div>

            <div className="no-print grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* WhatsApp Contact */}
              <a
                href={storeWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-3 rounded-sm border border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-50 text-emerald-900 dark:text-emerald-200 transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <MessageCircle className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold">{isAr ? 'تواصل عبر واتساب' : 'Chat on WhatsApp'}</p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono">
                      {storeContact.whatsapp}
                    </p>
                  </div>
                </div>
                <ChevronLeft className="h-4 w-4 rtl:rotate-0 ltr:rotate-180 text-emerald-700 group-hover:-translate-x-1 transition-transform" />
              </a>

              {/* Direct Phone Call */}
              {storeContact.contactPhone && (
                <a
                  href={storePhoneTel}
                  className="flex items-center justify-between p-3 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] text-[var(--text-main)] transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 flex items-center justify-center shrink-0">
                      <Phone className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold">{isAr ? 'اتصال هاتفي مباشر' : 'Direct Call'}</p>
                      <p className="text-[11px] text-[var(--text-secondary)] font-mono">
                        {storeContact.contactPhone}
                      </p>
                    </div>
                  </div>
                  <ChevronLeft className="h-4 w-4 rtl:rotate-0 ltr:rotate-180 text-[var(--text-secondary)] group-hover:-translate-x-1 transition-transform" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Navigation */}
        <div className="no-print mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <Link href={`/${locale}`}>
            <Button variant="outline" size="md" className="w-full sm:w-auto">
              {isAr ? 'العودة للمتجر والتسوق' : 'Continue Shopping'}
            </Button>
          </Link>
          <Link href={`/${locale}/account`}>
            <Button variant="primary" size="md" className="w-full sm:w-auto">
              {isAr ? 'عرض طلباتي في الحساب' : 'View My Account Orders'}
            </Button>
          </Link>
        </div>

        {/* Full Image Zoom Modal */}
        {previewImageUrl && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
            onClick={() => setPreviewImageUrl(null)}
          >
            <div
              className="relative max-w-2xl w-full max-h-[90vh] bg-neutral-900 rounded-sm overflow-hidden p-2 flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-full flex items-center justify-between pb-2 px-2 text-white">
                <span className="text-xs font-semibold">{isAr ? 'معاينة الصورة' : 'Image Preview'}</span>
                <div className="flex items-center gap-2">
                  <a
                    href={previewImageUrl}
                    target="_blank"
                    download
                    className="p-1 rounded-xs hover:bg-white/10 text-white"
                    title={isAr ? 'تحميل' : 'Download'}
                  >
                    <Download className="h-4 w-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreviewImageUrl(null)}
                    className="p-1 rounded-xs hover:bg-white/10 text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <div className="relative w-full h-[70vh]">
                <Image
                  src={previewImageUrl}
                  alt="Preview"
                  fill
                  className="object-contain"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-3.5 sm:px-6 pt-5 pb-28 lg:py-10">
      {/* Recovered Cart Welcome Banner */}
      {isRecoveringCart && (
        <div className="mb-6 p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-center gap-3 text-xs sm:text-sm font-bold text-[var(--text-main)]">
          <div className="w-4 h-4 border-2 border-[var(--text-main)] border-t-transparent rounded-full animate-spin flex-shrink-0" />
          <span>{isAr ? 'جاري استرجاع سلتك وبياناتك...' : 'Restoring your saved cart and details...'}</span>
        </div>
      )}
      {recoveredBannerName !== null && !isRecoveringCart && (
        <div className="mb-6 p-4 rounded-sm border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <span>
              {isAr
                ? `أهلاً بيك تاني${recoveredBannerName ? ` يا ${recoveredBannerName}` : ''}! جهزنالك سلتك بنفس المنتجات وبياناتك عشان تكمل طلبك في ثواني.`
                : `Welcome back${recoveredBannerName ? `, ${recoveredBannerName}` : ''}! Your saved items and details are ready to complete your order.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRecoveredBannerName(null)}
            className="text-emerald-700 dark:text-emerald-300 hover:opacity-75 p-1"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header & Title */}
      <div className="mb-4 sm:mb-6 pb-3 sm:pb-4 border-b border-[var(--border-color)] flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-main)]">
            {isAr ? 'إتمام الطلب' : 'Checkout'}
          </h1>
          <p className="text-[11px] sm:text-sm text-[var(--text-secondary)] mt-0.5">
            {isAr
              ? '3 خطوات بسيطة وسريعة لحد باب البيت'
              : '3 simple steps to doorstep delivery'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-[10px] sm:text-xs font-extrabold shrink-0">
          <Lock className="h-3 w-3" />
          <span>{isAr ? 'طلب آمن' : 'Secure'}</span>
        </span>
      </div>

      {/* Collapsible Mobile Order Summary Strip (keeps total always clear without scrolling down!) */}
      <div className="lg:hidden mb-4 rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => setMobileSummaryOpen((p) => !p)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-start cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-extrabold text-[var(--text-main)]">
              {isAr ? `ملخص طلبك (${cartItems.length})` : `Order Summary (${cartItems.length})`}
            </span>
            <ChevronRight
              className={`h-3.5 w-3.5 text-[var(--text-secondary)] transition-transform ${
                mobileSummaryOpen ? 'rotate-90' : 'rtl:rotate-180'
              }`}
            />
          </div>
          <div className="text-end shrink-0">
            <span className="text-sm font-black text-[var(--text-main)] font-mono">
              {formatPrice(total, 'EGP', locale)}
            </span>
            {isFreeShipping && (
              <span className="block text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                {isAr ? 'شحن مجاني ✓' : 'Free Shipping ✓'}
              </span>
            )}
          </div>
        </button>

        {mobileSummaryOpen && (
          <div className="px-4 pb-3.5 pt-2 border-t border-[var(--border-color)] space-y-2 text-xs bg-[var(--bg-secondary)]/50">
            {cartItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-main)] font-medium truncate">
                  {item.quantity} × {item.productName[locale] || item.productName.ar}
                </span>
                <span className="font-bold text-[var(--text-main)] shrink-0">
                  {formatPrice((item.unitPrice + (item.customizationPrice || 0)) * item.quantity, 'EGP', locale)}
                </span>
              </div>
            ))}
            <div className="pt-2 border-t border-[var(--border-color)] flex justify-between text-[var(--text-secondary)]">
              <span>{isAr ? `الشحن (${activeGovernorate.name.ar})` : `Shipping (${activeGovernorate.name.en})`}</span>
              <span className="font-bold text-[var(--text-main)]">
                {isFreeShipping ? (isAr ? 'مجاني' : 'Free') : formatPrice(shippingFee, 'EGP', locale)}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                <span>{isAr ? 'الخصم' : 'Discount'}</span>
                <span>-{formatPrice(discountAmount, 'EGP', locale)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Segmented Stepper Bar */}
      <div className="mb-5 sm:mb-8 p-2 sm:p-3 rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs">
        <div className="grid grid-cols-3 gap-2 sm:gap-4 text-center">
          {/* Step 1 */}
          <button
            type="button"
            onClick={() => setCurrentStep(1)}
            className={`flex items-center justify-center gap-2 p-2 rounded-sm text-xs sm:text-sm transition-all cursor-pointer ${
              currentStep === 1
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold shadow-xs'
                : currentStep > 1
                ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 font-medium'
                : 'text-[var(--text-secondary)] opacity-60'
            }`}
          >
            <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold border border-current">
              {currentStep > 1 ? '✓' : '1'}
            </span>
            <span className="hidden sm:inline">
              {isAr ? 'بيانات التوصيل والعنوان' : 'Delivery Address'}
            </span>
            <span className="sm:hidden">{isAr ? 'العنوان' : 'Address'}</span>
          </button>

          {/* Step 2 */}
          <button
            type="button"
            onClick={() => {
              if (currentStep > 2 || fullNameValue) setCurrentStep(2);
            }}
            className={`flex items-center justify-center gap-2 p-2 rounded-sm text-xs sm:text-sm transition-all cursor-pointer ${
              currentStep === 2
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold shadow-xs'
                : currentStep > 2
                ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 font-medium'
                : 'text-[var(--text-secondary)] opacity-60'
            }`}
          >
            <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold border border-current">
              {currentStep > 2 ? '✓' : '2'}
            </span>
            <span className="hidden sm:inline">
              {isAr ? 'طريقة الدفع وتأكيد الحجز' : 'Payment Method'}
            </span>
            <span className="sm:hidden">{isAr ? 'الدفع' : 'Payment'}</span>
          </button>

          {/* Step 3 */}
          <button
            type="button"
            onClick={() => {
              if (!fullNameValue || !streetValue) return;
              if (requiresTransferReceipt && !receipt?.url) {
                setPaymentMethodChosen(true);
                setCurrentStep(2);
                setReceiptError(
                  isAr
                    ? 'يرجى إرفاق صورة إيصال التحويل أولاً قبل الانتقال لمراجعة الطلب.'
                    : 'Please upload your transfer screenshot first.'
                );
                return;
              }
              setCurrentStep(3);
            }}
            className={`flex items-center justify-center gap-2 p-2 rounded-sm text-xs sm:text-sm transition-all cursor-pointer ${
              currentStep === 3
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold shadow-xs'
                : 'text-[var(--text-secondary)] opacity-60'
            }`}
          >
            <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold border border-current">
              3
            </span>
            <span className="hidden sm:inline">
              {isAr ? 'مراجعة وتأكيد الطلب' : 'Review & Confirm'}
            </span>
            <span className="sm:hidden">{isAr ? 'التأكيد' : 'Confirm'}</span>
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Stepped Content Area */}
          <div className="lg:col-span-2 space-y-6">

            {/* Google Sign-in Banner for Quick Fill (Only on Step 1 to keep Payment & Review ultra-clean!) */}
            {currentStep === 1 && (!customer ? (
              <div className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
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
                  </div>
                  <div>
                    <p className="text-xs font-bold text-neutral-900 dark:text-white">
                      {isAr ? 'لديك حساب في جيفورا؟' : 'Have a Givora account?'}
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      {isAr
                        ? 'سجل دخولك عبر Google لملء بيانات المستلم وعناوين التوصيل تلقائياً.'
                        : 'Sign in with Google to autofill your contact details and saved addresses.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-sm bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-colors shrink-0 cursor-pointer"
                >
                  <span>{isAr ? 'تسجيل الدخول عبر Google' : 'Sign in with Google'}</span>
                </button>
              </div>
            ) : (
              <div className="bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/60 rounded-sm p-3.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-[10px]">
                    ✓
                  </div>
                  <div>
                    <span className="text-neutral-600 dark:text-neutral-300">
                      {isAr ? 'تم تسجيل الدخول بحساب: ' : 'Signed in as: '}
                    </span>
                    <strong className="text-neutral-900 dark:text-white ms-1 font-semibold">
                      {customer.displayName}
                    </strong>
                    <span className="text-[11px] text-neutral-400 ms-2 font-mono">({customer.email})</span>
                  </div>
                </div>
                <Link
                  href={`/${locale}/account`}
                  className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300 hover:underline"
                >
                  {isAr ? 'إدارة العناوين' : 'Manage Addresses'}
                </Link>
              </div>
            ))}

            {/* STEP 1: DELIVERY & RECIPIENT INFORMATION — CLEAN, SPACIOUS, MULTI-CARD LUXURY LAYOUT */}
            {currentStep === 1 && (
              <div className="space-y-6 animate-in fade-in-50 duration-200">
                {/* Anti-abuse polite notice if customer already used 1st-order free shipping */}
                {isStandalone && customer && appFirstOrderPromoEnabled && !isEligibleForAppFreeShipping && eligibilityDenialReason && (
                  <div className="p-4 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex items-start gap-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                    <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-extrabold">{isAr ? 'ملاحظة بخصوص الشحن المجاني للتطبيق' : 'App Free Shipping Notice'}</p>
                      <p className="mt-0.5 font-medium opacity-90">{eligibilityDenialReason}</p>
                    </div>
                  </div>
                )}

                {/* CARD 1: CONTACT DETAILS */}
                <div className="bg-[var(--card-bg)] rounded-xl border border-[var(--border-color)] p-5 sm:p-7 space-y-6 shadow-xs">
                  <div className="flex items-center gap-3 pb-4 border-b border-[var(--border-color)]">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center text-xs font-black shrink-0">
                      1
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
                        {isAr ? 'بيانات التواصل' : 'Contact Information'}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {isAr ? 'عشان مندوب الشحن يتواصل معاك قبل التسليم مباشرة' : 'So our courier can reach you right before delivery'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <Input
                      label={isAr ? 'الاسم بالكامل' : 'Full Name'}
                      {...register('fullName')}
                      error={errors.fullName?.message}
                      placeholder={isAr ? 'مثال: أحمد محمد علي' : 'Full Name'}
                      required
                    />

                    <Input
                      label={isAr ? 'رقم الموبايل المصري' : 'Egyptian Mobile Number'}
                      type="tel"
                      placeholder="010XXXXXXXX"
                      dir="ltr"
                      {...register('phone')}
                      error={errors.phone?.message}
                      required
                    />
                  </div>

                  {/* Spacious WhatsApp Toggle Box */}
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 p-4 space-y-4">
                    <label className="flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-main)] cursor-pointer select-none leading-relaxed">
                      <input
                        type="checkbox"
                        {...register('useSameWhatsApp')}
                        className="accent-[var(--text-main)] h-4 w-4 rounded shrink-0"
                      />
                      <span>
                        {isAr
                          ? 'رقم الواتساب هو نفس رقم الموبايل لمتابعة حالة الطلب'
                          : 'WhatsApp number is the same as mobile for order updates'}
                      </span>
                    </label>

                    {!useSameWhatsApp && (
                      <div className="pt-1">
                        <Input
                          label={isAr ? 'رقم الواتساب البديل' : 'Alternative WhatsApp Number'}
                          type="tel"
                          placeholder="01XXXXXXXXX"
                          dir="ltr"
                          {...register('whatsappNumber')}
                          error={errors.whatsappNumber?.message}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* CARD 2: DELIVERY ADDRESS */}
                <div className="bg-[var(--card-bg)] rounded-xl border border-[var(--border-color)] p-5 sm:p-7 space-y-6 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[var(--border-color)]">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center text-xs font-black shrink-0">
                        2
                      </div>
                      <div>
                        <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
                          {isAr ? 'عنوان التوصيل بالتفصيل' : 'Delivery Address'}
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {isAr ? 'توصيل سريع وآمن لجميع محافظات ومراكز مصر' : 'Fast delivery across all Egyptian governorates'}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[11px] font-bold text-[var(--text-secondary)]">
                      <Clock className="h-3.5 w-3.5" />
                      <span>
                        {isAr
                          ? `${activeGovernorate.deliveryEstimateDays.min} - ${activeGovernorate.deliveryEstimateDays.max} أيام عمل`
                          : `${activeGovernorate.deliveryEstimateDays.min} - ${activeGovernorate.deliveryEstimateDays.max} business days`}
                      </span>
                    </span>
                  </div>

                  {/* Row 1: Governorate & City */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-start">
                    <Select
                      label={isAr ? 'المحافظة' : 'Governorate'}
                      {...register('governorateId')}
                      error={errors.governorateId?.message}
                      options={availableGovernorates.map((g) => {
                        const freeForGov = isFreeShipping || g.shippingFee === 0;
                        return {
                          value: g.id,
                          label: isAr
                            ? `${g.name.ar} — ${freeForGov ? 'شحن مجاني' : `${g.shippingFee} ج.م`}`
                            : `${g.name.en} — ${freeForGov ? 'Free Shipping' : `${g.shippingFee} EGP`}`,
                        };
                      })}
                      required
                    />

                    <div className="space-y-2.5">
                      <Select
                        label={isAr ? 'المدينة / المركز' : 'City / Center'}
                        {...register('cityId')}
                        error={errors.cityId?.message}
                        options={filteredCities.map((c) => ({
                          value: c.id,
                          label: isAr ? c.name.ar : c.name.en,
                        }))}
                        placeholder={isAr ? 'اختر المركز أو المدينة' : 'Select City/Center'}
                        required
                      />

                      {cities.length > 10 && (
                        <div className="relative">
                          <input
                            type="text"
                            placeholder={isAr ? 'ابحث بسرعة عن اسم المركز أو المدينة...' : 'Quick filter cities...'}
                            value={citySearchQuery}
                            onChange={(e) => setCitySearchQuery(e.target.value)}
                            className="w-full h-9 text-xs px-3 ps-8 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-main)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--text-main)]"
                          />
                          <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Row 2: District (when applicable) */}
                  {districts.length > 0 && (
                    <div>
                      <Select
                        label={isAr ? 'الحي / المنطقة الداخلية' : 'District'}
                        {...register('districtId')}
                        error={errors.districtId?.message}
                        options={districts.map((d) => ({
                          value: d.id,
                          label: isAr ? d.name.ar : d.name.en,
                        }))}
                        placeholder={isAr ? 'اختر الحي أو المنطقة' : 'Select District'}
                      />
                    </div>
                  )}

                  {/* Row 3: Street Name (true full-width!) */}
                  <div>
                    <Input
                      label={isAr ? 'اسم الشارع بالتفصيل' : 'Street Name'}
                      {...register('street')}
                      error={errors.street?.message}
                      placeholder={isAr ? 'مثال: شارع الجمهورية الرئيسي، متفرع من...' : 'Street name...'}
                      required
                    />
                  </div>

                  {/* Row 4: Building, Floor, Apartment in clean compact 3-column row (all optional) */}
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-5">
                    <Input
                      label={isAr ? 'العمارة' : 'Building'}
                      {...register('buildingNumber')}
                      error={errors.buildingNumber?.message}
                      placeholder={isAr ? 'اختياري' : 'Optional'}
                    />
                    <Input
                      label={isAr ? 'الدور' : 'Floor'}
                      {...register('floor')}
                      placeholder={isAr ? 'اختياري' : 'Optional'}
                    />
                    <Input
                      label={isAr ? 'الشقة' : 'Apt'}
                      {...register('apartmentNumber')}
                      placeholder={isAr ? 'اختياري' : 'Optional'}
                    />
                  </div>

                  {/* Row 5: Nearest Landmark (true full-width!) */}
                  <div>
                    <Input
                      label={isAr ? 'علامة مميزة قريبة منك (اختياري)' : 'Nearest Landmark (Optional)'}
                      {...register('landmark')}
                      placeholder={isAr ? 'مثال: بجوار صيدلية العزبي أو مسجد...' : 'Near landmark...'}
                    />
                  </div>
                </div>

                {/* CARD 3: OPTIONAL GIFT CARD & DELIVERY NOTES (COLLAPSIBLE SO FORM STAYS AIRY & UNCLUTTERED!) */}
                <div className="bg-[var(--card-bg)] rounded-xl border border-[var(--border-color)] overflow-hidden shadow-xs">
                  <button
                    type="button"
                    onClick={() => setShowOptionalGiftNotes((prev) => !prev)}
                    className="w-full p-5 sm:px-7 flex items-center justify-between gap-3 text-start hover:bg-[var(--bg-secondary)]/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-main)] flex items-center justify-center shrink-0">
                        <Gift className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[var(--text-main)] flex items-center gap-2 flex-wrap">
                          <span>{isAr ? 'رسالة إهداء أو ملاحظات لمندوب الشحن' : 'Gift Message & Delivery Notes'}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border-color)]">
                            {isAr ? 'اختياري' : 'Optional'}
                          </span>
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {isAr
                            ? 'اضغط هنا لو الطلب هدية لشخص تاني أو عندك ملاحظة خاصة للمندوب'
                            : 'Tap to add a free printed gift card, recipient name, or courier notes'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      className={`h-4 w-4 text-[var(--text-secondary)] transition-transform duration-200 shrink-0 ${
                        showOptionalGiftNotes ? 'rotate-90' : 'rtl:rotate-180'
                      }`}
                    />
                  </button>

                  {showOptionalGiftNotes && (
                    <div className="px-5 pb-6 sm:px-7 pt-2 border-t border-[var(--border-color)] space-y-5 animate-in fade-in duration-150">
                      <Input
                        label={isAr ? 'اسم مستلم الهدية (لو رايحة لشخص تاني كمفاجأة)' : 'Gift Recipient Name'}
                        {...register('recipientName')}
                        placeholder={isAr ? 'سيبها فاضية لو هتستلم الطلب بنفسك' : 'Leave blank if receiving yourself'}
                      />

                      <Textarea
                        label={isAr ? 'رسالة الإهداء (تُطبع مجاناً على كارت جيفورا الفاخر)' : 'Free Gift Card Message'}
                        {...register('giftMessage')}
                        placeholder={isAr ? 'اكتب رسالتك هنا وهنطبعها على كارت شيك مع الطلب مجاناً...' : 'Write your gift message...'}
                        rows={3}
                      />

                      <Textarea
                        label={isAr ? 'ملاحظات خاصة بمندوب الشحن' : 'Delivery Instructions'}
                        {...register('orderNotes')}
                        placeholder={isAr ? 'مواعيد الاتصال المفضلة أو أي تعليمات خاصة بالتسليم' : 'Preferred call times or courier notes'}
                        rows={2}
                      />
                    </div>
                  )}
                </div>

                {/* DEDICATED CUSTOMIZATION BLOCK FOR PRINTABLE / ENGRAVABLE PRODUCTS */}
                {customizableItems.length > 0 && (
                  <div className="bg-[var(--card-bg)] rounded-xl border border-[var(--border-color)] p-5 sm:p-7 space-y-5 shadow-xs">
                    <div className="flex items-center gap-3 pb-4 border-b border-[var(--border-color)]">
                      <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0">
                        <SlidersHorizontal className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
                          {isAr ? 'تخصيص المنتجات في طلبك (الصور ونصوص الحفر)' : 'Customization Details (Photos & Engravings)'}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {isAr
                            ? 'أرفق صور الطباعة واكتب نصوص الحفر للمنتجات المخصصة قبل المتابعة'
                            : 'Upload photos and write engraving texts for customized items'}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-4">
                      {customizableItems.map((item) => {
                        const isItemPrintable = !!(item.customizationSnapshot?.isPrintable || item.productType === 'printed' || (item as any).isPrintable);
                        const isItemEngravable = !!(item.customizationSnapshot?.isEngravable || item.productType === 'engraved' || (item as any).isEngravable);
                        const maxAllowed = item.customizationSnapshot?.maxPhotos || (item as any).maxPhotos || 1;
                        const currentCust = itemCustomizations[item.id] || { uploadedImages: [], engravingText: '', engravingDate: '' };
                        const isUploadingThis = !!uploadingItemIds[item.id];

                        return (
                          <div key={item.id} className="p-4 sm:p-5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 space-y-4">
                            <div className="flex items-center gap-3">
                              {item.productImage && (
                                <div className="relative w-12 h-12 rounded-md overflow-hidden flex-shrink-0 border border-[var(--border-color)]">
                                  <Image src={item.productImage} alt="" fill className="object-cover" />
                                </div>
                              )}
                              <div>
                                <p className="text-xs sm:text-sm font-bold text-[var(--text-main)]">
                                  {typeof item.productName === 'object' ? item.productName[locale] || item.productName.ar : item.productName}
                                </p>
                                <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] mt-1">
                                  {isItemPrintable && (
                                    <span className="bg-neutral-200 dark:bg-neutral-800 px-2 py-0.5 rounded-sm font-medium">
                                      {isAr ? `متاح طباعة ${maxAllowed} صور` : `Up to ${maxAllowed} photos`}
                                    </span>
                                  )}
                                  {isItemEngravable && (
                                    <span className="bg-neutral-200 dark:bg-neutral-800 px-2 py-0.5 rounded-sm font-medium">
                                      {isAr ? 'حفر بالليزر' : 'Laser Engraving'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {isItemPrintable && (
                              <div className="space-y-2.5 pt-3 border-t border-[var(--border-color)]">
                                <div className="flex items-center justify-between">
                                  <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                                    <Printer className="h-3.5 w-3.5" />
                                    <span>{isAr ? `صور الطباعة المطلوبة (حتى ${maxAllowed} صور):` : `Print Photos (up to ${maxAllowed}):`}</span>
                                  </label>
                                  <span className="text-[11px] font-mono font-bold text-[var(--text-secondary)]">
                                    {currentCust.uploadedImages.length} / {maxAllowed}
                                  </span>
                                </div>

                                {currentCust.uploadedImages.length < maxAllowed && (
                                  <div className="border border-dashed border-[var(--border-color)] rounded-md p-4 text-center bg-[var(--card-bg)]">
                                    <input
                                      type="file"
                                      id={`file-upload-${item.id}`}
                                      accept="image/*"
                                      className="hidden"
                                      disabled={isUploadingThis}
                                      onChange={(e) => handleItemImageUpload(item.id, maxAllowed, e)}
                                    />
                                    <label
                                      htmlFor={`file-upload-${item.id}`}
                                      className="cursor-pointer flex flex-col items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-main)]"
                                    >
                                      <Upload className="h-4 w-4" />
                                      <span>{isUploadingThis ? (isAr ? 'جاري رفع الصورة...' : 'Uploading...') : (isAr ? 'اضغط لاختيار صورة من جهازك' : 'Select Photo')}</span>
                                    </label>
                                  </div>
                                )}

                                {currentCust.uploadedImages.length > 0 && (
                                  <div className="flex flex-wrap gap-2.5 pt-1">
                                    {currentCust.uploadedImages.map((img, imgIdx) => (
                                      <div key={imgIdx} className="relative w-16 h-16 rounded-md overflow-hidden border border-[var(--border-color)] group">
                                        <Image src={img.url} alt="" fill className="object-cover" />
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveItemImage(item.id, imgIdx)}
                                          className="absolute inset-0 bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                        >
                                          <Trash2 className="h-4 w-4 text-red-400" />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}

                            {isItemEngravable && (
                              <div className="space-y-2.5 pt-3 border-t border-[var(--border-color)]">
                                <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>{isAr ? 'الاسم أو النص المطلوب حفره بالليزر:' : 'Name or Text to Engrave:'}</span>
                                </label>
                                <Input
                                  placeholder={isAr ? 'اكتب الاسم أو العبارة المطلوبة...' : 'Enter inscription...'}
                                  value={currentCust.engravingText || ''}
                                  onChange={(e) => handleItemEngravingChange(item.id, e.target.value)}
                                  maxLength={40}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Prominent Spacious Continue CTA */}
                <div className="pt-2 flex justify-end">
                  <Button
                    type="button"
                    size="lg"
                    onClick={handleProceedToPayment}
                    className="w-full sm:w-auto min-w-[240px] h-12 rounded-xl font-extrabold"
                    rightIcon={<ChevronRight className="h-4 w-4 rtl:rotate-180" />}
                  >
                    {isAr ? 'المتابعة إلى خطوة الدفع' : 'Continue to Payment'}
                  </Button>
                </div>
              </div>
            )}

            {/* STEP 2: PROGRESSIVE, UNCLUTTERED PAYMENT FLOW */}
            {currentStep === 2 && (() => {
              const showCod = paymentSettings.cod.isEnabled;
              const showInsta = paymentSettings.instapay.isEnabled;
              const showWallets = paymentSettings.wallets.isEnabled && activeWallets.length > 0;
              const needsTransfer =
                isCodWithAdvance ||
                selectedPaymentMethod === 'instapay' ||
                selectedPaymentMethod === 'wallets';

              const selectMethodAndContinue = (method: 'cash_on_delivery' | 'instapay' | 'wallets') => {
                setValue('paymentMethod', method, { shouldValidate: true });
                setReceiptError(null);
                setPaymentMethodChosen(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              };

              const selectedMethodTitle =
                selectedPaymentMethod === 'cash_on_delivery'
                  ? paymentSettings.cod.name[locale] || (isAr ? 'الدفع عند الاستلام' : 'Cash on Delivery')
                  : selectedPaymentMethod === 'instapay'
                  ? paymentSettings.instapay.name[locale] || (isAr ? 'إنستاباي (InstaPay)' : 'InstaPay')
                  : paymentSettings.wallets.name[locale] || (isAr ? 'محفظة إلكترونية كاش' : 'Mobile Wallet');

              return (
                <div className="space-y-4 animate-in fade-in-50 duration-200">
                  {/* STAGE 2A: FIRST CHOOSE PAYMENT METHOD (ZERO CLUTTER!) */}
                  {!paymentMethodChosen ? (
                    <div className="bg-[var(--card-bg)] rounded-xl border border-[var(--border-color)] p-5 sm:p-7 space-y-5 shadow-xs">
                      <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--border-color)]">
                        <div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#B59224] dark:text-[#E8C868] block mb-0.5">
                            {isAr ? 'الخطوة 2 من 3' : 'Step 2 of 3'}
                          </span>
                          <h2 className="text-base sm:text-lg font-extrabold text-[var(--text-main)]">
                            {isAr ? 'كيف تفضل الدفع؟' : 'How would you like to pay?'}
                          </h2>
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                            {isAr
                              ? 'اختر الطريقة المناسبة ليك وهتظهرلك تفاصيلها خطوة بخطوة'
                              : 'Tap a payment method to see its clear step-by-step instructions'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(1)}
                          className="text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-main)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                          <span>{isAr ? 'العنوان' : 'Address'}</span>
                        </button>
                      </div>

                      <div className="space-y-3">
                        {/* Option 1: Cash on Delivery */}
                        {showCod && (
                          <button
                            type="button"
                            onClick={() => selectMethodAndContinue('cash_on_delivery')}
                            className="w-full group text-start p-4 sm:p-5 rounded-xl border-2 border-[var(--border-color)] hover:border-neutral-950 dark:hover:border-white bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)]/60 transition-all cursor-pointer flex items-center justify-between gap-3 active:scale-[0.99]"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-11 h-11 rounded-xl bg-neutral-950 text-[#E8C868] dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 shadow-xs">
                                <Banknote className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
                                    {paymentSettings.cod.name[locale] || (isAr ? 'الدفع عند الاستلام' : 'Cash on Delivery')}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-[10px] font-extrabold">
                                    {isAr ? 'الأكثر اختياراً' : 'Most Popular'}
                                  </span>
                                </div>
                                <p className="text-xs text-[var(--text-secondary)] leading-snug">
                                  {isFreeShipping
                                    ? isAr
                                      ? `ادفع ${formatPrice(total, 'EGP', locale)} كاش للمندوب • شحن مجاني ✓`
                                      : `Pay ${formatPrice(total, 'EGP', locale)} cash • Free shipping ✓`
                                    : paymentSettings.cod.requireAdvanceShipping && shippingFee > 0
                                    ? isAr
                                      ? `حوّل الشحن فقط (${formatPrice(shippingFee, 'EGP', locale)}) والباقي كاش للمندوب`
                                      : `Transfer shipping (${formatPrice(shippingFee, 'EGP', locale)}) now + rest in cash`
                                    : isAr
                                    ? 'ادفع كامل قيمة الطلب كاش عند استلامه'
                                    : 'Pay the full amount in cash on delivery'}
                                </p>
                              </div>
                            </div>
                            <ChevronLeft className="h-5 w-5 text-[var(--text-secondary)] group-hover:text-[var(--text-main)] ltr:rotate-180 shrink-0 transition-transform group-hover:-translate-x-0.5" />
                          </button>
                        )}

                        {/* Option 2: InstaPay */}
                        {showInsta && (
                          <button
                            type="button"
                            onClick={() => selectMethodAndContinue('instapay')}
                            className="w-full group text-start p-4 sm:p-5 rounded-xl border-2 border-[var(--border-color)] hover:border-neutral-950 dark:hover:border-white bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)]/60 transition-all cursor-pointer flex items-center justify-between gap-3 active:scale-[0.99]"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-11 h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-white flex items-center justify-center shrink-0">
                                <Smartphone className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <span className="text-sm sm:text-base font-extrabold text-[var(--text-main)] block">
                                  {paymentSettings.instapay.name[locale] || (isAr ? 'إنستاباي (InstaPay)' : 'InstaPay')}
                                </span>
                                <p className="text-xs text-[var(--text-secondary)] leading-snug">
                                  {isAr
                                    ? `تحويل فوري لكامل المبلغ (${formatPrice(total, 'EGP', locale)}) وتأكيد سريع`
                                    : `Instant full transfer (${formatPrice(total, 'EGP', locale)})`}
                                </p>
                              </div>
                            </div>
                            <ChevronLeft className="h-5 w-5 text-[var(--text-secondary)] group-hover:text-[var(--text-main)] ltr:rotate-180 shrink-0 transition-transform group-hover:-translate-x-0.5" />
                          </button>
                        )}

                        {/* Option 3: Mobile Wallets */}
                        {showWallets && (
                          <button
                            type="button"
                            onClick={() => selectMethodAndContinue('wallets')}
                            className="w-full group text-start p-4 sm:p-5 rounded-xl border-2 border-[var(--border-color)] hover:border-neutral-950 dark:hover:border-white bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)]/60 transition-all cursor-pointer flex items-center justify-between gap-3 active:scale-[0.99]"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-11 h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-white flex items-center justify-center shrink-0">
                                <Wallet className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <span className="text-sm sm:text-base font-extrabold text-[var(--text-main)] block">
                                  {paymentSettings.wallets.name[locale] || (isAr ? 'محفظة إلكترونية كاش' : 'Mobile Wallets')}
                                </span>
                                <p className="text-xs text-[var(--text-secondary)] leading-snug">
                                  {isAr ? 'فودافون كاش • اتصالات • أورنج • وي باي' : 'Vodafone Cash • Etisalat • Orange • WE Pay'}
                                </p>
                              </div>
                            </div>
                            <ChevronLeft className="h-5 w-5 text-[var(--text-secondary)] group-hover:text-[var(--text-main)] ltr:rotate-180 shrink-0 transition-transform group-hover:-translate-x-0.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* STAGE 2B: ORGANIZED GUIDED DETAILS FOR THE CHOSEN PAYMENT METHOD ONLY */
                    <div className="space-y-4">
                      {/* Chosen Method Top Pill with 1-Tap Change */}
                      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] px-4 py-3.5 flex items-center justify-between gap-3 shadow-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-neutral-950 text-[#E8C868] dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0">
                            {selectedPaymentMethod === 'cash_on_delivery' ? (
                              <Banknote className="h-4 w-4" />
                            ) : selectedPaymentMethod === 'instapay' ? (
                              <Smartphone className="h-4 w-4" />
                            ) : (
                              <Wallet className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold text-[var(--text-secondary)] block">
                              {isAr ? 'طريقة الدفع المختارة' : 'Selected Method'}
                            </span>
                            <p className="text-sm font-extrabold text-[var(--text-main)] truncate">
                              {selectedMethodTitle}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPaymentMethodChosen(false)}
                          className="px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-neutral-950 dark:hover:border-white text-xs font-extrabold text-[var(--text-main)] transition-colors cursor-pointer shrink-0"
                        >
                          {isAr ? 'تغيير الطريقة' : 'Change'}
                        </button>
                      </div>

                      {/* Case 1: Pure Cash on Delivery (No Advance Needed!) */}
                      {selectedPaymentMethod === 'cash_on_delivery' && !isCodWithAdvance && (
                        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 p-5 space-y-3 shadow-xs">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                              <CheckCircle2 className="h-5 w-5" />
                            </div>
                            <div className="space-y-1">
                              <h3 className="text-sm sm:text-base font-extrabold text-emerald-950 dark:text-emerald-100">
                                {isAr ? 'جاهز لتأكيد الطلب بدون أي تحويل!' : 'Ready to confirm — no upfront transfer needed!'}
                              </h3>
                              <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                                {isAr
                                  ? `هتدفع المبلغ بالكامل (${formatPrice(total, 'EGP', locale)}) كاش لمندوب الشحن عند استلام طلبك.`
                                  : `You will pay the full total (${formatPrice(total, 'EGP', locale)}) in cash to the courier upon delivery.`}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Case 2: Cash on Delivery WITH Advance Shipping — Super Clean 2-Card Flow */}
                      {isCodWithAdvance && (
                        <div className="space-y-4">
                          {/* Clear Amount Split Card */}
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 space-y-3 shadow-xs">
                            <p className="text-xs font-bold text-[var(--text-secondary)] leading-relaxed">
                              {isAr
                                ? 'لتأكيد جدية الحجز والشحن، حوّل مصاريف الشحن فقط دلوقتي، وباقي قيمة المنتجات هتدفعها كاش للمندوب:'
                                : 'To confirm dispatch, transfer only the shipping fee now and pay the rest in cash on delivery:'}
                            </p>
                            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                              <div className="p-3.5 rounded-xl bg-[#09090B] text-white border border-[#D4AF37]/40">
                                <span className="text-[10px] sm:text-[11px] font-bold text-[#E8C868] block">
                                  {isAr ? 'تحويل الآن (الشحن)' : 'Transfer Now'}
                                </span>
                                <strong className="text-lg sm:text-xl font-black font-mono mt-1 block">
                                  {formatPrice(shippingFee, 'EGP', locale)}
                                </strong>
                              </div>
                              <div className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                <span className="text-[10px] sm:text-[11px] font-bold text-[var(--text-secondary)] block">
                                  {isAr ? 'كاش عند الاستلام' : 'Cash on Delivery'}
                                </span>
                                <strong className="text-lg sm:text-xl font-black font-mono text-[var(--text-main)] mt-1 block">
                                  {formatPrice(remainingDueOnDelivery, 'EGP', locale)}
                                </strong>
                              </div>
                            </div>
                          </div>

                          {/* Sub-Step 1: Choose Transfer Channel & Copy Number */}
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 space-y-4 shadow-xs">
                            <div className="flex items-center gap-2.5">
                              <span className="w-6 h-6 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-black flex items-center justify-center shrink-0">
                                1
                              </span>
                              <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                                {isAr ? 'اختر وسيلة تحويل الشحن وانسخ الرقم' : 'Choose transfer method & copy account'}
                              </h3>
                            </div>

                            {showInsta && showWallets && (
                              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                <button
                                  type="button"
                                  onClick={() => setCodAdvanceMethod('instapay')}
                                  className={`py-2.5 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                                    codAdvanceMethod === 'instapay'
                                      ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-xs'
                                      : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                                  }`}
                                >
                                  <Smartphone className="h-3.5 w-3.5" />
                                  <span>{isAr ? 'إنستاباي' : 'InstaPay'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCodAdvanceMethod('wallet')}
                                  className={`py-2.5 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                                    codAdvanceMethod === 'wallet'
                                      ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-xs'
                                      : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                                  }`}
                                >
                                  <Wallet className="h-3.5 w-3.5" />
                                  <span>{isAr ? 'محفظة كاش' : 'Wallet'}</span>
                                </button>
                              </div>
                            )}

                            {/* InstaPay Copy Box */}
                            {codAdvanceMethod === 'instapay' && showInsta && (
                              <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                                    {isAr ? 'حساب إنستاباي' : 'InstaPay IPA'} • {paymentSettings.instapay.accountHolderName}
                                  </span>
                                  <span className="font-mono text-base font-black text-[var(--text-main)] select-all block truncate mt-0.5" dir="ltr">
                                    {paymentSettings.instapay.ipa}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(paymentSettings.instapay.ipa, 'cod_ipa')}
                                  className="inline-flex items-center gap-1.5 text-xs font-extrabold px-4 py-2.5 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 cursor-pointer shrink-0"
                                >
                                  {copiedKey === 'cod_ipa' ? (
                                    <>
                                      <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                                      <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3.5 w-3.5" />
                                      <span>{isAr ? 'نسخ' : 'Copy'}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            {/* Mobile Wallet Copy Box */}
                            {(codAdvanceMethod === 'wallet' || !showInsta) && showWallets && (
                              <div className="space-y-2">
                                {activeWallets.map((w) => {
                                  const isActiveW = selectedWalletId === w.id;
                                  return (
                                    <div
                                      key={w.id}
                                      onClick={() => setSelectedWalletId(w.id)}
                                      className={`p-3.5 rounded-xl border-2 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                                        isActiveW
                                          ? 'border-neutral-950 dark:border-white bg-[var(--bg-secondary)]'
                                          : 'border-[var(--border-color)] bg-[var(--card-bg)]'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <span className="text-[11px] font-bold text-[var(--text-secondary)] block">
                                          {w.provider}{w.accountHolder ? ` • ${w.accountHolder}` : ''}
                                        </span>
                                        <span className="font-mono text-base font-black text-[var(--text-main)] select-all block mt-0.5" dir="ltr">
                                          {w.number}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedWalletId(w.id);
                                          copyToClipboard(w.number, `cod_w_${w.id}`);
                                        }}
                                        className="inline-flex items-center gap-1.5 text-xs font-extrabold px-4 py-2.5 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 cursor-pointer shrink-0"
                                      >
                                        {copiedKey === `cod_w_${w.id}` ? (
                                          <>
                                            <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                                            <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="h-3.5 w-3.5" />
                                            <span>{isAr ? 'نسخ' : 'Copy'}</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Sub-Step 2: Upload Receipt (MANDATORY for COD advance shipping) */}
                          <div
                            ref={receiptSectionRef}
                            className={`rounded-xl border-2 bg-[var(--card-bg)] p-4 sm:p-5 space-y-3 shadow-xs transition-colors ${
                              receiptError
                                ? 'border-red-500 bg-red-50/30 dark:bg-red-950/15'
                                : 'border-[var(--border-color)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-black flex items-center justify-center shrink-0">
                                  2
                                </span>
                                <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                                  {isAr ? 'ارفع صورة إيصال تحويل الشحن' : 'Upload shipping transfer screenshot'}
                                </h3>
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-red-500/12 text-red-600 dark:text-red-400 text-[10px] font-extrabold shrink-0">
                                {isAr ? 'إجباري' : 'Required'}
                              </span>
                            </div>

                            {receiptError && (
                              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>{receiptError}</span>
                              </div>
                            )}

                            <ReceiptUploader
                              locale={locale}
                              onUploadSuccess={(r) => {
                                setReceipt(r);
                                setReceiptError(null);
                              }}
                              onRemove={() => setReceipt(null)}
                              required={true}
                            />
                          </div>
                        </div>
                      )}

                      {/* Case 3: Full InstaPay Payment */}
                      {selectedPaymentMethod === 'instapay' && (
                        <div className="space-y-4">
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 space-y-4 shadow-xs">
                            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#09090B] text-white border border-[#D4AF37]/40">
                              <span className="text-xs font-bold text-[#E8C868]">
                                {isAr ? 'المبلغ المطلوب تحويله بالكامل' : 'Total Amount to Transfer'}
                              </span>
                              <strong className="text-lg font-black font-mono">{formatPrice(total, 'EGP', locale)}</strong>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <span className="w-6 h-6 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-black flex items-center justify-center shrink-0">
                                1
                              </span>
                              <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                                {isAr ? 'انسخ حساب إنستاباي وحوّل المبلغ' : 'Copy InstaPay address & transfer'}
                              </h3>
                            </div>

                            <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                                  {isAr ? 'الاسم المسجل:' : 'Account Holder:'} {paymentSettings.instapay.accountHolderName}
                                </span>
                                <span className="font-mono text-base font-black text-[var(--text-main)] select-all block truncate mt-0.5" dir="ltr">
                                  {paymentSettings.instapay.ipa}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(paymentSettings.instapay.ipa, 'full_ipa')}
                                className="inline-flex items-center gap-1.5 text-xs font-extrabold px-4 py-2.5 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 cursor-pointer shrink-0"
                              >
                                {copiedKey === 'full_ipa' ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                                    <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    <span>{isAr ? 'نسخ' : 'Copy'}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div
                            ref={receiptSectionRef}
                            className={`rounded-xl border-2 bg-[var(--card-bg)] p-4 sm:p-5 space-y-3 shadow-xs transition-colors ${
                              receiptError
                                ? 'border-red-500 bg-red-50/30 dark:bg-red-950/15'
                                : 'border-[var(--border-color)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-black flex items-center justify-center shrink-0">
                                  2
                                </span>
                                <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                                  {isAr ? 'ارفع صورة إيصال التحويل' : 'Upload transfer screenshot'}
                                </h3>
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-red-500/12 text-red-600 dark:text-red-400 text-[10px] font-extrabold shrink-0">
                                {isAr ? 'إجباري' : 'Required'}
                              </span>
                            </div>

                            {receiptError && (
                              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>{receiptError}</span>
                              </div>
                            )}

                            <ReceiptUploader
                              locale={locale}
                              onUploadSuccess={(r) => {
                                setReceipt(r);
                                setReceiptError(null);
                              }}
                              onRemove={() => setReceipt(null)}
                              required={true}
                            />
                          </div>
                        </div>
                      )}

                      {/* Case 4: Full Mobile Wallets Payment */}
                      {selectedPaymentMethod === 'wallets' && (
                        <div className="space-y-4">
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 space-y-4 shadow-xs">
                            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#09090B] text-white border border-[#D4AF37]/40">
                              <span className="text-xs font-bold text-[#E8C868]">
                                {isAr ? 'المبلغ المطلوب تحويله بالكامل' : 'Total Amount to Transfer'}
                              </span>
                              <strong className="text-lg font-black font-mono">{formatPrice(total, 'EGP', locale)}</strong>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <span className="w-6 h-6 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-black flex items-center justify-center shrink-0">
                                1
                              </span>
                              <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                                {isAr ? 'اختر المحفظة وانسخ الرقم' : 'Choose a wallet & copy number'}
                              </h3>
                            </div>

                            <div className="space-y-2">
                              {activeWallets.map((w) => {
                                const isActiveW = selectedWalletId === w.id;
                                return (
                                  <div
                                    key={w.id}
                                    onClick={() => setSelectedWalletId(w.id)}
                                    className={`p-3.5 rounded-xl border-2 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                                      isActiveW
                                        ? 'border-neutral-950 dark:border-white bg-[var(--bg-secondary)]'
                                        : 'border-[var(--border-color)] bg-[var(--card-bg)]'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <span className="text-[11px] font-bold text-[var(--text-secondary)] block">
                                        {w.provider}{w.accountHolder ? ` • ${w.accountHolder}` : ''}
                                      </span>
                                      <span className="font-mono text-base font-black text-[var(--text-main)] select-all block mt-0.5" dir="ltr">
                                        {w.number}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedWalletId(w.id);
                                        copyToClipboard(w.number, `full_w_${w.id}`);
                                      }}
                                      className="inline-flex items-center gap-1.5 text-xs font-extrabold px-4 py-2.5 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 cursor-pointer shrink-0"
                                    >
                                      {copiedKey === `full_w_${w.id}` ? (
                                        <>
                                          <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                                          <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3.5 w-3.5" />
                                          <span>{isAr ? 'نسخ' : 'Copy'}</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          <div
                            ref={receiptSectionRef}
                            className={`rounded-xl border-2 bg-[var(--card-bg)] p-4 sm:p-5 space-y-3 shadow-xs transition-colors ${
                              receiptError
                                ? 'border-red-500 bg-red-50/30 dark:bg-red-950/15'
                                : 'border-[var(--border-color)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-black flex items-center justify-center shrink-0">
                                  2
                                </span>
                                <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                                  {isAr ? 'ارفع صورة إيصال التحويل' : 'Upload transfer screenshot'}
                                </h3>
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-red-500/12 text-red-600 dark:text-red-400 text-[10px] font-extrabold shrink-0">
                                {isAr ? 'إجباري' : 'Required'}
                              </span>
                            </div>

                            {receiptError && (
                              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>{receiptError}</span>
                              </div>
                            )}

                            <ReceiptUploader
                              locale={locale}
                              onUploadSuccess={(r) => {
                                setReceipt(r);
                                setReceiptError(null);
                              }}
                              onRemove={() => setReceipt(null)}
                              required={true}
                            />
                          </div>
                        </div>
                      )}

                      {needsTransfer && (
                        <div className="px-1 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>
                            {isAr
                              ? 'يتم مراجعة الإيصال وتأكيد طلبك فورياً من فريق جيفورا.'
                              : 'Receipts are verified promptly by the Givora team.'}
                          </span>
                        </div>
                      )}

                      {/* Desktop Step 2 Navigation */}
                      <div className="hidden lg:flex pt-2 items-center justify-between gap-4">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setPaymentMethodChosen(false)}
                          leftIcon={<ChevronLeft className="h-4 w-4 rtl:rotate-180" />}
                        >
                          {isAr ? 'تغيير طريقة الدفع' : 'Change Method'}
                        </Button>

                        <Button
                          type="button"
                          size="lg"
                          onClick={handleProceedToReview}
                          className="min-w-[220px] h-12 rounded-xl font-extrabold"
                          rightIcon={<ChevronRight className="h-4 w-4 rtl:rotate-180" />}
                        >
                          {isAr ? 'المتابعة لمراجعة الطلب' : 'Continue to Review'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* STEP 3: ORDER REVIEW & FINAL CONFIRMATION */}
            {currentStep === 3 && (
              <div className="space-y-6 animate-in fade-in-50 duration-200">
                {/* Summary Card 1: Delivery Details */}
                <div className="bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] p-6 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)] flex items-center gap-2">
                      <MapPin className="h-4 w-4" />
                      <span>{isAr ? 'عنوان ومكان استلام الهدية' : 'Delivery & Recipient Summary'}</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="text-xs text-[var(--text-main)] font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <Edit2 className="h-3 w-3" />
                      <span>{isAr ? 'تعديل' : 'Edit'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <span className="text-[var(--text-secondary)] block mb-1">{isAr ? 'اسم العميل:' : 'Customer Name:'}</span>
                      <strong className="text-sm text-[var(--text-main)]">{fullNameValue || '—'}</strong>
                    </div>

                    <div>
                      <span className="text-[var(--text-secondary)] block mb-1">{isAr ? 'رقم الهاتف والتواصل:' : 'Phone / Contact:'}</span>
                      <strong className="text-sm text-[var(--text-main)] font-mono">{phoneValue || '—'}</strong>
                    </div>

                    <div className="sm:col-span-2 p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-1">
                      <span className="text-[var(--text-secondary)] block">{isAr ? 'عنوان التوصيل المعتمد:' : 'Full Destination Address:'}</span>
                      <p className="text-sm font-medium text-[var(--text-main)] leading-relaxed">
                        {activeGovernorate.name[locale]} — {activeCity?.name[locale] || ''}
                        {streetValue ? (isAr ? `، شارع ${streetValue}` : `, ${streetValue}`) : ''}
                        {buildingNumberValue ? (isAr ? `، مبنى ${buildingNumberValue}` : `, Bldg ${buildingNumberValue}`) : ''}
                        {floorValue ? (isAr ? `، الدور ${floorValue}` : `, Floor ${floorValue}`) : ''}
                        {apartmentNumberValue ? (isAr ? `، شقة ${apartmentNumberValue}` : `, Apt ${apartmentNumberValue}`) : ''}
                        {landmarkValue ? (isAr ? ` (علامة مميزة: ${landmarkValue})` : ` (Landmark: ${landmarkValue})`) : ''}
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] pt-1">
                        <Truck className="h-3.5 w-3.5" />
                        <span>
                          {isAr
                            ? `موعد الوصول المتوقع: خلال ${activeGovernorate.deliveryEstimateDays.min} إلى ${activeGovernorate.deliveryEstimateDays.max} أيام عمل`
                            : `Estimated delivery: ${activeGovernorate.deliveryEstimateDays.min} to ${activeGovernorate.deliveryEstimateDays.max} business days`}
                        </span>
                      </div>
                    </div>

                    {recipientNameValue && (
                      <div className="sm:col-span-2">
                        <span className="text-[var(--text-secondary)] block mb-1">{isAr ? 'مستلم الهدية (مفاجأة):' : 'Gift Recipient:'}</span>
                        <strong className="text-sm text-[var(--text-main)]">{recipientNameValue}</strong>
                      </div>
                    )}

                    {giftMessageValue && (
                      <div className="sm:col-span-2 p-3 rounded-xs border border-dashed border-[var(--border-color)] bg-[var(--card-bg)]">
                        <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1 mb-1">
                          <Gift className="h-3.5 w-3.5 text-amber-600" />
                          <span>{isAr ? 'كارت الإهداء المرفق مع الهدية:' : 'Gift Card Message:'}</span>
                        </span>
                        <p className="text-xs text-[var(--text-main)] italic">&ldquo;{giftMessageValue}&rdquo;</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Summary Card 2: Payment Plan */}
                <div className="bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] p-6 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)] flex items-center gap-2">
                      <Wallet className="h-4 w-4" />
                      <span>{isAr ? 'خطة وطريقة الدفع المعتمدة' : 'Payment Method Summary'}</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="text-xs text-[var(--text-main)] font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <Edit2 className="h-3 w-3" />
                      <span>{isAr ? 'تعديل' : 'Edit'}</span>
                    </button>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="flex items-center justify-between p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                      <div>
                        <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? 'طريقة الدفع المختارة:' : 'Selected Method:'}</span>
                        <strong className="text-sm text-[var(--text-main)]">
                          {selectedPaymentMethod === 'cash_on_delivery'
                            ? paymentSettings.cod.name[locale]
                            : selectedPaymentMethod === 'instapay'
                            ? paymentSettings.instapay.name[locale]
                            : paymentSettings.wallets.name[locale]}
                        </strong>
                      </div>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-xs bg-neutral-900 text-white dark:bg-white dark:text-neutral-900">
                        {isCodWithAdvance
                          ? (isAr ? 'دفع عند الاستلام مع جدية شحن' : 'COD + Advance Shipping')
                          : selectedPaymentMethod === 'cash_on_delivery'
                          ? (isAr ? 'كاش عند الاستلام' : 'Cash on Delivery')
                          : (isAr ? 'دفع إلكتروني كامل' : 'Full Payment')}
                      </span>
                    </div>

                    {isCodWithAdvance && (
                      <div className="p-3 rounded-xs border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 space-y-1.5">
                        <div className="flex justify-between items-center text-amber-900 dark:text-amber-200 font-bold">
                          <span>{isAr ? 'مصاريف الشحن المطلوب تحويلها مسبقاً:' : 'Advance Shipping Due:'}</span>
                          <span className="font-extrabold text-sm">{formatPrice(shippingFee, 'EGP', locale)}</span>
                        </div>
                        <div className="flex justify-between items-center text-[var(--text-main)] pt-1 border-t border-amber-200 dark:border-amber-800 font-semibold">
                          <span>{isAr ? 'المتبقي كاش عند استلام الهدية:' : 'Remaining on Delivery:'}</span>
                          <span className="font-bold text-sm">{formatPrice(remainingDueOnDelivery, 'EGP', locale)}</span>
                        </div>
                      </div>
                    )}

                    {receipt && (
                      <div className="p-2.5 rounded-xs border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                        <FileCheck className="h-4 w-4 flex-shrink-0" />
                        <span className="truncate">
                          {isAr ? 'تم إرفاق إيصال التحويل بنجاح:' : 'Receipt Attached:'} {receipt.fileName}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Summary Card 3: Customization Details if any */}
                {customizableItems.length > 0 && (
                  <div className="bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] p-6 space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                      <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)] flex items-center gap-2">
                        <SlidersHorizontal className="h-4 w-4" />
                        <span>{isAr ? 'بيانات التخصيص المرفقة بالطلب' : 'Customization Details'}</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(1)}
                        className="text-xs text-[var(--text-main)] font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <Edit2 className="h-3 w-3" />
                        <span>{isAr ? 'تعديل' : 'Edit'}</span>
                      </button>
                    </div>

                    <div className="space-y-3">
                      {customizableItems.map((item) => {
                        const cust = itemCustomizations[item.id];
                        const isItemPrintable = !!(item.customizationSnapshot?.isPrintable || item.productType === 'printed' || (item as any).isPrintable);
                        const isItemEngravable = !!(item.customizationSnapshot?.isEngravable || item.productType === 'engraved' || (item as any).isEngravable);

                        return (
                          <div key={item.id} className="p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-2 text-xs">
                            <p className="font-bold text-[var(--text-main)]">
                              {typeof item.productName === 'object' ? item.productName[locale] || item.productName.ar : item.productName}
                            </p>
                            {isItemPrintable && (
                              <div>
                                <span className="text-[var(--text-secondary)] block mb-1">
                                  {isAr ? `صور الطباعة (${cust?.uploadedImages?.length || 0} صور):` : `Print Photos (${cust?.uploadedImages?.length || 0}):`}
                                </span>
                                {cust?.uploadedImages && cust.uploadedImages.length > 0 ? (
                                  <div className="flex flex-wrap gap-2">
                                    {cust.uploadedImages.map((img, i) => (
                                      <div key={i} className="relative w-12 h-12 rounded-xs overflow-hidden border border-[var(--border-color)]">
                                        <Image src={img.url} alt="" fill className="object-cover" />
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-amber-600 font-medium">
                                    {isAr ? 'لم يتم إرفاق صور' : 'No photos attached'}
                                  </span>
                                )}
                              </div>
                            )}
                            {isItemEngravable && (
                              <div>
                                <span className="text-[var(--text-secondary)] block mb-0.5">
                                  {isAr ? 'النص المطلوب حفره:' : 'Engraving text:'}
                                </span>
                                <strong className="text-sm text-[var(--text-main)]">
                                  {cust?.engravingText || (isAr ? 'لم يتم إدخال نص' : 'None entered')}
                                </strong>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Navigation & Submit CTA */}
                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCurrentStep(2)}
                    leftIcon={<ChevronLeft className="h-4 w-4 rtl:rotate-180" />}
                  >
                    {isAr ? 'السابق: تعديل طريقة الدفع' : 'Back to Payment'}
                  </Button>

                  <Button
                    type="submit"
                    isLoading={isSubmitting}
                    size="xl"
                    className="w-full sm:w-auto px-10"
                    rightIcon={<CheckCircle2 className="h-5 w-5" />}
                  >
                    {isAr ? 'تأكيد وإرسال الطلب النهائي' : 'Confirm & Place Order'}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Sidebar Summary (Desktop only — mobile has top summary + sticky bottom CTA bar!) */}
          <div className="hidden lg:block lg:col-span-1">
            <div className="sticky top-24 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-6 space-y-4 shadow-xs">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)] pb-3 border-b border-[var(--border-color)] flex items-center justify-between">
                <span>{isAr ? 'ملخص الحساب والطلب' : 'Order Breakdown'}</span>
                <span className="text-xs font-normal text-[var(--text-secondary)] font-mono">
                  {cartItems.length} {isAr ? 'منتجات' : cartItems.length === 1 ? 'item' : 'items'}
                </span>
              </h2>

              {/* Itemized preview */}
              {cartItems.length > 0 && (
                <div className="space-y-2 pb-3 border-b border-[var(--border-color)] max-h-48 overflow-y-auto">
                  {cartItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs gap-2">
                      <div className="truncate flex-1">
                        <span className="font-medium text-[var(--text-main)] block truncate">
                          {item.productName[locale] || item.productName.ar}
                        </span>
                        <span className="text-[var(--text-secondary)] text-[11px]">
                          {item.quantity} &times; {formatPrice(item.unitPrice + (item.customizationPrice || 0), 'EGP', locale)}
                        </span>
                      </div>
                      <span className="font-semibold text-[var(--text-main)] flex-shrink-0">
                        {formatPrice((item.unitPrice + (item.customizationPrice || 0)) * item.quantity, 'EGP', locale)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">{isAr ? 'قيمة المنتجات' : 'Products Total'}</span>
                  <span className="text-[var(--text-main)] font-semibold">{formatPrice(subtotal, 'EGP', locale)}</span>
                </div>

                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">
                    {isAr ? `مصاريف الشحن (${activeGovernorate.name.ar})` : `Shipping (${activeGovernorate.name.en})`}
                  </span>
                  <span className="text-[var(--text-main)] font-semibold">
                    {isFreeShipping ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                        {isEligibleForAppFreeShipping
                          ? (isAr ? 'شحن مجاني (مكافأة التطبيق)' : 'Free (App 1st Order)')
                          : (isAr ? 'شحن مجاني' : 'Free Shipping')}
                      </span>
                    ) : (
                      formatPrice(shippingFee, 'EGP', locale)
                    )}
                  </span>
                </div>

                {appFirstOrderPromoEnabled && isEligibleForAppFreeShipping && (
                  <div className="p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {isAr
                        ? 'مكافأة تطبيق GIVORA مفعّلة — شحن مجاني لأول أوردر!'
                        : 'GIVORA App Reward active — Free shipping on your 1st order!'}
                    </span>
                  </div>
                )}

                {appFirstOrderPromoEnabled && isStandalone && !customer && !isFreeShipping && (
                  <div className="p-2.5 rounded-md bg-neutral-950 text-white dark:bg-neutral-900 border border-neutral-800 space-y-2">
                    <p className="text-[11px] font-bold text-[#E8C868]">
                      {isAr
                        ? 'سجّل دخولك داخل التطبيق الآن واحصل على شحن مجاني لأول أوردر!'
                        : 'Sign in inside the app to unlock Free 1st Order Shipping!'}
                    </p>
                    <button
                      type="button"
                      onClick={openAuthModal}
                      className="w-full py-1.5 px-3 rounded-xs bg-white text-neutral-950 text-xs font-extrabold hover:bg-neutral-100 cursor-pointer"
                    >
                      {isAr ? 'تسجيل الدخول وتفعيل الشحن المجاني' : 'Sign In & Unlock Free Shipping'}
                    </button>
                  </div>
                )}

                {appFirstOrderPromoEnabled && !isStandalone && !isFreeShipping && (
                  <div className="p-2.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] leading-snug">
                      {isAr
                        ? 'حمّل تطبيق GIVORA وسجّل دخولك لشحن مجاني لأول أوردر'
                        : 'Install GIVORA App & sign in for Free 1st Shipping'}
                    </span>
                    <button
                      type="button"
                      onClick={() => triggerInstall('store')}
                      className="px-2.5 py-1 rounded-xs bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-[11px] font-extrabold shrink-0 cursor-pointer"
                    >
                      {isAr ? 'تحميل' : 'Install'}
                    </button>
                  </div>
                )}

                {discountAmount > 0 && (
                  <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400">
                    <span>{isAr ? 'كود الخصم' : 'Discount'}</span>
                    <span>-{formatPrice(discountAmount, 'EGP', locale)}</span>
                  </div>
                )}

                <div className="flex justify-between text-sm font-bold pt-2 border-t border-[var(--border-color)] text-[var(--text-main)]">
                  <span>{isAr ? 'إجمالي قيمة الطلب' : 'Total Order Value'}</span>
                  <span>{formatPrice(total, 'EGP', locale)}</span>
                </div>

                {/* Clear Payment Due Breakdown */}
                {isCodWithAdvance ? (
                  <div className="pt-3 border-t border-dashed border-[var(--border-color)] space-y-2 text-xs">
                    <div className="flex justify-between items-center text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2 rounded-xs border border-amber-200 dark:border-amber-800">
                      <span className="font-bold">{isAr ? 'المطلوب تحويله مسبقاً (الشحن)' : 'Advance Shipping Due Now'}</span>
                      <span className="font-extrabold">{formatPrice(shippingFee, 'EGP', locale)}</span>
                    </div>
                    <div className="flex justify-between items-center text-[var(--text-main)] p-2 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                      <span className="font-bold">{isAr ? 'المتبقي كاش عند الاستلام' : 'Remaining Due On Delivery'}</span>
                      <span className="font-extrabold">{formatPrice(remainingDueOnDelivery, 'EGP', locale)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="pt-2 text-xs text-[var(--text-secondary)]">
                    <span className="block">
                      {isAr ? 'المبلغ المطلوب سداده بالكامل:' : 'Total Amount Due:'}{' '}
                      <strong className="text-[var(--text-main)]">{formatPrice(total, 'EGP', locale)}</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* Progress CTA based on current step */}
              {currentStep === 1 && (
                <Button
                  type="button"
                  onClick={handleProceedToPayment}
                  fullWidth
                  size="lg"
                  rightIcon={<ChevronRight className="h-4 w-4 rtl:rotate-180" />}
                >
                  {isAr ? 'المتابعة للدفع (الخطوة 2)' : 'Proceed to Payment (Step 2)'}
                </Button>
              )}

              {currentStep === 2 && paymentMethodChosen && (
                <Button
                  type="button"
                  onClick={handleProceedToReview}
                  fullWidth
                  size="lg"
                  rightIcon={<ChevronRight className="h-4 w-4 rtl:rotate-180" />}
                >
                  {isAr ? 'مراجعة وتأكيد الطلب (الخطوة 3)' : 'Review Order (Step 3)'}
                </Button>
              )}

              {currentStep === 3 && (
                <Button
                  type="submit"
                  isLoading={isSubmitting}
                  fullWidth
                  size="lg"
                  rightIcon={<CheckCircle2 className="h-4 w-4" />}
                >
                  {isAr ? 'تأكيد وإرسال الطلب النهائي' : 'Confirm & Place Order'}
                </Button>
              )}

              <div className="pt-3 border-t border-[var(--border-color)] space-y-1.5 text-xs text-[var(--text-secondary)]">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[var(--text-main)] flex-shrink-0" />
                  <span>{isAr ? 'تسوق آمن وتوصيل معتمد لجميع المحافظات' : 'Secure Shopping & Guaranteed Delivery'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[var(--text-main)] flex-shrink-0" />
                  <span>
                    {isAr
                      ? `مدة التوصيل لـ ${activeGovernorate.name.ar}: ${activeGovernorate.deliveryEstimateDays.min} - ${activeGovernorate.deliveryEstimateDays.max} أيام`
                      : `Delivery to ${activeGovernorate.name.en}: ${activeGovernorate.deliveryEstimateDays.min} - ${activeGovernorate.deliveryEstimateDays.max} days`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* Luxury Sticky Mobile Bottom Checkout Action Bar (Native App Experience!) */}
        <div
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0D0D10]/95 backdrop-blur-xl border-t border-neutral-200 dark:border-white/10 px-4 py-3 shadow-[0_-10px_28px_rgba(0,0,0,0.12)] print:hidden"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
        >
          <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-[var(--text-secondary)] block">
                {isCodWithAdvance && currentStep >= 2 && paymentMethodChosen
                  ? isAr
                    ? 'الشحن الآن + الباقي كاش'
                    : 'Shipping now + Cash'
                  : isAr
                  ? 'الإجمالي النهائي'
                  : 'Order Total'}
              </span>
              <span className="text-base font-black font-mono text-[var(--text-main)] block leading-tight">
                {formatPrice(total, 'EGP', locale)}
              </span>
            </div>

            {currentStep === 1 && (
              <Button
                type="button"
                size="md"
                onClick={handleProceedToPayment}
                className="flex-1 max-w-[220px] h-11 rounded-xl font-extrabold"
                rightIcon={<ChevronRight className="h-4 w-4 rtl:rotate-180" />}
              >
                {isAr ? 'المتابعة للدفع' : 'Continue to Pay'}
              </Button>
            )}

            {currentStep === 2 && !paymentMethodChosen && (
              <span className="text-xs font-extrabold text-[#B59224] dark:text-[#E8C868] px-2">
                {isAr ? 'اختر طريقة الدفع أعلاه ↑' : 'Choose method above ↑'}
              </span>
            )}

            {currentStep === 2 && paymentMethodChosen && (
              <Button
                type="button"
                size="md"
                onClick={handleProceedToReview}
                className="flex-1 max-w-[220px] h-11 rounded-xl font-extrabold"
                rightIcon={<ChevronRight className="h-4 w-4 rtl:rotate-180" />}
              >
                {isAr ? 'مراجعة الطلب' : 'Review Order'}
              </Button>
            )}

            {currentStep === 3 && (
              <Button
                type="submit"
                size="md"
                isLoading={isSubmitting}
                className="flex-1 max-w-[220px] h-11 rounded-xl font-extrabold"
                rightIcon={<CheckCircle2 className="h-4 w-4" />}
              >
                {isAr ? 'تأكيد الطلب الآن' : 'Place Order'}
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
