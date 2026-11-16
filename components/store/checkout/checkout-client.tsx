'use client';
import { useState, useMemo, useEffect } from 'react';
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
  Sparkles,
  Gift,
  ArrowRight,
  Lock,
  Upload,
  Trash2,
  SlidersHorizontal,
  Printer,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { ReceiptUploader } from './receipt-uploader';
import { generateOrderNumber, formatPrice, isValidEgyptianPhone } from '@/lib/utils';
import { EGYPTIAN_GOVERNORATES } from '@/lib/data/egyptian-locations';
import { useCartStore } from '@/lib/store/cart';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import {
  getPaymentSettings,
  DEFAULT_PAYMENT_SETTINGS,
  type PaymentSettings,
} from '@/lib/payment/config';
import type { Locale } from '@/types';

const checkoutSchema = z.object({
  fullName: z.string().min(2, 'الاسم مطلوب بالكامل'),
  phone: z.string().refine(isValidEgyptianPhone, {
    message: 'رقم الموبايل لازم يكون رقم مصري صحيح (010، 011، 012، 015)',
  }),
  useSameWhatsApp: z.boolean(),
  whatsappNumber: z.string().optional(),
  email: z.string().email('بريد إلكتروني غير صالح').optional().or(z.literal('')),
  governorateId: z.string().min(1, 'اختار المحافظة'),
  cityId: z.string().min(1, 'اختار المدينة أو المركز'),
  districtId: z.string().optional(),
  street: z.string().min(5, 'اكتب اسم الشارع بالتفصيل'),
  buildingNumber: z.string().min(1, 'رقم العمارة مطلوب'),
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
  message: 'رقم الواتساب غير صحيح',
  path: ['whatsappNumber'],
});

type CheckoutFormData = z.infer<typeof checkoutSchema>;

interface CheckoutClientProps {
  locale: Locale;
}

export function CheckoutClient({ locale }: CheckoutClientProps) {
  const isAr = locale === 'ar';
  const { customer, openAuthModal } = useCustomerAuth();
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [orderNumber, setOrderNumber] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [citySearchQuery, setCitySearchQuery] = useState('');

  // Advance shipping transfer choice for COD
  const [codAdvanceMethod, setCodAdvanceMethod] = useState<'instapay' | 'wallet'>('instapay');
  const [selectedWalletId, setSelectedWalletId] = useState<string>('w1');

  // Uploaded receipt state
  const [receipt, setReceipt] = useState<{
    url: string;
    fileId: string;
    fileName: string;
    size: number;
  } | null>(null);

  // Customer custom uploads & text per item during checkout
  const [itemCustomizations, setItemCustomizations] = useState<
    Record<string, {
      uploadedImages: Array<{ url: string; fileName: string; fileId?: string }>;
      engravingText: string;
      engravingDate?: string;
    }>
  >({});
  const [uploadingItemIds, setUploadingItemIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    getPaymentSettings().then((res) => {
      setPaymentSettings(res);
      if (res.wallets?.walletsList?.[0]?.id) {
        setSelectedWalletId(res.wallets.walletsList[0].id);
      }
    });
  }, []);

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
      paymentMethod: 'cash_on_delivery',
      useSameWhatsApp: true,
      governorateId: 'cairo',
      cityId: 'nasr-city',
    },
  });

  const selectedGovId = watch('governorateId');
  const selectedCityId = watch('cityId');
  const useSameWhatsApp = watch('useSameWhatsApp');
  const phoneValue = watch('phone');
  const selectedPaymentMethod = watch('paymentMethod');
  const fullNameValue = watch('fullName');
  const streetValue = watch('street');
  const buildingNumberValue = watch('buildingNumber');
  const floorValue = watch('floor');
  const apartmentNumberValue = watch('apartmentNumber');
  const landmarkValue = watch('landmark');
  const giftMessageValue = watch('giftMessage');
  const recipientNameValue = watch('recipientName');

  // Find active governorate details
  const activeGovernorate = useMemo(() => {
    return EGYPTIAN_GOVERNORATES.find((g) => g.id === selectedGovId) || EGYPTIAN_GOVERNORATES[0];
  }, [selectedGovId]);

  // Cities for the selected governorate
  const cities = useMemo(() => activeGovernorate?.cities || [], [activeGovernorate]);

  // Auto-reset city when governorate changes to prevent stale selections
  useEffect(() => {
    if (cities.length > 0) {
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
  const cartGiftMessage = useCartStore((s) => s.giftMessage);
  const cartHidePrice = useCartStore((s) => s.hidePrice);
  const discountAmount = useCartStore((s) => s.discountAmount);
  const clearCart = useCartStore((s) => s.clearCart);

  // Cart pricing calculation
  const subtotal = useMemo(() => {
    return cartItems.reduce(
      (acc, it) => acc + ((it.unitPrice || 0) + (it.customizationPrice || 0)) * it.quantity,
      0
    );
  }, [cartItems]);

  const isFreeShipping = subtotal >= 1000;
  const shippingFee = isFreeShipping ? 0 : (activeGovernorate?.shippingFee || 50);
  const total = Math.max(0, subtotal + shippingFee - (discountAmount || 0));

  // Determine advance payment requirement
  const isCodWithAdvance = selectedPaymentMethod === 'cash_on_delivery' && paymentSettings.cod.requireAdvanceShipping && shippingFee > 0;
  const advanceAmountRequired = isCodWithAdvance
    ? shippingFee
    : (selectedPaymentMethod === 'instapay' || selectedPaymentMethod === 'wallets' ? total : 0);
  const remainingDueOnDelivery = isCodWithAdvance ? Math.max(0, total - shippingFee) : (selectedPaymentMethod === 'cash_on_delivery' ? total : 0);

  const activeWallet = paymentSettings.wallets.walletsList.find((w) => w.id === selectedWalletId) || paymentSettings.wallets.walletsList[0];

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
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', '/givora/customizations');
      formData.append('fileName', `order-${Date.now()}-${file.name}`);

      const res = await fetch('/api/imagekit/upload', {
        method: 'POST',
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        setItemCustomizations((prev) => ({
          ...prev,
          [itemId]: {
            uploadedImages: [
              ...(prev[itemId]?.uploadedImages || []),
              { url: data.url, fileName: file.name, fileId: data.fileId },
            ],
            engravingText: prev[itemId]?.engravingText || '',
            engravingDate: prev[itemId]?.engravingDate || '',
          },
        }));
      } else {
        const fallbackUrl = URL.createObjectURL(file);
        setItemCustomizations((prev) => ({
          ...prev,
          [itemId]: {
            uploadedImages: [
              ...(prev[itemId]?.uploadedImages || []),
              { url: fallbackUrl, fileName: file.name },
            ],
            engravingText: prev[itemId]?.engravingText || '',
            engravingDate: prev[itemId]?.engravingDate || '',
          },
        }));
      }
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
      'buildingNumber',
      ...(useSameWhatsApp ? [] : (['whatsappNumber'] as const)),
    ]);
    if (valid) {
      setCurrentStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Step 2 -> Step 3 handler
  const handleProceedToReview = () => {
    setCurrentStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onSubmit = async (data: CheckoutFormData) => {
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
              unitPrice: subtotal || 650,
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

      const effectiveEmail = customer?.email || data.email || '';

      const payload = {
        customerId: customer?.uid || '',
        customerEmail: effectiveEmail,
        email: effectiveEmail,
        customerName: customer?.displayName || data.fullName,
        phone: data.phone,
        whatsappNumber: useSameWhatsApp ? data.phone : (data.whatsappNumber || data.phone),
        governorateName: activeGovernorate?.name[locale] || data.governorateId,
        cityName: activeCity?.name[locale] || data.cityId,
        viewedProducts: storedViews.slice(0, 30),
        items: itemsPayload,
        shippingAddress: {
          fullName: data.fullName,
          phone: data.phone,
          whatsappNumber: useSameWhatsApp ? data.phone : (data.whatsappNumber || data.phone),
          email: effectiveEmail,
          governorateId: data.governorateId,
          governorateName: activeGovernorate?.name[locale] || data.governorateId,
          cityId: data.cityId,
          cityName: activeCity?.name[locale] || data.cityId,
          districtId: data.districtId || '',
          street: data.street,
          buildingNumber: data.buildingNumber,
          apartmentNumber: data.apartmentNumber || '',
          floor: data.floor || '',
          landmark: data.landmark || '',
        },
        recipientName: data.recipientName || '',
        giftMessage: data.giftMessage || cartGiftMessage || '',
        orderNotes: data.orderNotes || (cartHidePrice ? 'ملاحظة خاصة: إخفاء الأسعار من الفاتورة المرفقة' : ''),
        paymentMethod: data.paymentMethod,
        subtotal: subtotal || 650,
        shippingAmount: shippingFee,
        discountAmount: discountAmount || 0,
        total: total || (650 + shippingFee),
        advanceShippingRequired: isCodWithAdvance,
        advanceShippingAmount: advanceAmountRequired,
        remainingAmountDue: remainingDueOnDelivery,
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

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const resData = await res.json();
      const num = resData.orderNumber || generateOrderNumber();
      setOrderNumber(num);
      clearCart();
      setOrderSuccess(true);
    } catch (err) {
      console.error(err);
      const generatedNum = generateOrderNumber();
      setOrderNumber(generatedNum);
      clearCart();
      setOrderSuccess(true);
    }
  };

  const effectiveWhatsApp = useSameWhatsApp ? phoneValue : (watch('whatsappNumber') || phoneValue);
  const cleanPhone = (effectiveWhatsApp || '').replace(/\D/g, '');
  const formattedWa = cleanPhone.startsWith('0') ? '2' + cleanPhone : (cleanPhone.startsWith('2') ? cleanPhone : '20' + cleanPhone);
  const waOrderText = encodeURIComponent(
    isAr
      ? `أهلاً جيفورا، بخصوص طلبي رقم #${orderNumber}. حابب أتابع تأكيد الطلب وحالة الشحن.`
      : `Hello Givora, regarding my order #${orderNumber}. I would like to follow up on confirmation and dispatch.`
  );
  const waUrl = `https://wa.me/${formattedWa}?text=${waOrderText}`;

  if (orderSuccess) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="h-8 w-8" />
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-main)] mb-2">
          {isAr ? 'تم استلام طلبك بنجاح' : 'Order Received Successfully'}
        </h1>

        <p className="text-[var(--text-secondary)] text-sm mb-6 leading-relaxed">
          {receipt
            ? (isAr
                ? 'شكراً لاختيارك جيفورا. تم استلام تفاصيل هديتك وإيصال التحويل، وجاري مراجعته من فريق الإدارة لتأكيد الطلب وتجهيزه للتسليم.'
                : 'Thank you for choosing Givora. Your gift details and transfer receipt have been received and are under review for confirmation.')
            : (isAr
                ? 'شكراً لاختيارك جيفورا. تم استلام تفاصيل هديتك وبدأنا في تجهيزها بكل دقة وعناية.'
                : 'Thank you for choosing Givora. Your gift order has been received and is being prepared with utmost care.')}
        </p>

        {/* Order Details Card */}
        <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-start mb-6 space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
            <span className="text-xs text-[var(--text-secondary)]">
              {isAr ? 'رقم الطلب' : 'Order Number'}
            </span>
            <span className="font-mono text-base font-bold text-[var(--text-main)]">
              #{orderNumber}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">{isAr ? 'حالة مراجعة الدفع' : 'Payment Status'}</span>
            <span className="font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 px-2 py-0.5 rounded-xs border border-amber-200 dark:border-amber-800">
              {receipt
                ? (isAr ? 'قيد مراجعة الإيصال' : 'Receipt Under Review')
                : (isCodWithAdvance ? (isAr ? 'في انتظار تحويل الشحن' : 'Awaiting Shipping Fee') : (isAr ? 'معلق للتأكيد' : 'Pending Confirmation'))}
            </span>
          </div>

          {isCodWithAdvance && (
            <div className="pt-2 border-t border-[var(--border-color)] space-y-1.5 text-xs">
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>{isAr ? 'مصاريف الشحن المحولة مسبقاً' : 'Advance Shipping Transferred'}</span>
                <span className="font-bold">{formatPrice(advanceAmountRequired, 'EGP', locale)}</span>
              </div>
              <div className="flex justify-between font-bold text-[var(--text-main)]">
                <span>{isAr ? 'المتبقي للدفع كاش عند الاستلام' : 'Remaining Due Upon Delivery'}</span>
                <span>{formatPrice(remainingDueOnDelivery, 'EGP', locale)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Delivery Estimate */}
        <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] text-start mb-6 text-xs text-[var(--text-secondary)] space-y-1.5">
          <div className="flex items-center gap-2 text-[var(--text-main)] font-semibold">
            <Truck className="h-4 w-4" />
            <span>
              {isAr ? 'موعد التوصيل المتوقع:' : 'Estimated Delivery:'}{' '}
              {activeGovernorate.deliveryEstimateDays.min} - {activeGovernorate.deliveryEstimateDays.max}{' '}
              {isAr ? 'أيام عمل' : 'business days'}
            </span>
          </div>
          <p>
            {isAr
              ? `العنوان: ${activeGovernorate.name.ar} - ${activeCity?.name.ar || ''}`
              : `Destination: ${activeGovernorate.name.en} - ${activeCity?.name.en || ''}`}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center mb-6">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-sm bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{isAr ? 'تواصل معنا لتأكيد الطلب عبر واتساب' : 'Chat with Support on WhatsApp'}</span>
          </a>

          <Link href={`/${locale}`}>
            <Button variant="outline" size="md">
              {isAr ? 'العودة للمتجر' : 'Return to Shop'}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      {/* Header & Title */}
      <div className="mb-6 pb-4 border-b border-[var(--border-color)]">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-main)]">
          {isAr ? 'إتمام طلب الهدية' : 'Checkout & Gift Delivery'}
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
          {isAr
            ? 'خطوات سريعة ومنسقة لتوصيل هديتك لأي مكان في مصر بكل فخامة وسرعة'
            : 'Smooth and seamless delivery across all Egyptian governorates and cities'}
        </p>
      </div>

      {/* Segmented Stepper Bar */}
      <div className="mb-8 p-3 sm:p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs">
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
              if (fullNameValue && streetValue) setCurrentStep(3);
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

            {/* Google Sign-in Banner for Quick Fill */}
            {!customer ? (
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
            )}

            {/* STEP 1: DELIVERY & RECIPIENT INFORMATION */}
            {currentStep === 1 && (
              <div className="bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] p-6 space-y-5 animate-in fade-in-50 duration-200">
                <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)] flex items-center gap-2">
                    <MapPin className="h-4 w-4" />
                    <span>{isAr ? 'الخطوة 1: بيانات المستلم وعنوان التوصيل' : 'Step 1: Recipient & Delivery Address'}</span>
                  </h2>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {isAr ? 'جميع محافظات ومراكز مصر مدعومة' : 'All 27 Governorates Supported'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label={isAr ? 'اسمك بالكامل' : 'Full Name'}
                    {...register('fullName')}
                    error={errors.fullName?.message}
                    placeholder={isAr ? 'مثال: أحمد محمد علي' : 'Full Name'}
                    required
                  />

                  <Input
                    label={isAr ? 'رقم الموبايل المصري للتواصل' : 'Egyptian Mobile Number'}
                    type="tel"
                    placeholder="010XXXXXXXX"
                    {...register('phone')}
                    error={errors.phone?.message}
                    required
                  />

                  {/* WhatsApp Checkbox & Alternate */}
                  <div className="sm:col-span-2 border border-[var(--border-color)] bg-[var(--bg-secondary)] p-3 rounded-sm space-y-3">
                    <label className="flex items-center gap-2.5 text-xs text-[var(--text-main)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        {...register('useSameWhatsApp')}
                        className="accent-[var(--text-main)] rounded"
                      />
                      <span>{isAr ? 'رقم الواتساب هو نفس رقم الموبايل للتواصل ومتابعة الشحنة' : 'WhatsApp number is the same as mobile for tracking and updates'}</span>
                    </label>

                    {!useSameWhatsApp && (
                      <Input
                        label={isAr ? 'رقم الواتساب البديل' : 'Alternative WhatsApp Number'}
                        type="tel"
                        placeholder="01XXXXXXXXX"
                        {...register('whatsappNumber')}
                        error={errors.whatsappNumber?.message}
                      />
                    )}
                  </div>

                  {/* Governorate Selection */}
                  <div className="sm:col-span-1 space-y-1">
                    <Select
                      label={isAr ? 'المحافظة' : 'Governorate'}
                      {...register('governorateId')}
                      error={errors.governorateId?.message}
                      options={EGYPTIAN_GOVERNORATES.map((g) => ({
                        value: g.id,
                        label: isAr
                          ? `${g.name.ar} (${isFreeShipping ? 'شحن مجاني' : `${g.shippingFee} ج.م`} - ${g.cities.length} مركز/مدينة)`
                          : `${g.name.en} (${isFreeShipping ? 'Free Shipping' : `${g.shippingFee} EGP`} - ${g.cities.length} cities)`,
                      }))}
                      required
                    />
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] pt-0.5">
                      <Clock className="h-3 w-3" />
                      <span>
                        {isAr
                          ? `مدة التوصيل: ${activeGovernorate.deliveryEstimateDays.min} - ${activeGovernorate.deliveryEstimateDays.max} أيام عمل`
                          : `Delivery in ${activeGovernorate.deliveryEstimateDays.min} - ${activeGovernorate.deliveryEstimateDays.max} business days`}
                      </span>
                    </div>
                  </div>

                  {/* City / Center Selection */}
                  <div className="sm:col-span-1 space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium text-[var(--text-main)]">
                        {isAr ? 'المدينة / المركز الإداري' : 'City / Center'}
                        <span className="text-red-500 ms-1">*</span>
                      </label>
                      <span className="text-[11px] text-[var(--text-secondary)] font-mono">
                        {cities.length} {isAr ? 'مركز/مدينة' : 'areas'}
                      </span>
                    </div>

                    <Select
                      {...register('cityId')}
                      error={errors.cityId?.message}
                      options={filteredCities.map((c) => ({
                        value: c.id,
                        label: isAr ? c.name.ar : c.name.en,
                      }))}
                      placeholder={isAr ? 'اختر المركز أو المدينة' : 'Select City/Center'}
                      required
                    />

                    {/* Quick filter input for governorates with many centers (e.g. Beheira, Cairo, Alex) */}
                    {cities.length > 10 && (
                      <div className="relative pt-1">
                        <input
                          type="text"
                          placeholder={isAr ? 'ابحث عن اسم المركز أو المدينة (مثال: دمنهور، إيتاي البارود، التجمع)...' : 'Filter cities...'}
                          value={citySearchQuery}
                          onChange={(e) => setCitySearchQuery(e.target.value)}
                          className="w-full text-[11px] py-1 px-2.5 ps-7 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-main)] placeholder:text-[var(--text-secondary)] focus:outline-none"
                        />
                        <Search className="absolute start-2 top-2.5 h-3 w-3 text-[var(--text-secondary)]" />
                      </div>
                    )}
                  </div>

                  {districts.length > 0 && (
                    <Select
                      label={isAr ? 'الحي / المنطقة الداخلية' : 'District'}
                      {...register('districtId')}
                      error={errors.districtId?.message}
                      options={districts.map((d) => ({
                        value: d.id,
                        label: isAr ? d.name.ar : d.name.en,
                      }))}
                      placeholder={isAr ? 'اختر الحي' : 'Select District'}
                      className="sm:col-span-2"
                    />
                  )}

                  <Input
                    label={isAr ? 'اسم الشارع بالتفصيل' : 'Street Name'}
                    {...register('street')}
                    error={errors.street?.message}
                    placeholder={isAr ? 'مثال: شارع الجمهورية الرئيسي، متفرع من...' : 'Street name...'}
                    className="sm:col-span-2"
                    required
                  />

                  <Input
                    label={isAr ? 'رقم العمارة / المبنى' : 'Building Number'}
                    {...register('buildingNumber')}
                    error={errors.buildingNumber?.message}
                    placeholder={isAr ? 'عمارة 14' : 'Building 14'}
                    required
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label={isAr ? 'الدور' : 'Floor'}
                      {...register('floor')}
                      placeholder={isAr ? 'الدور 3' : 'Floor 3'}
                    />
                    <Input
                      label={isAr ? 'رقم الشقة' : 'Apt Number'}
                      {...register('apartmentNumber')}
                      placeholder={isAr ? 'شقة 6' : 'Apt 6'}
                    />
                  </div>

                  <Input
                    label={isAr ? 'علامة مميزة (أقرب مسجد، صيدلية، مدرسة)' : 'Nearest Landmark'}
                    {...register('landmark')}
                    placeholder={isAr ? 'بجوار صيدلية أو محطة...' : 'Near landmark...'}
                    className="sm:col-span-2"
                  />

                  <div className="sm:col-span-2 pt-2 border-t border-[var(--border-color)]">
                    <Input
                      label={isAr ? 'اسم مستلم الهدية (لو رايحة لشخص تاني كـ مفاجأة)' : 'Recipient Name (If surprise)'}
                      {...register('recipientName')}
                      placeholder={isAr ? 'سيبها فاضية لو هتستلم الهدية بنفسك' : 'Leave blank if receiving yourself'}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Textarea
                      label={isAr ? 'رسالة الإهداء (هنطبعها على كارت شيك ومرفق مع البوكس مجاناً)' : 'Gift Card Message'}
                      {...register('giftMessage')}
                      placeholder={isAr ? 'اكتب رسالتك الدافئة هنا وهنطبعها لك مجاناً على كارت جيفورا الملكي...' : 'Write your gift message...'}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Textarea
                      label={isAr ? 'ملاحظات خاصة بمندوب الشحن' : 'Delivery Notes'}
                      {...register('orderNotes')}
                      placeholder={isAr ? 'مواعيد الاتصال المفضلة أو أي تعليمات خاصة بالتسليم' : 'Special delivery instructions'}
                    />
                  </div>
                </div>

                {/* DEDICATED CUSTOMIZATION BLOCK FOR PRINTABLE / ENGRAVABLE PRODUCTS */}
                {customizableItems.length > 0 && (
                  <div className="pt-4 border-t border-[var(--border-color)] space-y-4">
                    <div className="flex items-center gap-2 pb-2 border-b border-[var(--border-color)]">
                      <SlidersHorizontal className="h-4 w-4 text-[var(--text-main)]" />
                      <div>
                        <h3 className="text-sm font-bold text-[var(--text-main)]">
                          {isAr ? 'تخصيص المنتجات في طلبك (الصور ونصوص الحفر)' : 'Customization Details (Photos & Engravings)'}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {isAr
                            ? 'يرجى إرفاق صور الطباعة وكتابة نصوص الحفر للمنتجات المخصصة في سلتك قبل المتابعة:'
                            : 'Please upload the photos and write the engraving texts for the customized items in your cart:'}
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
                          <div key={item.id} className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-4">
                            <div className="flex items-center gap-3">
                              {item.productImage && (
                                <div className="relative w-12 h-12 rounded-xs overflow-hidden flex-shrink-0 border border-[var(--border-color)]">
                                  <Image src={item.productImage} alt="" fill className="object-cover" />
                                </div>
                              )}
                              <div>
                                <p className="text-xs font-bold text-[var(--text-main)]">
                                  {typeof item.productName === 'object' ? item.productName[locale] || item.productName.ar : item.productName}
                                </p>
                                <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] mt-0.5">
                                  {isItemPrintable && (
                                    <span className="bg-neutral-200 dark:bg-neutral-800 px-1.5 py-0.5 rounded-xs font-medium">
                                      {isAr ? `متاح طباعة ${maxAllowed} صور` : `Up to ${maxAllowed} photos`}
                                    </span>
                                  )}
                                  {isItemEngravable && (
                                    <span className="bg-neutral-200 dark:bg-neutral-800 px-1.5 py-0.5 rounded-xs font-medium">
                                      {isAr ? 'حفر بالليزر' : 'Laser Engraving'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Printable Images Dropzone */}
                            {isItemPrintable && (
                              <div className="space-y-2 pt-2 border-t border-[var(--border-color)]">
                                <div className="flex items-center justify-between">
                                  <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                                    <Printer className="h-3.5 w-3.5" />
                                    <span>{isAr ? `صور الطباعة المطلوبة (مسموح حتى ${maxAllowed} صور):` : `Print Photos (up to ${maxAllowed}):`}</span>
                                  </label>
                                  <span className="text-[11px] font-mono font-bold text-[var(--text-secondary)]">
                                    {currentCust.uploadedImages.length} / {maxAllowed}
                                  </span>
                                </div>

                                {currentCust.uploadedImages.length < maxAllowed && (
                                  <div className="border border-dashed border-[var(--border-color)] rounded-xs p-3 text-center bg-[var(--card-bg)]">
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
                                      className="cursor-pointer flex flex-col items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-main)]"
                                    >
                                      <Upload className="h-4 w-4" />
                                      <span>{isUploadingThis ? (isAr ? 'جاري رفع الصورة...' : 'Uploading...') : (isAr ? 'اضغط لاختيار صورة من جهازك' : 'Select Photo')}</span>
                                    </label>
                                  </div>
                                )}

                                {currentCust.uploadedImages.length > 0 && (
                                  <div className="flex flex-wrap gap-2 pt-1">
                                    {currentCust.uploadedImages.map((img, imgIdx) => (
                                      <div key={imgIdx} className="relative w-16 h-16 rounded-xs overflow-hidden border border-[var(--border-color)] group">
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

                            {/* Engraving Text Input */}
                            {isItemEngravable && (
                              <div className="space-y-2 pt-2 border-t border-[var(--border-color)]">
                                <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                                  <Sparkles className="h-3.5 w-3.5" />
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

                <div className="pt-4 flex justify-end">
                  <Button
                    type="button"
                    size="lg"
                    onClick={handleProceedToPayment}
                    rightIcon={<ChevronRight className="h-4 w-4 rtl:rotate-180" />}
                  >
                    {isAr ? 'المتابعة إلى خطوة الدفع' : 'Continue to Payment'}
                  </Button>
                </div>
              </div>
            )}

            {/* STEP 2: PAYMENT METHOD & BOOKING CONFIRMATION */}
            {currentStep === 2 && (
              <div className="bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] p-6 space-y-6 animate-in fade-in-50 duration-200">
                <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)] flex items-center gap-2">
                    <Wallet className="h-4 w-4" />
                    <span>{isAr ? 'الخطوة 2: طريقة الدفع وتأكيد الحجز' : 'Step 2: Payment Method & Confirmation'}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-main)] underline flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="h-3 w-3 rtl:rotate-180" />
                    <span>{isAr ? 'تعديل العنوان' : 'Edit Address'}</span>
                  </button>
                </div>

                {/* Payment Methods Options */}
                <div className="space-y-3">
                  {/* Method 1: Cash on Delivery with Advance Shipping Fee */}
                  {paymentSettings.cod.isEnabled && (
                    <label className="flex items-start gap-3 p-4 border border-[var(--border-color)] rounded-sm cursor-pointer hover:border-black dark:hover:border-white has-[:checked]:border-black dark:has-[:checked]:border-white has-[:checked]:bg-[var(--bg-secondary)] transition-all">
                      <input
                        type="radio"
                        value="cash_on_delivery"
                        {...register('paymentMethod')}
                        className="accent-[var(--text-main)] mt-1"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[var(--text-main)]">
                            {paymentSettings.cod.name[locale]}
                          </span>
                          {paymentSettings.cod.requireAdvanceShipping && shippingFee > 0 && (
                            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 rounded-xs border border-amber-200 dark:border-amber-800">
                              {isAr ? `تحويل مسبق للشحن (${shippingFee} ج.م)` : `Advance Shipping (${shippingFee} EGP)`}
                            </span>
                          )}
                          {isFreeShipping && (
                            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-xs border border-emerald-200 dark:border-emerald-800">
                              {isAr ? 'شحن مجاني بالكامل' : '100% Free Shipping'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          {paymentSettings.cod.instructions[locale]}
                        </p>
                      </div>
                    </label>
                  )}

                  {/* Method 2: InstaPay Full Payment */}
                  {paymentSettings.instapay.isEnabled && (
                    <label className="flex items-start gap-3 p-4 border border-[var(--border-color)] rounded-sm cursor-pointer hover:border-black dark:hover:border-white has-[:checked]:border-black dark:has-[:checked]:border-white has-[:checked]:bg-[var(--bg-secondary)] transition-all">
                      <input
                        type="radio"
                        value="instapay"
                        {...register('paymentMethod')}
                        className="accent-[var(--text-main)] mt-1"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[var(--text-main)]">
                            {paymentSettings.instapay.name[locale]}
                          </span>
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)] border border-[var(--border-color)] px-2 py-0.5 rounded-xs">
                            {isAr ? 'تحويل فوري عبر إنستاباي' : 'Instant Transfer'}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          {paymentSettings.instapay.instructions[locale]}
                        </p>
                      </div>
                    </label>
                  )}

                  {/* Method 3: Mobile Wallets */}
                  {paymentSettings.wallets.isEnabled && (
                    <label className="flex items-start gap-3 p-4 border border-[var(--border-color)] rounded-sm cursor-pointer hover:border-black dark:hover:border-white has-[:checked]:border-black dark:has-[:checked]:border-white has-[:checked]:bg-[var(--bg-secondary)] transition-all">
                      <input
                        type="radio"
                        value="wallets"
                        {...register('paymentMethod')}
                        className="accent-[var(--text-main)] mt-1"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[var(--text-main)]">
                            {paymentSettings.wallets.name[locale]}
                          </span>
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)] border border-[var(--border-color)] px-2 py-0.5 rounded-xs">
                            {isAr ? 'فودافون كاش ومحافظ مصر' : 'Egypt Mobile Wallets'}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          {paymentSettings.wallets.instructions[locale]}
                        </p>
                      </div>
                    </label>
                  )}
                </div>

                {/* Dynamic Payment Details & Account Numbers */}
                <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-4">
                  {/* Mode A: COD Advance Shipping Instructions */}
                  {isCodWithAdvance && (
                    <div className="space-y-4">
                      <div className="flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
                        <Clock className="h-4 w-4 flex-shrink-0 mt-0.5" />
                        <p className="leading-relaxed">
                          {isAr
                            ? `نظراً لأن جميع الهدايا يتم تخصيصها وتجهيزها خصيصاً بالاسم والطلب، يتم تحويل مصاريف الشحن (${shippingFee} ج.م) لتأكيد جدية استلامك، وباقي قيمة الطلب (${remainingDueOnDelivery} ج.م) تدفعها كاش عند الاستلام.`
                            : `Because gifts are customized specifically for you, only the shipping fee (${shippingFee} EGP) is transferred in advance to confirm dispatch. The remaining (${remainingDueOnDelivery} EGP) is paid on delivery.`}
                        </p>
                      </div>

                      {/* Method Selector for Advance Shipping */}
                      <div className="grid grid-cols-2 gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setCodAdvanceMethod('instapay')}
                          className={`p-2.5 rounded-xs text-xs font-bold border transition-all cursor-pointer ${
                            codAdvanceMethod === 'instapay'
                              ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white'
                              : 'bg-[var(--card-bg)] text-[var(--text-secondary)] border-[var(--border-color)]'
                          }`}
                        >
                          {isAr ? 'تحويل عبر إنستاباي' : 'Transfer via InstaPay'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCodAdvanceMethod('wallet')}
                          className={`p-2.5 rounded-xs text-xs font-bold border transition-all cursor-pointer ${
                            codAdvanceMethod === 'wallet'
                              ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white'
                              : 'bg-[var(--card-bg)] text-[var(--text-secondary)] border-[var(--border-color)]'
                          }`}
                        >
                          {isAr ? 'تحويل عبر محفظة كاش' : 'Transfer via Mobile Wallet'}
                        </button>
                      </div>

                      {/* Detail: InstaPay for COD */}
                      {codAdvanceMethod === 'instapay' && (
                        <div className="p-4 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] space-y-2">
                          <span className="text-[11px] text-[var(--text-secondary)] block">
                            {isAr ? 'معرف حساب إنستاباي لتحويل مصاريف الشحن:' : 'InstaPay IPA Address:'}
                          </span>
                          <div className="flex items-center justify-between gap-2 p-2 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                            <span className="font-mono text-sm font-bold text-[var(--text-main)] select-all">
                              {paymentSettings.instapay.ipa}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(paymentSettings.instapay.ipa, 'cod_ipa')}
                              className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-xs bg-neutral-900 text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity cursor-pointer flex-shrink-0"
                            >
                              {copiedKey === 'cod_ipa' ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span>{isAr ? 'تم النسخ!' : 'Copied!'}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>{isAr ? 'نسخ' : 'Copy'}</span>
                                </>
                              )}
                            </button>
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            {isAr ? `الاسم المسجل للحساب: ${paymentSettings.instapay.accountHolderName}` : `Account Holder: ${paymentSettings.instapay.accountHolderName}`}
                          </p>
                        </div>
                      )}

                      {/* Detail: Mobile Wallet for COD */}
                      {codAdvanceMethod === 'wallet' && (
                        <div className="p-4 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] space-y-3">
                          <span className="text-[11px] text-[var(--text-secondary)] block">
                            {isAr ? 'اختر رقم المحفظة لتحويل مصاريف الشحن:' : 'Select Wallet Number:'}
                          </span>
                          <div className="space-y-2">
                            {paymentSettings.wallets.walletsList.map((w) => (
                              <div
                                key={w.id}
                                className={`p-2.5 rounded-xs border flex items-center justify-between gap-2 transition-all ${
                                  selectedWalletId === w.id
                                    ? 'border-black dark:border-white bg-[var(--bg-secondary)]'
                                    : 'border-[var(--border-color)] bg-[var(--card-bg)]'
                                }`}
                                onClick={() => setSelectedWalletId(w.id)}
                              >
                                <div>
                                  <span className="text-xs font-bold text-[var(--text-main)] block">{w.provider}</span>
                                  <span className="font-mono text-sm font-bold text-[var(--text-main)]">{w.number}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyToClipboard(w.number, `cod_w_${w.id}`);
                                  }}
                                  className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-xs bg-neutral-900 text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity cursor-pointer flex-shrink-0"
                                >
                                  {copiedKey === `cod_w_${w.id}` ? (
                                    <>
                                      <Check className="h-3 w-3 text-emerald-400" />
                                      <span>{isAr ? 'تم النسخ!' : 'Copied!'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      <span>{isAr ? 'نسخ الرقم' : 'Copy Number'}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Receipt Screenshot Upload */}
                      <div className="pt-2">
                        <ReceiptUploader
                          locale={locale}
                          onUploadSuccess={(r) => setReceipt(r)}
                          onRemove={() => setReceipt(null)}
                          required={false}
                        />
                      </div>
                    </div>
                  )}

                  {/* Mode B: Full InstaPay Payment */}
                  {selectedPaymentMethod === 'instapay' && (
                    <div className="space-y-4">
                      <div className="p-4 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] space-y-2">
                        <span className="text-[11px] text-[var(--text-secondary)] block">
                          {isAr ? 'معرف حساب إنستاباي لتحويل كامل المبلغ:' : 'InstaPay IPA for Full Payment:'}
                        </span>
                        <div className="flex items-center justify-between gap-2 p-2 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                          <span className="font-mono text-sm font-bold text-[var(--text-main)] select-all">
                            {paymentSettings.instapay.ipa}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(paymentSettings.instapay.ipa, 'full_ipa')}
                            className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-xs bg-neutral-900 text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity cursor-pointer flex-shrink-0"
                          >
                            {copiedKey === 'full_ipa' ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" />
                                <span>{isAr ? 'تم النسخ!' : 'Copied!'}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>{isAr ? 'نسخ' : 'Copy'}</span>
                              </>
                            )}
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] pt-1">
                          <span>{isAr ? `المبلغ المطلوب تحويله كاملاً:` : 'Required Amount:'}</span>
                          <strong className="text-[var(--text-main)] text-sm">{formatPrice(total, 'EGP', locale)}</strong>
                        </div>
                      </div>

                      <ReceiptUploader
                        locale={locale}
                        onUploadSuccess={(r) => setReceipt(r)}
                        onRemove={() => setReceipt(null)}
                        required={true}
                      />
                    </div>
                  )}

                  {/* Mode C: Full Mobile Wallets Payment */}
                  {selectedPaymentMethod === 'wallets' && (
                    <div className="space-y-4">
                      <div className="p-4 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] space-y-3">
                        <span className="text-[11px] text-[var(--text-secondary)] block">
                          {isAr ? 'اختر المحفظة لتحويل كامل قيمة الطلب:' : 'Select Wallet for Full Payment:'}
                        </span>
                        <div className="space-y-2">
                          {paymentSettings.wallets.walletsList.map((w) => (
                            <div
                              key={w.id}
                              className={`p-2.5 rounded-xs border flex items-center justify-between gap-2 transition-all ${
                                selectedWalletId === w.id
                                  ? 'border-black dark:border-white bg-[var(--bg-secondary)]'
                                  : 'border-[var(--border-color)] bg-[var(--card-bg)]'
                              }`}
                              onClick={() => setSelectedWalletId(w.id)}
                            >
                              <div>
                                <span className="text-xs font-bold text-[var(--text-main)] block">{w.provider}</span>
                                <span className="font-mono text-sm font-bold text-[var(--text-main)]">{w.number}</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyToClipboard(w.number, `full_w_${w.id}`);
                                }}
                                className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-xs bg-neutral-900 text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity cursor-pointer flex-shrink-0"
                              >
                                {copiedKey === `full_w_${w.id}` ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-400" />
                                    <span>{isAr ? 'تم النسخ!' : 'Copied!'}</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>{isAr ? 'نسخ الرقم' : 'Copy Number'}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] pt-1">
                          <span>{isAr ? `إجمالي المطلوب تحويله:` : 'Total Amount to Transfer:'}</span>
                          <strong className="text-[var(--text-main)] text-sm">{formatPrice(total, 'EGP', locale)}</strong>
                        </div>
                      </div>

                      <ReceiptUploader
                        locale={locale}
                        onUploadSuccess={(r) => setReceipt(r)}
                        onRemove={() => setReceipt(null)}
                        required={true}
                      />
                    </div>
                  )}

                  {/* Security and Verification Assurance */}
                  <div className="p-3 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
                    <ShieldCheck className="h-4 w-4 text-neutral-800 dark:text-neutral-200 flex-shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      {isAr
                        ? 'ملاحظة: رفع صورة الإيصال هو طلب تأكيد دفع. يقوم فريق خدمة العملاء بمراجعة وتدقيق الإيصال والتأكد من استلام التحويل قبل اعتماد الطلب وخروجه للتوصيل.'
                        : 'Note: Uploading a receipt constitutes a payment claim. Our team reviews and verifies every transfer before approving and dispatching the order.'}
                    </p>
                  </div>
                </div>

                <div className="pt-4 flex items-center justify-between gap-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCurrentStep(1)}
                    leftIcon={<ChevronLeft className="h-4 w-4 rtl:rotate-180" />}
                  >
                    {isAr ? 'السابق: تعديل العنوان' : 'Back to Address'}
                  </Button>

                  <Button
                    type="button"
                    size="lg"
                    onClick={handleProceedToReview}
                    rightIcon={<ChevronRight className="h-4 w-4 rtl:rotate-180" />}
                  >
                    {isAr ? 'المتابعة إلى مراجعة الطلب' : 'Proceed to Review'}
                  </Button>
                </div>
              </div>
            )}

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
                        {streetValue ? `، شارع ${streetValue}` : ''}
                        {buildingNumberValue ? `، مبنى ${buildingNumberValue}` : ''}
                        {floorValue ? `، الدور ${floorValue}` : ''}
                        {apartmentNumberValue ? `، شقة ${apartmentNumberValue}` : ''}
                        {landmarkValue ? ` (علامة مميزة: ${landmarkValue})` : ''}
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

          {/* Sidebar Summary (Visible across all steps) */}
          <div className="lg:col-span-1">
            <div className="sticky top-24 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-6 space-y-4 shadow-xs">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)] pb-3 border-b border-[var(--border-color)] flex items-center justify-between">
                <span>{isAr ? 'ملخص الحساب والطلب' : 'Order Breakdown'}</span>
                <span className="text-xs font-normal text-[var(--text-secondary)] font-mono">
                  {cartItems.length} {isAr ? 'منتجات' : 'items'}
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
                        {isAr ? 'شحن مجاني' : 'Free Shipping'}
                      </span>
                    ) : (
                      formatPrice(shippingFee, 'EGP', locale)
                    )}
                  </span>
                </div>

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

              {currentStep === 2 && (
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
      </form>
    </div>
  );
}
