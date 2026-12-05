'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import {
  Bell,
  Send,
  Check,
  Clock,
  Tag,
  Percent,
  Package,
  Smartphone,
  Users,
  ShieldCheck,
  Link as LinkIcon,
  Image as ImageIcon,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/ui/empty-state';
import { subscribeToPush, getNotificationPermission, isPushSupported } from '@/lib/push/client';
import { usePwa } from '@/lib/store/pwa-context';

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
}

const CAMPAIGN_TEMPLATES = [
  {
    id: 'offer' as const,
    label: 'عرض خاص',
    icon: Tag,
    title: 'عرض حصري لفترة محدودة من GIVORA',
    body: 'اكتشف أقوى عروض جيفورا اليوم قبل انتهاء الكمية — اطلب الآن وتوصيل سريع لكل مصر!',
    url: '/ar',
  },
  {
    id: 'discount' as const,
    label: 'خصومات',
    icon: Percent,
    title: 'خصومات تصل إلى 30% في GIVORA',
    body: 'تشكيلة مختارة من أجدد المنتجات بأسعار مخفضة لفترة محدودة — لحّق خصمك دلوقتي!',
    url: '/ar',
  },
  {
    id: 'new_product' as const,
    label: 'منتج جديد',
    icon: Package,
    title: 'وصل حديثاً في GIVORA — كوليكشن جديد',
    body: 'منتجات تريندي جديدة نزلت دلوقتي على التطبيق — كن أول من يقتنيها!',
    url: '/ar',
  },
];

export default function AdminNotificationsPage() {
  const { isStandalone } = usePwa();
  const [campaignType, setCampaignType] = useState<'offer' | 'discount' | 'new_product' | 'custom'>('offer');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastUrl, setBroadcastUrl] = useState('/ar');
  const [broadcastImage, setBroadcastImage] = useState('');

  const [isSending, setIsSending] = useState(false);
  const [sentFeedback, setSentFeedback] = useState<{ delivered: number; total: number } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const [stats, setStats] = useState({
    customerSubscribers: 0,
    adminSubscribers: 0,
    isConfigured: true,
  });
  const [history, setHistory] = useState<BroadcastRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [enablingAdminPush, setEnablingAdminPush] = useState(false);
  const [adminPushActive, setAdminPushActive] = useState(false);

  const loadStatsAndHistory = async () => {
    setIsLoading(true);
    try {
      const [statsRes, snap] = await Promise.all([
        fetch('/api/push/subscribe', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        getDocs(collection(db, 'notifications')).catch(() => null),
      ]);

      if (statsRes) {
        setStats({
          customerSubscribers: Number(statsRes.customerSubscribers) || 0,
          adminSubscribers: Number(statsRes.adminSubscribers) || 0,
          isConfigured: Boolean(statsRes.isConfigured),
        });
      }

      if (snap) {
        const loaded: BroadcastRecord[] = [];
        snap.forEach((d) => {
          loaded.push({ id: d.id, ...(d.data() as any) });
        });
        loaded.sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
        setHistory(loaded);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadStatsAndHistory();
    if (isPushSupported() && getNotificationPermission() === 'granted') {
      setAdminPushActive(true);
    }
  }, []);

  const handleEnableAdminPush = async () => {
    setEnablingAdminPush(true);
    const res = await subscribeToPush({ role: 'admin', isStandalone });
    setEnablingAdminPush(false);
    if (res.success) {
      setAdminPushActive(true);
      loadStatsAndHistory();
    } else if (res.error) {
      setSendError(res.error);
    }
  };

  const applyTemplate = (tpl: (typeof CAMPAIGN_TEMPLATES)[number]) => {
    setCampaignType(tpl.id);
    setBroadcastTitle(tpl.title);
    setBroadcastBody(tpl.body);
    setBroadcastUrl(tpl.url);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastBody.trim()) return;
    setIsSending(true);
    setSendError(null);
    setSentFeedback(null);

    try {
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: campaignType,
          target: 'customers',
          title: broadcastTitle.trim(),
          body: broadcastBody.trim(),
          url: broadcastUrl.trim() || '/ar',
          image: broadcastImage.trim() || '',
          logToHistory: true,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر إرسال الإشعار');
      }

      setSentFeedback({
        delivered: Number(data.deliveredCount) || 0,
        total: Number(data.totalTargets) || 0,
      });
      setBroadcastTitle('');
      setBroadcastBody('');
      setBroadcastImage('');
      await loadStatsAndHistory();
    } catch (err: any) {
      setSendError(err?.message || 'حدث خطأ أثناء إرسال الإشعار');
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
            مركز إشعارات تطبيق GIVORA
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            إرسال إشعارات فورية فاخرة لشاشة قفل عملاء التطبيق (تصل حتى لو التطبيق مقفول) + إرسال تلقائي عند إضافة منتج أو خصم أو كوبون جديد
          </p>
        </div>

        <button
          type="button"
          onClick={handleEnableAdminPush}
          disabled={enablingAdminPush}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-sm text-xs font-extrabold border transition-all cursor-pointer shrink-0 ${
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
              ? 'تنبيهات الطلبات الجديدة مفعّلة على جهازك'
              : 'تفعيل تنبيهات الطلبات الجديدة على جهازي'}
          </span>
        </button>
      </div>

      {/* Live Subscriber KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">أجهزة العملاء المفعّلة للإشعارات</p>
            <p className="text-xl font-black text-[var(--text-main)]">{stats.customerSubscribers}</p>
          </div>
        </div>

        <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-neutral-950 text-[#D4AF37] flex items-center justify-center shrink-0 border border-[#D4AF37]/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">أجهزة الإدارة المفعّلة للطلبات</p>
            <p className="text-xl font-black text-[var(--text-main)]">{stats.adminSubscribers}</p>
          </div>
        </div>

        <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">الإشعارات التلقائية</p>
            <p className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
              مفعّلة للمنتجات الجديدة والخصومات والكوبونات والطلبات
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Composer + Live Preview */}
        <div className="lg:col-span-7 bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <h2 className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
              <Send className="h-4 w-4" />
              <span>إنشاء وإرسال إشعار بريميم للعملاء</span>
            </h2>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
              Web Push Live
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
                  <span>قالب {tpl.label}</span>
                </button>
              );
            })}
          </div>

          {sentFeedback && (
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-sm text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0" />
              <span>
                تم إرسال الإشعار بنجاح! وصل إلى {sentFeedback.delivered} من أصل {sentFeedback.total} جهاز مفعّل.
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
              label="عنوان الإشعار"
              placeholder="مثال: خصم خاص 25% في GIVORA لفترة محدودة!"
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              required
            />
            <Textarea
              label="تفاصيل الإشعار"
              placeholder="اكتب تفاصيل العرض أو المنتج الجديد بشكل جذاب..."
              value={broadcastBody}
              onChange={(e) => setBroadcastBody(e.target.value)}
              rows={3}
              required
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="الرابط عند الضغط على الإشعار"
                placeholder="/ar أو /ar/products/..."
                value={broadcastUrl}
                onChange={(e) => setBroadcastUrl(e.target.value)}
                leftElement={<LinkIcon className="h-3.5 w-3.5" />}
                dir="ltr"
              />
              <Input
                label="رابط صورة العرض أو المنتج (اختياري)"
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
                معاينة شكل الإشعار على موبايل العميل
              </span>
              <div className="rounded-xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5 text-white space-y-2">
                <div className="flex items-start gap-3">
                  <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-white/15 shrink-0">
                    <Image src="/icon-192.png" alt="GIVORA" fill className="object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white truncate">
                        {broadcastTitle || 'عنوان الإشعار يظهر هنا — GIVORA'}
                      </span>
                      <span className="text-[10px] text-neutral-400 shrink-0">الآن</span>
                    </div>
                    <p className="text-[11px] text-neutral-300 mt-0.5 line-clamp-2 leading-relaxed">
                      {broadcastBody || 'تفاصيل العرض أو الخصم أو المنتج الجديد تظهر هنا بشكل واضح وفخم على شاشة قفل العميل.'}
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

            <Button
              type="submit"
              size="lg"
              isLoading={isSending}
              leftIcon={<Send className="h-4 w-4 rtl:rotate-180" />}
            >
              إرسال الإشعار لجميع عملاء التطبيق الآن
            </Button>
          </form>
        </div>

        {/* Sent Campaigns History */}
        <div className="lg:col-span-5 bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <h2 className="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
              <Clock className="h-4 w-4" />
              <span>سجل الإشعارات المرسلة</span>
            </h2>
            <span className="text-xs text-[var(--text-secondary)] font-semibold">{history.length} إشعار</span>
          </div>

          {isLoading ? (
            <div className="py-12 flex justify-center">
              <div className="w-6 h-6 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
            </div>
          ) : history.length > 0 ? (
            <div className="space-y-3 max-h-[540px] overflow-y-auto pe-1">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-extrabold text-[var(--text-main)] leading-snug">{item.title}</h3>
                    <span className="text-[10px] text-[var(--text-secondary)] font-mono shrink-0">
                      {new Date(item.sentAt).toLocaleDateString('ar-EG')}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">{item.body}</p>
                  <div className="flex items-center justify-between pt-1 text-[10px] text-[var(--text-secondary)]">
                    <span className="font-semibold">
                      وصل إلى {item.deliveredCount ?? item.recipientCount ?? 0} جهاز
                    </span>
                    {item.url && <span className="font-mono truncate max-w-[140px]">{item.url}</span>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Bell className="h-8 w-8 text-[var(--text-secondary)]" />}
              title="لا توجد إشعارات مرسلة بعد"
              description="أي إشعار ترسله يدوياً أو يخرج تلقائياً عند إضافة منتج جديد أو خصم أو كوبون هيظهر هنا."
            />
          )}
        </div>
      </div>
    </div>
  );
}
