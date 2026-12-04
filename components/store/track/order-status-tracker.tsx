'use client';
import {
  Clock,
  CheckCircle2,
  Package,
  PackageCheck,
  Truck,
  Home,
  XCircle,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Locale, OrderStatus } from '@/types';

export interface TrackedOrderSummary {
  id: string;
  orderNumber: string;
  customerFirstName?: string;
  status: OrderStatus | string;
  paymentMethod: string;
  paymentStatus?: string;
  paymentVerificationStatus?: string | null;
  subtotal: number;
  shippingAmount: number;
  discountAmount: number;
  total: number;
  advanceShippingRequired?: boolean;
  advanceShippingAmount?: number;
  remainingAmountDue?: number;
  governorateName?: string;
  cityName?: string;
  createdAt: string;
  updatedAt: string;
  items: Array<{
    id: string;
    name: { ar: string; en: string };
    quantity: number;
    unitPrice: number;
    image?: string;
  }>;
}

export const ORDER_STEPS: Array<{
  key: OrderStatus;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
  icon: any;
}> = [
  {
    key: 'new',
    labelAr: 'قيد المراجعة',
    labelEn: 'Under Review',
    descAr: 'تم استلام طلبك وفريقنا بيراجعه حالياً',
    descEn: 'Order received and currently being reviewed',
    icon: Clock,
  },
  {
    key: 'confirmed',
    labelAr: 'تم التأكيد',
    labelEn: 'Confirmed',
    descAr: 'تم تأكيد طلبك وجاهز لدخول مرحلة التجهيز',
    descEn: 'Your order has been confirmed',
    icon: CheckCircle2,
  },
  {
    key: 'preparing',
    labelAr: 'جاري التجهيز',
    labelEn: 'Preparing',
    descAr: 'فريقنا بيجهز ويغلف طلبك بعناية فائقة',
    descEn: 'Your items are being carefully prepared and packed',
    icon: Package,
  },
  {
    key: 'ready_for_shipping',
    labelAr: 'جاهز للشحن',
    labelEn: 'Ready to Ship',
    descAr: 'طلبك متغلف وجاهز للتسليم لشركة الشحن',
    descEn: 'Packed and ready for courier pickup',
    icon: PackageCheck,
  },
  {
    key: 'shipped',
    labelAr: 'مع المندوب',
    labelEn: 'Out for Delivery',
    descAr: 'المندوب في طريقه إليك بالتوصيل',
    descEn: 'Your order is on its way to you',
    icon: Truck,
  },
  {
    key: 'delivered',
    labelAr: 'تم التسليم',
    labelEn: 'Delivered',
    descAr: 'تم تسليم طلبك بنجاح — تتهنى بيه',
    descEn: 'Delivered successfully — enjoy your order',
    icon: Home,
  },
];

export function getOrderStatusMeta(status: string, locale: Locale) {
  const isAr = locale === 'ar';
  if (status === 'cancelled') {
    return {
      label: isAr ? 'تم إلغاء الطلب' : 'Order Cancelled',
      desc: isAr ? 'تم إلغاء هذا الطلب. لأي استفسار تواصل مع خدمة العملاء.' : 'This order was cancelled.',
      badgeClass: 'bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30',
      icon: XCircle,
      stepIndex: -1,
    };
  }
  if (status === 'returned') {
    return {
      label: isAr ? 'مرتجع' : 'Returned',
      desc: isAr ? 'تم تسجيل الطلب كمرتجع.' : 'This order was marked as returned.',
      badgeClass: 'bg-neutral-500/15 text-neutral-700 dark:text-neutral-300 border border-neutral-500/30',
      icon: RotateCcw,
      stepIndex: -1,
    };
  }

  const idx = ORDER_STEPS.findIndex((s) => s.key === status);
  const resolvedIdx = idx >= 0 ? idx : 0;
  const step = ORDER_STEPS[resolvedIdx];

  const badgeByStatus: Record<string, string> = {
    new: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30',
    confirmed: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30',
    preparing: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30',
    ready_for_shipping: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30',
    shipped: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30',
    delivered: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
  };

  return {
    label: isAr ? step.labelAr : step.labelEn,
    desc: isAr ? step.descAr : step.descEn,
    badgeClass: badgeByStatus[step.key] || badgeByStatus.new,
    icon: step.icon,
    stepIndex: resolvedIdx,
  };
}

interface OrderStatusTrackerProps {
  status: string;
  updatedAt?: string;
  locale: Locale;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  paymentVerificationStatus?: string | null;
}

export function OrderStatusTracker({
  status,
  updatedAt,
  locale,
  isRefreshing = false,
  onRefresh,
  paymentVerificationStatus,
}: OrderStatusTrackerProps) {
  const isAr = locale === 'ar';
  const meta = getOrderStatusMeta(status, locale);
  const StatusIcon = meta.icon;
  const isTerminalSpecial = status === 'cancelled' || status === 'returned';

  return (
    <div className="rounded-md border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-6 space-y-5 shadow-xs">
      {/* Top Status Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              'w-10 h-10 rounded-full flex items-center justify-center shrink-0',
              isTerminalSpecial
                ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                : status === 'delivered'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-neutral-900 text-white dark:bg-white dark:text-black'
            )}
          >
            <StatusIcon className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[var(--text-secondary)]">
                {isAr ? 'حالة الطلب الحالية:' : 'Current Order Status:'}
              </span>
              <span className={cn('text-xs font-extrabold px-2.5 py-0.5 rounded-full', meta.badgeClass)}>
                {meta.label}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-main)] font-semibold mt-1">
              {meta.desc}
            </p>
            {updatedAt && (
              <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                {isAr ? 'آخر تحديث:' : 'Last updated:'}{' '}
                {new Date(updatedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </p>
            )}
          </div>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-main)] text-xs font-bold text-[var(--text-main)] transition-colors cursor-pointer disabled:opacity-50 self-start sm:self-center shrink-0"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
            <span>{isAr ? 'تحديث الحالة' : 'Refresh Status'}</span>
          </button>
        )}
      </div>

      {/* Payment Verification Pill (if transfer receipt exists) */}
      {paymentVerificationStatus === 'receipt_submitted' && (
        <div className="px-3.5 py-2.5 rounded-sm bg-amber-500/10 border border-amber-500/25 text-xs font-bold text-amber-800 dark:text-amber-300">
          {isAr
            ? 'حالة التحويل: تم استلام إيصال الدفع وجاري مراجعته من الإدارة.'
            : 'Payment status: Transfer receipt received and under review.'}
        </div>
      )}
      {paymentVerificationStatus === 'verified' && (
        <div className="px-3.5 py-2.5 rounded-sm bg-emerald-500/10 border border-emerald-500/25 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          {isAr ? 'حالة التحويل: تم تأكيد واستلام الدفع بنجاح.' : 'Payment status: Transfer verified.'}
        </div>
      )}
      {paymentVerificationStatus === 'rejected' && (
        <div className="px-3.5 py-2.5 rounded-sm bg-red-500/10 border border-red-500/25 text-xs font-bold text-red-700 dark:text-red-300">
          {isAr
            ? 'حالة التحويل: لم يتم اعتماد الإيصال — يرجى التواصل معنا على واتساب.'
            : 'Payment status: Receipt could not be verified — please contact us on WhatsApp.'}
        </div>
      )}

      {/* Visual Progress Stepper */}
      {!isTerminalSpecial && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
          {ORDER_STEPS.map((step, idx) => {
            const Icon = step.icon;
            const isCompleted = idx < meta.stepIndex;
            const isCurrent = idx === meta.stepIndex;

            return (
              <div
                key={step.key}
                className={cn(
                  'relative p-3 rounded-sm border text-center flex flex-col items-center gap-1.5 transition-all',
                  isCurrent
                    ? 'border-black dark:border-white bg-black text-white dark:bg-white dark:text-black shadow-sm'
                    : isCompleted
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-[var(--text-secondary)] opacity-65'
                )}
              >
                <div
                  className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center',
                    isCurrent
                      ? 'bg-white/15 dark:bg-black/15'
                      : isCompleted
                      ? 'bg-emerald-500/20'
                      : 'bg-[var(--card-bg)] border border-[var(--border-color)]'
                  )}
                >
                  {isCompleted ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </div>
                <span className="text-[11px] sm:text-xs font-extrabold leading-tight">
                  {isAr ? step.labelAr : step.labelEn}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
