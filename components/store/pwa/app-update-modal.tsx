'use client';
import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Download, Sparkles, CheckCircle2, X, ShieldCheck, ArrowLeft } from 'lucide-react';
import { isNativeCapacitorApp, getClientAppFlavor } from '@/lib/push/client';
import type { AppUpdateConfig } from '@/lib/app-update/config';

const SNOOZE_PREFIX = 'givora_app_update_snooze_b';
const SNOOZE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours for optional updates

function parseVersionTuple(ver: string): number[] {
  return String(ver || '')
    .split('.')
    .map((n) => parseInt(n.replace(/\D/g, ''), 10) || 0);
}

function isVersionNewer(latestVer: string, currentVer: string): boolean {
  const a = parseVersionTuple(latestVer);
  const b = parseVersionTuple(currentVer);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const va = a[i] || 0;
    const vb = b[i] || 0;
    if (va > vb) return true;
    if (va < vb) return false;
  }
  return false;
}

/**
 * Luxury In-App Update Announcement Modal for GIVORA.apk & GIVORA-Admin.apk.
 * Compares the real installed Capacitor Android build/version against /api/app-update
 * and lets customers download the new APK in 1 tap directly via Android's native Browser/Download Manager.
 */
export function AppUpdateModal() {
  const pathname = usePathname();
  const nextIntlLocale = useLocale();
  const isAr = nextIntlLocale !== 'en' && !pathname?.startsWith('/en');

  const [visible, setVisible] = useState(false);
  const [config, setConfig] = useState<AppUpdateConfig | null>(null);
  const [installedVersion, setInstalledVersion] = useState('');
  const [targetVersion, setTargetVersion] = useState('');
  const [targetBuild, setTargetBuild] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [isAdminFlavor, setIsAdminFlavor] = useState(false);
  const [downloadStarted, setDownloadStarted] = useState(false);

  const checkForUpdate = useCallback(async () => {
    if (typeof window === 'undefined' || !isNativeCapacitorApp()) return;

    try {
      const flavor = getClientAppFlavor();
      const isAdmin = flavor === 'admin_apk';
      setIsAdminFlavor(isAdmin);

      const cap = (window as any).Capacitor;
      const AppPlugin = cap?.Plugins?.App;

      let curBuild = 0;
      let curVersion = '';
      if (AppPlugin?.getInfo) {
        const info = await AppPlugin.getInfo().catch(() => null);
        if (info) {
          curBuild = parseInt(String(info.build || '0'), 10) || 0;
          curVersion = String(info.version || '').trim();
        }
      }

      const res = await fetch('/api/app-update', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json().catch(() => null);
      const cfg: AppUpdateConfig | undefined = json?.config;
      if (!cfg || !cfg.enabled) {
        setVisible(false);
        return;
      }

      const latestBuild = isAdmin ? cfg.adminLatestBuild : cfg.storeLatestBuild;
      const latestVer = isAdmin ? cfg.adminVersionName : cfg.storeVersionName;
      const dlUrl = isAdmin ? cfg.adminDownloadUrl : cfg.storeDownloadUrl;

      const needsUpdate =
        (curBuild > 0 && latestBuild > curBuild) ||
        (curBuild === 0 && Boolean(curVersion) && isVersionNewer(latestVer, curVersion));

      if (!needsUpdate || !dlUrl) {
        setVisible(false);
        return;
      }

      // Respect 12h snooze only for optional updates
      if (!cfg.forceUpdate) {
        try {
          const snoozedAt = Number(localStorage.getItem(`${SNOOZE_PREFIX}${latestBuild}`) || '0');
          if (snoozedAt && Date.now() - snoozedAt < SNOOZE_TTL_MS) {
            return;
          }
        } catch {}
      }

      setConfig(cfg);
      setInstalledVersion(curVersion || (curBuild ? `1.0.${curBuild}` : ''));
      setTargetVersion(latestVer || `1.0.${latestBuild}`);
      setTargetBuild(latestBuild);
      setDownloadUrl(dlUrl);
      setVisible(true);
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !isNativeCapacitorApp()) return;

    const timer = setTimeout(() => {
      checkForUpdate();
    }, 1800);

    // Re-check when returning to the app (safely handle both sync { remove } object and Promise return!)
    let listenerHandle: { remove?: () => void } | null = null;
    try {
      const cap = (window as any).Capacitor;
      const AppPlugin = cap?.Plugins?.App;
      if (AppPlugin?.addListener) {
        const res = AppPlugin.addListener('appStateChange', ({ isActive }: { isActive?: boolean }) => {
          if (isActive) checkForUpdate();
        });
        if (res && typeof res.then === 'function') {
          res
            .then((h: any) => {
              listenerHandle = h || null;
            })
            .catch(() => {});
        } else if (res && typeof res.remove === 'function') {
          listenerHandle = res;
        }
      }
    } catch {}

    return () => {
      clearTimeout(timer);
      try {
        listenerHandle?.remove?.();
      } catch {}
    };
  }, [checkForUpdate]);

  if (!visible || !config) return null;

  const handleDownload = async () => {
    setDownloadStarted(true);
    try {
      const cap = (window as any).Capacitor;
      const BrowserPlugin = cap?.Plugins?.Browser;
      if (BrowserPlugin?.open) {
        await BrowserPlugin.open({ url: downloadUrl });
        return;
      }
    } catch {}
    try {
      window.open(downloadUrl, '_system');
    } catch {
      window.location.href = downloadUrl;
    }
  };

  const handleLater = () => {
    if (config.forceUpdate) return;
    setVisible(false);
    try {
      localStorage.setItem(`${SNOOZE_PREFIX}${targetBuild}`, String(Date.now()));
    } catch {}
  };

  const notesList = (isAr ? config.notesAr : config.notesEn || config.notesAr)
    .split(/\r?\n/)
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200 print:hidden"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-[#09090B] text-white border border-[#D4AF37]/40 shadow-[0_25px_70px_rgba(0,0,0,0.85)] overflow-hidden animate-in slide-in-from-bottom-6 duration-300">
        {/* Subtle Gold Ambient Glow */}
        <div className="absolute -top-20 -end-20 w-56 h-56 rounded-full bg-[#D4AF37]/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-20 -start-20 w-44 h-44 rounded-full bg-white/5 blur-3xl pointer-events-none" />

        {!config.forceUpdate && (
          <button
            type="button"
            onClick={handleLater}
            className="absolute top-3.5 end-3.5 z-20 p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-neutral-300 hover:text-white transition-colors cursor-pointer"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="relative z-10 p-5 sm:p-6 space-y-5">
          {/* App Brand + Version Pill */}
          <div className="flex items-center gap-3.5">
            <div className="relative w-14 h-14 rounded-2xl overflow-hidden border border-[#D4AF37]/40 bg-black shrink-0 shadow-lg">
              <Image
                src={isAdminFlavor ? '/admin-icon-192.png' : '/icon-192.png'}
                alt="GIVORA"
                fill
                unoptimized
                className="object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E8C868] text-[10px] font-extrabold uppercase tracking-wider mb-1">
                <Sparkles className="h-3 w-3" />
                <span>{isAr ? 'تحديث جديد متاح' : 'Update Ready'}</span>
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-white leading-snug">
                {isAr ? config.titleAr : config.titleEn || config.titleAr}
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-neutral-400 mt-0.5">
                {installedVersion && <span>v{installedVersion}</span>}
                {installedVersion && <ArrowLeft className="h-3 w-3 text-[#D4AF37] ltr:rotate-180" />}
                <span className="text-[#E8C868] font-bold">v{targetVersion}</span>
              </div>
            </div>
          </div>

          {/* Release Highlights */}
          {!downloadStarted ? (
            <>
              {notesList.length > 0 && (
                <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-2">
                  <p className="text-[11px] font-extrabold text-[#E8C868]">
                    {isAr ? 'الجديد في هذا التحديث:' : "What's new in this update:"}
                  </p>
                  <ul className="space-y-1.5">
                    {notesList.map((note, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs text-neutral-200 leading-relaxed">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center gap-2 text-[11px] text-neutral-400 px-1">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>
                  {isAr
                    ? 'تحديث مباشر وسريع — حسابك وسلتك وطلباتك محفوظة بالكامل.'
                    : 'Seamless upgrade — your account, cart & orders stay completely safe.'}
                </span>
              </div>

              {/* Actions */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="w-full h-12 rounded-xl bg-white hover:bg-[#E8C868] text-neutral-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.98] cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>{isAr ? 'تحميل التحديث الآن' : 'Download Update Now'}</span>
                </button>

                {!config.forceUpdate && (
                  <button
                    type="button"
                    onClick={handleLater}
                    className="w-full py-2.5 text-xs font-bold text-neutral-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {isAr ? 'التذكير لاحقاً' : 'Remind Me Later'}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4 space-y-2.5">
                <p className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isAr ? 'بدأ تحميل التحديث الجديد على جهازك!' : 'Update download started!'}</span>
                </p>
                <ol className="text-[11px] text-neutral-200 space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>{isAr ? 'افتح ملف التحديث بعد انتهاء التحميل من شريط الإشعارات.' : 'Open the downloaded file from your notification bar.'}</li>
                  <li>{isAr ? 'اضغط «تحديث» وسيتم الترقية فوراً مع حفظ كافة بياناتك.' : 'Tap "Update" to upgrade instantly while keeping all your data.'}</li>
                </ol>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex-1 h-11 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#E8C868]" />
                  <span>{isAr ? 'إعادة التحميل' : 'Download Again'}</span>
                </button>
                {!config.forceUpdate && (
                  <button
                    type="button"
                    onClick={handleLater}
                    className="px-5 h-11 rounded-xl bg-white text-neutral-950 text-xs font-extrabold cursor-pointer"
                  >
                    {isAr ? 'حسناً' : 'Done'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
