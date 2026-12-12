'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Trash2, Plus, Minus, ArrowRight, ShoppingBag, Tag, Package, Image as ImageIcon, Type, Truck, ShieldCheck, Gift, Download, CheckCircle2, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { formatPrice } from '@/lib/utils';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { listenShippingConfig } from '@/lib/shipping/config';
import { useCartStore } from '@/lib/store/cart';
import { trackPixelViewCart } from '@/lib/marketing/pixels';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import type { Locale, CartItem } from '@/types';

interface CartPageClientProps {
  locale: Locale;
}

export function CartPageClient({ locale }: CartPageClientProps) {
  const isAr = locale === 'ar';
  const t = useTranslations('cart');
  const [mounted, setMounted] = useState(false);

  const items = useCartStore((s) => s.items);
  const updateQty = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const giftMessage = useCartStore((s) => s.giftMessage);
  const setGiftMessage = useCartStore((s) => s.setGiftMessage);
  const hidePrice = useCartStore((s) => s.hidePrice);
  const setHidePrice = useCartStore((s) => s.setHidePrice);
  const couponCode = useCartStore((s) => s.couponCode);
  const discountAmount = useCartStore((s) => s.discountAmount);
  const applyCouponStore = useCartStore((s) => s.applyCoupon);
  const removeCouponStore = useCartStore((s) => s.removeCoupon);

  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');

  const [shippingConfig, setShippingConfig] = useState<{
    freeShippingEnabled: boolean;
    freeShippingThreshold: number;
    defaultShippingFee: number;
  }>({
    freeShippingEnabled: false,
    freeShippingThreshold: 1000,
    defaultShippingFee: 50,
  });

  useEffect(() => {
    setMounted(true);
    const store = useCartStore.getState();
    if (store.items.length > 0) {
      trackPixelViewCart(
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
    const unsub = listenShippingConfig((cfg) => {
      setShippingConfig({
        freeShippingEnabled: cfg.freeShippingEnabled,
        freeShippingThreshold: cfg.globalThreshold,
        defaultShippingFee: cfg.defaultShippingFee,
      });
    });
    return () => unsub();
  }, []);

  const { customer, openAuthModal } = useCustomerAuth();
  const {
    isStandalone,
    isEligibleForAppFreeShipping,
    appFirstOrderPromoEnabled,
    triggerInstall,
  } = usePwa();

  const subtotal = items.reduce(
    (acc, item) => acc + ((item.unitPrice || 0) + (item.customizationPrice || 0)) * item.quantity,
    0
  );
  const isStoreFreeShipping = shippingConfig.freeShippingEnabled && subtotal >= shippingConfig.freeShippingThreshold;
  const isFreeShipping = isStoreFreeShipping || isEligibleForAppFreeShipping;
  const shipping = isFreeShipping ? 0 : shippingConfig.defaultShippingFee;
  const discount = discountAmount || 0;
  const total = Math.max(0, subtotal + shipping - discount);

  const handleApplyCoupon = async () => {
    setCouponError('');
    setCouponSuccess('');
    const code = couponInput.trim().toUpperCase();
    if (!code) return;

    try {
      const q = query(
        collection(db, COLLECTIONS.COUPONS),
        where('code', '==', code),
        where('isActive', '==', true)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const couponData = snap.docs[0].data();
        const minOrder = Number(couponData.minOrder) || 0;
        const usageCount = Number(couponData.usageCount) || 0;
        const usageLimit = Number(couponData.usageLimit) || 0;

        if (couponData.expiresAt && couponData.expiresAt !== '—') {
          const expDate = new Date(couponData.expiresAt);
          if (!Number.isNaN(expDate.getTime()) && expDate.getTime() < Date.now() - 86400000) {
            setCouponError(isAr ? 'كود الخصم منتهي الصلاحية' : 'Coupon code has expired');
            return;
          }
        }
        if (usageLimit > 0 && usageCount >= usageLimit) {
          setCouponError(isAr ? 'تم استنفاد الحد الأقصى لاستخدام هذا الكوبون' : 'Coupon usage limit reached');
          return;
        }
        if (minOrder > 0 && subtotal < minOrder) {
          setCouponError(
            isAr
              ? `الحد الأدنى لاستخدام هذا الكوبون هو ${formatPrice(minOrder, 'EGP', locale)}`
              : `Minimum order for this coupon is ${formatPrice(minOrder, 'EGP', locale)}`
          );
          return;
        }

        const val = Number(couponData.discountValue) || 0;
        const calcDiscount =
          couponData.discountType === 'fixed'
            ? Math.min(subtotal, Math.round(val))
            : Math.round((subtotal * val) / 100);

        applyCouponStore(code, calcDiscount);
        setCouponSuccess(
          couponData.discountType === 'fixed'
            ? (isAr ? `تم تطبيق خصم ${formatPrice(calcDiscount, 'EGP', locale)} بنجاح` : `${formatPrice(calcDiscount, 'EGP', locale)} discount applied`)
            : (isAr ? `تم تطبيق كود الخصم ${val}% بنجاح` : `${val}% discount applied successfully`)
        );
        return;
      }
    } catch (err) {
      console.warn('Coupon lookup failed:', err);
    }

    setCouponError(isAr ? 'كود الخصم غير صحيح أو منتهي الصلاحية' : 'Invalid or expired coupon code');
  };

  if (!mounted) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 flex justify-center items-center">
        <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20">
        <EmptyState
          icon={<ShoppingBag className="h-8 w-8 text-[var(--text-secondary)]" />}
          title={isAr ? 'سلة المشتريات فاضية' : 'Your cart is empty'}
          description={isAr ? 'لسه ما ضفتش أي منتجات لسلتك — اتصفح أقسامنا واختار اللي يعجبك دلوقتي' : 'You have not added any items yet. Explore our curated collections.'}
          action={
            <Link href={`/${locale}`}>
              <Button>{isAr ? 'اتسوق دلوقتي' : 'Start Shopping'}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="mb-6">
        <h1
          className="text-2xl sm:text-3xl md:text-4xl font-light text-[var(--text-main)] mb-2"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          {isAr ? 'سلة المشتريات' : 'Shopping Cart'}
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          {isAr
            ? `عندك ${items.length} ${items.length === 1 ? 'منتج مضاف' : 'منتجات مضافة'} في سلتك`
            : `You have ${items.length} item${items.length === 1 ? '' : 's'} in your cart`}
        </p>
      </div>

      {/* Free Shipping Dynamic Progress Bar (only shown when promo is enabled) */}
      {shippingConfig.freeShippingEnabled && (
        <div className="mb-8 p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs">
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-medium mb-2.5">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-[var(--text-main)] flex-shrink-0" />
              <span>
                {isFreeShipping
                  ? (isAr ? 'طلبك مؤهل للشحن المجاني لكافة محافظات مصر' : 'You unlocked Free Shipping across Egypt')
                  : (isAr
                      ? `أضف بقيمة ${formatPrice(shippingConfig.freeShippingThreshold - subtotal, 'EGP', locale)} إضافية للحصول على شحن مجاني لكافة محافظات مصر!`
                      : `Add ${formatPrice(shippingConfig.freeShippingThreshold - subtotal, 'EGP', locale)} more to get Free Shipping across Egypt!`)}
              </span>
            </div>
            <span className="font-bold text-xs font-mono text-[var(--text-secondary)] flex-shrink-0">
              {Math.min(100, Math.round((subtotal / shippingConfig.freeShippingThreshold) * 100))}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
            <div
              className={`h-full transition-all duration-500 rounded-full ${
                isFreeShipping ? 'bg-emerald-500' : 'bg-neutral-900 dark:bg-white'
              }`}
              style={{ width: `${Math.min(100, (subtotal / shippingConfig.freeShippingThreshold) * 100)}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Cart Items List */}
        <div className="lg:col-span-2 space-y-4">
          {items.map((item) => {
            const snap = item.customizationSnapshot;
            const lineTotal = (item.unitPrice + item.customizationPrice) * item.quantity;

            return (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row gap-4 p-5 border border-[var(--border-color)] rounded-sm bg-[var(--card-bg)] transition-colors"
              >
                {/* Product image */}
                <Link
                  href={`/${locale}/products/${item.productSlug[locale] || item.productSlug.ar}`}
                  className="w-24 h-24 sm:w-28 sm:h-28 flex-shrink-0 rounded-sm bg-[var(--bg-secondary)] overflow-hidden relative border border-[var(--border-color)]"
                >
                  {item.productImage ? (
                    <Image
                      src={item.productImage}
                      alt={item.productName[locale] || item.productName.ar || ''}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[var(--text-secondary)]">
                      <Package className="h-6 w-6 stroke-1" />
                    </div>
                  )}
                </Link>

                {/* Info & Customization */}
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <Link href={`/${locale}/products/${item.productSlug[locale] || item.productSlug.ar}`}>
                        <h3 className="text-sm sm:text-base font-medium text-[var(--text-main)] hover:text-[var(--text-secondary)] transition-colors line-clamp-2">
                          {item.productName[locale] || item.productName.ar}
                        </h3>
                      </Link>
                      <button
                        onClick={() => removeItem(item.id)}
                        className="text-[var(--text-secondary)] hover:text-red-500 transition-colors p-1"
                        aria-label={isAr ? 'حذف المنتج' : 'Remove item'}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Selected Variants & Customization Snapshot Details */}
                    {snap && (
                      snap.selectedAttributes ||
                      snap.selectedColor ||
                      snap.selectedSize ||
                      snap.selectedMaterial ||
                      snap.selectedShape ||
                      snap.nameToEngrave ||
                      snap.engravingDate ||
                      snap.fontStyle ||
                      snap.customerText ||
                      (snap.uploadedImages && snap.uploadedImages.length > 0) ||
                      snap.specialInstructions
                    ) && (
                      <div className="mt-2.5 p-2.5 rounded-sm bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] space-y-1.5">
                        {/* Selected Variants Badges */}
                        {(snap.selectedAttributes && Object.keys(snap.selectedAttributes).length > 0) ? (
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(snap.selectedAttributes).map(([k, v]) => (
                              <span
                                key={k}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] text-[11px]"
                              >
                                <span className="text-[var(--text-secondary)]">{k}:</span>
                                <strong className="text-[var(--text-main)]">{v}</strong>
                              </span>
                            ))}
                          </div>
                        ) : (
                          (snap.selectedColor || snap.selectedSize || snap.selectedMaterial || snap.selectedShape) && (
                            <div className="flex flex-wrap gap-1.5">
                              {snap.selectedColor && (
                                <span className="px-2 py-0.5 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] text-[11px]">
                                  {isAr ? 'اللون:' : 'Color:'} <strong className="text-[var(--text-main)]">{snap.selectedColor}</strong>
                                </span>
                              )}
                              {snap.selectedSize && (
                                <span className="px-2 py-0.5 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] text-[11px]">
                                  {isAr ? 'المقاس:' : 'Size:'} <strong className="text-[var(--text-main)]">{snap.selectedSize}</strong>
                                </span>
                              )}
                              {snap.selectedMaterial && (
                                <span className="px-2 py-0.5 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] text-[11px]">
                                  {isAr ? 'الخامة:' : 'Material:'} <strong className="text-[var(--text-main)]">{snap.selectedMaterial}</strong>
                                </span>
                              )}
                              {snap.selectedShape && (
                                <span className="px-2 py-0.5 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] text-[11px]">
                                  {isAr ? 'الشكل:' : 'Shape:'} <strong className="text-[var(--text-main)]">{snap.selectedShape}</strong>
                                </span>
                              )}
                            </div>
                          )
                        )}
                        {snap.nameToEngrave && (
                          <div className="flex items-center gap-1.5">
                            <Type className="h-3.5 w-3.5 text-[var(--text-main)]" />
                            <span>{isAr ? 'الاسم المحفور:' : 'Engraved Name:'}</span>
                            <strong className="text-[var(--text-main)]">{snap.nameToEngrave}</strong>
                          </div>
                        )}
                        {snap.engravingDate && (
                          <div className="flex items-center gap-1.5">
                            <span>{isAr ? 'التاريخ المطلوب:' : 'Date:'}</span>
                            <strong className="text-[var(--text-main)]">{snap.engravingDate}</strong>
                          </div>
                        )}
                        {snap.fontStyle && (
                          <div className="flex items-center gap-1.5">
                            <span>{isAr ? 'نوع الخط:' : 'Font:'}</span>
                            <strong className="text-[var(--text-main)]">{snap.fontStyle}</strong>
                          </div>
                        )}
                        {snap.customerText && (
                          <div className="flex items-center gap-1.5">
                            <Type className="h-3.5 w-3.5 text-[var(--text-main)]" />
                            <span>{isAr ? 'النص المطبوع:' : 'Printed Text:'}</span>
                            <strong className="text-[var(--text-main)]">{snap.customerText}</strong>
                          </div>
                        )}
                        {snap.uploadedImages && snap.uploadedImages.length > 0 && (
                          <div className="flex items-center gap-2 pt-1">
                            <ImageIcon className="h-3.5 w-3.5 text-[var(--text-main)]" />
                            <span>{isAr ? 'الصور المرفقة للطباعة:' : 'Uploaded Images:'}</span>
                            <div className="flex gap-1.5">
                              {snap.uploadedImages.map((img, idx) => (
                                <a
                                  key={idx}
                                  href={img.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-6 h-6 rounded border border-[var(--border-color)] overflow-hidden relative inline-block"
                                >
                                  <Image src={img.url} alt={isAr ? 'صورة مخصصة' : 'Custom image'} fill className="object-cover" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                        {snap.specialInstructions && (
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            {isAr ? 'ملاحظة:' : 'Note:'} {snap.specialInstructions}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quantity & Price Controls */}
                  <div className="flex items-center justify-between pt-4 mt-3 border-t border-[var(--border-color)]">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => updateQty(item.id, -1)}
                        className="w-7 h-7 rounded-sm border border-[var(--border-color)] text-[var(--text-main)] flex items-center justify-center hover:bg-[var(--bg-secondary)] transition-colors"
                        aria-label={isAr ? 'تقليل الكمية' : 'Decrease quantity'}
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-8 text-center text-sm font-medium text-[var(--text-main)]">{item.quantity}</span>
                      <button
                        onClick={() => updateQty(item.id, 1)}
                        className="w-7 h-7 rounded-sm border border-[var(--border-color)] text-[var(--text-main)] flex items-center justify-center hover:bg-[var(--bg-secondary)] transition-colors"
                        aria-label={isAr ? 'زيادة الكمية' : 'Increase quantity'}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="text-end">
                      <span className="text-base font-semibold text-[var(--text-main)]">
                        {formatPrice(lineTotal, 'EGP', locale)}
                      </span>
                      {item.customizationPrice > 0 && (
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {isAr ? `شامل تخصيص ${formatPrice(item.customizationPrice, 'EGP', locale)}` : `Includes ${formatPrice(item.customizationPrice, 'EGP', locale)} customization`}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Gift Message Card */}
          <div className="p-5 border border-[var(--border-color)] rounded-sm bg-[var(--card-bg)] space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--text-main)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={!!giftMessage || false}
                onChange={(e) => { if (!e.target.checked) setGiftMessage(''); }}
                className="accent-[var(--text-main)] rounded"
              />
              <span>{isAr ? 'إضافة كارت إهداء مجاني مع الطلب' : 'Add complimentary gift card'}</span>
            </label>

            <textarea
              value={giftMessage}
              onChange={(e) => setGiftMessage(e.target.value)}
              placeholder={isAr ? 'اكتب إهدائك هنا وسنقوم بطباعته على كارت أنيق مرفق داخل البوكس...' : 'Write your gift message here...'}
              className="w-full text-sm border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] rounded-sm p-3 resize-none min-h-[80px] focus:outline-none focus:ring-1 focus:ring-[var(--text-main)] placeholder:text-[var(--text-secondary)]"
            />

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hidePrice}
                onChange={(e) => setHidePrice(e.target.checked)}
                className="accent-[var(--text-main)] rounded"
              />
              <span>{isAr ? 'إخفاء الأسعار من الفاتورة المرفقة داخل الشحنة (للإهداء المباشر)' : 'Hide prices from printed delivery packing slip'}</span>
            </label>
          </div>
        </div>

        {/* Order Summary */}
        <div className="lg:col-span-1">
          <div className="sticky top-24 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-6 space-y-4">
            <h2 className="text-base font-semibold text-[var(--text-main)] pb-3 border-b border-[var(--border-color)]">
              {isAr ? 'ملخص الطلب' : 'Order Summary'}
            </h2>

            {/* Coupon Code Input */}
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <div className="flex-1">
                  <Input
                    placeholder={isAr ? 'كود الخصم (مثال: GIVORA10)' : 'Discount code (e.g. GIVORA10)'}
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    leftElement={<Tag className="h-4 w-4" />}
                  />
                </div>
                <Button
                  variant="outline"
                  type="button"
                  onClick={handleApplyCoupon}
                >
                  {isAr ? 'تطبيق' : 'Apply'}
                </Button>
              </div>

              {couponSuccess && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  {couponSuccess}
                </p>
              )}
              {couponError && (
                <p className="text-xs text-red-600 dark:text-red-400 font-medium">
                  {couponError}
                </p>
              )}
              {couponCode && !couponSuccess && (
                <div className="flex items-center justify-between text-xs text-emerald-600">
                  <span>{isAr ? `كود مفعّل: ${couponCode}` : `Active code: ${couponCode}`}</span>
                  <button
                    type="button"
                    onClick={removeCouponStore}
                    className="underline text-[var(--text-secondary)] hover:text-red-500"
                  >
                    {isAr ? 'إلغاء' : 'Remove'}
                  </button>
                </div>
              )}
            </div>

            {/* Price Breakdown */}
            <div className="space-y-2.5 pt-2 border-t border-[var(--border-color)] text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">{isAr ? 'المجموع الفرعي' : 'Subtotal'}</span>
                <span className="text-[var(--text-main)] font-medium">{formatPrice(subtotal, 'EGP', locale)}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">{isAr ? 'الشحن المقدر' : 'Estimated Shipping'}</span>
                <span className="text-[var(--text-main)] font-medium">
                  {isFreeShipping ? (
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      {isEligibleForAppFreeShipping
                        ? (isAr ? 'شحن مجاني (مكافأة التطبيق)' : 'Free (App 1st Order)')
                        : (isAr ? 'شحن مجاني' : 'Free Shipping')}
                    </span>
                  ) : (
                    formatPrice(shipping, 'EGP', locale)
                  )}
                </span>
              </div>

              {/* App First-Order Free Shipping Status / CTA */}
              {appFirstOrderPromoEnabled && isEligibleForAppFreeShipping && (
                <div className="p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {isAr
                      ? 'تم تفعيل مكافأة تطبيق GIVORA — شحن مجاني 0 ج.م لأول أوردر!'
                      : 'GIVORA App Reward active — Free shipping on your 1st order!'}
                  </span>
                </div>
              )}

              {appFirstOrderPromoEnabled && isStandalone && !customer && !isFreeShipping && (
                <div className="p-3 rounded-md bg-neutral-950 text-white dark:bg-neutral-900 border border-neutral-800 space-y-2">
                  <p className="text-[11px] font-bold flex items-center gap-1.5 text-[#E8C868]">
                    <Truck className="h-3.5 w-3.5 shrink-0" />
                    <span>{isAr ? 'سجّل دخولك الآن داخل التطبيق للحصول على شحن مجاني لأول أوردر!' : 'Sign in inside the app to unlock Free Shipping on your 1st order!'}</span>
                  </p>
                  <button
                    type="button"
                    onClick={openAuthModal}
                    className="w-full py-1.5 px-3 rounded-xs bg-white text-neutral-950 text-xs font-extrabold hover:bg-neutral-100 transition-colors cursor-pointer"
                  >
                    {isAr ? 'تسجيل الدخول وتفعيل الشحن المجاني' : 'Sign In & Unlock Free Shipping'}
                  </button>
                </div>
              )}

              {appFirstOrderPromoEnabled && !isStandalone && !isFreeShipping && (
                <div className="p-2.5 rounded-md bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] text-neutral-700 dark:text-neutral-300 font-semibold min-w-0">
                    <Smartphone className="h-4 w-4 shrink-0 text-neutral-900 dark:text-white" />
                    <span className="leading-snug">
                      {isAr ? 'افتح من تطبيق GIVORA وسجّل دخولك لشحن مجاني لأول أوردر' : 'Use the GIVORA App & sign in for Free 1st Order Shipping'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerInstall('store')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xs bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-[11px] font-extrabold shrink-0 cursor-pointer hover:opacity-90"
                  >
                    <Download className="h-3 w-3" />
                    <span>{isAr ? 'تحميل' : 'Install'}</span>
                  </button>
                </div>
              )}

              {discount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>{isAr ? 'قيمة الخصم' : 'Discount'}</span>
                  <span>-{formatPrice(discount, 'EGP', locale)}</span>
                </div>
              )}
            </div>

            <div className="flex justify-between text-base font-semibold pt-3 border-t border-[var(--border-color)] text-[var(--text-main)]">
              <span>{isAr ? 'الإجمالي' : 'Total'}</span>
              <span>{formatPrice(total, 'EGP', locale)}</span>
            </div>

            <Link href={`/${locale}/checkout`} prefetch={true} className="block">
              <Button fullWidth size="lg" rightIcon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />}>
                {isAr ? 'متابعة الشراء وإتمام الطلب' : 'Proceed to Checkout'}
              </Button>
            </Link>

            <Link
              href={`/${locale}`}
              className="block text-center text-xs text-[var(--text-secondary)] hover:text-[var(--text-main)] transition-colors pt-1"
            >
              {isAr ? 'متابعة التسوق وإضافة هدايا أخرى' : 'Continue shopping'}
            </Link>

            {/* Trust Features */}
            <div className="pt-3 border-t border-[var(--border-color)] space-y-2 text-xs text-[var(--text-secondary)]">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-[var(--text-main)] flex-shrink-0" />
                <span>{isAr ? 'توصيل سريع ومضمون لكافة محافظات ومراكز مصر' : 'Fast guaranteed shipping across Egypt'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-[var(--text-main)] flex-shrink-0" />
                <span>{isAr ? 'تغليف هدايا ملكي مجاني مع كارت إهداء خاص' : 'Complimentary luxury gift wrapping & card'}</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--text-main)] flex-shrink-0" />
                <span>{isAr ? 'دفع إلكتروني آمن، تحويل إنستاباي، أو دفع عند الاستلام' : 'Secure payment via InstaPay, Wallets or COD'}</span>
              </div>
            </div>

            {shippingConfig.freeShippingEnabled && !isFreeShipping && (
              <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-sm text-xs text-center text-[var(--text-secondary)]">
                {isAr
                  ? `أضف بقيمة ${formatPrice(shippingConfig.freeShippingThreshold - subtotal, 'EGP', locale)} إضافية واحصل على شحن مجاني لأي مكان في مصر`
                  : `Add ${formatPrice(shippingConfig.freeShippingThreshold - subtotal, 'EGP', locale)} more to get free shipping across Egypt`}
              </div>
            )}
            {shippingConfig.freeShippingEnabled && isFreeShipping && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-sm text-xs text-center font-medium">
                {isAr ? 'تهانينا! طلبيتك مؤهلة للشحن المجاني بالكامل' : 'Congratulations! Your order qualifies for free shipping'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
