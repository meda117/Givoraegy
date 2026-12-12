'use client';
import { useState, useEffect, useRef } from 'react';
import { useLocale } from 'next-intl';
import Image from 'next/image';
import Link from 'next/link';
import { Settings, Save, Check, ShieldAlert, RefreshCw, Upload, Trash2, Sun, Moon, Truck, ExternalLink, Sparkles, Eye } from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AppUpdateManager } from '@/components/admin/settings/app-update-manager';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/cache/admin-cache';
import type { Locale } from '@/types';

interface GlobalSettingsData {
  siteNameAr: string;
  siteNameEn: string;
  contactEmail: string;
  contactPhone: string;
  whatsapp: string;
  facebookUrl?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
  currency: string;
  currencySymbolAr: string;
  maintenanceMode: boolean;
  allowGuestCheckout: boolean;
  freeShippingEnabled?: boolean;
  freeShippingThreshold?: number;
  appFirstOrderFreeShippingEnabled?: boolean;
  socialProofEnabled?: boolean;
  liveViewersEnabled?: boolean;
  logoLightUrl: string;
  logoDarkUrl: string;
}

const CACHE_KEY = 'admin_global_settings';

export default function AdminSettingsPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const cached = getCachedData<GlobalSettingsData>(CACHE_KEY);

  const [siteNameAr, setSiteNameAr] = useState(cached?.siteNameAr || 'جيفورا');
  const [siteNameEn, setSiteNameEn] = useState(cached?.siteNameEn || 'Givora');
  const [contactEmail, setContactEmail] = useState(cached?.contactEmail || 'care@givora.com');
  const [contactPhone, setContactPhone] = useState(cached?.contactPhone || '');
  const [whatsapp, setWhatsapp] = useState(cached?.whatsapp || '');
  const [facebookUrl, setFacebookUrl] = useState(cached?.facebookUrl || '');
  const [instagramUrl, setInstagramUrl] = useState(cached?.instagramUrl || '');
  const [tiktokUrl, setTiktokUrl] = useState(cached?.tiktokUrl || '');
  const [currency, setCurrency] = useState(cached?.currency || 'EGP');
  const [currencySymbolAr, setCurrencySymbolAr] = useState(cached?.currencySymbolAr || 'ج.م');
  const [maintenanceMode, setMaintenanceMode] = useState(cached?.maintenanceMode ?? false);
  const [allowGuestCheckout, setAllowGuestCheckout] = useState(cached?.allowGuestCheckout ?? true);
  const [freeShippingEnabled, setFreeShippingEnabled] = useState(cached?.freeShippingEnabled ?? false);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(String(cached?.freeShippingThreshold || 1000));
  const [appFirstOrderFreeShippingEnabled, setAppFirstOrderFreeShippingEnabled] = useState(
    cached?.appFirstOrderFreeShippingEnabled ?? true
  );
  const [socialProofEnabled, setSocialProofEnabled] = useState(cached?.socialProofEnabled ?? true);
  const [liveViewersEnabled, setLiveViewersEnabled] = useState(cached?.liveViewersEnabled ?? true);

  // Logo States
  const [logoLightUrl, setLogoLightUrl] = useState(cached?.logoLightUrl || '');
  const [logoDarkUrl, setLogoDarkUrl] = useState(cached?.logoDarkUrl || '');
  const [isUploadingLight, setIsUploadingLight] = useState(false);
  const [isUploadingDark, setIsUploadingDark] = useState(false);
  const lightInputRef = useRef<HTMLInputElement>(null);
  const darkInputRef = useRef<HTMLInputElement>(null);

  const [isLoading, setIsLoading] = useState(!cached);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const fetchSettings = async (isBackground = false) => {
      if (!isBackground && !cached) setIsLoading(true);
      try {
        const snap = await getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'));
        if (snap.exists()) {
          const data = snap.data();
          const sNameAr = data.siteNameAr || 'جيفورا';
          const sNameEn = data.siteNameEn || 'Givora';
          const cEmail = data.contactEmail || 'care@givora.com';
          const cPhone = data.contactPhone || '';
          const wApp = data.whatsapp || '';
          const fbUrl = data.facebookUrl || '';
          const igUrl = data.instagramUrl || '';
          const ttUrl = data.tiktokUrl || '';
          const curr = data.currency || 'EGP';
          const currSym = data.currencySymbolAr || 'ج.م';
          const maint = data.maintenanceMode !== undefined ? data.maintenanceMode : false;
          const guest = data.allowGuestCheckout !== undefined ? data.allowGuestCheckout : true;
          const freeShip = data.freeShippingEnabled !== undefined ? Boolean(data.freeShippingEnabled) : false;
          const freeThresh = data.freeShippingThreshold !== undefined ? String(data.freeShippingThreshold) : '1000';
          const appFirstOrderFree =
            data.appFirstOrderFreeShippingEnabled !== undefined
              ? Boolean(data.appFirstOrderFreeShippingEnabled)
              : true;
          const spEnabled = data.socialProofEnabled !== undefined ? Boolean(data.socialProofEnabled) : true;
          const lvEnabled = data.liveViewersEnabled !== undefined ? Boolean(data.liveViewersEnabled) : true;
          const lLight = data.logoLightUrl || '';
          const lDark = data.logoDarkUrl || '';

          setSiteNameAr(sNameAr);
          setSiteNameEn(sNameEn);
          setContactEmail(cEmail);
          setContactPhone(cPhone);
          setWhatsapp(wApp);
          setFacebookUrl(fbUrl);
          setInstagramUrl(igUrl);
          setTiktokUrl(ttUrl);
          setCurrency(curr);
          setCurrencySymbolAr(currSym);
          setMaintenanceMode(maint);
          setAllowGuestCheckout(guest);
          setFreeShippingEnabled(freeShip);
          setFreeShippingThreshold(freeThresh);
          setAppFirstOrderFreeShippingEnabled(appFirstOrderFree);
          setSocialProofEnabled(spEnabled);
          setLiveViewersEnabled(lvEnabled);
          setLogoLightUrl(lLight);
          setLogoDarkUrl(lDark);

          const fullSettings: GlobalSettingsData = {
            siteNameAr: sNameAr,
            siteNameEn: sNameEn,
            contactEmail: cEmail,
            contactPhone: cPhone,
            whatsapp: wApp,
            facebookUrl: fbUrl,
            instagramUrl: igUrl,
            tiktokUrl: ttUrl,
            currency: curr,
            currencySymbolAr: currSym,
            maintenanceMode: maint,
            allowGuestCheckout: guest,
            freeShippingEnabled: freeShip,
            freeShippingThreshold: parseFloat(freeThresh) || 1000,
            appFirstOrderFreeShippingEnabled: appFirstOrderFree,
            socialProofEnabled: spEnabled,
            liveViewersEnabled: lvEnabled,
            logoLightUrl: lLight,
            logoDarkUrl: lDark,
          };
          setCachedData(CACHE_KEY, fullSettings);

          // Sync localStorage for instant frontend rendering
          if (lLight) localStorage.setItem('givora_logo_light', lLight);
          else localStorage.removeItem('givora_logo_light');
          if (lDark) localStorage.setItem('givora_logo_dark', lDark);
          else localStorage.removeItem('givora_logo_dark');
        }
      } catch (err) {
        console.error('Failed to load global website settings:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchSettings(!!cached);
  }, []);

  const handleUploadLogo = async (file: File, type: 'light' | 'dark') => {
    if (type === 'light') setIsUploadingLight(true);
    else setIsUploadingDark(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('fileName', `logo_${type}_${Date.now()}.${file.name.split('.').pop() || 'png'}`);
      formData.append('folder', '/givora/branding');

      const res = await fetch('/api/imagekit/upload', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        throw new Error('Upload failed');
      }

      const data = await res.json();
      const uploadedUrl = data.url;

      if (type === 'light') {
        setLogoLightUrl(uploadedUrl);
        localStorage.setItem('givora_logo_light', uploadedUrl);
      } else {
        setLogoDarkUrl(uploadedUrl);
        localStorage.setItem('givora_logo_dark', uploadedUrl);
      }

      // Broadcast real-time update
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('givora-logo-updated', {
            detail: {
              logoLightUrl: type === 'light' ? uploadedUrl : logoLightUrl,
              logoDarkUrl: type === 'dark' ? uploadedUrl : logoDarkUrl,
            },
          })
        );
      }
    } catch (err) {
      console.error('Logo upload failed:', err);
      alert(isAr ? 'حدث خطأ أثناء رفع الشعار. يرجى المحاولة مرة أخرى.' : 'Failed to upload logo.');
    } finally {
      if (type === 'light') setIsUploadingLight(false);
      else setIsUploadingDark(false);
    }
  };

  const handleRemoveLogo = (type: 'light' | 'dark') => {
    if (type === 'light') {
      setLogoLightUrl('');
      localStorage.removeItem('givora_logo_light');
    } else {
      setLogoDarkUrl('');
      localStorage.removeItem('givora_logo_dark');
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('givora-logo-updated', {
          detail: {
            logoLightUrl: type === 'light' ? '' : logoLightUrl,
            logoDarkUrl: type === 'dark' ? '' : logoDarkUrl,
          },
        })
      );
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveError(null);
    setSavedSuccess(false);
    try {
      let finalNameEn = siteNameEn;
      if (!finalNameEn || finalNameEn === siteNameAr) {
        try {
          const res = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: siteNameAr.trim(), from: 'ar', to: 'en' }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.translatedText) finalNameEn = data.translatedText;
          }
        } catch (_) {}
      }
      if (!finalNameEn) finalNameEn = 'Givora';

      const parsedThreshold = parseFloat(freeShippingThreshold) || 1000;
      const payload = {
        siteNameAr,
        siteNameEn: finalNameEn,
        contactEmail,
        contactPhone,
        whatsapp,
        facebookUrl,
        instagramUrl,
        tiktokUrl,
        currency,
        currencySymbolAr,
        maintenanceMode,
        allowGuestCheckout,
        freeShippingEnabled,
        freeShippingThreshold: parsedThreshold,
        appFirstOrderFreeShippingEnabled,
        socialProofEnabled,
        liveViewersEnabled,
        logoLightUrl,
        logoDarkUrl,
        updatedAt: new Date().toISOString(),
      };

      let savedViaApi = false;
      try {
        const authHeaders = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/admin/settings', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            docId: 'global',
            data: payload,
            merge: true,
            syncDoc: {
              docId: 'shipping',
              data: {
                freeShippingEnabled,
                globalThreshold: parsedThreshold,
              },
            },
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.success) savedViaApi = true;
        }
      } catch (apiErr) {
        console.warn('Admin global settings API failed, falling back to adminClientDb:', apiErr);
      }

      if (!savedViaApi) {
        await setDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'), payload, { merge: true });
        await setDoc(
          doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'shipping'),
          {
            freeShippingEnabled,
            globalThreshold: parsedThreshold,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      }

      setSiteNameEn(finalNameEn);
      setCachedData(CACHE_KEY, payload);

      // Save to localStorage for instant client access
      if (logoLightUrl) localStorage.setItem('givora_logo_light', logoLightUrl);
      else localStorage.removeItem('givora_logo_light');
      if (logoDarkUrl) localStorage.setItem('givora_logo_dark', logoDarkUrl);
      else localStorage.removeItem('givora_logo_dark');

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('givora-logo-updated', {
            detail: { logoLightUrl, logoDarkUrl },
          })
        );
      }

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: any) {
      console.error('Failed to save settings:', err);
      setSaveError(
        err?.message ||
          (isAr
            ? 'تعذر حفظ الإعدادات العامة. حاول مرة أخرى.'
            : 'Failed to save general settings. Please try again.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {isAr ? 'إعدادات المتجر العامة' : 'General Store Settings'}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {isAr
              ? 'التحكم في شعار الموقع للوضع الفاتح والداكن، العملة، وبيانات التواصل'
              : 'Manage store logo for light & dark modes, currency, and customer touchpoints'}
          </p>
        </div>
        {savedSuccess && (
          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-xs border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5">
            <Check className="h-4 w-4" /> {isAr ? 'تم حفظ الإعدادات وتطبيقها على الموقع فوراً!' : 'Saved successfully!'}
          </span>
        )}
      </div>

      {saveError && (
        <div className="p-3.5 rounded-sm border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-semibold">
          {saveError}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* LOGO MANAGEMENT SECTION */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-6">
          <div className="border-b border-neutral-100 dark:border-neutral-800 pb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-900 dark:text-white">
                {isAr ? 'شعار الموقع (Logo)' : 'Store Logo & Identity'}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {isAr
                  ? 'ارفع صورة الشعار لنسخة الوضع الفاتح والوضع الداكن لضمان وضوح كامل في جميع الصفحات'
                  : 'Upload custom logo images for both Light Mode and Dark Mode'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* 1. LIGHT MODE LOGO */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-sm p-5 bg-neutral-50/50 dark:bg-neutral-900/30 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Sun className="h-4 w-4 text-amber-500" />
                  <span className="text-xs font-bold text-neutral-900 dark:text-white">
                    {isAr ? 'شعار الوضع الفاتح (Light Mode Logo)' : 'Light Mode Logo'}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 mb-4 leading-relaxed">
                  {isAr
                    ? 'يظهر على الخلفيات البيضاء والفاتحة. يفضل صورة بصيغة PNG أو SVG بخلفية شفافة وتصميم أسود/داكن.'
                    : 'Rendered on white and light backgrounds. Prefer transparent PNG or SVG with dark artwork.'}
                </p>

                {/* Preview Box */}
                <div className="w-full h-28 rounded-sm border border-neutral-300 dark:border-neutral-700 bg-white flex items-center justify-center p-4 relative overflow-hidden shadow-xs">
                  {logoLightUrl ? (
                    <div className="relative w-full h-full flex items-center justify-center">
                      <Image
                        src={logoLightUrl}
                        alt="Light Logo Preview"
                        width={200}
                        height={60}
                        className="max-h-20 max-w-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="text-center text-neutral-400">
                      <span className="font-black text-xl tracking-[0.24em] text-neutral-900">GIVORA</span>
                      <span className="block text-[10px] mt-1 text-neutral-400">
                        {isAr ? '(الخط الافتراضي مفعل)' : '(Default typography)'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 mt-4">
                <input
                  type="file"
                  ref={lightInputRef}
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadLogo(f, 'light');
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1 text-xs"
                  isLoading={isUploadingLight}
                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                  onClick={() => lightInputRef.current?.click()}
                >
                  {logoLightUrl
                    ? isAr ? 'استبدال الشعار الفاتح' : 'Change Light Logo'
                    : isAr ? 'رفع شعار الوضع الفاتح' : 'Upload Light Logo'}
                </Button>
                {logoLightUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 p-2"
                    title={isAr ? 'حذف الشعار' : 'Remove Logo'}
                    onClick={() => handleRemoveLogo('light')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>

            {/* 2. DARK MODE LOGO */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-sm p-5 bg-neutral-50/50 dark:bg-neutral-900/30 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Moon className="h-4 w-4 text-blue-400" />
                  <span className="text-xs font-bold text-neutral-900 dark:text-white">
                    {isAr ? 'شعار الوضع الداكن (Dark Mode Logo)' : 'Dark Mode Logo'}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 mb-4 leading-relaxed">
                  {isAr
                    ? 'يظهر على الخلفيات الداكنة والوضع الليلي. يفضل صورة بصيغة PNG أو SVG بخلفية شفافة وتصميم أبيض/فاتح.'
                    : 'Rendered on dark and night mode backgrounds. Prefer transparent PNG or SVG with white artwork.'}
                </p>

                {/* Preview Box */}
                <div className="w-full h-28 rounded-sm border border-neutral-700 bg-[#111111] flex items-center justify-center p-4 relative overflow-hidden shadow-xs">
                  {logoDarkUrl ? (
                    <div className="relative w-full h-full flex items-center justify-center">
                      <Image
                        src={logoDarkUrl}
                        alt="Dark Logo Preview"
                        width={200}
                        height={60}
                        className="max-h-20 max-w-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="text-center text-neutral-400">
                      <span className="font-black text-xl tracking-[0.24em] text-white">GIVORA</span>
                      <span className="block text-[10px] mt-1 text-neutral-500">
                        {isAr ? '(الخط الافتراضي مفعل)' : '(Default typography)'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 mt-4">
                <input
                  type="file"
                  ref={darkInputRef}
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadLogo(f, 'dark');
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1 text-xs"
                  isLoading={isUploadingDark}
                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                  onClick={() => darkInputRef.current?.click()}
                >
                  {logoDarkUrl
                    ? isAr ? 'استبدال الشعار الداكن' : 'Change Dark Logo'
                    : isAr ? 'رفع شعار الوضع الداكن' : 'Upload Dark Logo'}
                </Button>
                {logoDarkUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 p-2"
                    title={isAr ? 'حذف الشعار' : 'Remove Logo'}
                    onClick={() => handleRemoveLogo('dark')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Brand identity & Currency */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-white border-b border-neutral-100 dark:border-neutral-800 pb-3">
            {isAr ? 'هوية المتجر والعملة' : 'Store Identity & Currency'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Input
                label={isAr ? 'اسم المتجر والعلامة التجارية (بالعربية فقط)' : 'Store Name (Arabic)'}
                value={siteNameAr}
                onChange={(e) => setSiteNameAr(e.target.value)}
                required
                hint={
                  siteNameEn
                    ? isAr
                      ? `الاسم بالإنجليزية لزوار الموقع: ${siteNameEn}`
                      : `English store name for visitors: ${siteNameEn}`
                    : isAr
                    ? 'سيتم ترجمة الاسم للإنجليزية تلقائياً للزوار الأجانب'
                    : 'Store name will be automatically translated to English'
                }
              />
            </div>
            <Input
              label={isAr ? 'رمز كود العملة (ISO)' : 'Currency Code'}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              required
              dir="ltr"
            />
            <Input
              label={isAr ? 'رمز عرض العملة للعملاء' : 'Display Currency Symbol'}
              value={currencySymbolAr}
              onChange={(e) => setCurrencySymbolAr(e.target.value)}
              required
            />
          </div>
        </div>

        {/* Contact info */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-white border-b border-neutral-100 dark:border-neutral-800 pb-3">
            {isAr ? 'بيانات التواصل وخدمة العملاء في مصر' : 'Customer Service & Contact (Egypt)'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label={isAr ? 'البريد الإلكتروني للدعم' : 'Support Email'}
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              required
              dir="ltr"
            />
            <Input
              label={isAr ? 'رقم الهاتف المباشر' : 'Phone'}
              placeholder="010XXXXXXXX"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              dir="ltr"
            />
            <Input
              label={isAr ? 'رقم الواتساب المعتمد' : 'WhatsApp'}
              placeholder="010XXXXXXXX"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              dir="ltr"
            />
          </div>
        </div>

        {/* Free Shipping Promotion Control */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="border-b border-neutral-100 dark:border-neutral-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-white">
                {isAr ? 'عرض الشحن المجاني (عرض ترويجي)' : 'Free Shipping Promotion'}
              </h2>
            </div>
            <Link
              href={`/${locale}/admin/shipping`}
              className="text-xs text-neutral-500 hover:text-black dark:hover:text-white flex items-center gap-1 font-medium transition-colors"
            >
              <span>{isAr ? 'إدارة تفاصيل وأسعار الـ 27 محافظة' : 'Configure 27 Governorates'}</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>

          <div className="space-y-4">
            <label className="flex items-start sm:items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={freeShippingEnabled}
                onChange={(e) => setFreeShippingEnabled(e.target.checked)}
                className="accent-black dark:accent-white h-4 w-4 rounded-xs mt-0.5 sm:mt-0"
              />
              <div>
                <p className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <span>{isAr ? 'تفعيل عرض الشحن المجاني التلقائي' : 'Enable Automatic Free Shipping'}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      freeShippingEnabled
                        ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                        : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    {freeShippingEnabled ? (isAr ? 'مفعل' : 'Enabled') : (isAr ? 'معطل' : 'Disabled')}
                  </span>
                </p>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {freeShippingEnabled
                    ? (isAr
                        ? `عند تفعيله، يحصل العميل على شحن مجاني 0 ج.م تلقائياً عند وصول قيمة المنتجات في السلة إلى ${freeShippingThreshold} ج.م فأكثر.`
                        : `Customers receive automatic free shipping when orders reach ${freeShippingThreshold} EGP or more.`)
                    : (isAr
                        ? 'عند تعطيله، يتم احتساب رسوم الشحن المقررة لكل محافظة على جميع الطلبات دون استثناء.'
                        : 'When disabled, standard shipping fees apply to all orders.')}
                </p>
              </div>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-neutral-100 dark:border-neutral-800">
              <Input
                label={isAr ? 'الحد الأدنى لقيمة الطلب للشحن المجاني (ج.م)' : 'Free Shipping Order Threshold (EGP)'}
                type="number"
                value={freeShippingThreshold}
                onChange={(e) => setFreeShippingThreshold(e.target.value)}
                placeholder="1000"
                hint={isAr ? 'القيمة التي إذا وصل إليها العميل في السلة يحصل على شحن مجاني' : 'Cart subtotal required for free delivery'}
              />
            </div>

            {/* App First-Order Free Shipping Promo Toggle */}
            <label className="flex items-start sm:items-center gap-3 cursor-pointer select-none pt-3 border-t border-neutral-100 dark:border-neutral-800">
              <input
                type="checkbox"
                checked={appFirstOrderFreeShippingEnabled}
                onChange={(e) => setAppFirstOrderFreeShippingEnabled(e.target.checked)}
                className="accent-black dark:accent-white h-4 w-4 rounded-xs mt-0.5 sm:mt-0"
              />
              <div>
                <p className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <span>{isAr ? 'عرض تطبيق GIVORA: شحن مجاني لأول أوردر' : 'GIVORA App Offer: Free Shipping on 1st Order'}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      appFirstOrderFreeShippingEnabled
                        ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                        : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    {appFirstOrderFreeShippingEnabled ? (isAr ? 'مفعل' : 'Enabled') : (isAr ? 'معطل' : 'Disabled')}
                  </span>
                </p>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {isAr
                    ? 'يحصل العميل تلقائياً على شحن مجاني 0 ج.م عند تثبيت تطبيق GIVORA وفتحه من الأيقونة وتسجيل الدخول لأول أوردر فقط (مع منع التكرار).'
                    : 'Customers automatically unlock 0 EGP shipping on their very first order when signed in inside the installed GIVORA App.'}
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Social Media Links */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="border-b border-neutral-100 dark:border-neutral-800 pb-3 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-white">
              {isAr ? 'روابط منصات التواصل الاجتماعي (السوشيال ميديا)' : 'Social Media Links'}
            </h2>
            <span className="text-[11px] text-neutral-500">
              {isAr ? 'تظهر تلقائياً في فوتر الموقع تحت قسم تواصل معنا' : 'Displayed in store footer under Contact'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={isAr ? 'رابط صفحة فيسبوك (Facebook URL)' : 'Facebook URL'}
              placeholder="https://facebook.com/yourbrand"
              value={facebookUrl}
              onChange={(e) => setFacebookUrl(e.target.value)}
              dir="ltr"
              hint={isAr ? 'مثال: https://facebook.com/givora.eg' : 'Your Facebook page URL'}
            />
            <Input
              label={isAr ? 'رابط حساب انستجرام (Instagram URL)' : 'Instagram URL'}
              placeholder="https://instagram.com/yourbrand"
              value={instagramUrl}
              onChange={(e) => setInstagramUrl(e.target.value)}
              dir="ltr"
              hint={isAr ? 'مثال: https://instagram.com/givora.eg' : 'Your Instagram profile URL'}
            />
            <Input
              label={isAr ? 'رابط حساب تيك توك (TikTok URL)' : 'TikTok URL'}
              placeholder="https://tiktok.com/@yourbrand"
              value={tiktokUrl}
              onChange={(e) => setTiktokUrl(e.target.value)}
              dir="ltr"
              hint={isAr ? 'مثال: https://tiktok.com/@givora.eg' : 'Your TikTok profile URL'}
            />
            <Input
              label={isAr ? 'رابط أو رقم واتساب إضافي (WhatsApp Link)' : 'WhatsApp Direct Link'}
              placeholder="https://wa.me/2010XXXXXXXX"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              dir="ltr"
              hint={isAr ? 'يتم تحويله تلقائياً لفتح محادثة واتساب مع المتجر' : 'Direct link to chat with your support on WhatsApp'}
            />
          </div>
        </div>

        {/* Social Proof & Purchase Urgency Controls */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <span>{isAr ? 'تحفيز الشراء وإشعارات المبيعات الفورية (Social Proof)' : 'Social Proof & Live Viewers'}</span>
            </h2>
            <span className="text-[11px] text-neutral-500">
              {isAr ? 'يتطبق فوراً على الموقع والتطبيق' : 'Applies live across store & app'}
            </span>
          </div>

          <div className="space-y-4">
            <label className="flex items-start sm:items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={socialProofEnabled}
                onChange={(e) => setSocialProofEnabled(e.target.checked)}
                className="accent-black dark:accent-white h-4 w-4 rounded-xs mt-0.5 sm:mt-0"
              />
              <div>
                <p className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <span>{isAr ? 'إشعارات الشراء العشوائية الفورية للزوار' : 'Random Live Purchase Notifications'}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      socialProofEnabled
                        ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                        : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    {socialProofEnabled ? (isAr ? 'مفعل' : 'Enabled') : (isAr ? 'معطل' : 'Disabled')}
                  </span>
                </p>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {isAr
                    ? 'يعرض إشعارات احترافية للعملاء (مثال: "قامت مريم محمد — الإسكندرية بشراء...") بصور وأسماء منتجاتك الحقيقية وأسماء عملاء مصرية لا تتكرر أبداً.'
                    : 'Displays non-repeating realistic purchase popups with real product photos & names.'}
                </p>
              </div>
            </label>

            <label className="flex items-start sm:items-center gap-3 cursor-pointer select-none pt-3 border-t border-neutral-100 dark:border-neutral-800">
              <input
                type="checkbox"
                checked={liveViewersEnabled}
                onChange={(e) => setLiveViewersEnabled(e.target.checked)}
                className="accent-black dark:accent-white h-4 w-4 rounded-xs mt-0.5 sm:mt-0"
              />
              <div>
                <p className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                  <Eye className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{isAr ? 'عداد "يشاهد هذا المنتج حالياً" في صفحات المنتجات' : 'Live Product Viewers Counter'}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      liveViewersEnabled
                        ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                        : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    {liveViewersEnabled ? (isAr ? 'مفعل' : 'Enabled') : (isAr ? 'معطل' : 'Disabled')}
                  </span>
                </p>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {isAr
                    ? 'التحكم العام في ظهور عداد المشاهدين المباشر — كما يمكنك تفعيله أو تعطيله لكل منتج على حدة من صفحة إضافة/تعديل المنتج.'
                    : 'Global toggle for live viewers counter (can also be toggled individually per product).'}
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Policies & Checkout */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-white border-b border-neutral-100 dark:border-neutral-800 pb-3">
            {isAr ? 'خيارات إتمام الطلب والصيانة' : 'Checkout & Store State'}
          </h2>
          <div className="space-y-3">
            <label className="flex items-center gap-3 text-xs text-neutral-900 dark:text-white cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowGuestCheckout}
                onChange={(e) => setAllowGuestCheckout(e.target.checked)}
                className="accent-black dark:accent-white h-4 w-4 rounded-xs"
              />
              <div>
                <p className="font-bold">{isAr ? 'السماح بإتمام الطلب كضيف' : 'Allow Guest Checkout'}</p>
                <p className="text-[11px] text-neutral-500">
                  {isAr
                    ? 'تمكين العملاء من الشراء بدون تسجيل حساب مسبق لزيادة سرعة التحويل والمبيعات'
                    : 'Customers can complete checkout without creating an account'}
                </p>
              </div>
            </label>

            <label className="flex items-center gap-3 text-xs text-neutral-900 dark:text-white cursor-pointer select-none pt-2 border-t border-neutral-100 dark:border-neutral-800">
              <input
                type="checkbox"
                checked={maintenanceMode}
                onChange={(e) => setMaintenanceMode(e.target.checked)}
                className="accent-black dark:accent-white h-4 w-4 rounded-xs"
              />
              <div>
                <p className="font-bold text-amber-600 dark:text-amber-400">
                  {isAr ? 'وضع الصيانة (Maintenance Mode)' : 'Maintenance Mode'}
                </p>
                <p className="text-[11px] text-neutral-500">
                  {isAr
                    ? 'إغلاق واجهة المتجر مؤقتاً أمام الزوار وعرض رسالة الصيانة'
                    : 'Temporarily close public store and display maintenance banner'}
                </p>
              </div>
            </label>
          </div>
        </div>

        <Button type="submit" size="lg" isLoading={isSaving} leftIcon={<Save className="h-4 w-4" />}>
          {isAr ? 'حفظ كافة الإعدادات والشعار' : 'Save All Settings & Logo'}
        </Button>
      </form>

      {/* In-App Android Update Announcements Manager */}
      <AppUpdateManager />
    </div>
  );
}
