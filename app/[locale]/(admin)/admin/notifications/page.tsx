'use client';
import { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import { useLocale } from 'next-intl';
import {
  Bell,
  Send,
  Check,
  Clock,
  Tag,
  Percent,
  Package,
  Users,
  ShieldCheck,
  Link as LinkIcon,
  Image as ImageIcon,
  AlertCircle,
  Loader2,
  MousePointerClick,
  CheckCircle2,
  RefreshCw,
  Smartphone,
  Globe,
  Trash2,
  ArrowRightLeft,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/ui/empty-state';
import { subscribeToPush, getRealNotificationPermission, isPushSupported, getClientAppFlavor } from '@/lib/push/client';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { usePwa } from '@/lib/store/pwa-context';
import type { Locale } from '@/types';

interface BroadcastRecord {
  id: string;
  title: string;
  body: string;
  type?: string;
  url?: string;
  image?: string;
  target: string;
  sentAt: string;
  recipientCount?: number;
  deliveredCount?: number;
  failedCount?: number;
  clickedCount?: number;
  lastClickedAt?: string;
}

interface DeviceRecord {
  id: string;
  role: 'customer' | 'admin';
  platform: string;
  email: string;
  phone: string;
  isStandalone: boolean;
  updatedAt: string;
}

const CAMPAIGN_TEMPLATES = [
  {
    id: 'offer' as const,
    labelAr: 'عرض خاص',
    labelEn: 'Special Offer',
    icon: Tag,
    titleAr: 'عرض حصري لفترة محدودة من GIVORA',
    titleEn: 'Exclusive Limited-Time Offer from GIVORA',
    bodyAr: 'اكتشف أقوى عروض جيفورا اليوم قبل انتهاء الكمية — اطلب الآن وتوصيل سريع لكل مصر!',
    bodyEn: "Discover today's best GIVORA offers before stock runs out — order now with fast delivery across Egypt!",
  },
  {
    id: 'discount' as const,
    labelAr: 'خصومات',
    labelEn: 'Discounts',
    icon: Percent,
    titleAr: 'خصومات تصل إلى 30% في GIVORA',
    titleEn: 'Up to 30% Off at GIVORA',
    bodyAr: 'تشكيلة مختارة من أجدد المنتجات بأسعار مخفضة لفترة محدودة — لحّق خصمك دلوقتي!',
    bodyEn: 'Selected trending items at special discounted prices for a limited time — claim your discount now!',
  },
  {
    id: 'new_product' as const,
    labelAr: 'منتج جديد',
    labelEn: 'New Arrival',
    icon: Package,
    titleAr: 'وصل حديثاً في GIVORA — كوليكشن جديد',
    titleEn: 'Just Arrived at GIVORA — New Collection',
    bodyAr: 'منتجات تريندي جديدة نزلت دلوقتي على التطبيق — كن أول من يقتنيها!',
    bodyEn: 'Brand-new trending products just dropped on the app — be the first to shop them!',
  },
];

export default function AdminNotificationsPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const { isStandalone } = usePwa();
  const [campaignType, setCampaignType] = useState<'offer' | 'discount' | 'new_product' | 'custom'>('offer');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastUrl, setBroadcastUrl] = useState(`/${locale}`);
  const [broadcastImage, setBroadcastImage] = useState('');

  const [isSending, setIsSending] = useState(false);
  const [isTestingSelf, setIsTestingSelf] = useState(false);
  const [includeAdmins, setIncludeAdmins] = useState(true);
  const [sentFeedback, setSentFeedback] = useState<{ delivered: number; total: number } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const [stats, setStats] = useState({
    customerSubscribers: 0,
    adminSubscribers: 0,
    customerAndroidCount: 0,
    customerWebCount: 0,
    adminAndroidCount: 0,
    adminWebCount: 0,
    reclassifiedCount: 0,
    adminEmail: '',
    fcmReady: true,
    fcmDiagnostic: '',
    isConfigured: true,
  });
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [deviceBusyId, setDeviceBusyId] = useState<string | null>(null);
  const [history, setHistory] = useState<BroadcastRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [enablingAdminPush, setEnablingAdminPush] = useState(false);
  const [adminPushActive, setAdminPushActive] = useState(false);
  const [clientFlavor, setClientFlavor] = useState<'admin_apk' | 'store_apk' | 'web'>('web');
  const [nativeFcmError, setNativeFcmError] = useState('');

  const loadStatsAndHistory = async () => {
    setIsLoading(true);
    try {
      const authHeaders = await getAdminAuthHeaders();
      const [statsRes, historyApiRes] = await Promise.all([
        fetch('/api/push/subscribe', { cache: 'no-store', headers: authHeaders }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/push/history', { cache: 'no-store', headers: authHeaders }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      let customerSubscribers = Number(statsRes?.customerSubscribers) || 0;
      let adminSubscribers = Number(statsRes?.adminSubscribers) || 0;

      // Client Firestore fallback for subscriber counts if API returned 0
      if (customerSubscribers === 0 && adminSubscribers === 0) {
        const subSnap = await getDocs(collection(db, 'push_subscriptions')).catch(() => null);
        if (subSnap && !subSnap.empty) {
          subSnap.forEach((d) => {
            if (d.data()?.role === 'admin') adminSubscribers += 1;
            else customerSubscribers += 1;
          });
        }
      }

      setStats({
        customerSubscribers,
        adminSubscribers,
        customerAndroidCount: Number(statsRes?.customerAndroidCount) || 0,
        customerWebCount: Number(statsRes?.customerWebCount) || 0,
        adminAndroidCount: Number(statsRes?.adminAndroidCount) || 0,
        adminWebCount: Number(statsRes?.adminWebCount) || 0,
        reclassifiedCount: Number(statsRes?.reclassifiedCount) || 0,
        adminEmail: String(statsRes?.adminEmail || ''),
        fcmReady: statsRes && typeof statsRes.fcmReady === 'boolean' ? statsRes.fcmReady : true,
        fcmDiagnostic: String(statsRes?.fcmDiagnostic || ''),
        isConfigured: statsRes ? Boolean(statsRes.isConfigured) : true,
      });
      if (Array.isArray(statsRes?.devices)) {
        setDevices(statsRes.devices);
      }

      if (historyApiRes && Array.isArray(historyApiRes.history) && historyApiRes.history.length > 0) {
        setHistory(historyApiRes.history);
      } else {
        const snap = await getDocs(collection(db, 'notifications')).catch(() => null);
        if (snap) {
          const loaded: BroadcastRecord[] = [];
          snap.forEach((d) => {
            loaded.push({ id: d.id, ...(d.data() as any) });
          });
          loaded.sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
          setHistory(loaded);
        } else if (historyApiRes && Array.isArray(historyApiRes.history)) {
          setHistory(historyApiRes.history);
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setClientFlavor(getClientAppFlavor());
    try {
      setNativeFcmError(sessionStorage.getItem('givora_native_fcm_error') || '');
    } catch {}
    loadStatsAndHistory();
    let cancelled = false;
    const checkPerm = async () => {
      if (!isPushSupported()) return;
      const p = await getRealNotificationPermission();
      if (!cancelled && p === 'granted') {
        setAdminPushActive(true);
      }
    };
    checkPerm();
    const onFcmErr = (e: Event) => {
      const msg = (e as CustomEvent)?.detail?.error || '';
      setNativeFcmError(msg);
    };
    const onFcmTok = () => {
      setNativeFcmError('');
      setTimeout(() => loadStatsAndHistory(), 1200);
    };
    window.addEventListener('givora:push-granted', checkPerm);
    window.addEventListener('givora:fcm-error', onFcmErr);
    window.addEventListener('givora:fcm-token', onFcmTok);
    return () => {
      cancelled = true;
      window.removeEventListener('givora:push-granted', checkPerm);
      window.removeEventListener('givora:fcm-error', onFcmErr);
      window.removeEventListener('givora:fcm-token', onFcmTok);
    };
  }, []);

  const analyticsSummary = useMemo(() => {
    let totalDelivered = 0;
    let totalClicks = 0;
    for (const item of history) {
      totalDelivered += Number(item.deliveredCount ?? item.recipientCount ?? 0);
      totalClicks += Number(item.clickedCount ?? 0);
    }
    const ctr = totalDelivered > 0 ? Math.round((totalClicks / totalDelivered) * 100) : 0;
    return { totalDelivered, totalClicks, ctr };
  }, [history]);

  const handleDeviceAction = async (id: string, action: 'move_to_customer' | 'delete_device') => {
    setDeviceBusyId(id);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/push/subscribe', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ action, id }),
      });
      if (res.ok) {
        await loadStatsAndHistory();
      }
    } finally {
      setDeviceBusyId(null);
    }
  };

  const handleEnableAdminPush = async () => {
    setEnablingAdminPush(true);
    setSendError(null);
    const res = await subscribeToPush({ role: 'admin', isStandalone });
    setEnablingAdminPush(false);
    if (res.success) {
      setAdminPushActive(true);
      loadStatsAndHistory();
    } else if (res.error) {
      setSendError(res.error);
    }
  };

  const handleTestMyDevice = async () => {
    setIsTestingSelf(true);
    setSendError(null);
    setSentFeedback(null);
    try {
      // Ensure this device is subscribed as admin first
      if (isPushSupported()) {
        await subscribeToPush({ role: 'admin', isStandalone });
      }
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          type: 'custom',
          target: 'admins',
          title: isAr ? 'إشعار تجريبي — GIVORA' : 'Test Notification — GIVORA',
          body: isAr
            ? 'وصل الإشعار التجريبي إلى جهازك بنجاح.'
            : 'Test notification delivered to your device successfully.',
          url: `/${locale}/admin/notifications`,
          logToHistory: false,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error || (isAr ? 'تعذر إرسال الإشعار التجريبي' : 'Failed to send test notification')
        );
      }
      setSentFeedback({
        delivered: Number(data.deliveredCount) || 0,
        total: Number(data.totalTargets) || 0,
      });
      if ((Number(data.deliveredCount) || 0) === 0 && (Number(data.totalTargets) || 0) > 0 && data.error) {
        setSendError(String(data.error));
      }
      await loadStatsAndHistory();
    } catch (err: any) {
      setSendError(
        err?.message || (isAr ? 'تعذر إرسال الإشعار التجريبي' : 'Failed to send test notification')
      );
    } finally {
      setIsTestingSelf(false);
    }
  };

  const applyTemplate = (tpl: (typeof CAMPAIGN_TEMPLATES)[number]) => {
    setCampaignType(tpl.id);
    setBroadcastTitle(isAr ? tpl.titleAr : tpl.titleEn);
    setBroadcastBody(isAr ? tpl.bodyAr : tpl.bodyEn);
    setBroadcastUrl(`/${locale}`);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastBody.trim()) return;
    setIsSending(true);
    setSendError(null);
    setSentFeedback(null);

    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          type: campaignType,
          target: includeAdmins ? 'all' : 'customers',
          title: broadcastTitle.trim(),
          body: broadcastBody.trim(),
          url: broadcastUrl.trim() || `/${locale}`,
          image: broadcastImage.trim() || '',
          logToHistory: true,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'تعذر إرسال الإشعار' : 'Failed to send notification'));
      }

      setSentFeedback({
        delivered: Number(data.deliveredCount) || 0,
        total: Number(data.totalTargets) || 0,
      });
      if ((Number(data.deliveredCount) || 0) === 0 && (Number(data.totalTargets) || 0) > 0 && data.error) {
        setSendError(String(data.error));
      }
      setBroadcastTitle('');
      setBroadcastBody('');
      setBroadcastImage('');
      await loadStatsAndHistory();
    } catch (err: any) {
      setSendError(
        err?.message || (isAr ? 'حدث خطأ أثناء إرسال الإشعار' : 'An error occurred while sending the notification')
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-main)]">
            {isAr ? 'إشعارات تطبيق GIVORA' : 'GIVORA Push Notifications'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'إرسال العروض والتنبيهات الفورية لعملاء التطبيق ومتابعة نسب الوصول والتفاعل'
              : 'Send instant offers and alerts to app customers and track delivery and click-through rates'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={loadStatsAndHistory}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            {isAr ? 'تحديث الإحصائيات' : 'Refresh Stats'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleTestMyDevice}
            isLoading={isTestingSelf}
            leftIcon={<Send className="h-3.5 w-3.5 rtl:rotate-180" />}
          >
            {isAr ? 'اختبار إشعار لجهازي الآن' : 'Send Test to My Device'}
          </Button>
          <button
            type="button"
            onClick={handleEnableAdminPush}
            disabled={enablingAdminPush}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-sm text-xs font-extrabold border transition-all cursor-pointer ${
              adminPushActive
                ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                : 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 border-[#D4AF37]/40 hover:opacity-90'
            }`}
          >
            {enablingAdminPush ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : adminPushActive ? (
              <Check className="h-4 w-4" />
            ) : (
              <Bell className="h-4 w-4 text-[#D4AF37]" />
            )}
            <span>
              {adminPushActive
                ? isAr
                  ? 'تنبيهات الطلبات مفعّلة على جهازك'
                  : 'Order Alerts Active on Your Device'
                : isAr
                ? 'تفعيل تنبيهات الطلبات على جهازي'
                : 'Enable Order Alerts on My Device'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Subscriber & Campaign Analytics KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
              {isAr ? 'أجهزة العملاء المفعّلة' : 'Active Customer Devices'}
            </p>
            <p className="text-xl font-black text-[var(--text-main)]">{stats.customerSubscribers}</p>
            {(stats.customerAndroidCount > 0 || stats.customerWebCount > 0) && (
              <p className="text-[10px] text-[var(--text-secondary)] font-semibold mt-0.5">
                {isAr
                  ? `${stats.customerAndroidCount} تطبيق أندرويد • ${stats.customerWebCount} ويب/آيفون`
                  : `${stats.customerAndroidCount} Android App • ${stats.customerWebCount} Web/iOS`}
              </p>
            )}
          </div>
        </div>

        <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
              {isAr ? 'إجمالي الاستلام الناجح' : 'Total Delivered'}
            </p>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">{analyticsSummary.totalDelivered}</p>
          </div>
        </div>

        <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-200 dark:border-blue-800">
            <MousePointerClick className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
              {isAr
                ? `إجمالي الضغطات (${analyticsSummary.ctr}%)`
                : `Total Clicks (${analyticsSummary.ctr}%)`}
            </p>
            <p className="text-xl font-black text-blue-600 dark:text-blue-400">{analyticsSummary.totalClicks}</p>
          </div>
        </div>

        <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-neutral-950 text-[#D4AF37] flex items-center justify-center shrink-0 border border-[#D4AF37]/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
              {isAr ? 'أجهزة الإدارة المفعّلة' : 'Active Admin Devices'}
            </p>
            <p className="text-xl font-black text-[var(--text-main)]">{stats.adminSubscribers}</p>
            {(stats.adminAndroidCount > 0 || stats.adminWebCount > 0) && (
              <p className="text-[10px] text-[var(--text-secondary)] font-semibold mt-0.5">
                {isAr
                  ? `${stats.adminAndroidCount} تطبيق الإدارة • ${stats.adminWebCount} ويب`
                  : `${stats.adminAndroidCount} Admin App • ${stats.adminWebCount} Web`}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Admin APK connection hint when 0 native Admin APKs are registered yet */}
      {!isLoading && stats.adminAndroidCount === 0 && (
        <div className="p-4 rounded-sm border border-[#D4AF37]/40 bg-[#09090B] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-extrabold text-[#E8C868]">
              {clientFlavor === 'admin_apk'
                ? isAr
                  ? 'أنت داخل تطبيق الإدارة — اضغط لتفعيل ربط إشعارات التطبيق الآن'
                  : 'You are inside the Admin App — tap to link push notifications now'
                : isAr
                ? 'لا يوجد جهاز مسجّل من تطبيق الإدارة (GIVORA-Admin) بعد'
                : 'No GIVORA-Admin app device registered yet'}
            </p>
            <p className="text-[11px] text-neutral-300 leading-relaxed">
              {clientFlavor === 'admin_apk'
                ? isAr
                  ? 'بمجرد الربط ستصلك إشعارات الطلبات الجديدة من تطبيق الإدارة فقط بدلاً من متصفح Chrome.'
                  : 'Once linked, new order alerts will be delivered directly via the Admin App instead of Chrome.'
                : isAr
                ? 'حالياً أنت فاتح لوحة التحكم من المتصفح (Chrome)، لذلك تصلك الطلبات من Chrome. افتح تطبيق GIVORA-Admin الرسمي وسيتحوّل الاستلام للتطبيق تلقائياً.'
                : 'You are currently accessing the dashboard from a browser (Chrome), so order alerts go to Chrome. Open the official GIVORA-Admin app to switch delivery automatically.'}
            </p>
            {clientFlavor === 'admin_apk' && nativeFcmError && (
              <p className="text-[10px] font-mono text-amber-300/90 break-all pt-0.5" dir="ltr">
                FCM: {nativeFcmError}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {clientFlavor === 'admin_apk' ? (
              <button
                type="button"
                onClick={handleEnableAdminPush}
                disabled={enablingAdminPush}
                className="px-3.5 py-2 rounded-sm bg-white text-neutral-950 text-xs font-extrabold hover:opacity-90 cursor-pointer disabled:opacity-60"
              >
                {enablingAdminPush
                  ? isAr
                    ? 'جاري الربط...'
                    : 'Linking...'
                  : isAr
                  ? 'ربط تطبيق الإدارة الآن'
                  : 'Link Admin App Now'}
              </button>
            ) : (
              <a
                href="https://github.com/meda117/Givoraegy/releases/download/android-latest/GIVORA-Admin.apk"
                className="px-3.5 py-2 rounded-sm bg-white text-neutral-950 text-xs font-extrabold hover:opacity-90"
              >
                {isAr ? 'تحميل آخر نسخة من GIVORA-Admin' : 'Download Latest GIVORA-Admin'}
              </a>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Composer + Live Preview */}
        <div className="lg:col-span-6 bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <h2 className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
              <Send className="h-4 w-4" />
              <span>
                {isAr ? 'إنشاء وإرسال إشعار بريميم للعملاء' : 'Compose & Send Customer Push Notification'}
              </span>
            </h2>
            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                stats.fcmReady
                  ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-600 border-amber-500/20'
              }`}
            >
              {stats.fcmReady
                ? isAr
                  ? 'متصل (أندرويد + ويب)'
                  : 'Connected (Android + Web)'
                : isAr
                ? `ويب فقط (${stats.fcmDiagnostic || 'fcm_off'})`
                : `Web Only (${stats.fcmDiagnostic || 'fcm_off'})`}
            </span>
          </div>

          {/* Quick Luxury Presets */}
          <div className="flex flex-wrap gap-2">
            {CAMPAIGN_TEMPLATES.map((tpl) => {
              const Icon = tpl.icon;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    campaignType === tpl.id
                      ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 border-neutral-950 dark:border-white'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-main)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{isAr ? `قالب ${tpl.labelAr}` : `${tpl.labelEn} Template`}</span>
                </button>
              );
            })}
          </div>

          {sentFeedback && (
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-sm text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0" />
              <span>
                {isAr
                  ? `تم إرسال الإشعار بنجاح! استقبله ${sentFeedback.delivered} من أصل ${sentFeedback.total} جهاز مفعّل.`
                  : `Notification sent successfully! Delivered to ${sentFeedback.delivered} of ${sentFeedback.total} active devices.`}
              </span>
            </div>
          )}

          {sendError && (
            <div className="p-3.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-sm text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{sendError}</span>
            </div>
          )}

          <form onSubmit={handleSendBroadcast} className="space-y-4">
            <Input
              label={isAr ? 'عنوان الإشعار' : 'Notification Title'}
              placeholder={
                isAr
                  ? 'مثال: خصم خاص 25% في GIVORA لفترة محدودة!'
                  : 'e.g. Special 25% Off at GIVORA for a limited time!'
              }
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              required
            />
            <Textarea
              label={isAr ? 'تفاصيل الإشعار' : 'Notification Message'}
              placeholder={
                isAr
                  ? 'اكتب تفاصيل العرض أو المنتج الجديد بشكل جذاب...'
                  : 'Write an engaging message about your offer or new arrival...'
              }
              value={broadcastBody}
              onChange={(e) => setBroadcastBody(e.target.value)}
              rows={3}
              required
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={isAr ? 'الرابط عند الضغط على الإشعار' : 'Click Destination URL'}
                placeholder={isAr ? '/ar أو /ar/products/...' : '/en or /en/products/...'}
                value={broadcastUrl}
                onChange={(e) => setBroadcastUrl(e.target.value)}
                leftElement={<LinkIcon className="h-3.5 w-3.5" />}
                dir="ltr"
              />
              <Input
                label={isAr ? 'رابط صورة العرض أو المنتج (اختياري)' : 'Offer / Product Image URL (Optional)'}
                placeholder="https://ik.imagekit.io/..."
                value={broadcastImage}
                onChange={(e) => setBroadcastImage(e.target.value)}
                leftElement={<ImageIcon className="h-3.5 w-3.5" />}
                dir="ltr"
              />
            </div>

            {/* Live Lock-Screen Notification Preview */}
            <div className="p-4 rounded-xl bg-[#09090B] border border-neutral-800 space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
                {isAr ? 'معاينة شكل الإشعار على موبايل العميل' : 'Customer Lock-Screen Preview'}
              </span>
              <div className="rounded-xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5 text-white space-y-2">
                <div className="flex items-start gap-3">
                  <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-white/15 shrink-0">
                    <Image src="/icon-192.png" alt="GIVORA" fill className="object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white truncate">
                        {broadcastTitle ||
                          (isAr ? 'عنوان الإشعار يظهر هنا — GIVORA' : 'Notification Title Appears Here — GIVORA')}
                      </span>
                      <span className="text-[10px] text-neutral-400 shrink-0">{isAr ? 'الآن' : 'Now'}</span>
                    </div>
                    <p className="text-[11px] text-neutral-300 mt-0.5 line-clamp-2 leading-relaxed">
                      {broadcastBody ||
                        (isAr
                          ? 'تفاصيل العرض أو الخصم أو المنتج الجديد تظهر هنا بشكل واضح وفخم على شاشة قفل العميل.'
                          : "Your offer, discount, or new product message appears clearly on the customer's lock screen.")}
                    </p>
                  </div>
                </div>
                {broadcastImage && (
                  <div className="relative w-full h-28 rounded-lg overflow-hidden border border-white/10">
                    <img src={broadcastImage} alt="" className="w-full h-full object-cover" />
                  </div>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeAdmins}
                onChange={(e) => setIncludeAdmins(e.target.checked)}
                className="accent-neutral-950 dark:accent-white h-4 w-4 rounded-xs"
              />
              <span>{isAr ? 'إرسال نسخة لأجهزة الإدارة أيضاً' : 'Also send a copy to admin devices'}</span>
            </label>

            <Button
              type="submit"
              size="lg"
              isLoading={isSending}
              leftIcon={<Send className="h-4 w-4 rtl:rotate-180" />}
            >
              {isAr ? 'إرسال الإشعار الآن' : 'Send Notification Now'}
            </Button>
          </form>
        </div>

        {/* Sent Campaigns History with Live Delivery & Click Analytics */}
        <div className="lg:col-span-6 bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <h2 className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
              <Clock className="h-4 w-4" />
              <span>
                {isAr
                  ? 'سجل الإشعارات وإحصائيات الاستلام والضغطات'
                  : 'Notification History & Delivery Analytics'}
              </span>
            </h2>
            <span className="text-xs text-[var(--text-secondary)] font-semibold">
              {isAr ? `${history.length} إشعار` : `${history.length} sent`}
            </span>
          </div>

          {isLoading ? (
            <div className="py-12 flex justify-center">
              <div className="w-6 h-6 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
            </div>
          ) : history.length > 0 ? (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pe-1">
              {history.map((item) => {
                const delivered = Number(item.deliveredCount ?? item.recipientCount ?? 0);
                const targeted = Number(item.recipientCount ?? delivered);
                const clicks = Number(item.clickedCount ?? 0);
                const ctr = delivered > 0 ? Math.round((clicks / delivered) * 100) : 0;

                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-extrabold text-[var(--text-main)] leading-snug">{item.title}</h3>
                      <span className="text-[10px] text-[var(--text-secondary)] font-mono shrink-0">
                        {new Date(item.sentAt).toLocaleString(isAr ? 'ar-EG' : 'en-EG', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>

                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">{item.body}</p>

                    {/* Real Delivery & Click Tracking Metrics */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-color)]">
                      <div className="p-2 rounded-xs bg-emerald-500/10 border border-emerald-500/20 text-center">
                        <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 block">
                          {isAr ? 'استقبله بنجاح' : 'Delivered'}
                        </span>
                        <strong className="text-sm font-black text-emerald-700 dark:text-emerald-300 font-mono">
                          {delivered}
                          {targeted > delivered ? ` / ${targeted}` : ''}
                        </strong>
                      </div>

                      <div className="p-2 rounded-xs bg-blue-500/10 border border-blue-500/20 text-center">
                        <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-400 block">
                          {isAr ? 'ضغطوا عليه' : 'Clicked'}
                        </span>
                        <strong className="text-sm font-black text-blue-700 dark:text-blue-300 font-mono">
                          {clicks}
                        </strong>
                      </div>

                      <div className="p-2 rounded-xs bg-neutral-200/60 dark:bg-neutral-800 border border-neutral-300/60 dark:border-neutral-700 text-center">
                        <span className="text-[10px] font-semibold text-[var(--text-secondary)] block">
                          {isAr ? 'نسبة التفاعل' : 'CTR'}
                        </span>
                        <strong className="text-sm font-black text-[var(--text-main)] font-mono">
                          {ctr}%
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={<Bell className="h-8 w-8 text-[var(--text-secondary)]" />}
              title={isAr ? 'لا توجد إشعارات مرسلة بعد' : 'No notifications sent yet'}
              description={
                isAr
                  ? 'أي إشعار ترسله من هنا أو من صفحة المنتجات أو الكوبونات هيظهر هنا مع عدد اللي استقبلوه وعدد اللي ضغطوا عليه.'
                  : 'Any notification sent from here, Products, or Coupons will appear here with real-time delivery and click metrics.'
              }
            />
          )}
        </div>
      </div>

      {/* Registered Devices Manager — Strict Admin vs Customer Separation */}
      {devices.length > 0 && (
        <div className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
                <Smartphone className="h-4 w-4" />
                <span>{isAr ? 'الأجهزة المفعّلة للإشعارات' : 'Registered Push Devices'}</span>
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {isAr ? 'حساب الإدارة:' : 'Admin Account:'}{' '}
                <span className="font-mono font-bold text-[var(--text-main)]">{stats.adminEmail || 'Admin'}</span>
              </p>
            </div>
            {stats.reclassifiedCount > 0 && (
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                {isAr
                  ? `تم تصحيح ${stats.reclassifiedCount} جهاز ونقلهم للعملاء تلقائياً ✓`
                  : `Auto-reclassified ${stats.reclassifiedCount} device(s) as customer ✓`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pe-1">
            {devices.map((dev) => {
              const isAdminDev = dev.role === 'admin';
              const isBusy = deviceBusyId === dev.id;
              return (
                <div
                  key={dev.id}
                  className="p-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          isAdminDev
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {isAdminDev ? (isAr ? 'إدارة' : 'Admin') : isAr ? 'عميل' : 'Customer'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--text-secondary)]">
                        {dev.platform === 'android' ? (
                          <>
                            <Smartphone className="h-3 w-3 text-emerald-600" />
                            <span>{isAr ? 'تطبيق أندرويد' : 'Android App'}</span>
                          </>
                        ) : (
                          <>
                            <Globe className="h-3 w-3" />
                            <span>
                              {dev.platform === 'ios'
                                ? isAr
                                  ? 'آيفون'
                                  : 'iOS'
                                : isAr
                                ? 'متصفح'
                                : 'Browser'}
                            </span>
                          </>
                        )}
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-[var(--text-main)] truncate" dir="ltr">
                      {dev.email ||
                        dev.phone ||
                        (isAdminDev
                          ? stats.adminEmail || (isAr ? 'جهاز إدارة' : 'Admin Device')
                          : isAr
                          ? 'عميل التطبيق'
                          : 'App Customer')}
                    </p>
                    {dev.updatedAt && (
                      <p className="text-[10px] text-[var(--text-secondary)] font-mono">
                        {new Date(dev.updatedAt).toLocaleString(isAr ? 'ar-EG' : 'en-EG', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isAdminDev && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeviceAction(dev.id, 'move_to_customer')}
                        title={isAr ? 'تحويل هذا الجهاز إلى عميل' : 'Move this device to customer'}
                        className="p-1.5 rounded-xs border border-[var(--border-color)] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-50"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeviceAction(dev.id, 'delete_device')}
                      title={isAr ? 'حذف الجهاز' : 'Delete device'}
                      className="p-1.5 rounded-xs border border-[var(--border-color)] text-neutral-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
