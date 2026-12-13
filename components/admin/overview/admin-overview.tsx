'use client';
import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  ShoppingCart,
  Package,
  Users,
  TrendingUp,
  ArrowRight,
  Plus,
  RefreshCw,
  Loader2,
  Eye,
  BarChart3,
  Bell,
  Calendar,
  Sparkles,
  Truck,
  Wallet,
  Banknote,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatPrice } from '@/lib/utils';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { collection, getDocs } from 'firebase/firestore';
import { getCachedData, setCachedData } from '@/lib/cache/admin-cache';
import {
  TRAFFIC_SOURCE_KEYS,
  TRAFFIC_SOURCE_META,
  getCairoDateString,
  type TrafficSourceKey,
} from '@/lib/analytics/sources';
import { SourceBrandIcon } from '@/components/admin/analytics/admin-analytics-client';
import {
  buildProductCostMap,
  computeOrderFinancials,
  isRevenueEligibleOrder,
  roundMoney,
} from '@/lib/orders/financials';
import type { Locale, Order } from '@/types';

interface OverviewMetrics {
  /** Total product sales EXCLUDING shipping fees */
  totalProductSales: number;
  /** Today's product sales EXCLUDING shipping fees */
  todayProductSales: number;
  /** Total net profit = totalProductSales - totalCost */
  totalNetProfit: number;
  /** Today's net profit */
  todayNetProfit: number;
  /** Total COGS */
  totalCost: number;
  /** Profit margin percentage */
  profitMarginPct: number;
  /** Separate courier shipping fees (NOT in sales) */
  totalShippingFees: number;
  todayShippingFees: number;
  todayOrdersCount: number;
  ordersCount: number;
  productsCount: number;
  customersCount: number;
  pendingCount: number;
}

interface EnrichedRecentOrder extends Order {
  _productSales: number;
  _netProfit: number;
  _shippingAmount: number;
  _shippingFeePaid: boolean;
  _depositPaid: boolean;
  _depositAmount: number;
  _remainingAmountDue: number;
  _hasCostData: boolean;
}

interface TrafficSnapshot {
  todayDate: string;
  selectedDate: string;
  selectedViews: number;
  selectedUniques: number;
  todayViews: number;
  totalViews: number;
  totalUniques: number;
  sources: Record<TrafficSourceKey, number>;
}

const STATUS_CONFIG: Record<string, { label: { ar: string; en: string }; variant: 'default' | 'success' | 'warning' | 'info' | 'danger' }> = {
  new: { label: { ar: 'جديد', en: 'New' }, variant: 'warning' },
  pending: { label: { ar: 'جديد', en: 'Pending' }, variant: 'warning' },
  confirmed: { label: { ar: 'مؤكد', en: 'Confirmed' }, variant: 'info' },
  preparing: { label: { ar: 'جاري التحضير', en: 'Preparing' }, variant: 'info' },
  shipped: { label: { ar: 'تم الشحن', en: 'Shipped' }, variant: 'default' },
  delivered: { label: { ar: 'تم التسليم', en: 'Delivered' }, variant: 'success' },
  cancelled: { label: { ar: 'ملغي', en: 'Cancelled' }, variant: 'danger' },
};

export function AdminOverview({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const numLocale = isAr ? 'ar-EG' : 'en-US';
  const CACHE_KEY = 'admin_overview_metrics_v3';
  const cached = getCachedData<{ metrics: OverviewMetrics; recentOrders: EnrichedRecentOrder[] }>(CACHE_KEY);

  const [metrics, setMetrics] = useState<OverviewMetrics>(
    cached?.metrics || {
      totalProductSales: 0,
      todayProductSales: 0,
      totalNetProfit: 0,
      todayNetProfit: 0,
      totalCost: 0,
      profitMarginPct: 0,
      totalShippingFees: 0,
      todayShippingFees: 0,
      todayOrdersCount: 0,
      ordersCount: 0,
      productsCount: 0,
      customersCount: 0,
      pendingCount: 0,
    }
  );
  const [recentOrders, setRecentOrders] = useState<EnrichedRecentOrder[]>(cached?.recentOrders || []);
  const [isLoading, setIsLoading] = useState(!cached);

  const todayStr = useMemo(() => getCairoDateString(), []);
  const [trafficDate, setTrafficDate] = useState(todayStr);
  const [traffic, setTraffic] = useState<TrafficSnapshot | null>(null);
  const [trafficLoading, setTrafficLoading] = useState(true);

  const fetchTraffic = async (dateStr: string) => {
    setTrafficLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch(`/api/admin/analytics?date=${encodeURIComponent(dateStr)}&days=7`, {
        cache: 'no-store',
        headers,
      });
      if (res.ok) {
        const j = await res.json();
        if (j?.success) {
          setTraffic({
            todayDate: j.todayDate,
            selectedDate: j.selectedDate,
            selectedViews: Number(j.selectedDay?.totalViews) || 0,
            selectedUniques: Number(j.selectedDay?.uniqueVisitors) || 0,
            todayViews: Number(j.today?.totalViews) || 0,
            totalViews: Number(j.totals?.totalViews) || 0,
            totalUniques: Number(j.totals?.totalUniqueVisitors) || 0,
            sources: j.selectedDay?.sources || ({} as Record<TrafficSourceKey, number>),
          });
        }
      }
    } catch {} finally {
      setTrafficLoading(false);
    }
  };

  const fetchLiveMetrics = async (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    try {
      let allOrders: any[] = [];
      try {
        const headers = await getAdminAuthHeaders();
        const res = await fetch('/api/orders', { cache: 'no-store', headers });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.orders) && !json.fallbackToClient) {
            allOrders = json.orders;
          }
        }
      } catch {}

      if (allOrders.length === 0) {
        try {
          const targetDb = adminAuth.currentUser ? adminClientDb : db;
          const ordersSnap = await getDocs(collection(targetDb, 'orders'));
          allOrders = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        } catch {}
      }

      const productsSnap = await getDocs(collection(db, 'products'));
      const productCostMap = buildProductCostMap(
        productsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }))
      );

      let totalProductSales = 0;
      let todayProductSales = 0;
      let totalNetProfit = 0;
      let todayNetProfit = 0;
      let totalCost = 0;
      let totalShippingFees = 0;
      let todayShippingFees = 0;
      let todayCount = 0;
      let pending = 0;
      const uniqueCustomers = new Set<string>();

      allOrders.forEach((data) => {
        const eligible = isRevenueEligibleOrder(data.status);
        const fin = computeOrderFinancials(data, productCostMap);
        if (eligible) {
          totalProductSales += fin.productSales;
          totalCost += fin.totalCost;
          totalNetProfit += fin.netProfit;
          totalShippingFees += fin.shippingAmount;
        }
        if (data.createdAt && getCairoDateString(new Date(data.createdAt)) === todayStr && eligible) {
          todayProductSales += fin.productSales;
          todayNetProfit += fin.netProfit;
          todayShippingFees += fin.shippingAmount;
          todayCount += 1;
        }
        if (data.status === 'new' || data.status === 'confirmed' || data.status === 'preparing') {
          pending += 1;
        }
        if (data.shippingAddress?.phone) uniqueCustomers.add(data.shippingAddress.phone);
        else if (data.phone) uniqueCustomers.add(data.phone);
        else if (data.customerId) uniqueCustomers.add(data.customerId);
      });

      const ordersList: EnrichedRecentOrder[] = [...allOrders]
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
        .slice(0, 6)
        .map((ord) => {
          const fin = computeOrderFinancials(ord, productCostMap);
          return {
            ...(ord as Order),
            _productSales: fin.productSales,
            _netProfit: fin.netProfit,
            _shippingAmount: fin.shippingAmount,
            _shippingFeePaid: fin.shippingFeePaid,
            _depositPaid: fin.depositPaid,
            _depositAmount: fin.depositAmount,
            _remainingAmountDue: fin.remainingAmountDue,
            _hasCostData: fin.hasCostData,
          };
        });

      const roundedSales = roundMoney(totalProductSales);
      const roundedProfit = roundMoney(totalNetProfit);
      const nextMetrics: OverviewMetrics = {
        totalProductSales: roundedSales,
        todayProductSales: roundMoney(todayProductSales),
        totalNetProfit: roundedProfit,
        todayNetProfit: roundMoney(todayNetProfit),
        totalCost: roundMoney(totalCost),
        profitMarginPct: roundedSales > 0 ? Math.round((roundedProfit / roundedSales) * 1000) / 10 : 0,
        totalShippingFees: roundMoney(totalShippingFees),
        todayShippingFees: roundMoney(todayShippingFees),
        todayOrdersCount: todayCount,
        ordersCount: allOrders.length,
        productsCount: productsSnap.size,
        customersCount: uniqueCustomers.size,
        pendingCount: pending,
      };
      setMetrics(nextMetrics);
      setRecentOrders(ordersList);
      setCachedData(CACHE_KEY, { metrics: nextMetrics, recentOrders: ordersList });
    } catch (err) {
      console.warn('Firestore live metrics fetch warning:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveMetrics(!!cached);
    fetchTraffic(trafficDate);
  }, []);

  const topSourcesList = useMemo(() => {
    const src = traffic?.sources || ({} as Record<TrafficSourceKey, number>);
    const total = Object.values(src).reduce((a, b) => a + (Number(b) || 0), 0);
    const featured: TrafficSourceKey[] = ['tiktok', 'facebook', 'instagram', 'google', 'whatsapp', 'app', 'direct'];
    return featured.map((k) => {
      const count = Number(src[k]) || 0;
      return {
        key: k,
        meta: TRAFFIC_SOURCE_META[k],
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    });
  }, [traffic]);

  return (
    <div className="space-y-6 select-none">
      {/* Executive Luxury Hero Command Header */}
      <div className="relative overflow-hidden rounded-xl bg-[#09090B] text-white border border-white/10 p-5 sm:p-6 shadow-xl">
        <div className="absolute -top-16 -end-16 w-56 h-56 rounded-full bg-[#D4AF37]/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -start-16 w-48 h-48 rounded-full bg-white/5 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E8C868] text-[10px] font-extrabold uppercase tracking-wider mb-2">
              <Sparkles className="h-3 w-3" />
              <span>{isAr ? 'لوحة جيفورا التنفيذية' : 'GIVORA EXECUTIVE PANEL'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              {isAr ? 'ملخص أداء متجر جيفورا اليوم' : 'Givora Executive Dashboard'}
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              {isAr
                ? 'متابعة حية للزيارات، مصادر العملاء، والطلبات الواردة لحظة بلحظة'
                : 'Live visitors, traffic attribution, and real-time orders'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                fetchLiveMetrics(false);
                fetchTraffic(trafficDate);
              }}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading || trafficLoading ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث' : 'Sync'}</span>
            </button>
            <Link
              href={`/${locale}/admin/products/new`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-white text-neutral-950 hover:bg-neutral-100 text-xs font-extrabold transition-colors shadow-sm"
            >
              <Plus className="h-4 w-4" />
              <span>{isAr ? 'إضافة منتج' : 'New Product'}</span>
            </Link>
          </div>
        </div>

        {/* Live Hero Metrics Strip — Net Profit + Ex-Shipping Sales */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-5 gap-3 mt-5 pt-5 border-t border-white/10">
          <Link href={`/${locale}/admin/analytics`} className="col-span-2 lg:col-span-1 p-3.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/20 border border-emerald-400/35 transition-colors">
            <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
              <span>{isAr ? 'صافي الربح الإجمالي' : 'Total Net Profit'}</span>
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-emerald-300 mt-1.5 truncate">
              {isLoading ? '...' : formatPrice(metrics.totalNetProfit, 'EGP', locale)}
            </p>
            <p className="text-[10px] text-emerald-200/90 font-bold mt-0.5 truncate">
              {isAr
                ? `اليوم: ${formatPrice(metrics.todayNetProfit, 'EGP', locale)} • هامش ${metrics.profitMarginPct}%`
                : `Today: ${formatPrice(metrics.todayNetProfit, 'EGP', locale)} • ${metrics.profitMarginPct}% margin`}
            </p>
          </Link>

          <Link href={`/${locale}/admin/orders`} className="p-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors">
            <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400">
              <span>{isAr ? 'مبيعات المنتجات (بدون الشحن)' : 'Product Sales (Ex. Ship)'}</span>
              <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-white mt-1.5 truncate">
              {isLoading ? '...' : formatPrice(metrics.totalProductSales, 'EGP', locale)}
            </p>
            <p className="text-[10px] text-neutral-400 font-semibold mt-0.5 truncate">
              {isAr
                ? `شحن منفصل: ${formatPrice(metrics.totalShippingFees, 'EGP', locale)}`
                : `Shipping (excl.): ${formatPrice(metrics.totalShippingFees, 'EGP', locale)}`}
            </p>
          </Link>

          <Link href={`/${locale}/admin/orders?tab=today`} className="p-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors">
            <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400">
              <span>{isAr ? 'طلبات اليوم' : "Today's Orders"}</span>
              <ShoppingCart className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <p className="text-2xl font-black font-mono text-white mt-1.5">
              {isLoading ? '...' : metrics.todayOrdersCount.toLocaleString(numLocale)}
            </p>
            <p className="text-[10px] text-emerald-400 font-bold mt-0.5 truncate">
              {formatPrice(metrics.todayProductSales, 'EGP', locale)} {isAr ? 'بدون شحن' : 'ex-ship'}
            </p>
          </Link>

          <Link href={`/${locale}/admin/analytics`} className="p-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors">
            <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400">
              <span>{isAr ? 'زيارات اليوم' : "Today's Visits"}</span>
              <Eye className="h-3.5 w-3.5 text-[#E8C868]" />
            </div>
            <p className="text-2xl font-black font-mono text-white mt-1.5">
              {trafficLoading && !traffic ? '...' : (traffic?.todayViews || 0).toLocaleString(numLocale)}
            </p>
            <p className="text-[10px] text-[#E8C868] font-bold mt-0.5">
              {isAr
                ? `الإجمالي: ${(traffic?.totalViews || 0).toLocaleString('ar-EG')} زيارة`
                : `Total: ${(traffic?.totalViews || 0).toLocaleString('en-US')} visits`}
            </p>
          </Link>

          <Link href={`/${locale}/admin/products`} className="p-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors">
            <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400">
              <span>{isAr ? 'المنتجات والعملاء' : 'Products & Customers'}</span>
              <Package className="h-3.5 w-3.5 text-amber-400" />
            </div>
            <p className="text-2xl font-black font-mono text-white mt-1.5">
              {isLoading ? '...' : metrics.productsCount.toLocaleString(numLocale)}
            </p>
            <p className="text-[10px] text-neutral-400 font-semibold mt-0.5 truncate">
              {isAr
                ? `${metrics.ordersCount} طلب • ${metrics.pendingCount} قيد التجهيز`
                : `${metrics.ordersCount} orders • ${metrics.pendingCount} active`}
            </p>
          </Link>
        </div>
      </div>

      {/* Live Traffic Sources Breakdown Widget (with Quick Date Picker!) */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-main)] flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#D4AF37]" />
              <span>
                {isAr
                  ? 'مصادر الزيارات (تيك توك • فيسبوك • إنستجرام • جوجل)'
                  : 'Traffic Sources (TikTok • Facebook • Instagram • Google)'}
              </span>
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {isAr
                ? `${traffic?.selectedViews.toLocaleString('ar-EG') || 0} مشاهدة • ${traffic?.selectedUniques.toLocaleString('ar-EG') || 0} زائر فريد في يوم ${trafficDate}`
                : `${traffic?.selectedViews.toLocaleString('en-US') || 0} views • ${traffic?.selectedUniques.toLocaleString('en-US') || 0} unique visitors on ${trafficDate}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-xs font-bold text-[var(--text-main)] cursor-pointer">
              <Calendar className="h-3.5 w-3.5 text-[#D4AF37]" />
              <input
                type="date"
                value={trafficDate}
                max={todayStr}
                onChange={(e) => {
                  if (e.target.value) {
                    setTrafficDate(e.target.value);
                    fetchTraffic(e.target.value);
                  }
                }}
                className="bg-transparent font-mono text-xs font-bold focus:outline-none cursor-pointer"
              />
            </label>
            <Link
              href={`/${locale}/admin/analytics`}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-extrabold hover:opacity-90"
            >
              <span>{isAr ? 'تحليلات مفصّلة' : 'Detailed Analytics'}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {topSourcesList.map((s) => (
            <Link
              key={s.key}
              href={`/${locale}/admin/analytics`}
              className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/60 hover:border-[#D4AF37]/60 transition-all flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${s.meta.bgClass} ${s.meta.textClass} ${s.meta.borderClass}`}
                >
                  <SourceBrandIcon source={s.key} className="h-3.5 w-3.5" />
                </span>
                <span className="text-[10px] font-mono font-bold text-[var(--text-secondary)]">
                  {s.pct}%
                </span>
              </div>
              <div>
                <p className="text-lg font-black font-mono text-[var(--text-main)] leading-none">
                  {s.count.toLocaleString(numLocale)}
                </p>
                <p className="text-[11px] font-bold text-[var(--text-secondary)] mt-1 truncate">
                  {isAr ? s.meta.labelAr : s.meta.labelEn}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Quick Actions Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Link
          href={`/${locale}/admin/finance`}
          className="col-span-2 sm:col-span-1 p-4 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/8 hover:border-[#D4AF37] transition-all flex items-center gap-3 shadow-xs"
        >
          <div className="w-9 h-9 rounded-md bg-[#D4AF37]/20 text-[#9A7A14] dark:text-[#E8C868] flex items-center justify-center shrink-0">
            <Wallet className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[var(--text-main)] truncate">
              {isAr ? 'الجرد والمالية' : 'Smart Audit'}
            </p>
            <p className="text-[10px] text-[var(--text-secondary)] truncate">
              {isAr ? 'رأس المال والشركاء' : 'Capital & partners'}
            </p>
          </div>
        </Link>

        <Link
          href={`/${locale}/admin/orders?tab=today`}
          className="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-neutral-900 dark:hover:border-white transition-all flex items-center gap-3 shadow-xs"
        >
          <div className="w-9 h-9 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShoppingCart className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[var(--text-main)] truncate">
              {isAr ? 'طلبات اليوم' : "Today's Orders"}
            </p>
            <p className="text-[10px] text-[var(--text-secondary)] truncate">
              {isAr ? 'متابعة وتأكيد' : 'Review & confirm'}
            </p>
          </div>
        </Link>

        <Link
          href={`/${locale}/admin/notifications`}
          className="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-neutral-900 dark:hover:border-white transition-all flex items-center gap-3 shadow-xs"
        >
          <div className="w-9 h-9 rounded-md bg-[#D4AF37]/15 text-[#B59224] dark:text-[#E8C868] flex items-center justify-center shrink-0">
            <Bell className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[var(--text-main)] truncate">
              {isAr ? 'إرسال إشعار' : 'Send Notification'}
            </p>
            <p className="text-[10px] text-[var(--text-secondary)] truncate">
              {isAr ? 'عروض للعملاء' : 'Customer offers'}
            </p>
          </div>
        </Link>

        <Link
          href={`/${locale}/admin/products`}
          className="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-neutral-900 dark:hover:border-white transition-all flex items-center gap-3 shadow-xs"
        >
          <div className="w-9 h-9 rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Package className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[var(--text-main)] truncate">
              {isAr ? 'المنتجات والروابط' : 'Products & Links'}
            </p>
            <p className="text-[10px] text-[var(--text-secondary)] truncate">
              {isAr ? 'إدارة الكتالوج' : 'Manage catalog'}
            </p>
          </div>
        </Link>

        <Link
          href={`/${locale}/admin/shipping`}
          className="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-neutral-900 dark:hover:border-white transition-all flex items-center gap-3 shadow-xs"
        >
          <div className="w-9 h-9 rounded-md bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
            <Truck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[var(--text-main)] truncate">
              {isAr ? 'شحن المحافظات' : 'Shipping Zones'}
            </p>
            <p className="text-[10px] text-[var(--text-secondary)] truncate">
              {isAr ? 'أسعار التوصيل' : 'Delivery rates'}
            </p>
          </div>
        </Link>
      </div>

      {/* Recent Live Orders Table */}
      <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-color)] flex items-center justify-between">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
              {isAr ? 'أحدث الطلبات الواردة' : 'Recent Live Orders'}
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {isAr ? 'تحديث مباشر من المتجر والتطبيق' : 'Real-time updates'}
            </p>
          </div>
          <Link
            href={`/${locale}/admin/orders`}
            className="text-xs font-bold text-[var(--text-main)] hover:underline flex items-center gap-1"
          >
            <span>{isAr ? 'عرض الكل' : 'View All'}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </Link>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-[var(--text-secondary)] text-xs">
            <Loader2 className="h-5 w-5 animate-spin me-2" />
            <span>{isAr ? 'جاري تحميل أحدث الطلبات...' : 'Loading orders...'}</span>
          </div>
        ) : recentOrders.length === 0 ? (
          <div className="py-14 px-4 text-center text-[var(--text-secondary)]">
            <ShoppingCart className="h-9 w-9 mx-auto mb-2.5 opacity-30 stroke-1" />
            <p className="text-sm font-bold text-[var(--text-main)]">
              {isAr ? 'لا توجد طلبات واردة حتى الآن' : 'No customer orders recorded yet'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                <tr>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? 'رقم الطلب' : 'Order ID'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? 'العميل' : 'Customer'}</th>
                  <th className="py-3 px-4 text-start font-bold hidden sm:table-cell">{isAr ? 'المحافظة' : 'Governorate'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? 'مبيعات المنتجات' : 'Product Sales'}</th>
                  <th className="py-3 px-4 text-start font-bold hidden md:table-cell">{isAr ? 'صافي الربح' : 'Net Profit'}</th>
                  <th className="py-3 px-4 text-start font-bold hidden lg:table-cell">{isAr ? 'الشحن والديبوزت' : 'Shipping & Deposit'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-3 px-4 text-end font-bold">{isAr ? 'الإجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {recentOrders.map((ord) => {
                  const statusConf = STATUS_CONFIG[ord.status] || STATUS_CONFIG.pending;
                  const ordCode = ord.orderNumber || ord.id.substring(0, 8);
                  return (
                    <tr key={ord.id} className="hover:bg-[var(--bg-secondary)]/60 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[var(--text-main)]">
                        #{ordCode}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[var(--text-main)]">
                        {(ord as any).customerName || ord.shippingAddress?.fullName || (isAr ? 'عميل متجر' : 'Client')}
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)] hidden sm:table-cell">
                        {(ord as any).governorateName || ord.shippingAddress?.governorate || ord.shippingAddress?.city || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-extrabold text-[var(--text-main)]">
                          {formatPrice(ord._productSales ?? (ord.subtotal || ord.total || 0), 'EGP', locale)}
                        </div>
                        {ord._shippingAmount > 0 && (
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            + {formatPrice(ord._shippingAmount, 'EGP', locale)} {isAr ? 'شحن' : 'ship'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell">
                        <span className={`font-mono font-extrabold ${(ord._netProfit ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                          {formatPrice(ord._netProfit ?? 0, 'EGP', locale)}
                        </span>
                        {!ord._hasCostData && (
                          <div className="text-[9px] text-amber-600 dark:text-amber-400">
                            {isAr ? 'بدون تكلفة مسجلة' : 'no cost set'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 hidden lg:table-cell">
                        <div className="flex flex-wrap gap-1">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              ord._shippingFeePaid
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {ord._shippingFeePaid ? <CheckCircle2 className="h-2.5 w-2.5" /> : <Clock className="h-2.5 w-2.5" />}
                            {ord._shippingFeePaid
                              ? (isAr ? 'الشحن محوّل' : 'Ship Paid')
                              : (isAr ? 'الشحن عند الاستلام' : 'Ship COD')}
                          </span>
                          {ord._depositPaid && ord._depositAmount > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-500/12 text-sky-700 dark:text-sky-400">
                              <Banknote className="h-2.5 w-2.5" />
                              {isAr ? `ديبوزت ${ord._depositAmount}` : `Dep ${ord._depositAmount}`}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant={statusConf.variant} size="sm">
                          {statusConf.label[locale]}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-end">
                        <Link
                          href={`/${locale}/admin/orders?order=${encodeURIComponent(ordCode)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-[var(--bg-secondary)] hover:bg-neutral-950 hover:text-white dark:hover:bg-white dark:hover:text-neutral-950 font-bold text-[var(--text-main)] transition-colors"
                        >
                          {isAr ? 'فتح' : 'Open'}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
