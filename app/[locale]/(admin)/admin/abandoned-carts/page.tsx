'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useLocale } from 'next-intl';
import {
  ShoppingBag,
  Phone,
  MessageCircle,
  Search,
  Clock,
  MapPin,
  Mail,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Package,
  CreditCard,
  StickyNote,
  ExternalLink,
  TrendingUp,
  User,
  Send,
  AlertCircle,
} from 'lucide-react';
import { collection, onSnapshot, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { invalidateCache } from '@/lib/cache/admin-cache';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatPrice, cn } from '@/lib/utils';
import type { AbandonedCart, AbandonedCartStatus, Locale } from '@/types';

const STATUS_META: Record<
  AbandonedCartStatus,
  { labelAr: string; labelEn: string; badgeClass: string }
> = {
  abandoned: {
    labelAr: 'غير مكتملة',
    labelEn: 'Abandoned',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  contacted: {
    labelAr: 'تم التواصل',
    labelEn: 'Contacted',
    badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  },
  recovered: {
    labelAr: 'تم الاسترداد ✓',
    labelEn: 'Recovered ✓',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  dismissed: {
    labelAr: 'مهملة',
    labelEn: 'Dismissed',
    badgeClass: 'bg-neutral-500/15 text-neutral-600 dark:text-neutral-400 border-neutral-500/30',
  },
};

const PAYMENT_LABELS: Record<string, { ar: string; en: string }> = {
  cash_on_delivery: { ar: 'الدفع عند الاستلام', en: 'Cash on Delivery' },
  instapay: { ar: 'إنستاباي (InstaPay)', en: 'InstaPay' },
  wallets: { ar: 'محفظة إلكترونية', en: 'E-Wallet' },
  manual_transfer: { ar: 'تحويل بنكي / يدوي', en: 'Bank / Manual Transfer' },
};

const STEP_LABELS: Record<number, { ar: string; en: string }> = {
  0: { ar: 'أضاف منتجات للسلة (قبل صفحة الدفع)', en: 'Added items to cart (before checkout)' },
  1: { ar: 'الخطوة 1: بيانات التوصيل والعنوان', en: 'Step 1: Delivery & Address Details' },
  2: { ar: 'الخطوة 2: اختيار طريقة الدفع', en: 'Step 2: Payment Method Selection' },
  3: { ar: 'الخطوة 3: مراجعة وتأكيد الطلب', en: 'Step 3: Review & Confirm Order' },
};

function formatEgyptianWhatsApp(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return `2${digits}`;
  return `20${digits}`;
}

function formatRelativeTime(iso?: string, isAr = true): string {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (isNaN(diffMs) || diffMs < 0) return isAr ? 'الآن' : 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return isAr ? 'منذ لحظات' : 'Moments ago';
  if (mins < 60) return isAr ? `منذ ${mins} دقيقة` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return isAr ? `منذ ${hrs} ساعة` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return isAr ? `منذ ${days} يوم` : `${days}d ago`;
}

function formatExactDate(iso?: string, isAr = true): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(isAr ? 'ar-EG' : 'en-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function AdminAbandonedCartsPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const [carts, setCarts] = useState<AbandonedCart[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AbandonedCartStatus>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [convertConfirmId, setConvertConfirmId] = useState<string | null>(null);
  const [convertedBanner, setConvertedBanner] = useState<{
    orderNumber: string;
    customerName: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const sortCarts = (list: AbandonedCart[]) => {
    return [...list].sort((a, b) => {
      const ta = new Date(a.lastActivityAt || a.updatedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.lastActivityAt || b.updatedAt || b.createdAt || 0).getTime();
      return tb - ta;
    });
  };

  // Primary reliable fetch via authenticated Server API (works even before client Firebase Auth hydrates or in Admin APK WebView)
  const fetchCartsFromApi = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsRefreshing(true);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/abandoned-carts', {
        method: 'GET',
        headers,
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.carts) && !json.fallbackToClient) {
          setCarts(sortCarts(json.carts));
          setLoadError(null);
          setIsLoading(false);
          return true;
        }
      } else if (res.status === 401) {
        setLoadError(
          isAr
            ? 'جلسة الأدمن انتهت — يرجى إعادة تسجيل الدخول لتحديث السلات.'
            : 'Admin session expired — please sign in again to refresh carts.'
        );
      }
    } catch (err) {
      console.warn('API fetch for abandoned carts failed:', err);
    } finally {
      setIsRefreshing(false);
    }
    return false;
  }, [isAr]);

  // Load immediately via API + poll gently + attach real-time Firestore listener once adminAuth hydrates
  useEffect(() => {
    let active = true;
    let unsubSnapshot: (() => void) | null = null;

    fetchCartsFromApi(false);

    const attachRealtimeListener = () => {
      unsubSnapshot?.();
      unsubSnapshot = null;
      if (!adminAuth.currentUser) return;

      unsubSnapshot = onSnapshot(
        collection(adminClientDb, COLLECTIONS.ABANDONED_CARTS),
        (snap) => {
          if (!active) return;
          const list: AbandonedCart[] = snap.docs.map((d) => {
            const data = d.data() as AbandonedCart;
            return { ...data, id: d.id };
          });
          setCarts(sortCarts(list));
          setLoadError(null);
          setIsLoading(false);
        },
        (err) => {
          console.warn('Realtime abandoned carts listener warning:', err);
          if (active) setIsLoading(false);
        }
      );
    };

    attachRealtimeListener();
    const unsubAuth = onAuthStateChanged(adminAuth, (user) => {
      if (!active) return;
      if (user) {
        attachRealtimeListener();
        fetchCartsFromApi(false);
      }
    });

    const fallbackTimer = setTimeout(() => {
      if (active) setIsLoading(false);
    }, 5000);

    const pollInterval = setInterval(() => {
      if (active && document.visibilityState === 'visible') {
        fetchCartsFromApi(false);
      }
    }, 25000);

    return () => {
      active = false;
      clearTimeout(fallbackTimer);
      clearInterval(pollInterval);
      unsubAuth();
      unsubSnapshot?.();
    };
  }, [fetchCartsFromApi]);

  const getRecoveryUrl = (cart: AbandonedCart): string => {
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : (process.env.NEXT_PUBLIC_APP_URL || 'https://givora.vercel.app').replace(/\/$/, '');
    const loc = cart.locale === 'en' ? 'en' : 'ar';
    return `${origin}/${loc}/checkout?recover=${encodeURIComponent(cart.id)}`;
  };

  const buildWhatsAppLink = (cart: AbandonedCart): string => {
    const targetPhone = formatEgyptianWhatsApp(cart.whatsapp || cart.phone);
    if (!targetPhone) return '';

    const recoveryLink = getRecoveryUrl(cart);
    const firstName = (cart.customerName || '').trim().split(' ')[0];
    const greeting = firstName
      ? isAr
        ? `أهلاً يا ${firstName} 👋`
        : `Hi ${firstName} 👋`
      : isAr
      ? 'أهلاً بيك 👋'
      : 'Hello there 👋';

    const productLines = (cart.items || []).map((item, i) => {
      const pName =
        typeof item.productName === 'object'
          ? (isAr ? item.productName?.ar || item.productName?.en : item.productName?.en || item.productName?.ar) ||
            (isAr ? 'منتج' : 'Product')
          : String(item.productName || (isAr ? 'منتج' : 'Product'));
      const snap = item.customizationSnapshot;
      const details: string[] = [];
      if (snap?.selectedAttributes && Object.keys(snap.selectedAttributes).length > 0) {
        Object.entries(snap.selectedAttributes).forEach(([k, v]) => details.push(`${k}: ${v}`));
      } else {
        if (snap?.selectedColor) details.push(isAr ? `اللون: ${snap.selectedColor}` : `Color: ${snap.selectedColor}`);
        if (snap?.selectedSize) details.push(isAr ? `المقاس: ${snap.selectedSize}` : `Size: ${snap.selectedSize}`);
        if (snap?.selectedMaterial) details.push(isAr ? `الخامة: ${snap.selectedMaterial}` : `Material: ${snap.selectedMaterial}`);
        if (snap?.selectedShape) details.push(isAr ? `الشكل: ${snap.selectedShape}` : `Shape: ${snap.selectedShape}`);
      }
      const extras = details.length > 0 ? ` (${details.join(' - ')})` : '';
      const lineTotal = ((item.unitPrice || 0) + (item.customizationPrice || 0)) * (item.quantity || 1);
      const formattedLineTotal = isAr
        ? `${lineTotal.toLocaleString('ar-EG')} ج.م`
        : `${lineTotal.toLocaleString('en-EG')} EGP`;
      return `${i + 1}. ${pName}${extras} × ${item.quantity || 1} — ${formattedLineTotal}`;
    });

    const msgLines = isAr
      ? [
          `${greeting}`,
          `معاك فريق *جيفورا (Givora)* 🤍`,
          '',
          `لاحظنا إنك بدأت طلبك ومكملتوش، وحبينا نطمن لو واجهتك أي مشكلة أو محتاج مساعدة في أي تفاصيل.`,
          '',
          `🛍️ *المنتجات اللي في سلتك:*`,
          ...productLines,
          '',
          `💰 *الإجمالي:* ${(cart.total || cart.subtotal || 0).toLocaleString('ar-EG')} ج.م`,
          '',
          `جهزنالك نفس السلة بنفس المنتجات وبياناتك عشان تكمل طلبك في ثواني من هنا 👇`,
          recoveryLink,
          '',
          `ولو عندك أي استفسار رد علينا هنا واحنا معاك فوراً`,
        ]
      : [
          `${greeting}`,
          `This is the *Givora* team 🤍`,
          '',
          `We noticed you started an order but didn't get a chance to finish it, and wanted to check if you ran into any issue or need help with any details.`,
          '',
          `🛍️ *Items in your cart:*`,
          ...productLines,
          '',
          `💰 *Total:* ${(cart.total || cart.subtotal || 0).toLocaleString('en-EG')} EGP`,
          '',
          `We saved your exact cart and details so you can complete your order in seconds here 👇`,
          recoveryLink,
          '',
          `If you have any questions, just reply here and we'll be glad to help right away.`,
        ];

    return `https://wa.me/${targetPhone}?text=${encodeURIComponent(msgLines.join('\n'))}`;
  };

  const updateCartStatus = async (cart: AbandonedCart, nextStatus: AbandonedCartStatus) => {
    setBusyId(cart.id);
    const nowIso = new Date().toISOString();
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/abandoned-carts', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          id: cart.id,
          action: 'admin_update',
          status: nextStatus,
        }),
      });
      if (!res.ok) {
        const writeDb = adminAuth.currentUser ? adminClientDb : db;
        await updateDoc(doc(writeDb, COLLECTIONS.ABANDONED_CARTS, cart.id), {
          status: nextStatus,
          ...(nextStatus === 'contacted' ? { contactedAt: nowIso } : {}),
          ...(nextStatus === 'recovered' ? { recoveredAt: nowIso } : {}),
          updatedAt: nowIso,
        });
      }
      setCarts((prev) =>
        prev.map((c) =>
          c.id === cart.id
            ? {
                ...c,
                status: nextStatus,
                ...(nextStatus === 'contacted' ? { contactedAt: nowIso } : {}),
                ...(nextStatus === 'recovered' ? { recoveredAt: nowIso } : {}),
                updatedAt: nowIso,
              }
            : c
        )
      );
    } catch (err: any) {
      console.error('Failed to update abandoned cart status:', err);
      alert(isAr ? `تعذر تحديث الحالة: ${err?.message || ''}` : `Failed to update status: ${err?.message || ''}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveNote = async (cart: AbandonedCart) => {
    setBusyId(cart.id);
    const trimmed = noteDraft.trim();
    const nowIso = new Date().toISOString();
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/abandoned-carts', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          id: cart.id,
          action: 'admin_update',
          adminNotes: trimmed,
        }),
      });
      if (!res.ok) {
        const writeDb = adminAuth.currentUser ? adminClientDb : db;
        await updateDoc(doc(writeDb, COLLECTIONS.ABANDONED_CARTS, cart.id), {
          adminNotes: trimmed,
          updatedAt: nowIso,
        });
      }
      setCarts((prev) =>
        prev.map((c) => (c.id === cart.id ? { ...c, adminNotes: trimmed, updatedAt: nowIso } : c))
      );
      setEditingNoteId(null);
    } catch (err: any) {
      alert(isAr ? `تعذر حفظ الملاحظة: ${err?.message || ''}` : `Failed to save note: ${err?.message || ''}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleConvertToOrder = async (cart: AbandonedCart) => {
    setBusyId(cart.id);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/abandoned-carts', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          id: cart.id,
          action: 'convert_to_order',
          cartSnapshot: cart,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || (isAr ? 'تعذر تحويل السلة إلى طلب' : 'Failed to convert cart to order'));
      }

      // Remove immediately from Abandoned Carts and clear Orders cache so it appears instantly in Today's Orders
      setCarts((prev) => prev.filter((c) => c.id !== cart.id));
      setConvertConfirmId(null);
      invalidateCache('admin_orders_list');
      setConvertedBanner({
        orderNumber: json.orderNumber || '',
        customerName: cart.customerName || (isAr ? 'العميل' : 'Customer'),
      });
    } catch (err: any) {
      console.error('Failed to convert abandoned cart to order:', err);
      alert(
        isAr
          ? `تعذر نقل السلة إلى طلبات اليوم: ${err?.message || ''}`
          : `Failed to move cart to Today's Orders: ${err?.message || ''}`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch(`/api/abandoned-carts?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) {
        const writeDb = adminAuth.currentUser ? adminClientDb : db;
        await deleteDoc(doc(writeDb, COLLECTIONS.ABANDONED_CARTS, id));
      }
      setCarts((prev) => prev.filter((c) => c.id !== id));
      setDeleteConfirmId(null);
    } catch (err: any) {
      console.error('Failed to delete abandoned cart:', err);
      alert(isAr ? `تعذر حذف السلة: ${err?.message || ''}` : `Failed to delete cart: ${err?.message || ''}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyLink = async (cart: AbandonedCart) => {
    try {
      await navigator.clipboard.writeText(getRecoveryUrl(cart));
      setCopiedId(cart.id);
      setTimeout(() => setCopiedId(null), 2500);
    } catch (_) {}
  };

  const handleWhatsAppClick = (cart: AbandonedCart) => {
    const waUrl = buildWhatsAppLink(cart);
    if (!waUrl) {
      alert(isAr ? 'العميل لم يُدخل رقم موبايل أو واتساب بعد.' : 'Customer has not entered a phone or WhatsApp number yet.');
      return;
    }
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    if (cart.status === 'abandoned') {
      updateCartStatus(cart, 'contacted');
    }
  };

  // KPI Metrics
  const stats = useMemo(() => {
    const activeAbandoned = carts.filter((c) => c.status === 'abandoned');
    const contacted = carts.filter((c) => c.status === 'contacted');
    const recovered = carts.filter((c) => c.status === 'recovered');

    const potentialValue = [...activeAbandoned, ...contacted].reduce(
      (sum, c) => sum + (Number(c.total) || Number(c.subtotal) || 0),
      0
    );
    const recoveredValue = recovered.reduce(
      (sum, c) => sum + (Number(c.total) || Number(c.subtotal) || 0),
      0
    );

    return {
      activeCount: activeAbandoned.length,
      contactedCount: contacted.length,
      recoveredCount: recovered.length,
      potentialValue,
      recoveredValue,
    };
  }, [carts]);

  // Filtered list
  const filteredCarts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return carts.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      const inCustomer =
        (c.customerName || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.whatsapp || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.governorateName || '').toLowerCase().includes(q) ||
        (c.cityName || '').toLowerCase().includes(q);
      const inProducts = (c.items || []).some((it) => {
        const nameAr = typeof it.productName === 'object' ? it.productName?.ar || '' : String(it.productName || '');
        const nameEn = typeof it.productName === 'object' ? it.productName?.en || '' : '';
        return nameAr.toLowerCase().includes(q) || nameEn.toLowerCase().includes(q);
      });
      return inCustomer || inProducts;
    });
  }, [carts, search, statusFilter]);

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--text-main)] flex items-center gap-2.5">
            <ShoppingBag className="h-6 w-6" />
            <span>{isAr ? 'السلات غير المكتملة' : 'Abandoned Carts'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'متابعة لحظية للعملاء اللي بدأوا الطلب ومكملوش الشراء — تواصل معاهم بضغطة واحدة برسالة جاهزة ولينك يرجّعهم لنفس السلة فوراً.'
              : 'Live tracking of customers who started checkout without completing their order — reach out in one click with a prefilled message and direct cart recovery link.'}
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => fetchCartsFromApi(true)}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-[var(--text-main)] text-[var(--text-main)] text-xs font-bold transition-all cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>{isAr ? 'سحب مباشر للبيانات' : 'Live Sync'}</span>
          </div>
        </div>
      </div>

      {convertedBanner && (
        <div className="p-4 rounded-md border border-emerald-400/60 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <span>
              {isAr ? (
                <>
                  تم تأكيد طلب <strong>{convertedBanner.customerName}</strong> ونقله بالكامل إلى{' '}
                  <strong>طلبات اليوم</strong> برقم{' '}
                  <span className="font-mono" dir="ltr">
                    #{convertedBanner.orderNumber}
                  </span>
                </>
              ) : (
                <>
                  Order for <strong>{convertedBanner.customerName}</strong> confirmed and moved to{' '}
                  <strong>Today&apos;s Orders</strong> as{' '}
                  <span className="font-mono" dir="ltr">
                    #{convertedBanner.orderNumber}
                  </span>
                </>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <Link
              href={`/${locale}/admin/orders?tab=today&order=${encodeURIComponent(convertedBanner.orderNumber)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xs bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors"
            >
              <span>{isAr ? 'فتح الطلب في طلبات اليوم' : "Open in Today's Orders"}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setConvertedBanner(null)}
              className="px-2 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:opacity-75 cursor-pointer"
            >
              {isAr ? 'إغلاق' : 'Dismiss'}
            </button>
          </div>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-md border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 flex items-center justify-between gap-3 text-xs font-bold text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchCartsFromApi(true)}
            className="px-2.5 py-1 rounded-xs bg-red-600 text-white text-[11px] font-bold cursor-pointer"
          >
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--card-bg)]">
          <span className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            <span>{isAr ? 'سلات في انتظار التواصل' : 'Awaiting Contact'}</span>
          </span>
          <p className="text-2xl font-black text-[var(--text-main)] mt-1.5">{stats.activeCount}</p>
        </div>

        <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--card-bg)]">
          <span className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5" />
            <span>{isAr ? 'مبيعات ممكن استردادها' : 'Recoverable Sales'}</span>
          </span>
          <p className="text-2xl font-black text-[var(--text-main)] mt-1.5">
            {formatPrice(stats.potentialValue, 'EGP', locale)}
          </p>
        </div>

        <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--card-bg)]">
          <span className="text-xs font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
            <Send className="h-3.5 w-3.5" />
            <span>{isAr ? 'تم التواصل معاهم' : 'Contacted'}</span>
          </span>
          <p className="text-2xl font-black text-[var(--text-main)] mt-1.5">{stats.contactedCount}</p>
        </div>

        <div className="p-4 rounded-md border border-emerald-300/60 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20">
          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{isAr ? 'سلات تم استردادها' : 'Recovered Carts'}</span>
          </span>
          <div className="flex items-baseline gap-2 mt-1.5">
            <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300">{stats.recoveredCount}</p>
            {stats.recoveredValue > 0 && (
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                ({formatPrice(stats.recoveredValue, 'EGP', locale)})
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Search & Status Tabs */}
      <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--card-bg)] flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex-1 max-w-md">
          <Input
            placeholder={
              isAr
                ? 'ابحث باسم العميل، رقم الموبايل، المحافظة، أو اسم المنتج...'
                : 'Search by customer name, phone, governorate, or product...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftElement={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: 'all', label: isAr ? `الكل (${carts.length})` : `All (${carts.length})` },
              { key: 'abandoned', label: isAr ? `غير مكتملة (${stats.activeCount})` : `Abandoned (${stats.activeCount})` },
              { key: 'contacted', label: isAr ? `تم التواصل (${stats.contactedCount})` : `Contacted (${stats.contactedCount})` },
              { key: 'recovered', label: isAr ? `تم الاسترداد (${stats.recoveredCount})` : `Recovered (${stats.recoveredCount})` },
              { key: 'dismissed', label: isAr ? 'مهملة' : 'Dismissed' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                'px-3 py-1.5 rounded-sm text-xs font-extrabold transition-all cursor-pointer border',
                statusFilter === tab.key
                  ? 'bg-[var(--text-main)] text-[var(--bg-main)] border-[var(--text-main)]'
                  : 'bg-[var(--bg-secondary)]/50 text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-main)]'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="p-16 text-center rounded-md border border-[var(--border-color)] bg-[var(--card-bg)]">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto text-[var(--text-main)] mb-3" />
          <p className="text-sm font-bold text-[var(--text-secondary)]">
            {isAr ? 'جاري تحميل السلات غير المكتملة...' : 'Loading abandoned carts...'}
          </p>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && filteredCarts.length === 0 && (
        <div className="p-14 text-center rounded-md border border-dashed border-[var(--border-color)] bg-[var(--card-bg)] space-y-2">
          <ShoppingBag className="h-10 w-10 mx-auto text-[var(--text-secondary)] opacity-40" />
          <h3 className="text-base font-black text-[var(--text-main)]">
            {carts.length === 0
              ? isAr
                ? 'مفيش سلات غير مكتملة حتى الآن'
                : 'No abandoned carts yet'
              : isAr
              ? 'مفيش نتائج مطابقة للبحث'
              : 'No matching carts found'}
          </h3>
          <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
            {isAr
              ? 'أول ما أي عميل يضيف منتجات ويدخل صفحة إتمام الطلب ويكتب اسمه أو رقمه وما يكملش الشراء، هيظهر هنا تلقائياً بكامل بياناته ومنتجاته.'
              : 'As soon as a customer adds items, enters checkout with their name or phone, and leaves without completing the purchase, they will appear here automatically with their full details.'}
          </p>
        </div>
      )}

      {/* Abandoned Cart Cards */}
      {!isLoading && filteredCarts.length > 0 && (
        <div className="space-y-4">
          {filteredCarts.map((cart) => {
            const meta = STATUS_META[cart.status || 'abandoned'] || STATUS_META.abandoned;
            const phoneDisplay = cart.phone || cart.whatsapp || '';
            const waDisplay = cart.whatsapp || cart.phone || '';
            const hasPhone = phoneDisplay.replace(/\D/g, '').length >= 8;
            const addressParts = [
              cart.governorateName,
              cart.cityName,
              cart.districtName,
              cart.street,
              cart.buildingNumber ? (isAr ? `عمارة ${cart.buildingNumber}` : `Bldg ${cart.buildingNumber}`) : '',
              cart.floor ? (isAr ? `الدور ${cart.floor}` : `Floor ${cart.floor}`) : '',
              cart.apartmentNumber ? (isAr ? `شقة ${cart.apartmentNumber}` : `Apt ${cart.apartmentNumber}`) : '',
            ].filter(Boolean);

            return (
              <div
                key={cart.id}
                className="rounded-md border border-[var(--border-color)] bg-[var(--card-bg)] overflow-hidden shadow-xs"
              >
                {/* Card Top Bar */}
                <div className="p-4 sm:px-5 bg-[var(--bg-secondary)]/50 border-b border-[var(--border-color)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className={cn('text-xs font-black px-2.5 py-1 rounded-xs border', meta.badgeClass)}>
                      {isAr ? meta.labelAr : meta.labelEn}
                    </span>
                    <span className="text-sm sm:text-base font-black text-[var(--text-main)] flex items-center gap-1.5">
                      <User className="h-4 w-4 text-[var(--text-secondary)]" />
                      <span>{cart.customerName || (isAr ? 'عميل بدون اسم' : 'Unnamed Customer')}</span>
                    </span>
                    <span className="text-xs text-[var(--text-secondary)] flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      <span>{formatRelativeTime(cart.lastActivityAt || cart.updatedAt, isAr)}</span>
                      <span className="hidden sm:inline opacity-70">
                        ({formatExactDate(cart.lastActivityAt || cart.updatedAt, isAr)})
                      </span>
                    </span>
                    {cart.recoveredOrderNumber && (
                      <span className="text-xs font-extrabold px-2 py-0.5 rounded-xs bg-emerald-600 text-white font-mono">
                        {isAr ? `طلب #${cart.recoveredOrderNumber}` : `Order #${cart.recoveredOrderNumber}`}
                      </span>
                    )}
                  </div>

                  {/* Primary Action Buttons: WhatsApp + Call + Copy Link */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleWhatsAppClick(cart)}
                      disabled={!hasPhone}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-[#25D366] hover:bg-[#1ebe5d] disabled:opacity-40 text-white text-xs font-black transition-all cursor-pointer shadow-2xs"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>{isAr ? 'تواصل واتساب برسالة جاهزة' : 'WhatsApp Follow-up'}</span>
                    </button>

                    {hasPhone && (
                      <a
                        href={`tel:${phoneDisplay}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-[var(--text-main)] text-[var(--bg-main)] hover:opacity-90 text-xs font-black transition-all shadow-2xs"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>{isAr ? 'اتصال' : 'Call'}</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyLink(cart)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-[var(--text-main)] text-[var(--text-main)] text-xs font-bold transition-all cursor-pointer"
                      title={isAr ? 'نسخ لينك استرجاع السلة' : 'Copy cart recovery link'}
                    >
                      {copiedId === cart.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="text-emerald-600">{isAr ? 'تم النسخ' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{isAr ? 'نسخ لينك السلة' : 'Copy Cart Link'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Card Body: Customer Details + Cart Products */}
                <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Left: Full Captured Customer Data */}
                  <div className="lg:col-span-5 space-y-3 text-xs">
                    <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
                      {isAr ? 'بيانات العميل المسحوبة' : 'Captured Customer Details'}
                    </h3>

                    <div className="p-3.5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5" /> {isAr ? 'الموبايل:' : 'Phone:'}
                        </span>
                        <span className="font-extrabold text-[var(--text-main)] font-mono" dir="ltr">
                          {phoneDisplay || (isAr ? 'لم يُكتب' : 'Not provided')}
                        </span>
                      </div>

                      {waDisplay && waDisplay !== phoneDisplay && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
                            <MessageCircle className="h-3.5 w-3.5" /> {isAr ? 'واتساب:' : 'WhatsApp:'}
                          </span>
                          <span className="font-extrabold text-[var(--text-main)] font-mono" dir="ltr">
                            {waDisplay}
                          </span>
                        </div>
                      )}

                      {cart.email && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
                            <Mail className="h-3.5 w-3.5" /> {isAr ? 'البريد:' : 'Email:'}
                          </span>
                          <span className="font-bold text-[var(--text-main)] truncate" dir="ltr">
                            {cart.email}
                          </span>
                        </div>
                      )}

                      <div className="flex items-start justify-between gap-2 pt-1.5 border-t border-[var(--border-color)]">
                        <span className="text-[var(--text-secondary)] flex items-center gap-1.5 flex-shrink-0">
                          <MapPin className="h-3.5 w-3.5" /> {isAr ? 'العنوان:' : 'Address:'}
                        </span>
                        <span className="font-bold text-[var(--text-main)] text-end leading-relaxed">
                          {addressParts.length > 0
                            ? addressParts.join(isAr ? '، ' : ', ')
                            : isAr
                            ? 'لم يُستكمل العنوان'
                            : 'Address not completed'}
                        </span>
                      </div>

                      {cart.landmark && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[var(--text-secondary)] flex-shrink-0">
                            {isAr ? 'علامة مميزة:' : 'Landmark:'}
                          </span>
                          <span className="font-semibold text-[var(--text-main)] text-end">{cart.landmark}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-color)]">
                        <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
                          <CreditCard className="h-3.5 w-3.5" /> {isAr ? 'الدفع المختار:' : 'Payment Method:'}
                        </span>
                        <span className="font-bold text-[var(--text-main)]">
                          {PAYMENT_LABELS[cart.paymentMethod || '']?.[locale] ||
                            cart.paymentMethod ||
                            PAYMENT_LABELS.cash_on_delivery[locale]}
                        </span>
                      </div>

                      {cart.currentStep !== undefined && cart.currentStep !== null && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">
                            {isAr ? 'آخر خطوة وصلها:' : 'Last Step Reached:'}
                          </span>
                          <span className="font-bold text-amber-700 dark:text-amber-400">
                            {STEP_LABELS[cart.currentStep]?.[locale] ||
                              (isAr ? `الخطوة ${cart.currentStep}` : `Step ${cart.currentStep}`)}
                          </span>
                        </div>
                      )}

                      {(cart.orderNotes || cart.giftMessage) && (
                        <div className="pt-2 border-t border-[var(--border-color)] space-y-1">
                          {cart.orderNotes && (
                            <p className="text-[var(--text-main)]">
                              <strong className="text-[var(--text-secondary)]">
                                {isAr ? 'ملاحظة العميل: ' : 'Customer Note: '}
                              </strong>
                              {cart.orderNotes}
                            </p>
                          )}
                          {cart.giftMessage && (
                            <p className="text-[var(--text-main)]">
                              <strong className="text-[var(--text-secondary)]">
                                {isAr ? 'رسالة الإهداء: ' : 'Gift Message: '}
                              </strong>
                              {cart.giftMessage}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Admin Internal Note */}
                    <div className="pt-1">
                      {editingNoteId === cart.id ? (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder={
                              isAr
                                ? 'اكتب ملاحظة داخلية (مثلاً: رد وهيكمل الطلب بليل)...'
                                : 'Add an internal follow-up note (e.g., will complete tonight)...'
                            }
                            className="flex-1 h-9 px-2.5 text-xs rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)]"
                          />
                          <Button size="sm" onClick={() => handleSaveNote(cart)} isLoading={busyId === cart.id}>
                            {isAr ? 'حفظ' : 'Save'}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setEditingNoteId(null)}>
                            {isAr ? 'إلغاء' : 'Cancel'}
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(cart.id);
                            setNoteDraft(cart.adminNotes || '');
                          }}
                          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-main)] cursor-pointer"
                        >
                          <StickyNote className="h-3.5 w-3.5" />
                          <span>
                            {cart.adminNotes
                              ? isAr
                                ? `ملاحظة: ${cart.adminNotes} (تعديل)`
                                : `Note: ${cart.adminNotes} (Edit)`
                              : isAr
                              ? '+ أضف ملاحظة متابعة داخلية'
                              : '+ Add internal follow-up note'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right: Products in the Abandoned Cart */}
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
                        {isAr
                          ? `المنتجات اللي كان هيشتريها (${cart.items?.length || 0})`
                          : `Cart Items (${cart.items?.length || 0})`}
                      </h3>
                      <span className="text-sm font-black text-[var(--text-main)]">
                        {isAr ? 'الإجمالي: ' : 'Total: '}
                        {formatPrice(cart.total || cart.subtotal || 0, 'EGP', locale)}
                      </span>
                    </div>

                    <div className="divide-y divide-[var(--border-color)] border border-[var(--border-color)] rounded-sm">
                      {(cart.items || []).map((item, idx) => {
                        const pName =
                          typeof item.productName === 'object'
                            ? (isAr
                                ? item.productName?.ar || item.productName?.en
                                : item.productName?.en || item.productName?.ar) || (isAr ? 'منتج' : 'Product')
                            : String(item.productName || (isAr ? 'منتج' : 'Product'));
                        const slug =
                          typeof item.productSlug === 'object'
                            ? (isAr
                                ? item.productSlug?.ar || item.productSlug?.en
                                : item.productSlug?.en || item.productSlug?.ar) || item.productId
                            : item.productSlug || item.productId;
                        const snap = item.customizationSnapshot;
                        const lineTotal =
                          ((item.unitPrice || 0) + (item.customizationPrice || 0)) * (item.quantity || 1);

                        return (
                          <div key={item.id || idx} className="p-3 flex items-start gap-3">
                            <div className="relative w-14 h-14 rounded-xs overflow-hidden border border-[var(--border-color)] bg-[var(--bg-secondary)] flex-shrink-0">
                              {item.productImage ? (
                                <Image src={item.productImage} alt={pName} fill className="object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[var(--text-secondary)]">
                                  <Package className="h-5 w-5" />
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <Link
                                  href={`/${locale}/products/${encodeURIComponent(slug)}`}
                                  target="_blank"
                                  className="text-xs sm:text-sm font-extrabold text-[var(--text-main)] hover:underline inline-flex items-center gap-1"
                                >
                                  <span>{pName}</span>
                                  <ExternalLink className="h-3 w-3 opacity-60 flex-shrink-0" />
                                </Link>
                                <span className="text-xs font-black text-[var(--text-main)] flex-shrink-0">
                                  {formatPrice(lineTotal, 'EGP', locale)}
                                </span>
                              </div>

                              <p className="text-[11px] text-[var(--text-secondary)]">
                                {isAr ? 'الكمية:' : 'Qty:'}{' '}
                                <strong className="text-[var(--text-main)]">{item.quantity || 1}</strong> ·{' '}
                                {isAr ? 'سعر الوحدة:' : 'Unit price:'}{' '}
                                <strong className="text-[var(--text-main)]">
                                  {formatPrice((item.unitPrice || 0) + (item.customizationPrice || 0), 'EGP', locale)}
                                </strong>
                              </p>

                              {/* Selected Variants & Customization */}
                              {snap && (
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                  {snap.selectedAttributes && Object.keys(snap.selectedAttributes).length > 0 ? (
                                    Object.entries(snap.selectedAttributes).map(([k, v]) => (
                                      <span
                                        key={k}
                                        className="text-[10px] font-bold px-2 py-0.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-main)]"
                                      >
                                        {k}: {v}
                                      </span>
                                    ))
                                  ) : (
                                    <>
                                      {snap.selectedColor && (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                          {isAr ? 'اللون:' : 'Color:'} {snap.selectedColor}
                                        </span>
                                      )}
                                      {snap.selectedSize && (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                          {isAr ? 'المقاس:' : 'Size:'} {snap.selectedSize}
                                        </span>
                                      )}
                                      {snap.selectedMaterial && (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                          {isAr ? 'الخامة:' : 'Material:'} {snap.selectedMaterial}
                                        </span>
                                      )}
                                      {snap.selectedShape && (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                          {isAr ? 'الشكل:' : 'Shape:'} {snap.selectedShape}
                                        </span>
                                      )}
                                    </>
                                  )}
                                  {(snap.nameToEngrave || snap.customerText) && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-xs bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                                      {isAr ? 'نص التخصيص:' : 'Custom Text:'} {snap.nameToEngrave || snap.customerText}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Totals & Status Footer Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                      <div className="flex flex-wrap items-center gap-3 text-[var(--text-secondary)]">
                        <span>
                          {isAr ? 'المنتجات:' : 'Items:'}{' '}
                          <strong className="text-[var(--text-main)]">
                            {formatPrice(cart.subtotal || 0, 'EGP', locale)}
                          </strong>
                        </span>
                        <span>
                          {isAr ? 'الشحن:' : 'Shipping:'}{' '}
                          <strong className="text-[var(--text-main)]">
                            {cart.shippingFee
                              ? formatPrice(cart.shippingFee, 'EGP', locale)
                              : isAr
                              ? 'مجاني'
                              : 'Free'}
                          </strong>
                        </span>
                        {!!cart.discountAmount && cart.discountAmount > 0 && (
                          <span className="text-emerald-600 font-bold">
                            {isAr ? `خصم (${cart.couponCode}):` : `Discount (${cart.couponCode}):`} -
                            {formatPrice(cart.discountAmount, 'EGP', locale)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {convertConfirmId === cart.id ? (
                          <div className="inline-flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-xs border border-emerald-300 dark:border-emerald-700">
                            <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                              {isAr ? 'نقل لطلبات اليوم؟' : "Move to Today's Orders?"}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleConvertToOrder(cart)}
                              disabled={busyId === cart.id}
                              className="px-2.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold rounded-xs cursor-pointer disabled:opacity-50"
                            >
                              {busyId === cart.id
                                ? isAr
                                  ? 'جاري النقل...'
                                  : 'Moving...'
                                : isAr
                                ? 'تأكيد ونقل'
                                : 'Confirm & Move'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConvertConfirmId(null)}
                              className="px-1.5 py-0.5 text-[11px] font-bold text-[var(--text-secondary)] cursor-pointer"
                            >
                              {isAr ? 'إلغاء' : 'Cancel'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteConfirmId(null);
                              setConvertConfirmId(cart.id);
                            }}
                            disabled={busyId === cart.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xs bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer shadow-2xs transition-colors"
                            title={
                              isAr
                                ? 'تحويل السلة إلى طلب حقيقي ونقله بالكامل إلى طلبات اليوم'
                                : "Convert cart to a real order and move it to Today's Orders"
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>
                              {cart.status === 'recovered'
                                ? isAr
                                  ? 'نقل لطلبات اليوم'
                                  : "Move to Today's Orders"
                                : isAr
                                ? 'تم الشراء (نقل لطلبات اليوم)'
                                : "Purchased (Move to Today's Orders)"}
                            </span>
                          </button>
                        )}
                        {cart.status !== 'dismissed' && cart.status !== 'recovered' && (
                          <button
                            type="button"
                            onClick={() => updateCartStatus(cart, 'dismissed')}
                            disabled={busyId === cart.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xs border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-main)] text-[11px] font-bold cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>{isAr ? 'إهمال' : 'Dismiss'}</span>
                          </button>
                        )}

                        {deleteConfirmId === cart.id ? (
                          <div className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-950/40 px-2 py-1 rounded-xs border border-red-200 dark:border-red-800">
                            <button
                              type="button"
                              onClick={() => handleDelete(cart.id)}
                              disabled={busyId === cart.id}
                              className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-bold rounded-xs cursor-pointer"
                            >
                              {isAr ? 'تأكيد الحذف' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(null)}
                              className="px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] cursor-pointer"
                            >
                              {isAr ? 'إلغاء' : 'Cancel'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(cart.id)}
                            className="p-1.5 text-[var(--text-secondary)] hover:text-red-500 transition-colors cursor-pointer"
                            title={isAr ? 'حذف السجل' : 'Delete record'}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
