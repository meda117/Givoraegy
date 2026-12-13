'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Users,
  Eye,
  Smartphone,
  Monitor,
  Globe,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Link2,
  Check,
  Copy,
  Clock,
  Flame,
  Sparkles,
  DollarSign,
  Wallet,
  Truck,
  Package,
  ShoppingBag,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatPrice } from '@/lib/utils';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import {
  TRAFFIC_SOURCE_KEYS,
  TRAFFIC_SOURCE_META,
  getCairoDateString,
  shiftDateString,
  type TrafficSourceKey,
} from '@/lib/analytics/sources';
import type { Locale } from '@/types';

interface DayData {
  date: string;
  totalViews: number;
  uniqueVisitors: number;
  sources: Record<TrafficSourceKey, number>;
  sourceUniques: Record<TrafficSourceKey, number>;
  devices: { app: number; mobile: number; desktop: number };
  hourly: Array<{ hour: number; label: string; views: number }>;
  topProducts: Array<{ slugKey: string; views: number }>;
  updatedAt: string;
}

interface ProfitSummaryBucket {
  ordersCount: number;
  itemsSold: number;
  productSales: number;
  shippingFeesTotal: number;
  totalCost: number;
  netProfit: number;
  profitMarginPct: number;
  collectedDeposits: number;
  collectedShipping: number;
  remainingCod: number;
  ordersMissingCost: number;
}

interface OrderProfitRow {
  id: string;
  orderNumber: string;
  createdAt: string;
  date: string;
  customerName: string;
  status: string;
  itemsCount: number;
  productSales: number;
  shippingAmount: number;
  shippingFeePaid: boolean;
  depositPaid: boolean;
  depositAmount: number;
  remainingProductDue: number;
  remainingAmountDue: number;
  totalCost: number;
  netProfit: number;
  profitMarginPct: number;
  hasCostData: boolean;
}

interface ProductProfitRow {
  key: string;
  nameAr: string;
  nameEn: string;
  unitsSold: number;
  sales: number;
  cost: number;
  netProfit: number;
  profitMarginPct: number;
}

interface AnalyticsPayload {
  success: boolean;
  todayDate: string;
  selectedDate: string;
  selectedDay: DayData;
  today: DayData;
  yesterday: DayData;
  dailySeries: Array<{
    date: string;
    totalViews: number;
    uniqueVisitors: number;
    sources: Record<TrafficSourceKey, number>;
    ordersCount?: number;
    productSales?: number;
    totalCost?: number;
    netProfit?: number;
    shippingFeesTotal?: number;
  }>;
  availableDates: string[];
  totals: {
    totalViews: number;
    totalUniqueVisitors: number;
    sumDailyUniques: number;
    sources: Record<TrafficSourceKey, number>;
    sourceUniques: Record<TrafficSourceKey, number>;
    devices: { app: number; mobile: number; desktop: number };
    firstDate: string;
    updatedAt: string;
  };
  financials?: {
    today: ProfitSummaryBucket;
    yesterday: ProfitSummaryBucket;
    selectedDay: ProfitSummaryBucket;
    totals: ProfitSummaryBucket;
    selectedDayOrders: OrderProfitRow[];
    recentOrders: OrderProfitRow[];
    topProductsSelectedDay: ProductProfitRow[];
    topProductsAllTime: ProductProfitRow[];
  };
}

export function SourceBrandIcon({ source, className = 'h-4 w-4' }: { source: TrafficSourceKey; className?: string }) {
  switch (source) {
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c5.05-.5 9-4.76 9-9.95z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
        </svg>
      );
    case 'google':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2m5.81 13.97c-.25.7-1.44 1.34-1.99 1.42-.52.08-1.18.11-1.91-.12-.44-.14-1.01-.33-1.74-.65-3.06-1.32-5.06-4.42-5.21-4.63-.15-.2-1.24-1.65-1.24-3.15s.79-2.23 1.07-2.54c.28-.3.61-.38.81-.38h.59c.19 0 .44-.07.69.53.25.61.86 2.11.94 2.26.08.15.13.33.03.53-.1.2-.15.33-.3.51-.15.18-.32.4-.46.53-.15.15-.31.32-.13.62.18.3.79 1.3 1.7 2.11 1.17 1.04 2.15 1.36 2.45 1.52.3.15.48.13.66-.08.18-.2.76-.89.96-1.19.2-.3.41-.25.69-.15.28.1 1.78.84 2.08.99.3.15.51.23.58.36.08.13.08.74-.17 1.44z" />
        </svg>
      );
    case 'app':
      return <Smartphone className={className} />;
    default:
      return <Globe className={className} />;
  }
}

function formatDateLabel(dateStr: string, locale: Locale): string {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

function formatShortDay(dateStr: string): string {
  const parts = dateStr.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateStr;
}

export function AdminAnalyticsClient({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const numLocale = isAr ? 'ar-EG' : 'en-US';
  const todayDefault = useMemo(() => getCairoDateString(), []);

  const [selectedDate, setSelectedDate] = useState(todayDefault);
  const [viewMode, setViewMode] = useState<'day' | 'all_time'>('day');
  const [chartRange, setChartRange] = useState<14 | 30>(14);
  const [profitDetailTab, setProfitDetailTab] = useState<'orders' | 'products'>('orders');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Quick UTM Link Builder state
  const [utmTargetUrl, setUtmTargetUrl] = useState(`https://www.givoraegy.com/${locale}`);
  const [utmSource, setUtmSource] = useState<'tiktok' | 'facebook' | 'instagram' | 'google' | 'whatsapp'>('tiktok');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [copiedUtm, setCopiedUtm] = useState(false);

  const loadAnalytics = useCallback(
    async (dateToLoad: string, daysCount: number) => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const headers = await getAdminAuthHeaders();
        const res = await fetch(
          `/api/admin/analytics?date=${encodeURIComponent(dateToLoad)}&days=${daysCount}`,
          { cache: 'no-store', headers }
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || (isAr ? 'تعذر تحميل إحصائيات الزيارات' : 'Failed to load traffic analytics'));
        }
        setData(json);
      } catch (err: any) {
        setErrorMsg(err?.message || (isAr ? 'تعذر تحميل إحصائيات الزيارات' : 'Failed to load traffic analytics'));
      } finally {
        setIsLoading(false);
      }
    },
    [isAr]
  );

  useEffect(() => {
    loadAnalytics(selectedDate, chartRange);
  }, [selectedDate, chartRange, loadAnalytics]);

  const todayDate = data?.todayDate || todayDefault;
  const yesterdayDate = shiftDateString(todayDate, -1);

  const activeSources =
    viewMode === 'all_time'
      ? data?.totals.sources || ({} as Record<TrafficSourceKey, number>)
      : data?.selectedDay.sources || ({} as Record<TrafficSourceKey, number>);

  const activeSourceUniques =
    viewMode === 'all_time'
      ? data?.totals.sourceUniques || ({} as Record<TrafficSourceKey, number>)
      : data?.selectedDay.sourceUniques || ({} as Record<TrafficSourceKey, number>);

  const activeDevices =
    viewMode === 'all_time'
      ? data?.totals.devices || { app: 0, mobile: 0, desktop: 0 }
      : data?.selectedDay.devices || { app: 0, mobile: 0, desktop: 0 };

  const activeTotalViews =
    viewMode === 'all_time' ? data?.totals.totalViews || 0 : data?.selectedDay.totalViews || 0;
  const activeUniqueVisitors =
    viewMode === 'all_time'
      ? data?.totals.totalUniqueVisitors || 0
      : data?.selectedDay.uniqueVisitors || 0;

  const sortedSources = useMemo(() => {
    const totalSum = Object.values(activeSources).reduce((s, n) => s + (Number(n) || 0), 0);
    return TRAFFIC_SOURCE_KEYS.map((key) => {
      const views = Number(activeSources[key]) || 0;
      const uniques = Number(activeSourceUniques[key]) || 0;
      const pct = totalSum > 0 ? Math.round((views / totalSum) * 100) : 0;
      return {
        key,
        meta: TRAFFIC_SOURCE_META[key],
        views,
        uniques,
        pct,
      };
    }).sort((a, b) => b.views - a.views);
  }, [activeSources, activeSourceUniques]);

  const topSource = sortedSources.find((s) => s.views > 0) || sortedSources[0];

  const todayVsYesterdayPct = useMemo(() => {
    const tViews = data?.today.totalViews || 0;
    const yViews = data?.yesterday.totalViews || 0;
    if (yViews === 0) return tViews > 0 ? 100 : 0;
    return Math.round(((tViews - yViews) / yViews) * 100);
  }, [data]);

  const maxSeriesViews = useMemo(() => {
    const vals = (data?.dailySeries || []).map((d) => d.totalViews);
    return Math.max(1, ...vals);
  }, [data]);

  const maxSeriesProfit = useMemo(() => {
    const vals = (data?.dailySeries || []).map((d) => Math.max(0, Number(d.netProfit) || 0));
    return Math.max(1, ...vals);
  }, [data]);

  const activeFinancials: ProfitSummaryBucket = useMemo(() => {
    const empty: ProfitSummaryBucket = {
      ordersCount: 0,
      itemsSold: 0,
      productSales: 0,
      shippingFeesTotal: 0,
      totalCost: 0,
      netProfit: 0,
      profitMarginPct: 0,
      collectedDeposits: 0,
      collectedShipping: 0,
      remainingCod: 0,
      ordersMissingCost: 0,
    };
    if (!data?.financials) return empty;
    return viewMode === 'all_time' ? data.financials.totals : data.financials.selectedDay;
  }, [data, viewMode]);

  const activeOrderRows: OrderProfitRow[] = useMemo(() => {
    if (!data?.financials) return [];
    return viewMode === 'all_time'
      ? data.financials.recentOrders || []
      : data.financials.selectedDayOrders || [];
  }, [data, viewMode]);

  const activeProductRows: ProductProfitRow[] = useMemo(() => {
    if (!data?.financials) return [];
    return viewMode === 'all_time'
      ? data.financials.topProductsAllTime || []
      : data.financials.topProductsSelectedDay || [];
  }, [data, viewMode]);

  const maxHourlyViews = useMemo(() => {
    const vals = (data?.selectedDay.hourly || []).map((h) => h.views);
    return Math.max(1, ...vals);
  }, [data]);

  const builtUtmUrl = useMemo(() => {
    try {
      const raw = utmTargetUrl.trim() || `https://www.givoraegy.com/${locale}`;
      const u = new URL(raw.startsWith('http') ? raw : `https://www.givoraegy.com${raw.startsWith('/') ? raw : '/' + raw}`);
      u.searchParams.set('utm_source', utmSource);
      u.searchParams.set('utm_medium', utmSource === 'whatsapp' ? 'social' : 'paid');
      if (utmCampaign.trim()) {
        u.searchParams.set('utm_campaign', utmCampaign.trim().replace(/\s+/g, '_'));
      }
      return u.toString();
    } catch {
      return `https://www.givoraegy.com/${locale}?utm_source=${utmSource}`;
    }
  }, [utmTargetUrl, utmSource, utmCampaign, locale]);

  const handleCopyUtm = async () => {
    try {
      await navigator.clipboard.writeText(builtUtmUrl);
      setCopiedUtm(true);
      setTimeout(() => setCopiedUtm(false), 2200);
    } catch {}
  };

  const deviceTotal = Math.max(1, activeDevices.app + activeDevices.mobile + activeDevices.desktop);

  return (
    <div className="space-y-6 pb-8">
      {/* Luxury Header + Date Navigation Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[var(--border-color)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 text-[#7A5B0B] dark:text-[#E8C868] border border-[#D4AF37]/30 text-[10px] font-extrabold uppercase tracking-wider mb-1.5">
            <BarChart3 className="h-3 w-3" />
            <span>{isAr ? 'الأرباح والمبيعات وتحليلات الزيارات' : 'Profit, Sales & Traffic Intelligence'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
            {isAr ? 'صافي الربح والمبيعات والزيارات' : 'Net Profit, Sales & Traffic'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {viewMode === 'all_time'
              ? isAr
                ? `إحصائيات شاملة منذ ${data?.totals.firstDate || todayDate} حتى اليوم`
                : `All-time stats since ${data?.totals.firstDate || todayDate}`
              : formatDateLabel(selectedDate, locale)}
          </p>
        </div>

        {/* Date Picker & Quick Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[var(--border-color)] bg-[var(--card-bg)] p-0.5">
            <button
              type="button"
              onClick={() => {
                setViewMode('day');
                setSelectedDate(todayDate);
              }}
              className={`px-3 py-1.5 rounded-sm text-xs font-extrabold transition-all cursor-pointer ${
                viewMode === 'day' && selectedDate === todayDate
                  ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
              }`}
            >
              {isAr ? 'اليوم' : 'Today'}
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('day');
                setSelectedDate(yesterdayDate);
              }}
              className={`px-3 py-1.5 rounded-sm text-xs font-extrabold transition-all cursor-pointer ${
                viewMode === 'day' && selectedDate === yesterdayDate
                  ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
              }`}
            >
              {isAr ? 'أمس' : 'Yesterday'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all_time')}
              className={`px-3 py-1.5 rounded-sm text-xs font-extrabold transition-all cursor-pointer ${
                viewMode === 'all_time'
                  ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
              }`}
            >
              {isAr ? 'الإجمالي الكلي' : 'All Time'}
            </button>
          </div>

          {/* Calendar Day Stepper & Picker */}
          <div className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--card-bg)] px-1.5 py-1">
            <button
              type="button"
              onClick={() => {
                setViewMode('day');
                setSelectedDate((d) => shiftDateString(d, -1));
              }}
              className="p-1.5 rounded-sm hover:bg-[var(--bg-secondary)] text-[var(--text-main)] cursor-pointer"
              title={isAr ? 'اليوم السابق' : 'Previous day'}
              aria-label={isAr ? 'اليوم السابق' : 'Previous day'}
            >
              <ChevronRight className="h-4 w-4 ltr:rotate-180" />
            </button>

            <label className="inline-flex items-center gap-1.5 px-1.5 text-xs font-bold text-[var(--text-main)] cursor-pointer">
              <Calendar className="h-3.5 w-3.5 text-[#D4AF37]" />
              <input
                type="date"
                value={selectedDate}
                max={todayDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setViewMode('day');
                    setSelectedDate(e.target.value);
                  }
                }}
                className="bg-transparent text-xs font-mono font-bold text-[var(--text-main)] focus:outline-none cursor-pointer"
              />
            </label>

            <button
              type="button"
              disabled={selectedDate >= todayDate}
              onClick={() => {
                if (selectedDate < todayDate) {
                  setViewMode('day');
                  setSelectedDate((d) => shiftDateString(d, 1));
                }
              }}
              className="p-1.5 rounded-sm hover:bg-[var(--bg-secondary)] text-[var(--text-main)] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
              title={isAr ? 'اليوم التالي' : 'Next day'}
              aria-label={isAr ? 'اليوم التالي' : 'Next day'}
            >
              <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadAnalytics(selectedDate, chartRange)}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-md bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {/* ============================================================ */}
      {/* EXECUTIVE NET PROFIT & SALES (EXCLUDING SHIPPING) DASHBOARD  */}
      {/* ============================================================ */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-md bg-emerald-600/15 border border-emerald-600/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              <DollarSign className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[var(--text-main)]">
                {viewMode === 'all_time'
                  ? isAr
                    ? 'ملخص الأرباح والمبيعات الكلي (بدون مصاريف الشحن)'
                    : 'All-Time Net Profit & Sales (Excl. Shipping)'
                  : selectedDate === todayDate
                  ? isAr
                    ? 'أرباح ومبيعات اليوم (بدون مصاريف الشحن)'
                    : "Today's Net Profit & Sales (Excl. Shipping)"
                  : isAr
                  ? `أرباح ومبيعات يوم ${formatShortDay(selectedDate)} (بدون مصاريف الشحن)`
                  : `Net Profit & Sales — ${formatShortDay(selectedDate)} (Excl. Shipping)`}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? 'صافي الربح = مبيعات المنتجات (بعد الخصم وبدون الشحن) − تكلفة المنتجات • الطلبات الملغية والمرتجعة مستبعدة تلقائياً'
                  : 'Net Profit = Product Sales (after discounts, excl. shipping) − Product Cost • Cancelled/returned orders excluded'}
              </p>
            </div>
          </div>

          {activeFinancials.ordersMissingCost > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[11px] font-bold">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>
                {isAr
                  ? `${activeFinancials.ordersMissingCost} طلب به منتجات بدون سعر تكلفة مسجل`
                  : `${activeFinancials.ordersMissingCost} order(s) have items missing cost price`}
              </span>
            </span>
          )}
        </div>

        {/* 4 Financial KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* Card 1: NET PROFIT */}
          <div className="relative overflow-hidden rounded-lg border-2 border-emerald-500/40 bg-gradient-to-br from-emerald-950 via-[#09090B] to-[#09090B] text-white p-4 sm:p-5 shadow-lg">
            <div className="absolute -top-10 -end-10 w-28 h-28 rounded-full bg-emerald-500/20 blur-2xl pointer-events-none" />
            <div className="flex items-center justify-between mb-2 relative z-10">
              <span className="text-[11px] font-bold text-emerald-300">
                {isAr ? 'صافي الربح' : 'Net Profit'}
              </span>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-mono">
                {activeFinancials.profitMarginPct}%
              </span>
            </div>
            <p className="text-xl sm:text-3xl font-black font-mono tracking-tight text-emerald-400 relative z-10">
              {isLoading && !data ? '...' : formatPrice(activeFinancials.netProfit, 'EGP', locale)}
            </p>
            <p className="text-[11px] text-neutral-300 mt-1.5 relative z-10">
              {viewMode === 'day'
                ? isAr
                  ? `إجمالي الربح الكلي: ${formatPrice(data?.financials?.totals.netProfit || 0, 'EGP', locale)}`
                  : `All-time profit: ${formatPrice(data?.financials?.totals.netProfit || 0, 'EGP', locale)}`
                : isAr
                ? `ربح اليوم: ${formatPrice(data?.financials?.today.netProfit || 0, 'EGP', locale)}`
                : `Today's profit: ${formatPrice(data?.financials?.today.netProfit || 0, 'EGP', locale)}`}
            </p>
          </div>

          {/* Card 2: PRODUCT SALES (EXCLUDING SHIPPING!) */}
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                {isAr ? 'مبيعات المنتجات (بدون الشحن)' : 'Product Sales (Excl. Shipping)'}
              </span>
              <div className="w-8 h-8 rounded-md bg-blue-500/10 border border-blue-500/25 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <ShoppingBag className="h-4 w-4" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-[var(--text-main)]">
              {isLoading && !data ? '...' : formatPrice(activeFinancials.productSales, 'EGP', locale)}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1.5">
              {isAr
                ? `${activeFinancials.ordersCount} طلب • ${activeFinancials.itemsSold} قطعة مباعة`
                : `${activeFinancials.ordersCount} orders • ${activeFinancials.itemsSold} units sold`}
            </p>
          </div>

          {/* Card 3: PRODUCT COST (COGS) */}
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                {isAr ? 'إجمالي تكلفة المنتجات' : 'Total Product Cost (COGS)'}
              </span>
              <div className="w-8 h-8 rounded-md bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <Package className="h-4 w-4" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-[var(--text-main)]">
              {isLoading && !data ? '...' : formatPrice(activeFinancials.totalCost, 'EGP', locale)}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1.5">
              {isAr
                ? 'محسوبة تلقائياً من تكلفة كل منتج × الكمية'
                : 'Auto-calculated from product cost × quantity'}
            </p>
          </div>

          {/* Card 4: COURIER SHIPPING & DEPOSITS (SEPARATE!) */}
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                {isAr ? 'رسوم الشحن (لشركة الشحن)' : 'Courier Shipping Fees'}
              </span>
              <div className="w-8 h-8 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                <Truck className="h-4 w-4" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-black font-mono text-[var(--text-main)]">
              {isLoading && !data ? '...' : formatPrice(activeFinancials.shippingFeesTotal, 'EGP', locale)}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1.5">
              {isAr
                ? `مخصومة من المبيعات • ديبوزت محوّل: ${formatPrice(activeFinancials.collectedDeposits, 'EGP', locale)}`
                : `Excluded from sales • Deposits: ${formatPrice(activeFinancials.collectedDeposits, 'EGP', locale)}`}
            </p>
          </div>
        </div>

        {/* Daily Net Profit Trend Chart (Clickable to inspect ANY past day!) */}
        {data?.dailySeries && data.dailySeries.length > 0 && (
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[var(--text-main)] flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {isAr
                      ? `مخطط صافي الربح اليومي (آخر ${chartRange} يوم — اضغط على أي يوم لعرض تفاصيله)`
                      : `Daily Net Profit Trend (Last ${chartRange} Days — Click any day)`}
                  </span>
                </h3>
              </div>
              <div className="inline-flex rounded-md border border-[var(--border-color)] p-0.5 bg-[var(--bg-secondary)]">
                {([14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setChartRange(days)}
                    className={`px-2.5 py-1 rounded-xs text-[11px] font-bold cursor-pointer transition-colors ${
                      chartRange === days
                        ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {isAr ? `${days} يوم` : `${days}d`}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-40 flex items-end gap-1.5 sm:gap-2 overflow-x-auto pb-1">
              {data.dailySeries.map((day) => {
                const profit = Number(day.netProfit) || 0;
                const sales = Number(day.productSales) || 0;
                const hPct = profit > 0 ? Math.max(8, Math.round((profit / maxSeriesProfit) * 100)) : 4;
                const isSelected = viewMode === 'day' && day.date === selectedDate;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => {
                      setViewMode('day');
                      setSelectedDate(day.date);
                    }}
                    className="flex-1 min-w-[28px] h-full flex flex-col items-center justify-end gap-1 group cursor-pointer"
                    title={`${day.date} | ${isAr ? 'الربح' : 'Profit'}: ${profit} EGP | ${isAr ? 'المبيعات' : 'Sales'}: ${sales} EGP (${day.ordersCount || 0})`}
                  >
                    <span className="text-[9px] font-mono font-bold text-emerald-700 dark:text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                      {profit > 0 ? profit.toLocaleString('en-US') : '0'}
                    </span>
                    <div
                      className={`w-full rounded-t-xs transition-all ${
                        isSelected
                          ? 'bg-emerald-500 ring-2 ring-emerald-400/50'
                          : profit > 0
                          ? 'bg-emerald-600/75 group-hover:bg-emerald-500'
                          : 'bg-neutral-200 dark:bg-neutral-800'
                      }`}
                      style={{ height: `${hPct}%` }}
                    />
                    <span
                      className={`text-[9px] font-mono whitespace-nowrap ${
                        isSelected
                          ? 'font-black text-emerald-700 dark:text-emerald-400'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {formatShortDay(day.date)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Detailed Profit Breakdown: Orders vs Products */}
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                {isAr ? 'تفاصيل الربح والمبيعات والديبوزت والشحن' : 'Detailed Profit, Deposit & Shipping Breakdown'}
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {viewMode === 'all_time'
                  ? isAr
                    ? 'أحدث الطلبات والمنتجات الأكثر ربحية على الإطلاق'
                    : 'Recent orders and top profitable products all-time'
                  : isAr
                  ? `تفصيل كل طلبات ومنتجات يوم ${formatShortDay(selectedDate)}`
                  : `Order & product breakdown for ${formatShortDay(selectedDate)}`}
              </p>
            </div>

            <div className="inline-flex rounded-md border border-[var(--border-color)] p-0.5 bg-[var(--bg-secondary)]">
              <button
                type="button"
                onClick={() => setProfitDetailTab('orders')}
                className={`px-3 py-1 rounded-xs text-xs font-bold cursor-pointer ${
                  profitDetailTab === 'orders'
                    ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {isAr ? `حسب الطلب (${activeOrderRows.length})` : `By Order (${activeOrderRows.length})`}
              </button>
              <button
                type="button"
                onClick={() => setProfitDetailTab('products')}
                className={`px-3 py-1 rounded-xs text-xs font-bold cursor-pointer ${
                  profitDetailTab === 'products'
                    ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {isAr ? `حسب المنتج (${activeProductRows.length})` : `By Product (${activeProductRows.length})`}
              </button>
            </div>
          </div>

          {profitDetailTab === 'orders' ? (
            activeOrderRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'لا توجد طلبات مسجلة في هذا اليوم.' : 'No orders recorded on this day.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="admin-table text-xs">
                  <thead>
                    <tr>
                      <th>{isAr ? 'الطلب' : 'Order'}</th>
                      <th>{isAr ? 'العميل' : 'Customer'}</th>
                      <th>{isAr ? 'مبيعات المنتجات' : 'Product Sales'}</th>
                      <th>{isAr ? 'التكلفة' : 'Cost'}</th>
                      <th>{isAr ? 'صافي الربح' : 'Net Profit'}</th>
                      <th>{isAr ? 'رسوم الشحن' : 'Shipping'}</th>
                      <th>{isAr ? 'الديبوزت' : 'Deposit'}</th>
                      <th>{isAr ? 'المتبقي COD' : 'Remaining COD'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeOrderRows.map((row) => (
                      <tr key={row.id}>
                        <td className="font-mono font-bold whitespace-nowrap">
                          <Link
                            href={`/${locale}/admin/orders?order=${encodeURIComponent(row.orderNumber)}`}
                            className="text-neutral-900 dark:text-white underline hover:text-emerald-600"
                          >
                            #{row.orderNumber}
                          </Link>
                          <span className="block text-[10px] text-[var(--text-secondary)] font-normal">
                            {row.date}
                          </span>
                        </td>
                        <td className="font-semibold max-w-[140px] truncate">{row.customerName}</td>
                        <td className="font-mono font-bold whitespace-nowrap">
                          {formatPrice(row.productSales, 'EGP', locale)}
                        </td>
                        <td className="font-mono text-[var(--text-secondary)] whitespace-nowrap">
                          {row.hasCostData
                            ? formatPrice(row.totalCost, 'EGP', locale)
                            : isAr
                            ? 'غير مسجلة'
                            : 'Not set'}
                        </td>
                        <td className="whitespace-nowrap">
                          <span
                            className={`font-mono font-black ${
                              row.netProfit >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {formatPrice(row.netProfit, 'EGP', locale)}
                          </span>
                          <span className="block text-[10px] text-[var(--text-secondary)] font-mono">
                            {row.profitMarginPct}%
                          </span>
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="font-mono font-semibold block">
                            {formatPrice(row.shippingAmount, 'EGP', locale)}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-xs ${
                              row.shippingFeePaid
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {row.shippingFeePaid
                              ? isAr
                                ? 'محوّل ✓'
                                : 'Paid ✓'
                              : isAr
                              ? 'غير محوّل'
                              : 'Unpaid'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap">
                          {row.depositPaid && row.depositAmount > 0 ? (
                            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-xs bg-blue-500/15 text-blue-700 dark:text-blue-300">
                              -{formatPrice(row.depositAmount, 'EGP', locale)}
                            </span>
                          ) : (
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              {isAr ? 'لا يوجد' : 'None'}
                            </span>
                          )}
                        </td>
                        <td className="font-mono font-black whitespace-nowrap">
                          {formatPrice(row.remainingAmountDue, 'EGP', locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : activeProductRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
              {isAr ? 'لا توجد مبيعات منتجات في هذا اليوم.' : 'No product sales on this day.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="admin-table text-xs">
                <thead>
                  <tr>
                    <th>{isAr ? 'المنتج' : 'Product'}</th>
                    <th>{isAr ? 'الكمية المباعة' : 'Units'}</th>
                    <th>{isAr ? 'إجمالي المبيعات (بدون الشحن)' : 'Product Sales'}</th>
                    <th>{isAr ? 'إجمالي التكلفة' : 'Total Cost'}</th>
                    <th>{isAr ? 'صافي الربح' : 'Net Profit'}</th>
                    <th>{isAr ? 'هامش الربح' : 'Margin'}</th>
                  </tr>
                </thead>
                <tbody>
                  {activeProductRows.map((p) => (
                    <tr key={p.key}>
                      <td className="font-bold max-w-[220px] truncate">
                        {isAr ? p.nameAr : p.nameEn}
                      </td>
                      <td className="font-mono font-bold">{p.unitsSold}</td>
                      <td className="font-mono font-bold whitespace-nowrap">
                        {formatPrice(p.sales, 'EGP', locale)}
                      </td>
                      <td className="font-mono text-[var(--text-secondary)] whitespace-nowrap">
                        {formatPrice(p.cost, 'EGP', locale)}
                      </td>
                      <td className="font-mono font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatPrice(p.netProfit, 'EGP', locale)}
                      </td>
                      <td className="font-mono font-bold">{p.profitMarginPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Selected Period Visits */}
        <div className="relative overflow-hidden rounded-lg border border-[var(--border-color)] bg-[#09090B] text-white p-4 sm:p-5 shadow-md">
          <div className="absolute -top-10 -end-10 w-28 h-28 rounded-full bg-[#D4AF37]/15 blur-2xl pointer-events-none" />
          <div className="flex items-center justify-between mb-3 relative z-10">
            <span className="text-[11px] font-bold text-neutral-400">
              {viewMode === 'all_time'
                ? isAr
                  ? 'إجمالي المشاهدات الكلي'
                  : 'All-Time Page Views'
                : selectedDate === todayDate
                ? isAr
                  ? 'مشاهدات اليوم'
                  : "Today's Views"
                : isAr
                ? `مشاهدات ${formatShortDay(selectedDate)}`
                : `Views (${formatShortDay(selectedDate)})`}
            </span>
            <div className="w-8 h-8 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E8C868] flex items-center justify-center">
              <Eye className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono tracking-tight relative z-10">
            {isLoading && !data ? '...' : activeTotalViews.toLocaleString(numLocale)}
          </p>
          {viewMode === 'day' && selectedDate === todayDate && data && (
            <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold relative z-10">
              {todayVsYesterdayPct >= 0 ? (
                <span className="text-emerald-400 inline-flex items-center gap-0.5">
                  <TrendingUp className="h-3.5 w-3.5" />+{todayVsYesterdayPct}%
                </span>
              ) : (
                <span className="text-rose-400 inline-flex items-center gap-0.5">
                  <TrendingDown className="h-3.5 w-3.5" />
                  {todayVsYesterdayPct}%
                </span>
              )}
              <span className="text-neutral-400">{isAr ? 'مقارنة بأمس' : 'vs yesterday'}</span>
            </div>
          )}
        </div>

        {/* Card 2: Unique Visitors */}
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-[var(--text-secondary)]">
              {viewMode === 'all_time'
                ? isAr
                  ? 'إجمالي الزوار الفريدين'
                  : 'Total Unique Visitors'
                : isAr
                ? 'الزوار الفريدين'
                : 'Unique Visitors'}
            </span>
            <div className="w-8 h-8 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono text-[var(--text-main)]">
            {isLoading && !data ? '...' : activeUniqueVisitors.toLocaleString(numLocale)}
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] mt-1.5">
            {viewMode === 'day'
              ? isAr
                ? `الإجمالي الكلي: ${(data?.totals.totalViews || 0).toLocaleString('ar-EG')} زيارة`
                : `All-time total: ${(data?.totals.totalViews || 0).toLocaleString('en-US')} views`
              : isAr
              ? `زيارات اليوم: ${(data?.today.totalViews || 0).toLocaleString('ar-EG')}`
              : `Today's views: ${(data?.today.totalViews || 0).toLocaleString('en-US')}`}
          </p>
        </div>

        {/* Card 3: Top Traffic Source */}
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-[var(--text-secondary)]">
              {isAr ? 'أقوى مصدر زيارات' : 'Top Traffic Source'}
            </span>
            <div
              className={`w-8 h-8 rounded-md border flex items-center justify-center ${
                topSource?.meta.bgClass || 'bg-neutral-100'
              } ${topSource?.meta.textClass || ''} ${topSource?.meta.borderClass || ''}`}
            >
              <SourceBrandIcon source={topSource?.key || 'direct'} className="h-4 w-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-[var(--text-main)] truncate">
            {topSource && topSource.views > 0
              ? isAr
                ? topSource.meta.labelAr
                : topSource.meta.labelEn
              : isAr
              ? 'لا توجد بيانات'
              : 'No data yet'}
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] mt-1.5">
            {topSource && topSource.views > 0
              ? isAr
                ? `${topSource.views.toLocaleString('ar-EG')} زيارة (${topSource.pct}%)`
                : `${topSource.views.toLocaleString('en-US')} visits (${topSource.pct}%)`
              : isAr
              ? 'سيظهر فور دخول الزوار'
              : 'Will appear as visitors arrive'}
          </p>
        </div>

        {/* Card 4: Mobile / App Share */}
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold text-[var(--text-secondary)]">
              {isAr ? 'التطبيق والموبايل' : 'App & Mobile Share'}
            </span>
            <div className="w-8 h-8 rounded-md bg-blue-500/10 border border-blue-500/25 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Smartphone className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono text-[var(--text-main)]">
            {Math.round(((activeDevices.app + activeDevices.mobile) / deviceTotal) * 100)}%
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] mt-1.5">
            {isAr
              ? `${activeDevices.app} تطبيق • ${activeDevices.mobile} موبايل • ${activeDevices.desktop} كمبيوتر`
              : `${activeDevices.app} app • ${activeDevices.mobile} mobile • ${activeDevices.desktop} desktop`}
          </p>
        </div>
      </div>

      {/* Main Grid: Traffic Sources Breakdown + Daily Trend Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Traffic Sources Attribution Panel */}
        <div className="lg:col-span-5 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
            <div>
              <h2 className="text-sm font-extrabold text-[var(--text-main)] flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#D4AF37]" />
                <span>
                  {isAr
                    ? 'مصادر الزيارات (تيك توك • فيسبوك • إنستجرام • جوجل)'
                    : 'Traffic Sources (TikTok • Facebook • Instagram • Google)'}
                </span>
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {viewMode === 'all_time'
                  ? isAr
                    ? 'الإجمالي الكلي لكل المنصات'
                    : 'All-time breakdown across all channels'
                  : isAr
                  ? `توزيع الزوار ليوم ${selectedDate}`
                  : `Visitor distribution for ${selectedDate}`}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {sortedSources.map((item) => (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 ${item.meta.bgClass} ${item.meta.textClass} ${item.meta.borderClass}`}
                    >
                      <SourceBrandIcon source={item.key} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-extrabold text-[var(--text-main)] leading-tight">
                        {isAr ? item.meta.labelAr : item.meta.labelEn}
                      </p>
                      <p className="text-[10px] text-[var(--text-secondary)]">
                        {item.uniques.toLocaleString(numLocale)} {isAr ? 'زائر فريد' : 'unique visitors'}
                      </p>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <span className="font-mono font-black text-sm text-[var(--text-main)]">
                      {item.views.toLocaleString(numLocale)}
                    </span>
                    <span className="text-[11px] font-bold text-[var(--text-secondary)] ms-1.5">
                      ({item.pct}%)
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(item.views > 0 ? 4 : 0, item.pct)}%`,
                      backgroundColor: item.meta.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Interactive Daily Trend Chart (Click any bar to inspect that day!) */}
        <div className="lg:col-span-7 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
            <div>
              <h2 className="text-sm font-extrabold text-[var(--text-main)]">
                {isAr
                  ? 'حركة الزيارات اليومية (اضغط على أي يوم لعرض تفاصيله)'
                  : 'Daily Traffic Trend (click any day to inspect)'}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {isAr
                  ? 'مقارنة يومية بين عدد المشاهدات والزوار الفريدين'
                  : 'Daily comparison of page views and unique visitors'}
              </p>
            </div>
            <div className="inline-flex rounded-md border border-[var(--border-color)] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setChartRange(14)}
                className={`px-2.5 py-1 rounded-sm cursor-pointer ${
                  chartRange === 14
                    ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {isAr ? 'آخر 14 يوم' : 'Last 14 Days'}
              </button>
              <button
                type="button"
                onClick={() => setChartRange(30)}
                className={`px-2.5 py-1 rounded-sm cursor-pointer ${
                  chartRange === 30
                    ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {isAr ? 'آخر 30 يوم' : 'Last 30 Days'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[460px] h-56 flex items-end gap-1.5 sm:gap-2 pt-8 px-1">
              {(data?.dailySeries || []).map((point) => {
                const heightPct = Math.max(point.totalViews > 0 ? 8 : 3, Math.round((point.totalViews / maxSeriesViews) * 100));
                const isSelected = viewMode === 'day' && point.date === selectedDate;
                return (
                  <button
                    key={point.date}
                    type="button"
                    onClick={() => {
                      setViewMode('day');
                      setSelectedDate(point.date);
                    }}
                    className="group flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer focus:outline-none"
                    title={
                      isAr
                        ? `${point.date}: ${point.totalViews} مشاهدة • ${point.uniqueVisitors} زائر فريد`
                        : `${point.date}: ${point.totalViews} views • ${point.uniqueVisitors} unique visitors`
                    }
                  >
                    <span
                      className={`text-[10px] font-mono font-bold transition-opacity ${
                        isSelected
                          ? 'opacity-100 text-[#B59224] dark:text-[#E8C868]'
                          : 'opacity-0 group-hover:opacity-100 text-[var(--text-secondary)]'
                      }`}
                    >
                      {point.totalViews}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-sm transition-all duration-300 ${
                          isSelected
                            ? 'bg-gradient-to-t from-[#B59224] to-[#E8C868] shadow-[0_0_14px_rgba(212,175,55,0.45)]'
                            : point.totalViews > 0
                            ? 'bg-neutral-900/80 dark:bg-white/80 group-hover:bg-[#D4AF37]'
                            : 'bg-neutral-200 dark:bg-neutral-800'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[9px] font-mono whitespace-nowrap ${
                        isSelected
                          ? 'font-black text-[var(--text-main)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {formatShortDay(point.date)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Device Breakdown Strip */}
          <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-[var(--border-color)]">
            <div className="p-2.5 rounded-md bg-[var(--bg-secondary)] flex items-center gap-2.5">
              <Smartphone className="h-4 w-4 text-[#D4AF37] shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-[var(--text-secondary)]">
                  {isAr ? 'تطبيق جيفورا' : 'GIVORA App'}
                </p>
                <p className="text-sm font-black font-mono text-[var(--text-main)]">
                  {activeDevices.app.toLocaleString(numLocale)}
                </p>
              </div>
            </div>
            <div className="p-2.5 rounded-md bg-[var(--bg-secondary)] flex items-center gap-2.5">
              <Smartphone className="h-4 w-4 text-emerald-500 shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-[var(--text-secondary)]">
                  {isAr ? 'موبايل ويب' : 'Mobile Web'}
                </p>
                <p className="text-sm font-black font-mono text-[var(--text-main)]">
                  {activeDevices.mobile.toLocaleString(numLocale)}
                </p>
              </div>
            </div>
            <div className="p-2.5 rounded-md bg-[var(--bg-secondary)] flex items-center gap-2.5">
              <Monitor className="h-4 w-4 text-blue-500 shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-[var(--text-secondary)]">
                  {isAr ? 'كمبيوتر' : 'Desktop'}
                </p>
                <p className="text-sm font-black font-mono text-[var(--text-main)]">
                  {activeDevices.desktop.toLocaleString(numLocale)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Hourly Activity + Top Products + UTM Ad Link Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Hourly Distribution for Selected Day */}
        <div className="lg:col-span-6 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
            <h2 className="text-sm font-extrabold text-[var(--text-main)] flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#D4AF37]" />
              <span>
                {isAr
                  ? `أوقات الذروة بالساعة (${formatShortDay(selectedDate)})`
                  : `Hourly Activity (${formatShortDay(selectedDate)})`}
              </span>
            </h2>
          </div>

          <div className="h-36 flex items-end gap-1 pt-4">
            {(data?.selectedDay.hourly || []).map((slot) => {
              const hPct = Math.max(slot.views > 0 ? 10 : 4, Math.round((slot.views / maxHourlyViews) * 100));
              return (
                <div
                  key={slot.hour}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
                  title={`${slot.label}: ${slot.views} ${isAr ? 'زيارة' : 'visits'}`}
                >
                  <div
                    className={`w-full rounded-t-xs transition-all ${
                      slot.views > 0
                        ? 'bg-neutral-900 dark:bg-[#D4AF37] group-hover:opacity-80'
                        : 'bg-neutral-200 dark:bg-neutral-800'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                  {slot.hour % 4 === 0 && (
                    <span className="text-[9px] text-[var(--text-secondary)] font-mono">
                      {slot.hour}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Top Products Viewed That Day */}
          {(data?.selectedDay.topProducts || []).length > 0 && (
            <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
              <p className="text-xs font-extrabold text-[var(--text-main)] flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5 text-amber-500" />
                <span>{isAr ? 'أكثر المنتجات مشاهدة في هذا اليوم' : 'Most Viewed Products Today'}</span>
              </p>
              <div className="space-y-1.5">
                {data!.selectedDay.topProducts.slice(0, 5).map((p, idx) => (
                  <div
                    key={p.slugKey}
                    className="flex items-center justify-between text-xs px-3 py-1.5 rounded-sm bg-[var(--bg-secondary)]"
                  >
                    <span className="font-mono text-[11px] font-bold text-[var(--text-main)] truncate">
                      #{idx + 1} • {p.slugKey.replace(/_/g, '-')}
                    </span>
                    <span className="font-mono font-black text-[var(--text-main)] shrink-0">
                      {p.views} {isAr ? 'مشاهدة' : 'views'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Quick UTM Ad Link Builder for 100% Exact Campaign Attribution */}
        <div className="lg:col-span-6 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] p-5 space-y-4 shadow-xs">
          <div className="pb-3 border-b border-[var(--border-color)]">
            <h2 className="text-sm font-extrabold text-[var(--text-main)] flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[#D4AF37]" />
              <span>
                {isAr
                  ? 'مولّد روابط الحملات الإعلانية (تتبع دقيق 100%)'
                  : 'UTM Campaign Link Builder (100% Exact Attribution)'}
              </span>
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {isAr
                ? 'حط رابط أي منتج مختصر (`/p/...`) أو رابط المتجر، واختار المنصة عشان التتبع يسجّل كل عميل دخل من إعلانك بدقة.'
                : 'Paste any short product link (`/p/...`) or storefront URL, then pick the ad platform for exact campaign attribution.'}
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                {isAr ? 'المنصة الإعلانية' : 'Ad Platform'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(['tiktok', 'facebook', 'instagram', 'google', 'whatsapp'] as const).map((src) => {
                  const m = TRAFFIC_SOURCE_META[src];
                  const active = utmSource === src;
                  return (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setUtmSource(src)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-extrabold border transition-all cursor-pointer ${
                        active
                          ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 border-neutral-950 dark:border-white'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-main)] border-[var(--border-color)]'
                      }`}
                    >
                      <SourceBrandIcon source={src} className="h-3.5 w-3.5" />
                      <span>{isAr ? m.labelAr : m.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isAr ? 'رابط الصفحة أو المنتج المختصر' : 'Page or Short Product URL'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={utmTargetUrl}
                  onChange={(e) => setUtmTargetUrl(e.target.value)}
                  placeholder="https://www.givoraegy.com/p/da83"
                  className="w-full px-3 py-2 text-xs font-mono rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-main)] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isAr ? 'اسم الحملة (اختياري)' : 'Campaign Name (optional)'}
                </label>
                <input
                  type="text"
                  value={utmCampaign}
                  onChange={(e) => setUtmCampaign(e.target.value)}
                  placeholder="ramadan_offer"
                  className="w-full px-3 py-2 text-xs rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-main)] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="p-3 rounded-md bg-[#09090B] text-white border border-white/10 flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-neutral-200 truncate" dir="ltr">
                {builtUtmUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyUtm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-white text-neutral-950 text-xs font-extrabold shrink-0 cursor-pointer hover:opacity-90"
              >
                {copiedUtm ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUtm ? (isAr ? 'تم النسخ!' : 'Copied!') : isAr ? 'نسخ' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
