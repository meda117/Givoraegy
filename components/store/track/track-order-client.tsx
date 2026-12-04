'use client';
import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {
  Search,
  Package,
  MapPin,
  Copy,
  Check,
  MessageCircle,
  Phone,
  Truck,
  Clock,
  Loader2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { OrderStatusTracker, type TrackedOrderSummary } from './order-status-tracker';
import { formatPrice } from '@/lib/utils';
import type { Locale } from '@/types';

function TrackOrderInner({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQuery = searchParams.get('q') || '';

  const [queryInput, setQueryInput] = useState(initialQuery);
  const [orders, setOrders] = useState<TrackedOrderSummary[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [storeContact, setStoreContact] = useState({
    whatsapp: '01026027582',
    contactPhone: '01026027582',
  });

  useEffect(() => {
    try {
      const stored = localStorage.getItem('givora_recent_order_codes');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) setRecentCodes(parsed.slice(0, 5));
      }
    } catch {}

    getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setStoreContact({
            whatsapp: data.whatsapp || '01026027582',
            contactPhone: data.contactPhone || data.whatsapp || '01026027582',
          });
        }
      })
      .catch(() => {});
  }, []);

  const performSearch = async (rawQuery: string, updateUrl = true) => {
    const trimmed = rawQuery.trim();
    if (trimmed.length < 4) {
      setErrorMsg(
        isAr
          ? 'من فضلك اكتب كود الطلب أو رقم الموبايل اللي طلبت بيه'
          : 'Please enter your order code or phone number'
      );
      return;
    }

    setErrorMsg(null);
    setIsLoading(true);
    setHasSearched(true);

    if (updateUrl) {
      router.replace(`/${locale}/track-order?q=${encodeURIComponent(trimmed)}`, { scroll: false });
    }

    try {
      const res = await fetch(`/api/orders/track?q=${encodeURIComponent(trimmed)}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        setOrders([]);
        setErrorMsg(
          isAr
            ? 'تعذر البحث حالياً، من فضلك جرب مرة تانية.'
            : json?.error || 'Could not look up order right now.'
        );
      } else {
        setOrders(Array.isArray(json.orders) ? json.orders : []);
      }
    } catch {
      setOrders([]);
      setErrorMsg(
        isAr ? 'حصل مشكلة في الاتصال بالإنترنت، جرب تاني.' : 'Network error. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim().length >= 4) {
      setQueryInput(initialQuery);
      performSearch(initialQuery, false);
    }
  }, [initialQuery]);

  // Real-time live status listener on all currently displayed tracked orders!
  const trackedOrderCodesKey = orders.map((o) => o.orderNumber).join(',');
  useEffect(() => {
    if (!trackedOrderCodesKey) return;
    const codes = trackedOrderCodesKey.split(',').filter(Boolean);
    const unsubs = codes.map((code) => {
      const normalized = code.trim().replace(/^#+/, '').toUpperCase();
      return onSnapshot(
        doc(db, COLLECTIONS.ORDER_TRACKING, normalized),
        (snap) => {
          if (!snap.exists()) return;
          const live = snap.data() as any;
          setOrders((prev) =>
            prev.map((o) =>
              o.orderNumber.toUpperCase() === normalized
                ? {
                    ...o,
                    status: live.status || o.status,
                    paymentStatus: live.paymentStatus || o.paymentStatus,
                    paymentVerificationStatus:
                      live.paymentVerificationStatus !== undefined
                        ? live.paymentVerificationStatus
                        : o.paymentVerificationStatus,
                    updatedAt: live.updatedAt || o.updatedAt,
                  }
                : o
            )
          );
        },
        () => {}
      );
    });
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [trackedOrderCodesKey]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performSearch(queryInput, true);
  };

  const handleCopy = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const buildWhatsAppLink = (orderNum: string) => {
    const clean = (storeContact.whatsapp || '').replace(/\D/g, '');
    const formatted = clean.startsWith('0')
      ? '2' + clean
      : clean.startsWith('2')
      ? clean
      : '20' + clean;
    const msg = encodeURIComponent(
      isAr
        ? `أهلاً فريق جيفورا، حابب أتابع حالة طلبي رقم #${orderNum}`
        : `Hello Givora team, I would like to check on my order #${orderNum}`
    );
    return `https://wa.me/${formatted || '201026027582'}?text=${msg}`;
  };

  return (
    <div className="min-h-[80vh] bg-[var(--bg-main)] py-10 sm:py-14 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Page Header */}
        <div className="text-center space-y-3">
          <div className="w-14 h-14 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-black flex items-center justify-center mx-auto shadow-md">
            <Truck className="h-6 w-6" />
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-[var(--text-main)] tracking-tight">
            {isAr ? 'تتبع طلبك' : 'Track Your Order'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-lg mx-auto leading-relaxed">
            {isAr
              ? 'اكتب كود الطلب أو رقم الموبايل اللي عملت بيه الأوردر عشان تشوف حالة طلبك وتحديثات الشحن لحظة بلحظة.'
              : 'Enter your order code or the phone number used at checkout to see live order status and delivery updates.'}
          </p>
        </div>

        {/* Search Card */}
        <div className="rounded-md border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-6 shadow-xs space-y-4">
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-[var(--text-secondary)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: GIV-261204-XXXX أو 01012345678'
                    : 'e.g. GIV-261204-XXXX or 01012345678'
                }
                className="w-full h-12 ps-10 pe-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)] text-sm font-semibold text-[var(--text-main)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-black dark:focus:border-white transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="h-12 px-7 rounded-sm bg-black text-white dark:bg-white dark:text-black font-extrabold text-sm hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2 shrink-0"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{isAr ? 'جاري البحث...' : 'Searching...'}</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>{isAr ? 'ابحث عن طلبي' : 'Track Order'}</span>
                </>
              )}
            </button>
          </form>

          {/* Saved recent order codes on this device */}
          {recentCodes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                {isAr ? 'طلباتك الأخيرة:' : 'Recent orders:'}
              </span>
              {recentCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setQueryInput(code);
                    performSearch(code, true);
                  }}
                  className="px-2.5 py-1 rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-main)] text-xs font-mono font-bold text-[var(--text-main)] transition-colors cursor-pointer"
                >
                  #{code}
                </button>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-sm bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Results */}
        {isLoading && (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-[var(--text-secondary)]">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--text-main)]" />
            <p className="text-xs font-bold">
              {isAr ? 'جاري البحث عن طلبك...' : 'Looking up your order...'}
            </p>
          </div>
        )}

        {!isLoading && hasSearched && orders.length === 0 && !errorMsg && (
          <div className="rounded-md border border-dashed border-[var(--border-color)] bg-[var(--card-bg)] p-8 sm:p-12 text-center space-y-3">
            <Package className="h-11 w-11 text-[var(--text-secondary)] mx-auto stroke-[1.3]" />
            <h2 className="text-base sm:text-lg font-extrabold text-[var(--text-main)]">
              {isAr ? 'لم نجد طلب بهذا الكود أو الرقم' : 'No matching order found'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
              {isAr
                ? 'تأكد من كتابة كود الطلب صح (مثال: GIV-...) أو رقم التليفون اللي سجلت بيه الأوردر، ولو محتاج مساعدة تواصل معانا واتساب فوراً.'
                : 'Double-check your order code or checkout phone number, or contact our support team on WhatsApp.'}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              <a
                href={buildWhatsAppLink(queryInput)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{isAr ? 'تواصل معنا واتساب' : 'Contact WhatsApp'}</span>
              </a>
              <a
                href={`tel:${storeContact.contactPhone}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-main)] text-xs font-bold"
              >
                <Phone className="h-4 w-4" />
                <span>{isAr ? 'اتصل بنا' : 'Call Us'}</span>
              </a>
            </div>
          </div>
        )}

        {!isLoading && orders.length > 0 && (
          <div className="space-y-6">
            {orders.length > 1 && (
              <p className="text-xs font-bold text-[var(--text-secondary)]">
                {isAr
                  ? `تم العثور على ${orders.length} طلبات مرتبطة ببحثك (مرتبة من الأحدث للأقدم):`
                  : `Found ${orders.length} orders (newest first):`}
              </p>
            )}

            {orders.map((order) => (
              <div
                key={order.id}
                className="rounded-md border border-[var(--border-color)] bg-[var(--card-bg)] overflow-hidden shadow-xs"
              >
                {/* Order Top Header */}
                <div className="p-4 sm:p-5 bg-[var(--bg-secondary)]/60 border-b border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[var(--text-secondary)]">
                        {isAr ? 'كود الطلب:' : 'Order Code:'}
                      </span>
                      <span className="font-mono text-sm sm:text-base font-black text-[var(--text-main)]" dir="ltr">
                        #{order.orderNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(order.orderNumber)}
                        className="p-1 rounded hover:bg-[var(--card-bg)] text-[var(--text-secondary)] cursor-pointer"
                        title={isAr ? 'نسخ كود الطلب' : 'Copy order code'}
                      >
                        {copiedCode === order.orderNumber ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {new Date(order.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                      {(order.governorateName || order.cityName) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {[order.governorateName, order.cityName].filter(Boolean).join(' - ')}
                        </span>
                      )}
                    </div>
                  </div>

                  <a
                    href={buildWhatsAppLink(order.orderNumber)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-sm bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors self-start sm:self-center shrink-0"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{isAr ? 'استفسر عن الطلب واتساب' : 'WhatsApp Inquiry'}</span>
                  </a>
                </div>

                {/* Live Status Stepper */}
                <div className="p-4 sm:p-5 space-y-5">
                  <OrderStatusTracker
                    status={order.status}
                    updatedAt={order.updatedAt}
                    locale={locale}
                    isRefreshing={isLoading}
                    onRefresh={() => performSearch(queryInput || order.orderNumber, false)}
                    paymentVerificationStatus={order.paymentVerificationStatus}
                  />

                  {/* Ordered Items */}
                  {order.items.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-extrabold text-[var(--text-secondary)] uppercase tracking-wider">
                        {isAr ? `المنتجات في الطلب (${order.items.length})` : `Order Items (${order.items.length})`}
                      </h3>
                      <div className="divide-y divide-[var(--border-color)] rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)]">
                        {order.items.map((item) => (
                          <div key={item.id} className="p-3 flex items-center gap-3">
                            <div className="relative w-12 h-12 rounded-xs overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-color)] shrink-0 flex items-center justify-center">
                              {item.image ? (
                                <Image
                                  src={item.image}
                                  alt={item.name?.[locale] || item.name?.ar || ''}
                                  fill
                                  className="object-cover"
                                />
                              ) : (
                                <Package className="h-5 w-5 text-[var(--text-secondary)]" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-[var(--text-main)] truncate">
                                {item.name?.[locale] || item.name?.ar}
                              </p>
                              <p className="text-[11px] text-[var(--text-secondary)]">
                                {isAr ? `الكمية: ${item.quantity}` : `Qty: ${item.quantity}`}
                              </p>
                            </div>
                            <span className="text-xs sm:text-sm font-extrabold text-[var(--text-main)] shrink-0">
                              {formatPrice(item.unitPrice * item.quantity, 'EGP', locale)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Financial Summary */}
                  <div className="p-4 rounded-sm bg-[var(--bg-secondary)]/60 border border-[var(--border-color)] space-y-1.5 text-xs">
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>{isAr ? 'المنتجات:' : 'Subtotal:'}</span>
                      <span className="font-bold text-[var(--text-main)]">
                        {formatPrice(order.subtotal, 'EGP', locale)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>{isAr ? 'الشحن:' : 'Shipping:'}</span>
                      <span className="font-bold text-[var(--text-main)]">
                        {order.shippingAmount === 0
                          ? isAr
                            ? 'مجاني'
                            : 'Free'
                          : formatPrice(order.shippingAmount, 'EGP', locale)}
                      </span>
                    </div>
                    {order.discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                        <span>{isAr ? 'الخصم:' : 'Discount:'}</span>
                        <span className="font-bold">-{formatPrice(order.discountAmount, 'EGP', locale)}</span>
                      </div>
                    )}
                    <div className="pt-2 mt-1 border-t border-[var(--border-color)] flex justify-between items-center text-sm font-black text-[var(--text-main)]">
                      <span>{isAr ? 'الإجمالي:' : 'Total:'}</span>
                      <span>{formatPrice(order.total, 'EGP', locale)}</span>
                    </div>
                    {order.advanceShippingRequired && (order.remainingAmountDue ?? 0) > 0 && (
                      <div className="flex justify-between text-amber-700 dark:text-amber-300 font-bold pt-1">
                        <span>{isAr ? 'المتبقي عند الاستلام:' : 'Due on delivery:'}</span>
                        <span>{formatPrice(order.remainingAmountDue || 0, 'EGP', locale)}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Back to Store Link */}
        <div className="text-center pt-2">
          <Link
            href={`/${locale}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-main)] transition-colors"
          >
            <span>{isAr ? 'العودة للتسوق في جيفورا' : 'Continue Shopping'}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function TrackOrderClient({ locale }: { locale: Locale }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-[var(--text-main)]" />
        </div>
      }
    >
      <TrackOrderInner locale={locale} />
    </Suspense>
  );
}
