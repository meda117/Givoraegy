'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import Image from 'next/image';
import Link from 'next/link';
import { BellRing, Send, X, CheckCircle2, AlertCircle, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import type { Locale } from '@/types';

export interface QuickPushDraft {
  type: 'new_product' | 'discount' | 'offer' | 'custom';
  title: string;
  body: string;
  url: string;
  image?: string;
  contextLabel?: string;
}

interface QuickPushModalProps {
  draft: QuickPushDraft | null;
  onClose: () => void;
}

export function QuickPushModal({ draft, onClose }: QuickPushModalProps) {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState(`/${locale}`);
  const [image, setImage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [includeAdmins, setIncludeAdmins] = useState(true);
  const [result, setResult] = useState<{ delivered: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (draft) {
      setTitle(draft.title);
      setBody(draft.body);
      setUrl(draft.url || `/${locale}`);
      setImage(draft.image || '');
      setResult(null);
      setError(null);
    }
  }, [draft, locale]);

  if (!draft) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setIsSending(true);
    setError(null);
    setResult(null);

    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          type: draft.type,
          target: includeAdmins ? 'all' : 'customers',
          title: title.trim(),
          body: body.trim(),
          url: url.trim() || `/${locale}`,
          image: image.trim() || '',
          logToHistory: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error ||
            (isAr ? 'تعذر إرسال الإشعار الإعلاني' : 'Failed to send promotional notification')
        );
      }
      setResult({
        delivered: Number(json.deliveredCount) || 0,
        total: Number(json.totalTargets) || 0,
      });
      if ((Number(json.deliveredCount) || 0) === 0 && (Number(json.totalTargets) || 0) > 0 && json.error) {
        setError(String(json.error));
      }
    } catch (err: any) {
      setError(err?.message || (isAr ? 'حدث خطأ أثناء الإرسال' : 'An error occurred while sending'));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl bg-white dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#09090B] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E8C868] flex items-center justify-center shrink-0">
              <BellRing className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold truncate">
                {isAr ? 'إرسال إشعار إعلاني بريميم' : 'Send Premium Push Notification'}
              </h3>
              {draft.contextLabel && (
                <p className="text-[11px] text-neutral-400 truncate mt-0.5">{draft.contextLabel}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSend} className="p-5 space-y-4">
          {result && (
            <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {result.total > 0
                    ? isAr
                      ? `تم إرسال الإشعار بنجاح! استقبله ${result.delivered} من أصل ${result.total} جهاز مفعّل.`
                      : `Notification sent! Delivered to ${result.delivered} of ${result.total} active devices.`
                    : isAr
                    ? 'تم حفظ الإشعار في السجل — لا توجد أجهزة عملاء مفعّلة للإشعارات بعد (0 جهاز). بمجرد تفعيل العملاء للإشعارات سيصلهم الإشعار فوراً.'
                    : 'Notification saved to history — no subscribed customer devices yet (0 devices). Once customers enable notifications, they will receive alerts immediately.'}
                </span>
              </div>
              <Link
                href={`/${locale}/admin/notifications`}
                onClick={onClose}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 underline"
              >
                <span>
                  {isAr
                    ? 'متابعة إحصائيات الاستلام والضغطات في مركز الإشعارات'
                    : 'Track delivery & click stats in Notifications Center'}
                </span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 flex items-center gap-2 text-xs font-bold text-red-600 dark:text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <Input
            label={isAr ? 'عنوان الإشعار' : 'Notification Title'}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <Textarea
            label={isAr ? 'نص الإشعار الإعلاني' : 'Notification Message'}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            required
          />

          {/* Live Luxury Mobile Lock-Screen Preview */}
          <div className="p-3.5 rounded-xl bg-[#09090B] border border-neutral-800 space-y-2">
            <span className="text-[10px] font-bold text-neutral-400 block">
              {isAr ? 'معاينة شكل الإشعار على موبايل العميل' : 'Mobile Lock-Screen Preview'}
            </span>
            <div className="rounded-xl bg-white/10 border border-white/15 p-3 text-white space-y-2">
              <div className="flex items-start gap-2.5">
                <div className="relative w-9 h-9 rounded-lg overflow-hidden border border-white/15 shrink-0">
                  <Image src="/icon-192.png" alt="GIVORA" fill className="object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold truncate">
                      {title || (isAr ? 'عنوان الإشعار' : 'Notification Title')}
                    </span>
                    <span className="text-[10px] text-neutral-400 shrink-0">{isAr ? 'الآن' : 'now'}</span>
                  </div>
                  <p className="text-[11px] text-neutral-300 mt-0.5 line-clamp-2 leading-relaxed">
                    {body || (isAr ? 'نص الإشعار' : 'Notification body')}
                  </p>
                </div>
              </div>
              {image && (
                <div className="relative w-full h-28 rounded-lg overflow-hidden border border-white/10">
                  <img src={image} alt="" className="w-full h-full object-cover" />
                </div>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={includeAdmins}
              onChange={(e) => setIncludeAdmins(e.target.checked)}
              className="accent-neutral-950 dark:accent-white h-4 w-4 rounded-xs"
            />
            <span>{isAr ? 'إرسال نسخة لأجهزة الإدارة أيضاً' : 'Also send a copy to admin devices'}</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              {isAr ? 'إغلاق' : 'Close'}
            </Button>
            <Button
              type="submit"
              isLoading={isSending}
              leftIcon={<Send className="h-4 w-4 rtl:rotate-180" />}
            >
              {isAr ? 'إرسال الإشعار لعملاء التطبيق الآن' : 'Send Push Notification Now'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
