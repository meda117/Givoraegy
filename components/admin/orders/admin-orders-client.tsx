'use client';
import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Search,
  Printer,
  MessageCircle,
  Phone,
  Mail,
  MapPin,
  Eye,
  Type,
  ExternalLink,
  RefreshCw,
  ShoppingBag,
  FileImage,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Download,
  Check,
  Copy,
  Calendar,
  Package,
  TrendingUp,
  UserCheck,
  FileText,
  SlidersHorizontal,
  Gift,
  X,
  Trash2,
  Tag,
} from 'lucide-react';
import { collection, getDocs, getDoc, updateDoc, setDoc, deleteDoc, doc, query, orderBy } from 'firebase/firestore';
import { adminClientDb, adminAuth, db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { buildPublicTrackingDoc, normalizeOrderCode } from '@/lib/firebase/order-tracking';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { getSeenOrderIds, markOrderAsSeen, SEEN_ORDERS_EVENT } from '@/lib/admin/seen-orders';
import { printShippingWaybill, type WaybillStoreInfo } from './shipping-waybill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/components/ui/modal';
import { formatPrice } from '@/lib/utils';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/cache/admin-cache';
import type { Locale, OrderStatus, ProductType, OrderCustomizationSnapshot } from '@/types';

export type PaymentVerificationStatus =
  | 'awaiting_receipt'
  | 'receipt_submitted'
  | 'under_review'
  | 'verified'
  | 'rejected';

export interface RealAdminOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  whatsappNumber: string;
  email?: string;
  governorateName: string;
  cityName: string;
  districtName?: string;
  street: string;
  buildingNumber: string;
  apartmentNumber?: string;
  floor?: string;
  landmark?: string;
  recipientName?: string;
  giftMessage?: string;
  orderNotes?: string;
  subtotal: number;
  shippingAmount: number;
  discountAmount: number;
  adminDiscountNote?: string;
  total: number;
  status: OrderStatus;
  paymentMethod: string;
  paymentStatus: 'pending' | 'paid' | 'advance_paid';
  paymentVerificationStatus?: PaymentVerificationStatus;
  advanceShippingRequired?: boolean;
  advanceShippingAmount?: number;
  remainingAmountDue?: number;
  paymentReceipt?: {
    url: string;
    fileId?: string;
    fileName?: string;
    size?: number;
    uploadedAt?: string;
    transferMethod?: string;
    walletProvider?: string;
    rejectionReason?: string;
  } | null;
  createdAt: string;
  items: {
    id: string;
    productName: { ar: string; en: string };
    productType?: ProductType;
    unitPrice: number;
    customizationPrice?: number;
    quantity: number;
    productImage?: string;
    customizationSnapshot?: OrderCustomizationSnapshot;
  }[];
}

const STATUS_CONFIG: Record<OrderStatus, { labelAr: string; labelEn: string; classes: string }> = {
  new: { labelAr: 'قيد المراجعة (جديد)', labelEn: 'Under Review (New)', classes: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30' },
  confirmed: { labelAr: 'تم التأكيد', labelEn: 'Confirmed', classes: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/25' },
  preparing: { labelAr: 'جاري التجهيز', labelEn: 'Preparing', classes: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-500/25' },
  ready_for_shipping: { labelAr: 'جاهز للشحن', labelEn: 'Ready for Courier', classes: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border border-cyan-500/25' },
  shipped: { labelAr: 'تم الشحن مع المندوب', labelEn: 'Shipped', classes: 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-500/25' },
  delivered: { labelAr: 'تم التسليم بنجاح', labelEn: 'Delivered', classes: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25' },
  cancelled: { labelAr: 'ملغي', labelEn: 'Cancelled', classes: 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/25' },
  returned: { labelAr: 'مرتجع', labelEn: 'Returned', classes: 'bg-gray-500/10 text-gray-600 dark:text-gray-400 border border-gray-500/25' },
};

const PROGRESS_STATUSES: OrderStatus[] = [
  'new',
  'confirmed',
  'preparing',
  'ready_for_shipping',
  'shipped',
  'delivered',
];

const VERIFICATION_CONFIG: Record<PaymentVerificationStatus, { labelAr: string; labelEn: string; classes: string }> = {
  awaiting_receipt: { labelAr: 'في انتظار الإيصال', labelEn: 'Awaiting Receipt', classes: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300' },
  receipt_submitted: { labelAr: 'إيصال بانتظار المراجعة', labelEn: 'Receipt Pending Review', classes: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700' },
  under_review: { labelAr: 'قيد التدقيق', labelEn: 'Under Review', classes: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' },
  verified: { labelAr: 'تم التحقق من الدفع', labelEn: 'Payment Verified', classes: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700' },
  rejected: { labelAr: 'إيصال مرفوض', labelEn: 'Receipt Rejected', classes: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 border border-red-300 dark:border-red-700' },
};

interface AdminOrdersClientProps {
  locale: Locale;
  defaultTab?: 'all' | 'today' | 'history' | 'new';
  initialOrderNumber?: string;
}

export function AdminOrdersClient({
  locale,
  defaultTab = 'all',
  initialOrderNumber = '',
}: AdminOrdersClientProps) {
  const isAr = locale === 'ar';
  const CACHE_KEY = 'admin_orders_list';
  const cached = getCachedData<RealAdminOrder[]>(CACHE_KEY);

  const [orders, setOrders] = useState<RealAdminOrder[]>(cached || []);
  const [isLoading, setIsLoading] = useState(!cached);
  const [activeTab, setActiveTab] = useState<'all' | 'today' | 'history' | 'new'>(defaultTab);
  const [search, setSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<RealAdminOrder | null>(null);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => getSeenOrderIds());

  // Sync activeTab when navigating between ?tab=today / ?tab=history
  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  // Keep seenIds updated and automatically mark an order as seen the moment the admin opens it
  useEffect(() => {
    const sync = () => setSeenIds(getSeenOrderIds());
    sync();
    window.addEventListener(SEEN_ORDERS_EVENT, sync);
    return () => window.removeEventListener(SEEN_ORDERS_EVENT, sync);
  }, []);

  // Auto-open the exact order when launched from a GIVORA-Admin push notification (?order=GIV-...)
  const [autoOpenedOrderRef, setAutoOpenedOrderRef] = useState('');
  useEffect(() => {
    const targetCode = initialOrderNumber.trim().toLowerCase();
    if (!targetCode || autoOpenedOrderRef === targetCode || orders.length === 0) return;
    const found = orders.find(
      (o) =>
        o.orderNumber.toLowerCase() === targetCode ||
        o.id.toLowerCase() === targetCode
    );
    if (found) {
      setSelectedOrder(found);
      setAutoOpenedOrderRef(targetCode);
    }
  }, [initialOrderNumber, orders, autoOpenedOrderRef]);

  useEffect(() => {
    if (selectedOrder?.id) {
      markOrderAsSeen(selectedOrder.id);
    }
  }, [selectedOrder?.id]);

  // Copy to clipboard state & status feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [updatingStatusOrderId, setUpdatingStatusOrderId] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [storeInfo, setStoreInfo] = useState<WaybillStoreInfo>({
    siteNameAr: 'جيفورا',
    siteNameEn: 'GIVORA',
    whatsapp: '01026027582',
    contactPhone: '01026027582',
    website: 'www.givoraegy.com',
  });

  useEffect(() => {
    getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setStoreInfo({
            siteNameAr: d.siteNameAr || 'جيفورا',
            siteNameEn: d.siteNameEn || 'GIVORA',
            whatsapp: d.whatsapp || '01026027582',
            contactPhone: d.contactPhone || d.whatsapp || '01026027582',
            website: 'www.givoraegy.com',
          });
        }
      })
      .catch(() => {});
  }, []);

  // Rejection modal state
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState(
    isAr ? 'المبلغ المحول لا يطابق مصاريف الشحن المطلوبة' : 'Transferred amount does not match the required shipping fee'
  );
  const [isUpdatingPayment, setIsUpdatingPayment] = useState(false);

  // Admin Custom Order Discount (EGP) state
  const [discountInput, setDiscountInput] = useState('');
  const [discountNoteInput, setDiscountNoteInput] = useState('');
  const [isApplyingDiscount, setIsApplyingDiscount] = useState(false);
  const [discountFeedback, setDiscountFeedback] = useState<string | null>(null);

  // Admin Custom Transferred Deposit / Paid Amount (EGP) state
  const [depositInput, setDepositInput] = useState('');
  const [isApplyingDeposit, setIsApplyingDeposit] = useState(false);
  const [depositFeedback, setDepositFeedback] = useState<string | null>(null);

  const normalizeDiscountDigits = (raw: string): string => {
    const western = String(raw ?? '')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[٫,]/g, '.');
    let out = '';
    let dotSeen = false;
    for (const ch of western) {
      if (ch >= '0' && ch <= '9') out += ch;
      else if (ch === '.' && !dotSeen) {
        out += '.';
        dotSeen = true;
      }
    }
    return out;
  };

  useEffect(() => {
    if (selectedOrder) {
      setDiscountInput(selectedOrder.discountAmount > 0 ? String(selectedOrder.discountAmount) : '');
      setDiscountNoteInput(selectedOrder.adminDiscountNote || '');
      setDiscountFeedback(null);

      const currentPaid =
        selectedOrder.paymentStatus === 'paid'
          ? Number(selectedOrder.total) || 0
          : selectedOrder.advanceShippingRequired || selectedOrder.paymentStatus === 'advance_paid'
          ? Number(selectedOrder.advanceShippingAmount) || Number(selectedOrder.shippingAmount) || 0
          : 0;
      setDepositInput(currentPaid > 0 ? String(currentPaid) : '');
      setDepositFeedback(null);
    }
  }, [
    selectedOrder?.id,
    selectedOrder?.discountAmount,
    selectedOrder?.adminDiscountNote,
    selectedOrder?.advanceShippingAmount,
    selectedOrder?.paymentStatus,
  ]);

  const handleApplyTransferredDeposit = async (order: RealAdminOrder, rawAmount: string | number) => {
    const normalized =
      typeof rawAmount === 'number'
        ? rawAmount
        : parseFloat(normalizeDiscountDigits(rawAmount));
    const orderTotal = Math.max(0, Number(order.total) || 0);
    const cleanPaid = Number.isFinite(normalized)
      ? Math.min(orderTotal, Math.max(0, Math.round(normalized * 100) / 100))
      : 0;
    const newRemaining = Math.max(0, Math.round((orderTotal - cleanPaid) * 100) / 100);

    const isFullPaid = cleanPaid >= orderTotal && orderTotal > 0;
    const nextPaymentStatus: 'pending' | 'paid' | 'advance_paid' = isFullPaid
      ? 'paid'
      : cleanPaid > 0
      ? 'advance_paid'
      : 'pending';
    const nextVerificationStatus: PaymentVerificationStatus | undefined =
      cleanPaid > 0
        ? 'verified'
        : order.paymentReceipt?.url
        ? 'receipt_submitted'
        : undefined;

    setIsApplyingDeposit(true);
    setDepositFeedback(null);
    try {
      const updates: Record<string, any> = {
        advanceShippingRequired: cleanPaid > 0,
        advanceShippingAmount: cleanPaid,
        remainingAmountDue: newRemaining,
        paymentStatus: nextPaymentStatus,
        ...(nextVerificationStatus ? { paymentVerificationStatus: nextVerificationStatus } : {}),
      };

      const authHeaders = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          orderId: order.id,
          orderNumber: order.orderNumber,
          updates,
        }),
      });

      if (!res.ok) {
        const writeDb = adminAuth.currentUser ? adminClientDb : db;
        await updateDoc(doc(writeDb, COLLECTIONS.ORDERS, order.id), {
          ...updates,
          updatedAt: new Date().toISOString(),
        });
        try {
          const code = normalizeOrderCode(order.orderNumber);
          await setDoc(
            doc(writeDb, COLLECTIONS.ORDER_TRACKING, code),
            {
              advanceShippingRequired: updates.advanceShippingRequired,
              advanceShippingAmount: updates.advanceShippingAmount,
              remainingAmountDue: updates.remainingAmountDue,
              paymentStatus: updates.paymentStatus,
              ...(nextVerificationStatus ? { paymentVerificationStatus: nextVerificationStatus } : {}),
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        } catch {}
      }

      const updatedOrder: RealAdminOrder = {
        ...order,
        advanceShippingRequired: cleanPaid > 0,
        advanceShippingAmount: cleanPaid,
        remainingAmountDue: newRemaining,
        paymentStatus: nextPaymentStatus,
        paymentVerificationStatus: nextVerificationStatus ?? order.paymentVerificationStatus,
      };

      setOrders((prev) => {
        const next = prev.map((o) => (o.id === order.id ? updatedOrder : o));
        setCachedData(CACHE_KEY, next);
        return next;
      });
      setSelectedOrder(updatedOrder);
      setDepositInput(cleanPaid > 0 ? String(cleanPaid) : '');
      setDepositFeedback(
        isFullPaid
          ? isAr
            ? `تم تسجيل سداد الطلب بالكامل (${cleanPaid.toLocaleString('en-US')} ج.م) — المتبقي عند الاستلام 0 ج.م ✓`
            : `Marked order as fully paid (${cleanPaid.toLocaleString('en-US')} EGP) — Remaining COD: 0 EGP ✓`
          : cleanPaid > 0
          ? isAr
            ? `تم تعديل المبلغ المحوّل إلى ${cleanPaid.toLocaleString('en-US')} ج.م — المتبقي عند الاستلام ${newRemaining.toLocaleString('en-US')} ج.م ✓`
            : `Updated transferred deposit to ${cleanPaid.toLocaleString('en-US')} EGP — Remaining COD: ${newRemaining.toLocaleString('en-US')} EGP ✓`
          : isAr
          ? `تم تصفير المبلغ المحوّل — المتبقي عند الاستلام ${orderTotal.toLocaleString('en-US')} ج.م ✓`
          : `Cleared transferred deposit — Remaining COD: ${orderTotal.toLocaleString('en-US')} EGP ✓`
      );
      setTimeout(() => setDepositFeedback(null), 4000);
    } catch (err: any) {
      console.error('Failed to update transferred deposit amount:', err);
      alert(
        isAr
          ? `تعذر تعديل المبلغ المحوّل: ${err?.message || ''}`
          : `Failed to update transferred deposit: ${err?.message || ''}`
      );
    } finally {
      setIsApplyingDeposit(false);
    }
  };

  const handleApplyOrderDiscount = async (
    order: RealAdminOrder,
    rawAmount: string | number,
    rawNote?: string
  ) => {
    const normalized =
      typeof rawAmount === 'number'
        ? rawAmount
        : parseFloat(normalizeDiscountDigits(rawAmount));
    const maxDiscount = Math.max(0, (Number(order.subtotal) || 0) + (Number(order.shippingAmount) || 0));
    const cleanDiscount = Number.isFinite(normalized)
      ? Math.min(maxDiscount, Math.max(0, Math.round(normalized * 100) / 100))
      : 0;
    const cleanNote = (rawNote ?? discountNoteInput).trim();

    const newTotal = Math.max(
      0,
      Math.round(((Number(order.subtotal) || 0) + (Number(order.shippingAmount) || 0) - cleanDiscount) * 100) / 100
    );
    const isPaidFull =
      order.paymentStatus === 'paid' && order.paymentMethod !== 'cash_on_delivery';
    const advancePaid = order.advanceShippingRequired
      ? Number(order.advanceShippingAmount) || Number(order.shippingAmount) || 0
      : 0;
    const newRemaining = isPaidFull ? 0 : Math.max(0, Math.round((newTotal - advancePaid) * 100) / 100);

    setIsApplyingDiscount(true);
    setDiscountFeedback(null);
    try {
      const updates = {
        discountAmount: cleanDiscount,
        adminDiscountNote: cleanDiscount > 0 ? cleanNote || (isAr ? 'خصم خاص من الإدارة' : 'Special admin discount') : '',
        total: newTotal,
        remainingAmountDue: newRemaining,
      };

      const authHeaders = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          orderId: order.id,
          orderNumber: order.orderNumber,
          updates,
        }),
      });

      if (!res.ok) {
        const writeDb = adminAuth.currentUser ? adminClientDb : db;
        await updateDoc(doc(writeDb, COLLECTIONS.ORDERS, order.id), {
          ...updates,
          updatedAt: new Date().toISOString(),
        });
        try {
          const code = normalizeOrderCode(order.orderNumber);
          await setDoc(
            doc(writeDb, COLLECTIONS.ORDER_TRACKING, code),
            {
              discountAmount: cleanDiscount,
              total: newTotal,
              remainingAmountDue: newRemaining,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        } catch {}
      }

      const updatedOrder: RealAdminOrder = {
        ...order,
        discountAmount: cleanDiscount,
        adminDiscountNote: updates.adminDiscountNote,
        total: newTotal,
        remainingAmountDue: newRemaining,
      };

      setOrders((prev) => {
        const next = prev.map((o) => (o.id === order.id ? updatedOrder : o));
        setCachedData(CACHE_KEY, next);
        return next;
      });
      setSelectedOrder(updatedOrder);
      setDiscountInput(cleanDiscount > 0 ? String(cleanDiscount) : '');
      setDiscountNoteInput(updates.adminDiscountNote);
      setDiscountFeedback(
        cleanDiscount > 0
          ? isAr
            ? `تم تطبيق خصم ${cleanDiscount.toLocaleString('en-US')} ج.م بنجاح — الإجمالي الجديد ${newTotal.toLocaleString('en-US')} ج.م ✓`
            : `Applied ${cleanDiscount.toLocaleString('en-US')} EGP discount — New total: ${newTotal.toLocaleString('en-US')} EGP ✓`
          : isAr
          ? 'تم إلغاء الخصم وإرجاع السعر الأصلي ✓'
          : 'Discount removed and original price restored ✓'
      );
      setTimeout(() => setDiscountFeedback(null), 4000);
    } catch (err: any) {
      console.error('Failed to apply discount to order:', err);
      alert(isAr ? `تعذر تطبيق الخصم: ${err?.message || ''}` : `Failed to apply discount: ${err?.message || ''}`);
    } finally {
      setIsApplyingDiscount(false);
    }
  };

  // Full-size image modal (receipts or print photos)
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState<string | null>(null);
  const [viewingImageTitle, setViewingImageTitle] = useState<string>(isAr ? 'معاينة الصورة' : 'Image Preview');

  const copyToClipboard = (text: string, key: string) => {
    const finish = () => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(finish)
        .catch(() => {
          try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            finish();
          } catch {}
        });
      return;
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      finish();
    } catch {}
  };

  const buildFullOrderSummary = (order: RealAdminOrder): string => {
    const cur = isAr ? 'ج.م' : 'EGP';
    const fmt = (n: number) => `${(Number.isFinite(n) ? n : 0).toLocaleString('en-US')} ${cur}`;
    const statusLabel =
      (isAr ? STATUS_CONFIG[order.status]?.labelAr : STATUS_CONFIG[order.status]?.labelEn) || order.status;
    const paymentLabel =
      order.paymentMethod === 'cash_on_delivery'
        ? order.advanceShippingRequired
          ? isAr
            ? 'الدفع عند الاستلام (مع تحويل مقدم الشحن)'
            : 'Cash on Delivery (with advance shipping transfer)'
          : isAr
          ? 'الدفع عند الاستلام'
          : 'Cash on Delivery'
        : order.paymentMethod === 'instapay'
        ? isAr
          ? 'إنستاباي (InstaPay)'
          : 'InstaPay'
        : order.paymentMethod === 'wallets'
        ? isAr
          ? 'محفظة إلكترونية'
          : 'Mobile Wallet'
        : order.paymentMethod;

    const isPaidFullStatus = order.paymentStatus === 'paid';
    const isDigitalFull =
      order.paymentMethod !== 'cash_on_delivery' && order.paymentStatus !== 'advance_paid';
    const advanceAmt = Number(order.advanceShippingAmount) || Number(order.shippingAmount) || 0;

    let paidAmount = 0;
    let remainingAmount = Number(order.total) || 0;
    let paidNote = isAr ? 'لم يتم الدفع مسبقاً' : 'Not prepaid';

    if (isPaidFullStatus) {
      paidAmount = Number(order.total) || 0;
      remainingAmount = 0;
      paidNote = isAr ? 'مدفوع بالكامل ومؤكد ✓' : 'Fully paid & verified ✓';
    } else if (isDigitalFull) {
      if (order.paymentVerificationStatus === 'verified') {
        paidAmount = Number(order.total) || 0;
        remainingAmount = 0;
        paidNote = isAr ? 'مدفوع بالكامل ومؤكد ✓' : 'Fully paid & verified ✓';
      } else if (order.paymentReceipt?.url) {
        paidAmount = Number(order.total) || 0;
        remainingAmount = 0;
        paidNote = isAr
          ? 'تم رفع إيصال التحويل بالكامل (قيد المراجعة)'
          : 'Full transfer receipt uploaded (pending review)';
      } else {
        paidAmount = 0;
        remainingAmount = Number(order.total) || 0;
        paidNote = isAr ? 'بانتظار التحويل' : 'Awaiting transfer';
      }
    } else if ((order.advanceShippingRequired || order.paymentStatus === 'advance_paid') && advanceAmt > 0) {
      const rem = Math.max(
        0,
        order.remainingAmountDue !== undefined && order.remainingAmountDue !== null
          ? Number(order.remainingAmountDue)
          : (Number(order.total) || 0) - advanceAmt
      );
      const isLargerDeposit = advanceAmt > (Number(order.shippingAmount) || 0);
      if (order.paymentStatus === 'advance_paid' || order.paymentVerificationStatus === 'verified') {
        paidAmount = advanceAmt;
        remainingAmount = rem;
        paidNote = isLargerDeposit
          ? isAr
            ? 'ديبوزت / مقدم محوّل ومؤكد ✓'
            : 'Deposit transferred & verified ✓'
          : isAr
          ? 'مقدم شحن مؤكد ✓'
          : 'Advance shipping verified ✓';
      } else if (order.paymentReceipt?.url) {
        paidAmount = advanceAmt;
        remainingAmount = rem;
        paidNote = isLargerDeposit
          ? isAr
            ? 'ديبوزت / مقدم بإيصال مرفوع (قيد المراجعة)'
            : 'Deposit receipt uploaded (pending review)'
          : isAr
          ? 'مقدم شحن بإيصال مرفوع (قيد المراجعة)'
          : 'Advance shipping receipt uploaded (pending review)';
      } else {
        paidAmount = 0;
        remainingAmount = Number(order.total) || 0;
        paidNote = isAr
          ? `مطلوب مقدم ${fmt(advanceAmt)} — لم يُرفع إيصال بعد`
          : `Advance ${fmt(advanceAmt)} required — no receipt uploaded yet`;
      }
    }

    const totalPieces = order.items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);
    const createdStr = (() => {
      try {
        return new Date(order.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      } catch {
        return order.createdAt || '';
      }
    })();

    const locationLine = [order.governorateName, order.cityName, order.districtName]
      .filter(Boolean)
      .join(' - ');
    const streetDetails = [
      order.street,
      order.buildingNumber ? (isAr ? `عمارة ${order.buildingNumber}` : `Bldg ${order.buildingNumber}`) : '',
      order.floor ? (isAr ? `الدور ${order.floor}` : `Floor ${order.floor}`) : '',
      order.apartmentNumber ? (isAr ? `شقة ${order.apartmentNumber}` : `Apt ${order.apartmentNumber}`) : '',
    ]
      .filter(Boolean)
      .join(isAr ? '، ' : ', ');

    const itemLines = order.items.map((item, idx) => {
      const name = isAr
        ? item.productName?.ar || item.productName?.en || 'منتج'
        : item.productName?.en || item.productName?.ar || 'Product';
      const qty = Number(item.quantity) || 1;
      const unitTotal = (Number(item.unitPrice) || 0) + (Number(item.customizationPrice) || 0);
      const lineTotal = unitTotal * qty;
      const snap = item.customizationSnapshot as any;
      const extras: string[] = [];
      if (snap?.selectedAttributes && typeof snap.selectedAttributes === 'object') {
        Object.entries(snap.selectedAttributes).forEach(([k, v]) => {
          if (v) extras.push(`${k}: ${v}`);
        });
      } else {
        if (snap?.selectedColor) extras.push(`${isAr ? 'اللون' : 'Color'}: ${snap.selectedColor}`);
        if (snap?.selectedSize) extras.push(`${isAr ? 'المقاس' : 'Size'}: ${snap.selectedSize}`);
        if (snap?.selectedMaterial) extras.push(`${isAr ? 'الخامة' : 'Material'}: ${snap.selectedMaterial}`);
        if (snap?.selectedShape) extras.push(`${isAr ? 'الشكل' : 'Shape'}: ${snap.selectedShape}`);
      }
      const engraveText = snap?.nameToEngrave || snap?.customerText || snap?.engravingText;
      if (engraveText) extras.push(`${isAr ? 'النقش/التخصيص' : 'Engraving/Custom'}: ${engraveText}`);
      if (snap?.engravingDate) extras.push(`${isAr ? 'التاريخ' : 'Date'}: ${snap.engravingDate}`);

      const baseLine = `${idx + 1}. ${name} × ${qty} — ${fmt(lineTotal)}`;
      return extras.length > 0 ? `${baseLine}\n   ↳ ${extras.join(' | ')}` : baseLine;
    });

    const lines: string[] = [
      `📦 ${isAr ? 'تفاصيل الطلب' : 'Order Details'} #${order.orderNumber}`,
      `📅 ${isAr ? 'التاريخ' : 'Date'}: ${createdStr}`,
      `📌 ${isAr ? 'الحالة' : 'Status'}: ${statusLabel}`,
      '',
      `👤 ${isAr ? 'بيانات العميل:' : 'Customer Info:'}`,
      `• ${isAr ? 'الاسم' : 'Name'}: ${order.customerName || '—'}`,
      `• ${isAr ? 'الموبايل' : 'Phone'}: ${order.phone || '—'}`,
      ...(order.whatsappNumber && order.whatsappNumber !== order.phone
        ? [`• ${isAr ? 'واتساب' : 'WhatsApp'}: ${order.whatsappNumber}`]
        : []),
      ...(order.email ? [`• ${isAr ? 'البريد الإلكتروني' : 'Email'}: ${order.email}`] : []),
      ...(order.recipientName ? [`• ${isAr ? 'اسم المستلم' : 'Recipient'}: ${order.recipientName}`] : []),
      '',
      `📍 ${isAr ? 'عنوان التوصيل:' : 'Delivery Address:'}`,
      ...(locationLine ? [`• ${isAr ? 'المنطقة' : 'Area'}: ${locationLine}`] : []),
      ...(streetDetails ? [`• ${isAr ? 'العنوان' : 'Address'}: ${streetDetails}`] : []),
      ...(order.landmark ? [`• ${isAr ? 'علامة مميزة' : 'Landmark'}: ${order.landmark}`] : []),
      '',
      `🛍️ ${isAr ? `المنتجات (${totalPieces} قطعة):` : `Items (${totalPieces} pcs):`}`,
      ...itemLines,
      ...(order.giftMessage ? ['', `🎁 ${isAr ? 'رسالة الإهداء' : 'Gift Message'}: ${order.giftMessage}`] : []),
      ...(order.orderNotes ? [`📝 ${isAr ? 'ملاحظات العميل' : 'Customer Notes'}: ${order.orderNotes}`] : []),
      '',
      `💰 ${isAr ? 'التفاصيل المالية:' : 'Financial Summary:'}`,
      `• ${isAr ? 'طريقة الدفع' : 'Payment Method'}: ${paymentLabel}`,
      `• ${isAr ? 'إجمالي المنتجات' : 'Items Subtotal'}: ${fmt(order.subtotal)}`,
      `• ${isAr ? 'مصاريف الشحن' : 'Shipping Fee'}: ${
        order.shippingAmount > 0 ? fmt(order.shippingAmount) : isAr ? 'مجاني (0 ج.م)' : 'Free (0 EGP)'
      }`,
      ...(order.discountAmount > 0
        ? [
            `• ${isAr ? 'الخصم' : 'Discount'}: -${fmt(order.discountAmount)}${
              order.adminDiscountNote ? ` (${order.adminDiscountNote})` : ''
            }`,
          ]
        : []),
      `• ${isAr ? 'الإجمالي الكلي' : 'Order Total'}: ${fmt(order.total)}`,
      `• ${isAr ? 'المدفوع مسبقاً' : 'Prepaid'}: ${fmt(paidAmount)} (${paidNote})`,
      `• ${isAr ? 'المتبقي عند الاستلام' : 'Remaining COD'}: ${
        remainingAmount > 0 ? fmt(remainingAmount) : isAr ? '0 ج.م (مدفوع بالكامل)' : '0 EGP (Fully Paid)'
      }`,
    ];

    return lines.join('\n');
  };

  const normalizeOrderDoc = (id: string, data: any): RealAdminOrder => {
    const shippingAddr = data.shippingAddress || {};
    const customer = data.customer || {};

    return {
      id,
      orderNumber: data.orderNumber || `GIV-${id.slice(0, 8)}`,
      customerName: customer.name || data.customerName || shippingAddr.fullName || (isAr ? 'عميل جيفورا' : 'Givora Customer'),
      phone: customer.phone || data.phone || shippingAddr.phone || '',
      whatsappNumber: customer.whatsappNumber || data.whatsappNumber || shippingAddr.whatsappNumber || customer.phone || shippingAddr.phone || '',
      email: customer.email || data.email || data.customerEmail || shippingAddr.email || '',
      governorateName: shippingAddr.governorateName || data.governorateName || shippingAddr.governorateId || (isAr ? 'القاهرة' : 'Cairo'),
      cityName: shippingAddr.cityName || data.cityName || shippingAddr.cityId || '',
      districtName: shippingAddr.districtName || data.districtName || '',
      street: shippingAddr.street || data.street || shippingAddr.address || '',
      buildingNumber: shippingAddr.buildingNumber || data.buildingNumber || '',
      apartmentNumber: shippingAddr.apartmentNumber || data.apartmentNumber || '',
      floor: shippingAddr.floor || data.floor || '',
      landmark: shippingAddr.landmark || data.landmark || '',
      recipientName: data.recipientName || shippingAddr.recipientName || '',
      giftMessage: data.giftMessage || data.giftCard?.message || '',
      orderNotes: data.orderNotes || data.notes || data.specialInstructions || '',
      subtotal: Number(data.subtotal) || Number(data.total) || 0,
      shippingAmount: Number(data.shippingAmount) || Number(data.shippingFee) || 0,
      discountAmount: Number(data.discountAmount) || 0,
      adminDiscountNote: data.adminDiscountNote || '',
      total: Number(data.total) || 0,
      status: (data.status as OrderStatus) || 'new',
      paymentMethod: data.paymentMethod || 'cash_on_delivery',
      paymentStatus: data.paymentStatus || 'pending',
      paymentVerificationStatus: data.paymentVerificationStatus || (data.paymentReceipt?.url ? 'receipt_submitted' : undefined),
      advanceShippingRequired: Boolean(data.advanceShippingRequired),
      advanceShippingAmount: Number(data.advanceShippingAmount) || 0,
      remainingAmountDue: Number(data.remainingAmountDue) || (Number(data.total) - (Number(data.advanceShippingAmount) || 0)),
      paymentReceipt: data.paymentReceipt || null,
      createdAt: data.createdAt || new Date().toISOString(),
      items: Array.isArray(data.items)
        ? data.items.map((i: any, idx: number) => ({
            id: i.id || `item_${idx}`,
            productName: typeof i.name === 'object' ? i.name : typeof i.productName === 'object' ? i.productName : { ar: i.name || i.productName || '', en: i.name || i.productName || '' },
            productType: i.productType,
            unitPrice: Number(i.unitPrice) || Number(i.price) || 0,
            customizationPrice: Number(i.customizationPrice) || 0,
            quantity: Number(i.quantity) || 1,
            productImage: i.image || i.productImage || (Array.isArray(i.images) ? i.images[0]?.url || i.images[0] : ''),
            customizationSnapshot: i.customizationSnapshot || i.customizationData || (i as any).customization,
          }))
        : [],
    };
  };

  const fetchOrders = async (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    try {
      // Primary: authenticated admin API route (Admin SDK or authenticated Firestore REST)
      const authHeaders = await getAdminAuthHeaders();
      const res = await fetch('/api/orders', { cache: 'no-store', headers: authHeaders });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.orders) && !json.fallbackToClient) {
          const list = json.orders.map((raw: any) => normalizeOrderDoc(raw.id, raw));
          setOrders(list);
          setCachedData(CACHE_KEY, list);
          return;
        }
      }

      // Fallback: authenticated adminClientDb
      const targetDb = adminAuth.currentUser ? adminClientDb : db;
      const q = query(collection(targetDb, COLLECTIONS.ORDERS), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      const list = snap.docs.map((d) => normalizeOrderDoc(d.id, d.data()));
      setOrders(list);
      setCachedData(CACHE_KEY, list);
    } catch (err) {
      console.error('Failed to fetch orders:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders(!!cached);
  }, []);

  // Today helper
  const isCreatedToday = (dateStr?: string) => {
    if (!dateStr) return false;
    const d = new Date(dateStr);
    const today = new Date();
    return (
      d.getFullYear() === today.getFullYear() &&
      d.getMonth() === today.getMonth() &&
      d.getDate() === today.getDate()
    );
  };

  // Today stats
  const todayOrders = useMemo(() => orders.filter((o) => isCreatedToday(o.createdAt)), [orders]);
  const todaySales = useMemo(() => todayOrders.reduce((sum, o) => sum + o.total, 0), [todayOrders]);

  // Specific Date stats if selectedDate is set
  const dateOrders = useMemo(() => {
    if (!selectedDate) return [];
    return orders.filter((o) => o.createdAt && o.createdAt.startsWith(selectedDate));
  }, [orders, selectedDate]);
  const dateSales = useMemo(() => dateOrders.reduce((sum, o) => sum + o.total, 0), [dateOrders]);

  // Product Search: Find all customers who bought this searched product
  const productSearchQueryTrimmed = productSearch.trim().toLowerCase();
  const productBuyers = useMemo(() => {
    if (!productSearchQueryTrimmed) return [];
    const buyersMap = new Map<string, {
      customerName: string;
      phone: string;
      whatsappNumber: string;
      governorate: string;
      orderNumber: string;
      orderDate: string;
      total: number;
      productName: string;
      orderId: string;
      rawOrder: RealAdminOrder;
    }>();

    orders.forEach((o) => {
      o.items.forEach((item) => {
        const arName = (item.productName.ar || '').toLowerCase();
        const enName = (item.productName.en || '').toLowerCase();
        if (arName.includes(productSearchQueryTrimmed) || enName.includes(productSearchQueryTrimmed)) {
          const key = o.phone || o.customerName + o.id;
          if (!buyersMap.has(key)) {
            buyersMap.set(key, {
              customerName: o.customerName,
              phone: o.phone,
              whatsappNumber: o.whatsappNumber || o.phone,
              governorate: o.governorateName,
              orderNumber: o.orderNumber,
              orderDate: o.createdAt,
              total: o.total,
              productName: isAr ? item.productName.ar || item.productName.en : item.productName.en || item.productName.ar,
              orderId: o.id,
              rawOrder: o,
            });
          }
        }
      });
    });

    return Array.from(buyersMap.values());
  }, [orders, productSearchQueryTrimmed]);

  // Master Filter
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      // 1. Tab filter
      if (activeTab === 'today') {
        if (!isCreatedToday(o.createdAt)) return false;
      } else if (activeTab === 'new') {
        if (o.status !== 'new') return false;
      }

      // 2. Specific Date Filter (if selected in history tab or globally)
      if (selectedDate && !o.createdAt.startsWith(selectedDate)) {
        return false;
      }

      // 3. Product Search filter
      if (productSearchQueryTrimmed) {
        const matchesProduct = o.items.some((item) => {
          const ar = (item.productName.ar || '').toLowerCase();
          const en = (item.productName.en || '').toLowerCase();
          return ar.includes(productSearchQueryTrimmed) || en.includes(productSearchQueryTrimmed);
        });
        if (!matchesProduct) return false;
      }

      // 4. Text Search (Order Number, Customer Name, Phone, Location)
      if (search.trim()) {
        const s = search.toLowerCase();
        const matchSearch =
          o.orderNumber.toLowerCase().includes(s) ||
          o.customerName.toLowerCase().includes(s) ||
          o.phone.includes(s) ||
          (o.email && o.email.toLowerCase().includes(s)) ||
          o.governorateName.toLowerCase().includes(s) ||
          o.cityName.toLowerCase().includes(s);
        if (!matchSearch) return false;
      }

      // 5. Status filter
      if (statusFilter && o.status !== statusFilter) {
        return false;
      }

      return true;
    });
  }, [orders, activeTab, selectedDate, productSearchQueryTrimmed, search, statusFilter]);

  const patchOrderInDb = async (orderId: string, updates: Record<string, any>) => {
    const targetOrder = orders.find((o) => o.id === orderId) || (selectedOrder?.id === orderId ? selectedOrder : undefined);
    const nowIso = new Date().toISOString();
    const orderCode = targetOrder ? normalizeOrderCode(targetOrder.orderNumber) : '';

    let apiOk = false;
    let trackingSyncedByApi = false;

    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          orderId,
          orderNumber: orderCode || undefined,
          updates,
        }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        apiOk = true;
        trackingSyncedByApi = Boolean(json?.trackingSynced);
      }
    } catch (apiErr) {
      console.warn('PATCH /api/orders failed, falling back to adminClientDb:', apiErr);
    }

    const targetDb = adminAuth.currentUser ? adminClientDb : db;

    // 1. If server API failed, update `orders/{orderId}` directly via authenticated adminClientDb
    if (!apiOk) {
      await updateDoc(doc(targetDb, COLLECTIONS.ORDERS, orderId), {
        ...updates,
        updatedAt: nowIso,
      });
    }

    // 2. Always guarantee `order_tracking/{orderCode}` is synced so customer sees updated status immediately!
    if (!trackingSyncedByApi && targetOrder && orderCode) {
      const mergedOrder = {
        ...targetOrder,
        ...updates,
        updatedAt: nowIso,
      };
      const cleanTrackingDoc = JSON.parse(
        JSON.stringify(buildPublicTrackingDoc(orderId, mergedOrder))
      );
      try {
        await setDoc(doc(targetDb, COLLECTIONS.ORDER_TRACKING, orderCode), cleanTrackingDoc, {
          merge: true,
        });
      } catch (trackSetErr) {
        console.warn('order_tracking setDoc fallback, trying updateDoc:', trackSetErr);
        try {
          await updateDoc(doc(targetDb, COLLECTIONS.ORDER_TRACKING, orderCode), {
            ...(updates.status ? { status: updates.status } : {}),
            ...(updates.paymentStatus ? { paymentStatus: updates.paymentStatus } : {}),
            ...(updates.paymentVerificationStatus !== undefined
              ? { paymentVerificationStatus: updates.paymentVerificationStatus }
              : {}),
            updatedAt: nowIso,
          });
        } catch (trackUpdErr) {
          console.error('Failed to sync order_tracking mirror:', trackUpdErr);
        }
      }
    }

    invalidateCache(CACHE_KEY);
  };

  const handleUpdateStatus = async (orderId: string, newStatus: OrderStatus) => {
    markOrderAsSeen(orderId);
    setUpdatingStatusOrderId(orderId);
    try {
      await patchOrderInDb(orderId, { status: newStatus });
      setOrders((prev) => {
        const updated = prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o));
        setCachedData(CACHE_KEY, updated);
        return updated;
      });
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
      }
      const label = isAr ? STATUS_CONFIG[newStatus]?.labelAr : STATUS_CONFIG[newStatus]?.labelEn;
      setStatusFeedback(
        isAr ? `تم تحديث حالة الطلب إلى «${label}» وتحديث صفحة التتبع للعميل` : `Order updated to ${label}`
      );
      setTimeout(() => setStatusFeedback(null), 3500);
    } catch (err) {
      console.error('Failed to update order status:', err);
      alert(isAr ? 'تعذر تحديث حالة الطلب، تأكد من تسجيل الدخول كأدمن وجرب مرة تانية' : 'Failed to update order status');
    } finally {
      setUpdatingStatusOrderId(null);
    }
  };

  const handleDeleteOrder = async (order: RealAdminOrder) => {
    const confirmed = window.confirm(
      isAr
        ? `هل أنت متأكد من الحذف النهائي للطلب #${order.orderNumber}؟ لا يمكن التراجع عن هذا الإجراء.`
        : `Permanently delete order #${order.orderNumber}? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingOrderId(order.id);
    try {
      const code = normalizeOrderCode(order.orderNumber);
      let apiDeleted = false;
      try {
        const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/orders', {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ orderId: order.id, orderNumber: code }),
        });
        if (res.ok) apiDeleted = true;
      } catch {}

      if (!apiDeleted) {
        const targetDb = adminAuth.currentUser ? adminClientDb : db;
        await deleteDoc(doc(targetDb, COLLECTIONS.ORDERS, order.id));
        if (code) {
          await deleteDoc(doc(targetDb, COLLECTIONS.ORDER_TRACKING, code)).catch(() => {});
        }
      }

      setOrders((prev) => {
        const next = prev.filter((o) => o.id !== order.id);
        setCachedData(CACHE_KEY, next);
        return next;
      });
      if (selectedOrder?.id === order.id) {
        setSelectedOrder(null);
      }
      invalidateCache(CACHE_KEY);
      invalidateCache('admin_overview_metrics');
      invalidateCache('admin_customers_directory_v2');

      setStatusFeedback(
        isAr ? `تم حذف الطلب #${order.orderNumber} نهائياً من قاعدة البيانات` : `Order #${order.orderNumber} permanently deleted`
      );
      setTimeout(() => setStatusFeedback(null), 3500);
    } catch (err) {
      console.error('Failed to permanently delete order:', err);
      alert(isAr ? 'تعذر حذف الطلب حالياً، يرجى المحاولة مرة أخرى' : 'Failed to delete order');
    } finally {
      setDeletingOrderId(null);
    }
  };

  // Payment Verification: Verify Receipt
  const handleVerifyPayment = async (order: RealAdminOrder) => {
    setIsUpdatingPayment(true);
    try {
      const updateData = {
        paymentVerificationStatus: 'verified',
        paymentStatus: 'paid',
        status: 'confirmed',
        'paymentReceipt.verifiedAt': new Date().toISOString(),
      };
      await patchOrderInDb(order.id, updateData);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, paymentVerificationStatus: 'verified', paymentStatus: 'paid', status: 'confirmed' }
            : o
        )
      );
      if (selectedOrder?.id === order.id) {
        setSelectedOrder((prev) =>
          prev ? { ...prev, paymentVerificationStatus: 'verified', paymentStatus: 'paid', status: 'confirmed' } : null
        );
      }
    } catch (err) {
      console.error('Failed to verify payment:', err);
    } finally {
      setIsUpdatingPayment(false);
    }
  };

  // Payment Verification: Reject Receipt
  const handleRejectPayment = async (order: RealAdminOrder) => {
    setIsUpdatingPayment(true);
    try {
      const updateData = {
        paymentVerificationStatus: 'rejected',
        'paymentReceipt.rejectionReason': rejectionReason,
      };
      await patchOrderInDb(order.id, updateData);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id ? { ...o, paymentVerificationStatus: 'rejected' } : o
        )
      );
      if (selectedOrder?.id === order.id) {
        setSelectedOrder((prev) =>
          prev ? { ...prev, paymentVerificationStatus: 'rejected' } : null
        );
      }
      setShowRejectModal(false);
    } catch (err) {
      console.error('Failed to reject payment:', err);
    } finally {
      setIsUpdatingPayment(false);
    }
  };

  const getWhatsAppLink = (order: RealAdminOrder, customMsg?: string) => {
    const clean = (order.whatsappNumber || order.phone || '').replace(/\D/g, '');
    const formatted = clean.startsWith('0') ? '2' + clean : clean.startsWith('2') ? clean : '20' + clean;

    let defaultMsg = isAr
      ? `أهلاً يا ${order.customerName}، معاك فريق متجر جيفورا بخصوص طلبك رقم #${order.orderNumber}.`
      : `Hello ${order.customerName}, this is Givora regarding your order #${order.orderNumber}.`;

    if (order.paymentVerificationStatus === 'verified') {
      defaultMsg += isAr
        ? ` تم التحقق من إيصال التحويل بنجاح، وبدأنا في تجهيز هديتك وخروجها للتوصيل إلى ${order.governorateName}!`
        : ` Your payment transfer has been verified and your gift is being prepared for dispatch to ${order.governorateName}!`;
    } else if (order.paymentVerificationStatus === 'rejected') {
      defaultMsg += isAr
        ? ` نعتذر لك، لم نتمكن من التحقق من إيصال التحويل المرفق (${rejectionReason}). يرجى مراجعة التحويل ومشاركتنا الإيصال الصحيح لنتمكن من اعتماد الطلب.`
        : ` We could not verify the attached payment transfer (${rejectionReason}). Please provide the updated receipt so we can confirm your order.`;
    }

    const msg = encodeURIComponent(customMsg || defaultMsg);
    return `https://wa.me/${formatted}?text=${msg}`;
  };

  const openImageViewer = (url: string, title: string) => {
    setViewingReceiptUrl(url);
    setViewingImageTitle(title);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {isAr ? 'إدارة الطلبات والمبيعات' : 'Orders & Sales Management'}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {isAr
              ? `إجمالي ${orders.length} طلب • مبيعات اليوم ${todayOrders.length} طلب (${formatPrice(todaySales, 'EGP', locale)})`
              : `Total ${orders.length} orders • Today: ${todayOrders.length} orders (${formatPrice(todaySales, 'EGP', locale)})`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchOrders(false)}
            isLoading={isLoading}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4 me-1.5" />
            <span>{isAr ? 'طباعة' : 'Print'}</span>
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-2">
        <button
          type="button"
          onClick={() => { setActiveTab('all'); setSelectedDate(''); setProductSearch(''); }}
          className={`px-4 py-2 rounded-xs text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'all' && !selectedDate && !productSearch
              ? 'bg-black text-white dark:bg-white dark:text-black shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          {isAr ? 'كل الطلبات' : 'All Orders'} ({orders.length})
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('today'); setSelectedDate(''); setProductSearch(''); }}
          className={`px-4 py-2 rounded-xs text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'today'
              ? 'bg-black text-white dark:bg-white dark:text-black shadow-xs'
              : todayOrders.some((o) => o.status === 'new' && !seenIds.has(o.id))
              ? 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/35'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          <Calendar className="h-3.5 w-3.5" />
          <span>{isAr ? 'طلبات اليوم' : "Today's Orders"}</span>
          {(() => {
            const unopenedToday = todayOrders.filter((o) => o.status === 'new' && !seenIds.has(o.id)).length;
            if (unopenedToday > 0) {
              return (
                <span className="relative inline-flex items-center justify-center ms-0.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-80 animate-ping" />
                  <span className="relative px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[10px] font-black">
                    {unopenedToday} {isAr ? 'جديد' : 'new'}
                  </span>
                </span>
              );
            }
            return (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-black">
                {todayOrders.length}
              </span>
            );
          })()}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 rounded-xs text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'history' || selectedDate || productSearch
              ? 'bg-black text-white dark:bg-white dark:text-black shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>{isAr ? 'سجل الطلبات والأرشيف' : 'Orders History'}</span>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('new'); setSelectedDate(''); setProductSearch(''); }}
          className={`px-4 py-2 rounded-xs text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'new'
              ? 'bg-black text-white dark:bg-white dark:text-black shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          {isAr ? 'طلبات جديدة' : 'New Orders'} ({orders.filter((o) => o.status === 'new').length})
        </button>
      </div>

      {/* TODAY ORDERS KPI BANNER */}
      {activeTab === 'today' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-emerald-500/5 border border-emerald-500/20 rounded-sm p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xs bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] text-neutral-500 font-medium">{isAr ? 'عدد طلبات اليوم' : "Today's Orders"}</p>
              <p className="text-xl font-bold text-neutral-900 dark:text-white font-mono">{todayOrders.length} {isAr ? 'طلب' : 'orders'}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xs bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] text-neutral-500 font-medium">{isAr ? 'إجمالي مبيعات اليوم' : "Today's Total Sales"}</p>
              <p className="text-xl font-bold text-neutral-900 dark:text-white font-mono">{formatPrice(todaySales, 'EGP', locale)}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xs bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] text-neutral-500 font-medium">{isAr ? 'متوسط قيمة الطلب اليوم' : 'Avg Order Value'}</p>
              <p className="text-xl font-bold text-neutral-900 dark:text-white font-mono">
                {formatPrice(todayOrders.length > 0 ? Math.round(todaySales / todayOrders.length) : 0, 'EGP', locale)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SPECIFIC DATE FILTER BANNER */}
      {selectedDate && (
        <div className="flex items-center justify-between gap-4 p-4 rounded-sm bg-neutral-900 text-white border border-neutral-800">
          <div className="flex items-center gap-3">
            <Calendar className="h-5 w-5 text-emerald-400" />
            <div>
              <p className="text-xs font-semibold text-neutral-300">
                {isAr ? `تقرير مبيعات يوم: ${selectedDate}` : `Sales report for: ${selectedDate}`}
              </p>
              <p className="text-base font-bold font-mono">
                {isAr
                  ? `إجمالي المبيعات: ${formatPrice(dateSales, 'EGP', locale)} • عدد الطلبات: ${dateOrders.length} طلب`
                  : `Sales: ${formatPrice(dateSales, 'EGP', locale)} • Orders: ${dateOrders.length}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedDate('')}
            className="px-3 py-1.5 rounded-xs bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-bold transition-colors flex items-center gap-1.5"
          >
            <X className="h-3.5 w-3.5" />
            <span>{isAr ? 'إلغاء فلتر التاريخ' : 'Clear Date'}</span>
          </button>
        </div>
      )}

      {/* SEARCH & FILTERS BAR */}
      <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          {/* General Search */}
          <div className="md:col-span-4">
            <Input
              placeholder={isAr ? 'بحث برقم الطلب، اسم العميل، الهاتف أو المحافظة...' : 'Search by order #, name, phone...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftElement={<Search className="h-4 w-4" />}
            />
          </div>

          {/* Search by Product Name */}
          <div className="md:col-span-4">
            <Input
              placeholder={isAr ? 'البحث باسم المنتج (لمعرفة من اشترى المنتج)...' : 'Search by product name...'}
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              leftElement={<Package className="h-4 w-4 text-emerald-600" />}
            />
          </div>

          {/* Date Picker Filter */}
          <div className="md:col-span-2">
            <div className="relative">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full h-11 px-3 text-xs rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white"
                title={isAr ? 'اختر يوماً محدداً لمراجعة مبيعاته' : 'Select a date'}
              />
            </div>
          </div>

          {/* Status Filter */}
          <div className="md:col-span-2">
            <Select
              options={[
                { value: '', label: isAr ? 'جميع الحالات' : 'All Statuses' },
                ...Object.entries(STATUS_CONFIG).map(([val, conf]) => ({
                  value: val,
                  label: isAr ? conf.labelAr : conf.labelEn,
                })),
              ]}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            />
          </div>
        </div>

        {/* Clear Filters helper row */}
        {(search || productSearch || selectedDate || statusFilter) && (
          <div className="flex items-center justify-between text-xs text-neutral-500 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <span>
              {isAr ? `تم العثور على ${filteredOrders.length} طلب مطابق للفلتر المحدد` : `Found ${filteredOrders.length} matching orders`}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setProductSearch('');
                setSelectedDate('');
                setStatusFilter('');
              }}
              className="text-neutral-900 dark:text-white font-bold hover:underline"
            >
              {isAr ? 'إعادة تعيين كل الفلاتر' : 'Reset all filters'}
            </button>
          </div>
        )}
      </div>

      {/* DEDICATED PANEL: CUSTOMERS WHO BOUGHT THE SEARCHED PRODUCT */}
      {productSearchQueryTrimmed && (
        <div className="p-4 rounded-sm border-2 border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/20 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-bold text-sm text-neutral-900 dark:text-white">
                {isAr
                  ? `العملاء الذين اشتروا منتج "${productSearch}" (${productBuyers.length} عميل):`
                  : `Customers who purchased "${productSearch}" (${productBuyers.length} customers):`}
              </h3>
            </div>
            <span className="text-xs text-neutral-500">
              {isAr ? 'يمكنك التواصل المباشر معهم عبر واتساب' : 'Direct WhatsApp contact available'}
            </span>
          </div>

          {productBuyers.length === 0 ? (
            <p className="text-xs text-neutral-500 py-2">
              {isAr ? 'لم يقم أي عميل بشراء هذا المنتج حتى الآن.' : 'No customers have purchased this product yet.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              {productBuyers.map((buyer, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xs border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] flex items-center justify-between gap-2 shadow-2xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-xs text-neutral-900 dark:text-white truncate">
                      {buyer.customerName}
                    </p>
                    <p className="text-[11px] text-neutral-500 font-mono mt-0.5">
                      {buyer.phone} • {buyer.governorate}
                    </p>
                    <p className="text-[10px] text-neutral-400 mt-0.5">
                      {isAr ? 'طلب' : 'Order'} #{buyer.orderNumber} ({new Date(buyer.orderDate).toLocaleDateString(isAr ? 'ar-EG' : 'en-US')})
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <a
                      href={getWhatsAppLink(
                        buyer.rawOrder,
                        isAr
                          ? `أهلاً يا ${buyer.customerName}، معاك فريق جيفورا بخصوص طلبك السابق لـ (${buyer.productName})...`
                          : `Hello ${buyer.customerName}, this is Givora regarding your previous order for (${buyer.productName})...`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                      title={isAr ? 'مراسلة عبر واتساب' : 'Chat on WhatsApp'}
                    >
                      <MessageCircle className="h-4 w-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(buyer.rawOrder)}
                      className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-black dark:hover:text-white transition-colors"
                      title={isAr ? 'عرض تفاصيل الطلب' : 'View order'}
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Live Status Sync Feedback Toast */}
      {statusFeedback && (
        <div className="p-3 rounded-sm bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{statusFeedback}</span>
        </div>
      )}

      {/* Orders List — Mobile Cards (< md) + Desktop Table (>= md) */}
      {isLoading ? (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-12 text-center text-neutral-500">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-neutral-900 dark:text-white" />
          <p className="text-xs font-medium">{isAr ? 'جاري جلب الطلبات...' : 'Loading orders...'}</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-12 text-center">
          <ShoppingBag className="h-8 w-8 mx-auto mb-3 text-neutral-400" />
          <p className="text-sm font-bold text-neutral-900 dark:text-white">
            {isAr ? 'لا توجد طلبات مطابقة للفلتر المحدد' : 'No orders found matching this filter'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Order Cards */}
          <div className="md:hidden space-y-3">
            {filteredOrders.map((order) => {
              const statusConf = STATUS_CONFIG[order.status] || STATUS_CONFIG.new;
              const isUnopened = order.status === 'new' && !seenIds.has(order.id);
              return (
                <div
                  key={order.id}
                  className={`p-4 rounded-md border bg-white dark:bg-[#1A1A1A] shadow-xs space-y-3 ${
                    isUnopened
                      ? 'border-red-500/60 border-s-4 border-s-red-600 ring-1 ring-red-500/20'
                      : 'border-neutral-200 dark:border-neutral-800'
                  }`}
                >
                  {isUnopened && (
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-red-500/20">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-red-600 dark:text-red-400">
                        <span className="relative flex h-2.5 w-2.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-80" />
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600" />
                        </span>
                        <span>{isAr ? 'طلب جديد — لم يُفتح بعد' : 'New Order — Unopened'}</span>
                      </span>
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-black text-sm text-neutral-900 dark:text-white" dir="ltr">
                          #{order.orderNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(order.orderNumber, `code_${order.id}`)}
                          className="p-1 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-black dark:hover:text-white"
                          title={isAr ? 'نسخ كود الطلب' : 'Copy order code'}
                        >
                          {copiedKey === `code_${order.id}` ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      <p className="font-bold text-sm text-neutral-900 dark:text-white mt-1">
                        {order.customerName}
                      </p>
                      <p className="text-xs text-neutral-500 font-mono">
                        {order.phone} • {order.governorateName}
                      </p>
                    </div>
                    <div className="text-end">
                      <span className="font-extrabold text-sm text-neutral-900 dark:text-white block">
                        {formatPrice(order.total, 'EGP', locale)}
                      </span>
                      {order.discountAmount > 0 && (
                        <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 block">
                          {isAr
                            ? `خصم -${order.discountAmount.toLocaleString('en-US')} ج.م`
                            : `Discount -${order.discountAmount.toLocaleString('en-US')} EGP`}
                        </span>
                      )}
                      <span className="text-[11px] text-neutral-400">
                        {order.items.length} {isAr ? 'منتج' : 'items'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={order.status}
                      disabled={updatingStatusOrderId === order.id}
                      onChange={(e) => handleUpdateStatus(order.id, e.target.value as OrderStatus)}
                      className={`flex-1 h-9 text-xs font-bold px-2.5 rounded-xs cursor-pointer ${statusConf.classes}`}
                    >
                      {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                        <option key={k} value={k}>
                          {isAr ? v.labelAr : v.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(order)}
                        className="h-9 rounded-xs bg-neutral-900 text-white dark:bg-white dark:text-black text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{isAr ? 'التفاصيل' : 'Details'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(buildFullOrderSummary(order), `full_order_${order.id}`)}
                        className={`h-9 rounded-xs border text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          copiedKey === `full_order_${order.id}`
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-white'
                        }`}
                      >
                        {copiedKey === `full_order_${order.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>{isAr ? 'تم نسخ الطلب ✓' : 'Order Copied ✓'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>{isAr ? 'نسخ تفاصيل الطلب' : 'Copy Order'}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => printShippingWaybill(order, storeInfo, locale)}
                        className="h-9 rounded-xs border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>{isAr ? 'بوليصة' : 'Waybill'}</span>
                      </button>
                      <a
                        href={getWhatsAppLink(order)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 rounded-xs bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>{isAr ? 'واتساب' : 'WhatsApp'}</span>
                      </a>
                      <button
                        type="button"
                        disabled={deletingOrderId === order.id}
                        onClick={() => handleDeleteOrder(order)}
                        className="h-9 rounded-xs border border-red-300 dark:border-red-900 bg-red-500/10 text-red-600 dark:text-red-400 text-[11px] font-bold inline-flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isAr ? 'حذف' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Orders Table */}
          <div className="hidden md:block bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>{isAr ? 'رقم الطلب' : 'Order #'}</th>
                    <th>{isAr ? 'العميل' : 'Customer'}</th>
                    <th>{isAr ? 'المحافظة' : 'Location'}</th>
                    <th>{isAr ? 'التاريخ' : 'Date'}</th>
                    <th>{isAr ? 'إجمالي الطلب' : 'Total'}</th>
                    <th>{isAr ? 'طريقة الدفع' : 'Payment Method'}</th>
                    <th>{isAr ? 'إيصال التحويل' : 'Transfer Proof'}</th>
                    <th>{isAr ? 'حالة الطلب' : 'Order Status'}</th>
                    <th className="text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((order) => {
                    const statusConf = STATUS_CONFIG[order.status] || STATUS_CONFIG.new;
                    const verifConf = order.paymentVerificationStatus
                      ? VERIFICATION_CONFIG[order.paymentVerificationStatus]
                      : null;
                    const isUnopened = order.status === 'new' && !seenIds.has(order.id);

                    return (
                      <tr
                        key={order.id}
                        className={`transition-colors cursor-pointer ${
                          isUnopened
                            ? 'bg-red-500/5 hover:bg-red-500/10'
                            : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/60'
                        }`}
                        onClick={() => setSelectedOrder(order)}
                      >
                        <td className="font-mono font-bold text-sm text-neutral-900 dark:text-white" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            {isUnopened && (
                              <span
                                className="relative flex h-2.5 w-2.5 shrink-0"
                                title={isAr ? 'طلب جديد لم يُفتح بعد' : 'Unopened new order'}
                              >
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-80" />
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600" />
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(order)}
                              className="hover:underline cursor-pointer"
                              dir="ltr"
                            >
                              #{order.orderNumber}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(order.orderNumber, `row_code_${order.id}`)}
                              className="p-1 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
                              title={isAr ? 'نسخ كود الطلب' : 'Copy order code'}
                            >
                              {copiedKey === `row_code_${order.id}` ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </td>

                      <td>
                        <div className="font-bold text-sm text-neutral-900 dark:text-white">
                          {order.customerName}
                        </div>
                        <div className="text-xs text-neutral-500 font-mono mt-0.5">{order.phone}</div>
                        {order.email && (
                          <div className="text-[11px] text-neutral-400 truncate max-w-[160px]">{order.email}</div>
                        )}
                      </td>

                      <td className="text-neutral-600 dark:text-neutral-400 text-xs">
                        <strong className="text-neutral-900 dark:text-white block">{order.governorateName}</strong>
                        <span>{order.cityName}</span>
                      </td>

                      <td className="text-xs text-neutral-500 font-mono">
                        {order.createdAt ? new Date(order.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        }) : '—'}
                      </td>

                      <td className="font-bold text-sm text-neutral-900 dark:text-white">
                        {formatPrice(order.total, 'EGP', locale)}
                        {order.discountAmount > 0 && (
                          <span className="block text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {isAr
                              ? `خصم: -${order.discountAmount.toLocaleString('en-US')} ج.م`
                              : `Discount: -${order.discountAmount.toLocaleString('en-US')} EGP`}
                          </span>
                        )}
                        {order.advanceShippingRequired && (
                          <span className="block text-[11px] font-normal text-amber-700 dark:text-amber-400 mt-0.5">
                            {isAr ? 'محوّل:' : 'Paid:'}{' '}
                            {formatPrice(order.advanceShippingAmount || order.shippingAmount, 'EGP', locale)}
                          </span>
                        )}
                      </td>

                      <td className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        {order.paymentMethod === 'cash_on_delivery'
                          ? (isAr ? 'كاش مع مقدم شحن' : 'COD (Advance Shipping)')
                          : order.paymentMethod === 'instapay'
                          ? (isAr ? 'إنستاباي' : 'InstaPay')
                          : order.paymentMethod === 'wallets'
                          ? (isAr ? 'محفظة إلكترونية' : 'Mobile Wallet')
                          : order.paymentMethod}
                      </td>

                      <td>
                        {order.paymentReceipt?.url ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openImageViewer(
                                  order.paymentReceipt!.url,
                                  isAr ? `إيصال طلب #${order.orderNumber}` : `Receipt for Order #${order.orderNumber}`
                                );
                              }}
                              className="w-8 h-8 rounded-xs border border-neutral-200 dark:border-neutral-700 overflow-hidden relative flex-shrink-0 hover:scale-105 transition-transform"
                            >
                              <Image
                                src={order.paymentReceipt.url}
                                alt="Receipt"
                                fill
                                className="object-cover"
                              />
                            </button>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-xs ${
                                verifConf?.classes || 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {verifConf ? (isAr ? verifConf.labelAr : verifConf.labelEn) : isAr ? 'مرفوع' : 'Uploaded'}
                            </span>
                          </div>
                        ) : order.advanceShippingRequired ? (
                          <span className="text-[11px] text-neutral-400 dark:text-neutral-500 font-medium">
                            {isAr ? 'لم يرفع إيصال' : 'No receipt'}
                          </span>
                        ) : (
                          <span className="text-[11px] text-neutral-400">---</span>
                        )}
                      </td>

                        <td onClick={(e) => e.stopPropagation()}>
                          <select
                            value={order.status}
                            disabled={updatingStatusOrderId === order.id}
                            onChange={(e) => handleUpdateStatus(order.id, e.target.value as OrderStatus)}
                            className={`text-xs font-bold px-2.5 py-1 rounded-xs cursor-pointer disabled:opacity-60 ${statusConf.classes}`}
                          >
                            {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                              <option key={k} value={k}>
                                {isAr ? v.labelAr : v.labelEn}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="text-end" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyToClipboard(buildFullOrderSummary(order), `row_full_${order.id}`)}
                              className={`p-1.5 rounded-xs border transition-colors cursor-pointer ${
                                copiedKey === `row_full_${order.id}`
                                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-900 hover:text-white dark:hover:bg-white dark:hover:text-black'
                              }`}
                              title={isAr ? 'نسخ كل تفاصيل الطلب والعميل والحساب' : 'Copy full order summary'}
                            >
                              {copiedKey === `row_full_${order.id}` ? (
                                <Check className="h-4 w-4" />
                              ) : (
                                <Copy className="h-4 w-4" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => printShippingWaybill(order, storeInfo, locale)}
                              className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-900 hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer"
                              title={isAr ? 'طباعة بوليصة شحن' : 'Print Shipping Waybill'}
                            >
                              <Printer className="h-4 w-4" />
                            </button>

                            <a
                              href={getWhatsAppLink(order)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                              title={isAr ? 'مراسلة العميل على واتساب' : 'Chat on WhatsApp'}
                            >
                              <MessageCircle className="h-4 w-4" />
                            </a>

                            <button
                              type="button"
                              onClick={() => setSelectedOrder(order)}
                              className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-black dark:hover:text-white hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                              title={isAr ? 'معاينة التفاصيل' : 'View details'}
                            >
                              <Eye className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              disabled={deletingOrderId === order.id}
                              onClick={() => handleDeleteOrder(order)}
                              className="p-1.5 rounded-xs border border-red-200 dark:border-red-900/60 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                              title={isAr ? 'حذف الطلب نهائياً' : 'Permanently delete order'}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* COMPREHENSIVE EXECUTIVE ORDER DETAILS MODAL */}
      {selectedOrder && (
        <Modal
          isOpen={!!selectedOrder}
          onClose={() => setSelectedOrder(null)}
          title={isAr ? `تفاصيل طلب #${selectedOrder.orderNumber}` : `Order #${selectedOrder.orderNumber}`}
          size="xl"
        >
          <div className="space-y-5 text-xs text-neutral-900 dark:text-white">
            {/* EXECUTIVE ACTION BAR: Copy Code + Print Waybill + WhatsApp + Call + Status */}
            <div className="p-4 rounded-md bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-lg font-black tracking-wide text-neutral-950 dark:text-white" dir="ltr">
                      #{selectedOrder.orderNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(selectedOrder.orderNumber, 'modal_order_code')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:border-black dark:hover:border-white text-[11px] font-extrabold transition-colors cursor-pointer"
                    >
                      {copiedKey === 'modal_order_code' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="text-emerald-600">{isAr ? 'تم نسخ الكود' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{isAr ? 'نسخ كود الطلب' : 'Copy Code'}</span>
                        </>
                      )}
                    </button>
                    <span
                      className={`px-2.5 py-1 rounded-xs text-[11px] font-extrabold ${
                        STATUS_CONFIG[selectedOrder.status]?.classes || STATUS_CONFIG.new.classes
                      }`}
                    >
                      {isAr
                        ? STATUS_CONFIG[selectedOrder.status]?.labelAr
                        : STATUS_CONFIG[selectedOrder.status]?.labelEn}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {new Date(selectedOrder.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </p>
                </div>

                {/* Primary Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(buildFullOrderSummary(selectedOrder), 'modal_full_order')}
                    className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xs border font-extrabold text-xs transition-colors shadow-xs cursor-pointer ${
                      copiedKey === 'modal_full_order'
                        ? 'border-emerald-500 bg-emerald-600 text-white'
                        : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white hover:border-black dark:hover:border-white'
                    }`}
                  >
                    {copiedKey === 'modal_full_order' ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>{isAr ? 'تم نسخ كل التفاصيل ✓' : 'Full Order Copied ✓'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span>{isAr ? 'نسخ كل تفاصيل الطلب' : 'Copy Full Order'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => printShippingWaybill(selectedOrder, storeInfo, locale)}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xs bg-neutral-950 hover:bg-neutral-800 text-white dark:bg-white dark:text-black dark:hover:bg-neutral-200 font-extrabold text-xs transition-colors shadow-xs cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    <span>{isAr ? 'طباعة بوليصة شحن' : 'Print Waybill'}</span>
                  </button>

                  <a
                    href={getWhatsAppLink(selectedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>{isAr ? 'واتساب' : 'WhatsApp'}</span>
                  </a>

                  {selectedOrder.phone && (
                    <a
                      href={`tel:${selectedOrder.phone}`}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 font-bold text-xs transition-colors"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>{isAr ? 'اتصال' : 'Call'}</span>
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={deletingOrderId === selectedOrder.id}
                    onClick={() => handleDeleteOrder(selectedOrder)}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xs border border-red-300 dark:border-red-900 bg-red-500/10 hover:bg-red-600 text-red-600 dark:text-red-400 hover:text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{isAr ? 'حذف نهائي' : 'Delete'}</span>
                  </button>
                </div>
              </div>

              {/* Interactive 1-Click Status Stepper + Full Dropdown */}
              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-neutral-600 dark:text-neutral-300">
                    {isAr ? 'تحديث حالة الطلب (يظهر للعميل فوراً في صفحة التتبع):' : 'Update Order Status (live sync):'}
                  </span>
                  <select
                    value={selectedOrder.status}
                    disabled={updatingStatusOrderId === selectedOrder.id}
                    onChange={(e) => handleUpdateStatus(selectedOrder.id, e.target.value as OrderStatus)}
                    className="h-8 px-2.5 text-xs rounded-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white font-bold cursor-pointer"
                  >
                    {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                      <option key={k} value={k}>
                        {isAr ? v.labelAr : v.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                  {PROGRESS_STATUSES.map((st, idx) => {
                    const currentIdx = PROGRESS_STATUSES.indexOf(selectedOrder.status);
                    const isCurrent = selectedOrder.status === st;
                    const isPassed = currentIdx > idx;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={updatingStatusOrderId === selectedOrder.id}
                        onClick={() => handleUpdateStatus(selectedOrder.id, st)}
                        className={`px-2 py-2 rounded-xs border text-[11px] font-extrabold transition-all cursor-pointer disabled:opacity-50 ${
                          isCurrent
                            ? 'bg-neutral-950 text-white border-neutral-950 dark:bg-white dark:text-black dark:border-white shadow-xs'
                            : isPassed
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:border-emerald-500'
                            : 'bg-white dark:bg-neutral-800/60 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700 hover:border-neutral-900 dark:hover:border-white'
                        }`}
                      >
                        {idx + 1}. {isAr ? STATUS_CONFIG[st].labelAr.split(' (')[0] : STATUS_CONFIG[st].labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* FULL EXECUTIVE FINANCIAL SUMMARY (ALWAYS VISIBLE) */}
            {(() => {
              const isPaidFull = selectedOrder.paymentStatus === 'paid';
              const paidDeposit = isPaidFull
                ? Number(selectedOrder.total) || 0
                : selectedOrder.advanceShippingRequired || selectedOrder.paymentStatus === 'advance_paid'
                ? Number(selectedOrder.advanceShippingAmount) || Number(selectedOrder.shippingAmount) || 0
                : 0;
              const codCollect = isPaidFull
                ? 0
                : paidDeposit > 0
                ? Math.max(
                    0,
                    selectedOrder.remainingAmountDue !== undefined && selectedOrder.remainingAmountDue !== null
                      ? Number(selectedOrder.remainingAmountDue)
                      : selectedOrder.total - paidDeposit
                  )
                : selectedOrder.total;
              const totalPieces = selectedOrder.items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A]">
                    <span className="text-[11px] text-neutral-500 block">
                      {isAr ? `إجمالي المنتجات (${totalPieces} قطعة)` : `Items Subtotal (${totalPieces} pcs)`}
                    </span>
                    <strong className="text-sm sm:text-base font-black block mt-1">
                      {formatPrice(selectedOrder.subtotal, 'EGP', locale)}
                    </strong>
                    {selectedOrder.discountAmount > 0 && (
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-extrabold block mt-0.5">
                        {isAr ? 'خصم:' : 'Discount:'} -{formatPrice(selectedOrder.discountAmount, 'EGP', locale)}
                        {selectedOrder.adminDiscountNote ? ` (${selectedOrder.adminDiscountNote})` : ''}
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A]">
                    <span className="text-[11px] text-neutral-500 block">
                      {isAr ? 'مصاريف الشحن' : 'Shipping Fee'}
                    </span>
                    <strong className="text-sm sm:text-base font-black block mt-1">
                      {selectedOrder.shippingAmount === 0
                        ? isAr
                          ? 'مجاني'
                          : 'Free'
                        : formatPrice(selectedOrder.shippingAmount, 'EGP', locale)}
                    </strong>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span className="text-[11px] text-neutral-500">{selectedOrder.governorateName}</span>
                      {selectedOrder.advanceShippingRequired &&
                        selectedOrder.shippingAmount > 0 &&
                        (selectedOrder.paymentStatus === 'advance_paid' ||
                          selectedOrder.paymentVerificationStatus === 'verified') && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-xs bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            {isAr ? 'تم سداده مسبقاً ✓' : 'Prepaid ✓'}
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A]">
                    <span className="text-[11px] text-neutral-500 block">
                      {isAr ? 'الإجمالي الكلي للطلب' : 'Order Total'}
                    </span>
                    <strong className="text-sm sm:text-base font-black block mt-1">
                      {formatPrice(selectedOrder.total, 'EGP', locale)}
                    </strong>
                    <span className="text-[11px] text-neutral-500">
                      {selectedOrder.paymentMethod === 'cash_on_delivery'
                        ? isAr
                          ? 'الدفع عند الاستلام'
                          : 'Cash on Delivery'
                        : selectedOrder.paymentMethod === 'instapay'
                        ? isAr
                          ? 'إنستاباي'
                          : 'InstaPay'
                        : selectedOrder.paymentMethod === 'wallets'
                        ? isAr
                          ? 'محفظة إلكترونية'
                          : 'Mobile Wallet'
                        : selectedOrder.paymentMethod}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-sm border-2 border-neutral-900 dark:border-white bg-neutral-950 text-white dark:bg-white dark:text-black">
                    <span className="text-[11px] opacity-75 block font-bold">
                      {isAr ? 'المطلوب تحصيله من العميل' : 'Amount to Collect (COD)'}
                    </span>
                    <strong className="text-base sm:text-lg font-black font-mono block mt-1">
                      {formatPrice(codCollect, 'EGP', locale)}
                    </strong>
                    <span className="text-[10px] opacity-80 block">
                      {codCollect === 0
                        ? isAr
                          ? 'مدفوع بالكامل مسبقاً'
                          : 'Fully prepaid'
                        : paidDeposit > 0
                        ? isAr
                          ? `بعد خصم المحوّل (${paidDeposit.toLocaleString('en-US')} ج.م)`
                          : `After deposit (${paidDeposit.toLocaleString('en-US')} EGP)`
                        : isAr
                        ? 'تحصيل كاش للمندوب'
                        : 'Collect cash via courier'}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* ADMIN CUSTOM ORDER DISCOUNT CONTROL (EGP) */}
            {(() => {
              const maxAllowed = Math.max(
                0,
                (Number(selectedOrder.subtotal) || 0) + (Number(selectedOrder.shippingAmount) || 0)
              );
              const draftNum = parseFloat(normalizeDiscountDigits(discountInput)) || 0;
              const safeDraft = Math.min(maxAllowed, Math.max(0, draftNum));
              const previewTotal = Math.max(0, maxAllowed - safeDraft);
              const isPaidFull =
                selectedOrder.paymentStatus === 'paid' &&
                selectedOrder.paymentMethod !== 'cash_on_delivery';
              const advancePaid = selectedOrder.advanceShippingRequired
                ? Number(selectedOrder.advanceShippingAmount) || Number(selectedOrder.shippingAmount) || 0
                : 0;
              const previewRemaining = isPaidFull ? 0 : Math.max(0, previewTotal - advancePaid);

              return (
                <div className="p-4 rounded-sm border border-emerald-300/70 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/15 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Tag className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      <h4 className="font-extrabold text-xs sm:text-sm text-neutral-950 dark:text-white">
                        {isAr ? 'عمل خصم خاص للعميل على هذا الطلب (بالجنيه)' : 'Apply Custom Order Discount (EGP)'}
                      </h4>
                    </div>
                    {selectedOrder.discountAmount > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                          {isAr
                            ? `خصم حالي: -${selectedOrder.discountAmount.toLocaleString('en-US')} ج.م`
                            : `Current discount: -${selectedOrder.discountAmount.toLocaleString('en-US')} EGP`}
                        </span>
                        <button
                          type="button"
                          disabled={isApplyingDiscount}
                          onClick={() => handleApplyOrderDiscount(selectedOrder, 0, '')}
                          className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer disabled:opacity-50"
                        >
                          {isAr ? 'إلغاء الخصم' : 'Remove Discount'}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-4">
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-400 block mb-1">
                        {isAr ? 'قيمة الخصم (بالجنيه المصري)' : 'Discount Amount (EGP)'}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          lang="en"
                          value={discountInput}
                          onChange={(e) => setDiscountInput(normalizeDiscountDigits(e.target.value))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyOrderDiscount(selectedOrder, discountInput, discountNoteInput);
                            }
                          }}
                          placeholder="0"
                          className="w-full h-9 px-3 pe-10 rounded-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white font-mono font-extrabold text-sm"
                        />
                        <span className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-neutral-500">
                          {isAr ? 'ج.م' : 'EGP'}
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-5">
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-400 block mb-1">
                        {isAr ? 'وصف / سبب الخصم (اختياري — يظهر في التفاصيل)' : 'Discount Note / Reason (optional)'}
                      </label>
                      <input
                        type="text"
                        value={discountNoteInput}
                        onChange={(e) => setDiscountNoteInput(e.target.value)}
                        placeholder={isAr ? 'مثال: خصم خاص للعميل / عميل مميز' : 'e.g. VIP customer / special discount'}
                        className="w-full h-9 px-3 rounded-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white text-xs font-semibold"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <Button
                        type="button"
                        size="sm"
                        fullWidth
                        isLoading={isApplyingDiscount}
                        onClick={() => handleApplyOrderDiscount(selectedOrder, discountInput, discountNoteInput)}
                        className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold"
                      >
                        <Check className="h-3.5 w-3.5 me-1" />
                        <span>{isAr ? 'تطبيق الخصم' : 'Apply Discount'}</span>
                      </Button>
                    </div>
                  </div>

                  {/* Quick EGP Preset Buttons + Live Total Preview */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-neutral-500 font-bold">{isAr ? 'خصم سريع:' : 'Quick presets:'}</span>
                      {[20, 30, 50, 100].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setDiscountInput(String(Math.min(maxAllowed, amt)))}
                          className="px-2 py-0.5 rounded-xs border border-emerald-500/35 bg-white dark:bg-neutral-900 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 font-mono font-bold transition-colors cursor-pointer"
                        >
                          {amt} {isAr ? 'ج.م' : 'EGP'}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 font-bold text-neutral-700 dark:text-neutral-300">
                      <span>
                        {isAr ? 'الإجمالي بعد الخصم:' : 'Total after discount:'}{' '}
                        <strong className="font-mono text-neutral-950 dark:text-white">
                          {previewTotal.toLocaleString('en-US')} {isAr ? 'ج.م' : 'EGP'}
                        </strong>
                      </span>
                      <span>
                        {isAr ? 'المتبقي عند الاستلام:' : 'Remaining COD:'}{' '}
                        <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                          {previewRemaining.toLocaleString('en-US')} {isAr ? 'ج.م' : 'EGP'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {discountFeedback && (
                    <div className="p-2 rounded-xs bg-emerald-600 text-white text-xs font-extrabold flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                      <span>{discountFeedback}</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ADMIN CUSTOM TRANSFERRED DEPOSIT / PAID AMOUNT CONTROL (EGP) */}
            {(() => {
              const orderTotal = Math.max(0, Number(selectedOrder.total) || 0);
              const currentPaid =
                selectedOrder.paymentStatus === 'paid'
                  ? orderTotal
                  : selectedOrder.advanceShippingRequired || selectedOrder.paymentStatus === 'advance_paid'
                  ? Number(selectedOrder.advanceShippingAmount) || Number(selectedOrder.shippingAmount) || 0
                  : 0;
              const draftPaidNum = parseFloat(normalizeDiscountDigits(depositInput)) || 0;
              const safeDraftPaid = Math.min(orderTotal, Math.max(0, draftPaidNum));
              const previewRemaining = Math.max(0, Math.round((orderTotal - safeDraftPaid) * 100) / 100);
              const halfOrder = Math.round(orderTotal / 2);

              return (
                <div className="p-4 rounded-sm border border-amber-300/80 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/15 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                      <h4 className="font-extrabold text-xs sm:text-sm text-neutral-950 dark:text-white">
                        {isAr
                          ? 'تعديل المبلغ المحوّل / الديبوزت المدفوع مسبقاً (ج.م)'
                          : 'Edit Customer Transferred Deposit (EGP)'}
                      </h4>
                    </div>
                    {currentPaid > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-600 text-white">
                          {isAr
                            ? `المحوّل حالياً: ${currentPaid.toLocaleString('en-US')} ج.م`
                            : `Currently paid: ${currentPaid.toLocaleString('en-US')} EGP`}
                        </span>
                        <button
                          type="button"
                          disabled={isApplyingDeposit}
                          onClick={() => handleApplyTransferredDeposit(selectedOrder, 0)}
                          className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer disabled:opacity-50"
                        >
                          {isAr ? 'تصفير' : 'Reset'}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-5">
                      <label className="text-[11px] font-bold text-neutral-600 dark:text-neutral-400 block mb-1">
                        {isAr
                          ? 'المبلغ الفعلي اللي العميل حوله (ديبوزت / مقدم)'
                          : 'Actual Amount Transferred by Customer (Deposit)'}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          lang="en"
                          value={depositInput}
                          onChange={(e) => setDepositInput(normalizeDiscountDigits(e.target.value))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyTransferredDeposit(selectedOrder, depositInput);
                            }
                          }}
                          placeholder="0"
                          className="w-full h-9 px-3 pe-10 rounded-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white font-mono font-extrabold text-sm"
                        />
                        <span className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-neutral-500">
                          {isAr ? 'ج.م' : 'EGP'}
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-4 text-[11px] font-bold text-neutral-700 dark:text-neutral-300 pb-1.5 space-y-0.5">
                      <div>
                        {isAr ? 'إجمالي الطلب:' : 'Order Total:'}{' '}
                        <strong className="font-mono text-neutral-950 dark:text-white">
                          {orderTotal.toLocaleString('en-US')} {isAr ? 'ج.م' : 'EGP'}
                        </strong>
                      </div>
                      <div>
                        {isAr ? 'المتبقي عند الاستلام:' : 'Remaining COD:'}{' '}
                        <strong className="font-mono text-amber-800 dark:text-amber-300">
                          {previewRemaining > 0
                            ? `${previewRemaining.toLocaleString('en-US')} ${isAr ? 'ج.م' : 'EGP'}`
                            : isAr
                            ? '0 ج.م (مدفوع بالكامل)'
                            : '0 EGP (Fully Paid)'}
                        </strong>
                      </div>
                    </div>

                    <div className="sm:col-span-3">
                      <Button
                        type="button"
                        size="sm"
                        fullWidth
                        isLoading={isApplyingDeposit}
                        onClick={() => handleApplyTransferredDeposit(selectedOrder, depositInput)}
                        className="h-9 bg-amber-600 hover:bg-amber-700 text-white font-extrabold"
                      >
                        <Check className="h-3.5 w-3.5 me-1" />
                        <span>{isAr ? 'حفظ المبلغ المحوّل' : 'Save Deposit'}</span>
                      </Button>
                    </div>
                  </div>

                  {/* Quick Deposit Presets */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                    <span className="text-neutral-500 font-bold">{isAr ? 'اختيار سريع:' : 'Quick select:'}</span>
                    {selectedOrder.shippingAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => setDepositInput(String(selectedOrder.shippingAmount))}
                        className="px-2 py-0.5 rounded-xs border border-amber-500/35 bg-white dark:bg-neutral-900 hover:bg-amber-600 hover:text-white text-amber-800 dark:text-amber-300 font-bold transition-colors cursor-pointer"
                      >
                        {isAr
                          ? `سعر الشحن (${selectedOrder.shippingAmount.toLocaleString('en-US')} ج.م)`
                          : `Shipping (${selectedOrder.shippingAmount.toLocaleString('en-US')} EGP)`}
                      </button>
                    )}
                    {halfOrder > 0 && halfOrder < orderTotal && (
                      <button
                        type="button"
                        onClick={() => setDepositInput(String(halfOrder))}
                        className="px-2 py-0.5 rounded-xs border border-amber-500/35 bg-white dark:bg-neutral-900 hover:bg-amber-600 hover:text-white text-amber-800 dark:text-amber-300 font-bold transition-colors cursor-pointer"
                      >
                        {isAr
                          ? `نصف المبلغ (${halfOrder.toLocaleString('en-US')} ج.م)`
                          : `Half (${halfOrder.toLocaleString('en-US')} EGP)`}
                      </button>
                    )}
                    {orderTotal > 0 && (
                      <button
                        type="button"
                        onClick={() => setDepositInput(String(orderTotal))}
                        className="px-2 py-0.5 rounded-xs border border-emerald-500/40 bg-white dark:bg-neutral-900 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 font-bold transition-colors cursor-pointer"
                      >
                        {isAr
                          ? `مدفوع بالكامل (${orderTotal.toLocaleString('en-US')} ج.م)`
                          : `Full Amount (${orderTotal.toLocaleString('en-US')} EGP)`}
                      </button>
                    )}
                  </div>

                  {depositFeedback && (
                    <div className="p-2 rounded-xs bg-amber-600 text-white text-xs font-extrabold flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                      <span>{depositFeedback}</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* PAYMENT VERIFICATION DEDICATED PANEL */}
            {selectedOrder.paymentReceipt?.url ? (
              <div className="p-4 rounded-sm border-2 border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 space-y-4">
                <div className="flex items-center justify-between border-b border-amber-200 dark:border-amber-900 pb-2.5">
                  <div className="flex items-center gap-2">
                    <FileImage className="h-4 w-4 text-amber-800 dark:text-amber-300" />
                    <h3 className="font-bold text-sm text-amber-900 dark:text-amber-200">
                      {isAr ? 'إيصال التحويل المرفوع للمراجعة' : 'Uploaded Payment Receipt'}
                    </h3>
                  </div>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-xs ${
                      VERIFICATION_CONFIG[selectedOrder.paymentVerificationStatus || 'receipt_submitted']?.classes
                    }`}
                  >
                    {isAr
                      ? VERIFICATION_CONFIG[selectedOrder.paymentVerificationStatus || 'receipt_submitted']?.labelAr
                      : VERIFICATION_CONFIG[selectedOrder.paymentVerificationStatus || 'receipt_submitted']?.labelEn}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  {/* Receipt Image Preview */}
                  <div className="md:col-span-5 relative aspect-[3/4] rounded-xs border border-neutral-300 dark:border-neutral-700 overflow-hidden bg-white group">
                    <Image
                      src={selectedOrder.paymentReceipt.url}
                      alt="Transfer Receipt"
                      fill
                      className="object-contain"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openImageViewer(
                            selectedOrder.paymentReceipt!.url,
                            isAr ? 'إيصال التحويل' : 'Transfer Receipt'
                          )
                        }
                        className="px-3 py-1.5 rounded-xs bg-white text-black font-bold text-xs flex items-center gap-1 shadow-md"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{isAr ? 'تكبير' : 'Zoom'}</span>
                      </button>
                      <a
                        href={selectedOrder.paymentReceipt.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xs bg-black text-white font-bold text-xs flex items-center gap-1 shadow-md"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{isAr ? 'تحميل' : 'Download'}</span>
                      </a>
                    </div>
                  </div>

                  {/* Financial Breakdown & Verification Buttons */}
                  <div className="md:col-span-7 space-y-3">
                    <div className="p-3 rounded-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-neutral-500">{isAr ? 'إجمالي الطلب:' : 'Order Total:'}</span>
                        <strong className="font-bold">{formatPrice(selectedOrder.total, 'EGP', locale)}</strong>
                      </div>
                      <div className="flex justify-between text-amber-800 dark:text-amber-300">
                        <span>{isAr ? 'المبلغ المحوّل / الديبوزت:' : 'Transferred / Deposit:'}</span>
                        <strong>
                          {formatPrice(
                            selectedOrder.paymentStatus === 'paid'
                              ? selectedOrder.total
                              : Number(selectedOrder.advanceShippingAmount) || Number(selectedOrder.shippingAmount) || 0,
                            'EGP',
                            locale
                          )}
                        </strong>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-neutral-100 dark:border-neutral-800 font-bold">
                        <span>{isAr ? 'المتبقي كاش عند الاستلام:' : 'Remaining COD:'}</span>
                        <strong>
                          {formatPrice(
                            selectedOrder.paymentStatus === 'paid'
                              ? 0
                              : selectedOrder.remainingAmountDue !== undefined && selectedOrder.remainingAmountDue !== null
                              ? selectedOrder.remainingAmountDue
                              : Math.max(
                                  0,
                                  selectedOrder.total -
                                    (Number(selectedOrder.advanceShippingAmount) || Number(selectedOrder.shippingAmount) || 0)
                                ),
                            'EGP',
                            locale
                          )}
                        </strong>
                      </div>
                    </div>

                    {selectedOrder.paymentReceipt.rejectionReason && (
                      <div className="p-2.5 rounded-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                        <span className="font-bold block mb-0.5">
                          {isAr ? 'سبب الرفض المسجل:' : 'Recorded Rejection Reason:'}
                        </span>
                        <span>{selectedOrder.paymentReceipt.rejectionReason}</span>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="pt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        isLoading={isUpdatingPayment}
                        onClick={() => handleVerifyPayment(selectedOrder)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <Check className="h-3.5 w-3.5 me-1" />
                        <span>{isAr ? 'تأكيد الدفع واعتماد الطلب' : 'Verify Payment & Confirm Order'}</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={() => setShowRejectModal(true)}
                      >
                        <XCircle className="h-3.5 w-3.5 me-1" />
                        <span>{isAr ? 'رفض الإيصال' : 'Reject Receipt'}</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* CUSTOMER DETAILS & DELIVERY ADDRESS */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Customer Box */}
              <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] space-y-2">
                <h4 className="font-bold text-sm pb-1.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5" />
                    <span>{isAr ? 'بيانات العميل' : 'Customer Details'}</span>
                  </span>
                  <a
                    href={`tel:${selectedOrder.phone}`}
                    className="text-xs text-neutral-500 hover:text-black dark:hover:text-white flex items-center gap-1"
                  >
                    <Phone className="h-3 w-3" />
                    <span>{isAr ? 'اتصال' : 'Call'}</span>
                  </a>
                </h4>
                <p>
                  <span className="text-neutral-500">{isAr ? 'الاسم:' : 'Name:'}</span>{' '}
                  <strong>{selectedOrder.customerName}</strong>
                </p>
                <p>
                  <span className="text-neutral-500">{isAr ? 'الموبايل:' : 'Phone:'}</span>{' '}
                  <span className="font-mono">{selectedOrder.phone}</span>
                </p>
                <p>
                  <span className="text-neutral-500">{isAr ? 'الواتساب:' : 'WhatsApp:'}</span>{' '}
                  <span className="font-mono">{selectedOrder.whatsappNumber || selectedOrder.phone}</span>
                </p>

                {/* Customer Email */}
                <div className="pt-1 border-t border-neutral-100 dark:border-neutral-800">
                  <span className="text-neutral-500 block mb-1">
                    {isAr ? 'البريد الإلكتروني للعميل:' : 'Customer Email:'}
                  </span>
                  {selectedOrder.email ? (
                    <div className="flex items-center justify-between gap-2 p-1.5 rounded-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700">
                      <a
                        href={`mailto:${selectedOrder.email}`}
                        className="text-xs font-mono font-medium text-emerald-600 dark:text-emerald-400 hover:underline truncate"
                      >
                        {selectedOrder.email}
                      </a>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(selectedOrder.email!, 'cust_email')}
                        className="px-2 py-0.5 rounded-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-[10px] font-bold flex items-center gap-1"
                        title={isAr ? 'نسخ الإيميل' : 'Copy email'}
                      >
                        {copiedKey === 'cust_email' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        <span>
                          {copiedKey === 'cust_email'
                            ? isAr
                              ? 'تم النسخ'
                              : 'Copied'
                            : isAr
                            ? 'نسخ'
                            : 'Copy'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <span className="text-neutral-400 text-xs italic">
                      {isAr ? 'غير مسجل بالطلب' : 'Not provided'}
                    </span>
                  )}
                </div>

                {selectedOrder.recipientName && (
                  <p className="pt-1 border-t border-neutral-100 dark:border-neutral-800">
                    <span className="text-neutral-500">{isAr ? 'اسم المستلم:' : 'Recipient:'}</span>{' '}
                    <strong>{selectedOrder.recipientName}</strong>
                  </p>
                )}
              </div>

              {/* Delivery Address Box */}
              <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] space-y-1.5">
                <h4 className="font-bold text-sm pb-1.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{isAr ? 'عنوان التوصيل' : 'Delivery Address'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const fullAddr = [
                        `${isAr ? 'العميل' : 'Customer'}: ${selectedOrder.recipientName || selectedOrder.customerName}`,
                        `${isAr ? 'الموبايل' : 'Phone'}: ${selectedOrder.phone}`,
                        `${selectedOrder.governorateName} - ${selectedOrder.cityName}${selectedOrder.districtName ? ` - ${selectedOrder.districtName}` : ''}`,
                        `${selectedOrder.street}${selectedOrder.buildingNumber ? (isAr ? ` - عمارة ${selectedOrder.buildingNumber}` : ` - Bldg ${selectedOrder.buildingNumber}`) : ''}${selectedOrder.floor ? (isAr ? ` - دور ${selectedOrder.floor}` : ` - Floor ${selectedOrder.floor}`) : ''}${selectedOrder.apartmentNumber ? (isAr ? ` - شقة ${selectedOrder.apartmentNumber}` : ` - Apt ${selectedOrder.apartmentNumber}`) : ''}`,
                        selectedOrder.landmark ? `${isAr ? 'علامة مميزة' : 'Landmark'}: ${selectedOrder.landmark}` : '',
                      ]
                        .filter(Boolean)
                        .join('\n');
                      copyToClipboard(fullAddr, 'full_address');
                    }}
                    className="px-2 py-0.5 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'full_address' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        <span className="text-emerald-600">{isAr ? 'تم نسخ العنوان' : 'Address Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>{isAr ? 'نسخ للمندوب' : 'Copy for Courier'}</span>
                      </>
                    )}
                  </button>
                </h4>
                <p>
                  <span className="text-neutral-500">{isAr ? 'المحافظة:' : 'Governorate:'}</span>{' '}
                  <strong>{selectedOrder.governorateName}</strong> - {selectedOrder.cityName}
                </p>
                {selectedOrder.districtName && (
                  <p>
                    <span className="text-neutral-500">{isAr ? 'المنطقة / الحي:' : 'District / Area:'}</span>{' '}
                    {selectedOrder.districtName}
                  </p>
                )}
                <p>
                  <span className="text-neutral-500">{isAr ? 'الشارع والعمارة:' : 'Street & Building:'}</span>{' '}
                  {selectedOrder.street} - {selectedOrder.buildingNumber}
                </p>
                {(selectedOrder.floor || selectedOrder.apartmentNumber) && (
                  <p>
                    <span className="text-neutral-500">{isAr ? 'الدور / الشقة:' : 'Floor / Apt:'}</span>{' '}
                    {isAr
                      ? `دور ${selectedOrder.floor || '—'} - شقة ${selectedOrder.apartmentNumber || '—'}`
                      : `Floor ${selectedOrder.floor || '—'} - Apt ${selectedOrder.apartmentNumber || '—'}`}
                  </p>
                )}
                {selectedOrder.landmark && (
                  <p>
                    <span className="text-neutral-500">{isAr ? 'علامة مميزة:' : 'Landmark:'}</span>{' '}
                    {selectedOrder.landmark}
                  </p>
                )}
              </div>
            </div>

            {/* GIFT MESSAGE & ORDER NOTES CARDS */}
            {(selectedOrder.giftMessage || selectedOrder.orderNotes) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Gift Message */}
                {selectedOrder.giftMessage && (
                  <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-xs flex items-center gap-1.5 text-neutral-900 dark:text-white">
                        <Gift className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
                        <span>{isAr ? 'رسالة الهدية المرفقة مع الطلب:' : 'Attached Gift Message:'}</span>
                      </h4>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(selectedOrder.giftMessage!, 'gift_msg')}
                        className="px-2 py-0.5 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[10px] font-bold flex items-center gap-1"
                      >
                        {copiedKey === 'gift_msg' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        <span>
                          {copiedKey === 'gift_msg'
                            ? isAr
                              ? 'تم النسخ'
                              : 'Copied'
                            : isAr
                            ? 'نسخ'
                            : 'Copy'}
                        </span>
                      </button>
                    </div>
                    <p className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed font-arabic bg-white/70 dark:bg-neutral-900/70 p-2.5 rounded-xs border border-neutral-200 dark:border-neutral-800">
                      {selectedOrder.giftMessage}
                    </p>
                  </div>
                )}

                {/* Order Notes */}
                {selectedOrder.orderNotes && (
                  <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-xs flex items-center gap-1.5 text-neutral-900 dark:text-white">
                        <FileText className="h-4 w-4 text-neutral-600 dark:text-neutral-400" />
                        <span>{isAr ? 'ملاحظات العميل على الطلب:' : 'Customer Order Notes:'}</span>
                      </h4>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(selectedOrder.orderNotes!, 'order_notes')}
                        className="px-2 py-0.5 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[10px] font-bold flex items-center gap-1"
                      >
                        {copiedKey === 'order_notes' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        <span>
                          {copiedKey === 'order_notes'
                            ? isAr
                              ? 'تم النسخ'
                              : 'Copied'
                            : isAr
                            ? 'نسخ'
                            : 'Copy'}
                        </span>
                      </button>
                    </div>
                    <p className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed bg-white dark:bg-black/50 p-2.5 rounded-xs border border-neutral-200 dark:border-neutral-700">
                      {selectedOrder.orderNotes}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* ORDER ITEMS & CUSTOMIZATION DETAILS (PRINTING / ENGRAVING / VARIANTS) */}
            <div className="space-y-3">
              <h4 className="font-bold text-xs uppercase tracking-wider text-neutral-500">
                {isAr
                  ? `المنتجات المطلوبة في هذا الطلب (${selectedOrder.items.length})`
                  : `Ordered Items (${selectedOrder.items.length})`}
              </h4>
              <div className="space-y-3">
                {selectedOrder.items.map((item, idx) => {
                  const snap = item.customizationSnapshot || {};
                  const engravingText = snap.nameToEngrave || snap.customerText || '';
                  const engravingDate = snap.engravingDate || '';
                  const uploadedImages = snap.uploadedImages || [];

                  return (
                    <div
                      key={item.id || idx}
                      className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] space-y-3"
                    >
                      {/* Item Main Info */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {item.productImage ? (
                            <div className="relative w-14 h-14 rounded-xs overflow-hidden border border-neutral-200 dark:border-neutral-800 flex-shrink-0 bg-neutral-100">
                              <Image src={item.productImage} alt="" fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-14 h-14 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0">
                              <Package className="h-6 w-6 text-neutral-400" />
                            </div>
                          )}
                          <div>
                            <span className="font-bold text-sm text-neutral-900 dark:text-white block">
                              {item.productName[locale] || item.productName.ar}
                            </span>
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-neutral-500 font-mono">
                              <span>
                                {isAr ? 'الكمية:' : 'Qty:'} <strong>{item.quantity}</strong>
                              </span>
                              <span>•</span>
                              <span>
                                {isAr ? 'سعر القطعة:' : 'Unit Price:'} {formatPrice(item.unitPrice, 'EGP', locale)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <span className="font-bold text-sm text-neutral-900 dark:text-white font-mono">
                          {formatPrice((item.unitPrice + (item.customizationPrice || 0)) * item.quantity, 'EGP', locale)}
                        </span>
                      </div>

                      {/* Selected Variations (Color, Size, Shape, Material, Options) */}
                      {(snap.selectedColor || snap.selectedSize || snap.selectedShape || snap.selectedMaterial || snap.selectedAttributes) && (
                        <div className="p-2.5 rounded-xs bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-3 text-xs">
                          {snap.selectedColor && (
                            <div>
                              <span className="text-neutral-500">{isAr ? 'اللون:' : 'Color:'}</span>{' '}
                              <strong>{snap.selectedColor}</strong>
                            </div>
                          )}
                          {snap.selectedSize && (
                            <div>
                              <span className="text-neutral-500">{isAr ? 'المقاس / الحجم:' : 'Size:'}</span>{' '}
                              <strong>{snap.selectedSize}</strong>
                            </div>
                          )}
                          {snap.selectedShape && (
                            <div>
                              <span className="text-neutral-500">{isAr ? 'الشكل:' : 'Shape:'}</span>{' '}
                              <strong>{snap.selectedShape}</strong>
                            </div>
                          )}
                          {snap.selectedMaterial && (
                            <div>
                              <span className="text-neutral-500">{isAr ? 'الخامة:' : 'Material:'}</span>{' '}
                              <strong>{snap.selectedMaterial}</strong>
                            </div>
                          )}
                          {snap.selectedAttributes &&
                            Object.entries(snap.selectedAttributes).map(([attrK, attrV]) => (
                              <div key={attrK}>
                                <span className="text-neutral-500">{attrK}:</span> <strong>{String(attrV)}</strong>
                              </div>
                            ))}
                        </div>
                      )}

                      {/* DEDICATED ENGRAVING TEXT SECTION */}
                      {engravingText && (
                        <div className="p-3 bg-neutral-100 dark:bg-neutral-800/80 rounded-xs border border-neutral-300 dark:border-neutral-700 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs flex items-center gap-1.5 text-neutral-900 dark:text-white">
                              <Type className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
                              <span>
                                {isAr ? 'نص الحفر بالليزر المطلوب تنفيذه:' : 'Requested Laser Engraving Text:'}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(engravingText, `eng_${idx}`)}
                              className="px-2.5 py-1 rounded-xs bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-[11px] font-bold flex items-center gap-1 transition-colors"
                            >
                              {copiedKey === `eng_${idx}` ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                              <span>
                                {copiedKey === `eng_${idx}`
                                  ? isAr
                                    ? 'تم نسخ النص'
                                    : 'Text Copied'
                                  : isAr
                                  ? 'نسخ النص'
                                  : 'Copy Text'}
                              </span>
                            </button>
                          </div>
                          <div className="p-2.5 rounded-xs bg-white dark:bg-black border border-neutral-300 dark:border-neutral-700">
                            <p className="text-sm font-bold text-neutral-900 dark:text-white font-mono leading-relaxed select-all">
                              {engravingText}
                            </p>
                          </div>
                          {engravingDate && (
                            <p className="text-[11px] text-neutral-500">
                              {isAr ? 'تاريخ الحفر المطلوب:' : 'Requested Engraving Date:'}{' '}
                              <strong className="text-neutral-800 dark:text-neutral-200 font-mono">{engravingDate}</strong>
                            </p>
                          )}
                        </div>
                      )}

                      {/* DEDICATED PRINTABLE PHOTOS SECTION */}
                      {uploadedImages.length > 0 && (
                        <div className="p-3 bg-neutral-100 dark:bg-neutral-800/80 rounded-xs border border-neutral-300 dark:border-neutral-700 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs flex items-center gap-1.5 text-neutral-900 dark:text-white">
                              <Printer className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
                              <span>
                                {isAr
                                  ? `الصور المطلوب طباعتها على هذا المنتج (${uploadedImages.length} صور):`
                                  : `Photos to Print on This Item (${uploadedImages.length}):`}
                              </span>
                            </span>
                            <span className="text-[11px] text-neutral-500">
                              {isAr
                                ? 'اضغط لتكبير الصورة أو تحميلها بجودة الطباعة'
                                : 'Click to zoom or download print-quality photo'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                            {uploadedImages.map((img, imgIdx) => (
                              <div
                                key={imgIdx}
                                className="relative aspect-square rounded-xs border border-neutral-300 dark:border-neutral-700 overflow-hidden bg-white group shadow-2xs"
                              >
                                <Image src={img.url} alt={`Print Photo ${imgIdx + 1}`} fill className="object-cover" />
                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 p-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openImageViewer(
                                        img.url,
                                        isAr
                                          ? `صورة طباعة #${imgIdx + 1} - ${item.productName.ar}`
                                          : `Print Photo #${imgIdx + 1} - ${item.productName.en || item.productName.ar}`
                                      )
                                    }
                                    className="p-1.5 rounded-xs bg-white text-black hover:bg-neutral-100"
                                    title={isAr ? 'تكبير' : 'Zoom'}
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                  <a
                                    href={img.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    download
                                    className="p-1.5 rounded-xs bg-black text-white hover:bg-neutral-800"
                                    title={isAr ? 'تحميل' : 'Download'}
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Receipt Reason Modal */}
      {showRejectModal && selectedOrder && (
        <Modal
          isOpen={showRejectModal}
          onClose={() => setShowRejectModal(false)}
          title={isAr ? 'سبب رفض إيصال التحويل' : 'Receipt Rejection Reason'}
          size="sm"
        >
          <div className="space-y-4 text-xs">
            <p className="text-neutral-600 dark:text-neutral-400">
              {isAr
                ? 'حدد سبب رفض الإيصال ليتم إرساله للعميل وتحديث حالة الطلب:'
                : 'Select the reason for rejecting this receipt to notify the customer and update order status:'}
            </p>

            <div className="space-y-2">
              {(isAr
                ? [
                    'المبلغ المحول لا يطابق مصاريف الشحن المطلوبة',
                    'صورة الإيصال غير واضحة أو غير مكتملة البيانات',
                    'رقم العملية مكرر أو غير موجود على سيستم المحفظة',
                    'تم التحويل لحساب أو رقم خاطئ',
                  ]
                : [
                    'Transferred amount does not match the required shipping fee',
                    'Receipt screenshot is unclear or missing required details',
                    'Duplicate transaction reference or not found in wallet records',
                    'Transfer was sent to an incorrect account or number',
                  ]
              ).map((reason) => (
                <label key={reason} className="flex items-center gap-2 p-2 rounded-xs border border-neutral-200 dark:border-neutral-800 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-900">
                  <input
                    type="radio"
                    name="rejectReason"
                    checked={rejectionReason === reason}
                    onChange={() => setRejectionReason(reason)}
                    className="accent-red-600"
                  />
                  <span>{reason}</span>
                </label>
              ))}
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                variant="danger"
                size="sm"
                isLoading={isUpdatingPayment}
                onClick={() => handleRejectPayment(selectedOrder)}
              >
                {isAr ? 'تأكيد رفض الإيصال' : 'Confirm Rejection'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowRejectModal(false)}
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Full Resolution Image Viewer Modal (Receipt or Print Photos) */}
      {viewingReceiptUrl && (
        <Modal
          isOpen={!!viewingReceiptUrl}
          onClose={() => setViewingReceiptUrl(null)}
          title={viewingImageTitle}
          size="lg"
        >
          <div className="space-y-3">
            <div className="relative aspect-[3/4] max-h-[75vh] w-full bg-neutral-900 rounded-sm overflow-hidden">
              <Image
                src={viewingReceiptUrl}
                alt="Full size view"
                fill
                className="object-contain"
              />
            </div>
            <div className="flex justify-end gap-2">
              <a
                href={viewingReceiptUrl}
                target="_blank"
                rel="noopener noreferrer"
                download
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xs bg-black text-white dark:bg-white dark:text-black font-bold text-xs"
              >
                <Download className="h-4 w-4" />
                <span>{isAr ? 'تحميل الصورة بالحجم الكامل' : 'Download Full-Resolution Image'}</span>
              </a>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
