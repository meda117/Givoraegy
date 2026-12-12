'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import {
  Smartphone,
  Download,
  Save,
  Check,
  Sparkles,
  Bell,
  Plus,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { DEFAULT_APP_UPDATE_CONFIG, type AppUpdateConfig } from '@/lib/app-update/config';
import type { Locale } from '@/types';

export function AppUpdateManager() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const [cfg, setCfg] = useState<AppUpdateConfig>(DEFAULT_APP_UPDATE_CONFIG);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isNotifying, setIsNotifying] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/app-update', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.config) setCfg(j.config);
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  const bumpVersion = (target: 'store' | 'admin') => {
    setCfg((prev) => {
      if (target === 'store') {
        const nextBuild = (Number(prev.storeLatestBuild) || 7) + 1;
        return { ...prev, storeLatestBuild: nextBuild, storeVersionName: `1.0.${nextBuild}`, enabled: true };
      }
      const nextBuild = (Number(prev.adminLatestBuild) || 7) + 1;
      return { ...prev, adminLatestBuild: nextBuild, adminVersionName: `1.0.${nextBuild}`, enabled: true };
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/app-update', {
        method: 'POST',
        headers,
        body: JSON.stringify(cfg),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || (isAr ? 'تعذر حفظ إعدادات التحديث' : 'Failed to save update settings'));
      }
      setCfg(json.config);
      setFeedback({
        type: 'success',
        text: cfg.enabled
          ? isAr
            ? `تم نشر إعلان التحديث v${cfg.storeVersionName} بنجاح! سيظهر فوراً لكل عميل يستخدم نسخة أقدم.`
            : `Update banner v${cfg.storeVersionName} published! It will appear immediately for users on older builds.`
          : isAr
          ? 'تم حفظ إعدادات التحديث بنجاح.'
          : 'App update settings saved successfully.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || (isAr ? 'حدث خطأ أثناء الحفظ' : 'An error occurred while saving'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePushUpdateAlert = async () => {
    setIsNotifying(true);
    setFeedback(null);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          type: 'offer',
          target: 'customers',
          title: `${isAr ? cfg.titleAr : cfg.titleEn || cfg.titleAr} (v${cfg.storeVersionName})`,
          body: isAr
            ? 'افتح تطبيق GIVORA الآن لتحميل التحديث الجديد والاستمتاع بأسرع تجربة تسوق ومزايا حصرية!'
            : 'Open the GIVORA app now to download the latest update for a faster shopping experience and exclusive features!',
          url: `/${locale}`,
          logToHistory: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'تعذر إرسال إشعار التحديث' : 'Failed to send update notification'));
      }
      setFeedback({
        type: 'success',
        text: isAr
          ? `تم إرسال إشعار التحديث الجديد بنجاح إلى ${data.deliveredCount || 0} جهاز!`
          : `Update notification sent successfully to ${data.deliveredCount || 0} devices!`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || (isAr ? 'تعذر إرسال الإشعار' : 'Failed to send notification'),
      });
    } finally {
      setIsNotifying(false);
    }
  };

  const activeTitle = isAr ? cfg.titleAr : cfg.titleEn || cfg.titleAr;
  const activeNotes = isAr ? cfg.notesAr : cfg.notesEn || cfg.notesAr;
  const previewNotes = activeNotes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);

  return (
    <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <div>
          <h2 className="text-sm font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[#D4AF37]" />
            <span>
              {isAr
                ? 'إعلان تحديثات تطبيق الأندرويد داخل التطبيق (In-App Update)'
                : 'Android In-App Update Announcement'}
            </span>
          </h2>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            {isAr
              ? 'عندما تصدر نسخة جديدة من التطبيق، فعّل التحديث هنا وارفع رقم الإصدار — وسيظهر إعلان فخم بزر تحميل مباشر داخل التطبيق لكل عميل على نسخة أقدم.'
              : 'When releasing a new app build, enable updates here and bump the version — users on older versions will see a sleek in-app prompt with a direct download button.'}
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={cfg.enabled}
            onChange={(e) => setCfg((p) => ({ ...p, enabled: e.target.checked }))}
            className="accent-black dark:accent-[#D4AF37] h-4 w-4"
          />
          <span className="text-xs font-extrabold text-neutral-900 dark:text-white">
            {cfg.enabled
              ? isAr
                ? 'الإعلان مفعّل'
                : 'Banner Active'
              : isAr
              ? 'الإعلان متوقف'
              : 'Banner Paused'}
          </span>
        </label>
      </div>

      {isLoading ? (
        <p className="text-xs text-neutral-500 py-4">
          {isAr ? 'جاري تحميل إعدادات تحديث التطبيق...' : 'Loading app update settings...'}
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Form Controls */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Store APK Version */}
              <div className="p-3.5 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/50 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-neutral-900 dark:text-white">
                    {isAr ? 'إصدار تطبيق العملاء (GIVORA)' : 'Customer App Version (GIVORA)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => bumpVersion('store')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-[10px] font-extrabold cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{isAr ? '+1 إصدار' : '+1 Build'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label={isAr ? 'رقم البناء (Build)' : 'Build Number'}
                    type="number"
                    min={1}
                    value={String(cfg.storeLatestBuild)}
                    onChange={(e) => {
                      const n = Math.max(1, parseInt(e.target.value, 10) || 1);
                      setCfg((p) => ({ ...p, storeLatestBuild: n, storeVersionName: `1.0.${n}` }));
                    }}
                  />
                  <Input
                    label={isAr ? 'اسم الإصدار' : 'Version Name'}
                    value={cfg.storeVersionName}
                    onChange={(e) => setCfg((p) => ({ ...p, storeVersionName: e.target.value }))}
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Admin APK Version */}
              <div className="p-3.5 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/50 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-neutral-900 dark:text-white">
                    {isAr ? 'إصدار تطبيق الإدارة (Admin)' : 'Admin App Version'}
                  </span>
                  <button
                    type="button"
                    onClick={() => bumpVersion('admin')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-[10px] font-extrabold cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{isAr ? '+1 إصدار' : '+1 Build'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label={isAr ? 'رقم البناء (Build)' : 'Build Number'}
                    type="number"
                    min={1}
                    value={String(cfg.adminLatestBuild)}
                    onChange={(e) => {
                      const n = Math.max(1, parseInt(e.target.value, 10) || 1);
                      setCfg((p) => ({ ...p, adminLatestBuild: n, adminVersionName: `1.0.${n}` }));
                    }}
                  />
                  <Input
                    label={isAr ? 'اسم الإصدار' : 'Version Name'}
                    value={cfg.adminVersionName}
                    onChange={(e) => setCfg((p) => ({ ...p, adminVersionName: e.target.value }))}
                    dir="ltr"
                  />
                </div>
              </div>
            </div>

            <Input
              label={isAr ? 'عنوان إعلان التحديث' : 'Update Announcement Title'}
              value={isAr ? cfg.titleAr : cfg.titleEn}
              onChange={(e) =>
                setCfg((p) => (isAr ? { ...p, titleAr: e.target.value } : { ...p, titleEn: e.target.value }))
              }
            />

            <Textarea
              label={
                isAr
                  ? 'الجديد في التحديث (اكتب كل ميزة في سطر منفصل)'
                  : "What's New (write each highlight on a new line)"
              }
              rows={3}
              value={isAr ? cfg.notesAr : cfg.notesEn}
              onChange={(e) =>
                setCfg((p) => (isAr ? { ...p, notesAr: e.target.value } : { ...p, notesEn: e.target.value }))
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={isAr ? 'رابط تحميل GIVORA.apk' : 'GIVORA.apk Download URL'}
                value={cfg.storeDownloadUrl}
                onChange={(e) => setCfg((p) => ({ ...p, storeDownloadUrl: e.target.value }))}
                dir="ltr"
              />
              <Input
                label={isAr ? 'رابط تحميل GIVORA-Admin.apk' : 'GIVORA-Admin.apk Download URL'}
                value={cfg.adminDownloadUrl}
                onChange={(e) => setCfg((p) => ({ ...p, adminDownloadUrl: e.target.value }))}
                dir="ltr"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-neutral-900 dark:text-white cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cfg.forceUpdate}
                onChange={(e) => setCfg((p) => ({ ...p, forceUpdate: e.target.checked }))}
                className="accent-black dark:accent-[#D4AF37] h-4 w-4"
              />
              <div>
                <p className="font-bold">
                  {isAr ? 'تحديث إجباري (إخفاء زر "لاحقاً")' : 'Force Update (hide "Later" button)'}
                </p>
                <p className="text-[11px] text-neutral-500">
                  {isAr
                    ? 'فعّله فقط عند وجود تحديث مهم جدًا لا يمكن الاستمرار بدونه.'
                    : 'Enable only for critical updates required to continue using the app.'}
                </p>
              </div>
            </label>

            {feedback && (
              <div
                className={`p-3 rounded-md text-xs font-bold flex items-center gap-2 ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                onClick={handleSave}
                isLoading={isSaving}
                leftIcon={<Save className="h-4 w-4" />}
              >
                {isAr ? 'حفظ إعدادات التحديث' : 'Save Update Settings'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handlePushUpdateAlert}
                isLoading={isNotifying}
                leftIcon={<Bell className="h-4 w-4 text-[#D4AF37]" />}
              >
                {isAr ? 'إرسال إشعار للعملاء بالتحديث' : 'Notify Customers of Update'}
              </Button>
            </div>
          </div>

          {/* Live Phone Preview */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            <p className="text-[11px] font-bold text-neutral-500 mb-2">
              {isAr ? 'معاينة شكل إعلان التحديث داخل التطبيق:' : 'In-App Update Prompt Preview:'}
            </p>
            <div className="rounded-2xl bg-[#09090B] text-white border border-[#D4AF37]/40 p-5 space-y-4 shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-black border border-[#D4AF37]/40 flex items-center justify-center font-black text-[#E8C868] text-lg shrink-0">
                  G
                </div>
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D4AF37]/15 text-[#E8C868] text-[9px] font-extrabold">
                    <Sparkles className="h-2.5 w-2.5" /> {isAr ? 'تحديث جديد متاح' : 'New Update Available'}
                  </span>
                  <p className="text-xs font-extrabold text-white mt-0.5 line-clamp-1">{activeTitle}</p>
                  <p className="text-[10px] font-mono text-[#E8C868]">v{cfg.storeVersionName}</p>
                </div>
              </div>

              {previewNotes.length > 0 && (
                <div className="rounded-lg bg-white/5 border border-white/10 p-3 space-y-1.5">
                  {previewNotes.slice(0, 4).map((n, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[11px] text-neutral-200">
                      <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{n}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="w-full py-2.5 rounded-lg bg-white text-neutral-950 font-extrabold text-xs flex items-center justify-center gap-1.5">
                  <Download className="h-3.5 w-3.5" />
                  <span>{isAr ? 'تحميل التحديث الآن' : 'Download Update Now'}</span>
                </div>
                {!cfg.forceUpdate && (
                  <p className="text-center text-[10px] text-neutral-400 pt-0.5">
                    {isAr ? 'التذكير لاحقاً' : 'Remind Me Later'}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
