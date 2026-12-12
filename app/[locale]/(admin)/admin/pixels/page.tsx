'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import {
  Radio,
  Save,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Code2,
  Rss,
  ShoppingBag,
  CheckCircle2,
  AlertCircle,
  Layers,
  Globe,
  Sliders,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import {
  DEFAULT_MARKETING_PIXELS_CONFIG,
  mergePixelsConfig,
  extractPixelIdFromSnippet,
  extractMetaDomainVerificationCode,
  type MarketingPixelsConfig,
} from '@/lib/marketing/pixels';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Locale } from '@/types';

interface CatalogPreviewItem {
  id: string;
  title: string;
  price: string;
  salePrice: string;
  availability: string;
  imageLink: string;
  link: string;
}

interface CatalogPreviewData {
  totalProducts: number;
  discountedProducts: number;
  generatedAt: string;
  items: CatalogPreviewItem[];
}

const SITE_ORIGIN = 'https://www.givoraegy.com';

const TRACKED_EVENTS = [
  {
    key: 'PageView',
    ar: 'زيارة الصفحات',
    en: 'Page Views',
    descAr: 'تُرسل تلقائياً في كل صفحة يتصفحها العميل',
    descEn: 'Automatically sent on every page the customer browses',
  },
  {
    key: 'ViewContent',
    ar: 'مشاهدة منتج',
    en: 'Product View',
    descAr: 'Browser + Server CAPI مع رقم المنتج (ID) والسعر',
    descEn: 'Browser + Server CAPI with product ID and price',
  },
  {
    key: 'Search',
    ar: 'البحث في المتجر',
    en: 'Store Search',
    descAr: 'عند البحث عن أي منتج في المتجر',
    descEn: 'Triggered whenever a customer searches for a product',
  },
  {
    key: 'AddToCart',
    ar: 'إضافة للسلة',
    en: 'Add to Cart',
    descAr: 'Browser + Server CAPI + Google Ads عند الإضافة للسلة',
    descEn: 'Browser + Server CAPI + Google Ads when adding to cart',
  },
  {
    key: 'ViewCart / Remove',
    ar: 'السلة والحذف',
    en: 'Cart View & Remove',
    descAr: 'GA4 view_cart & remove_from_cart',
    descEn: 'GA4 view_cart & remove_from_cart',
  },
  {
    key: 'InitiateCheckout',
    ar: 'بدء إتمام الطلب',
    en: 'Initiate Checkout',
    descAr: 'Browser + Server CAPI + Google Ads عند فتح الدفع',
    descEn: 'Browser + Server CAPI + Google Ads when starting checkout',
  },
  {
    key: 'AddPaymentInfo',
    ar: 'اختيار طريقة الدفع',
    en: 'Add Payment Info',
    descAr: 'Meta & TikTok AddPaymentInfo + GA4 add_payment_info',
    descEn: 'Meta & TikTok AddPaymentInfo + GA4 add_payment_info',
  },
  {
    key: 'Purchase',
    ar: 'إتمام الشراء',
    en: 'Purchase',
    descAr: 'Browser + Server CAPI مع event_id موحد لمنع التكرار 100%',
    descEn: 'Browser + Server CAPI with unified event_id for 100% deduplication',
  },
  {
    key: 'CompleteRegistration',
    ar: 'تسجيل حساب جديد',
    en: 'Sign Up',
    descAr: 'Meta & TikTok CompleteRegistration + GA4 sign_up',
    descEn: 'Meta & TikTok CompleteRegistration + GA4 sign_up',
  },
  {
    key: 'Contact / Lead',
    ar: 'تواصل واتساب / هاتف',
    en: 'WhatsApp / Phone Contact',
    descAr: 'Meta Contact + TikTok Contact + GA4 generate_lead',
    descEn: 'Meta Contact + TikTok Contact + GA4 generate_lead',
  },
];

export default function AdminPixelsPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const [config, setConfig] = useState<MarketingPixelsConfig>(DEFAULT_MARKETING_PIXELS_CONFIG);
  const [activePlatform, setActivePlatform] = useState<'meta' | 'tiktok' | 'google'>('meta');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [extractNote, setExtractNote] = useState<string | null>(null);

  const [catalogPreview, setCatalogPreview] = useState<CatalogPreviewData | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [capiStatus, setCapiStatus] = useState<{
    metaCapiConfigured: boolean;
    metaTestMode: boolean;
    tiktokEventsApiConfigured: boolean;
    tiktokTestMode: boolean;
  } | null>(null);

  const loadSettings = async () => {
    setIsLoading(true);
    try {
      const snap = await getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'pixels'));
      if (snap.exists()) {
        setConfig(mergePixelsConfig(snap.data() as Partial<MarketingPixelsConfig>));
      }
    } catch (err) {
      console.warn('Failed to load pixel settings:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadCatalogPreview = async () => {
    setLoadingCatalog(true);
    try {
      const res = await fetch('/api/feeds/catalog?platform=meta&format=json', {
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        setCatalogPreview({
          totalProducts: Number(json.totalProducts) || 0,
          discountedProducts: Number(json.discountedProducts) || 0,
          generatedAt: json.generatedAt || new Date().toISOString(),
          items: Array.isArray(json.items) ? json.items.slice(0, 6) : [],
        });
      }
    } catch {}
    setLoadingCatalog(false);
  };

  useEffect(() => {
    loadSettings();
    loadCatalogPreview();
    fetch('/api/tracking/events', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.success) {
          setCapiStatus({
            metaCapiConfigured: Boolean(json.metaCapiConfigured),
            metaTestMode: Boolean(json.metaTestMode),
            tiktokEventsApiConfigured: Boolean(json.tiktokEventsApiConfigured),
            tiktokTestMode: Boolean(json.tiktokTestMode),
          });
        }
      })
      .catch(() => {});
  }, []);

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleSnippetChange = (platform: 'meta' | 'tiktok' | 'google', code: string) => {
    const extracted = extractPixelIdFromSnippet(platform, code);
    setConfig((prev) => {
      if (platform === 'google') {
        const nextGoogle = {
          ...prev.google,
          customCode: code,
          ...(extracted.primaryId && !prev.google.pixelId ? { pixelId: extracted.primaryId } : {}),
          ...(extracted.secondaryAdsId && !prev.google.adsId ? { adsId: extracted.secondaryAdsId } : {}),
          ...(extracted.gtmId && !prev.google.gtmId ? { gtmId: extracted.gtmId } : {}),
        };
        return { ...prev, google: nextGoogle };
      }
      return {
        ...prev,
        [platform]: {
          ...prev[platform],
          customCode: code,
          ...(extracted.primaryId && !prev[platform].pixelId ? { pixelId: extracted.primaryId } : {}),
        },
      };
    });

    if (extracted.primaryId) {
      setExtractNote(
        isAr
          ? `تم استخراج المعرّف تلقائياً من الكود: ${extracted.primaryId}`
          : `ID auto-extracted from snippet: ${extracted.primaryId}`
      );
      setTimeout(() => setExtractNote(null), 4000);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    // Auto-extract IDs from pasted snippets if user pasted code without filling ID input
    const metaExtracted = extractPixelIdFromSnippet('meta', config.meta.customCode || '');
    const tiktokExtracted = extractPixelIdFromSnippet('tiktok', config.tiktok.customCode || '');
    const googleExtracted = extractPixelIdFromSnippet('google', config.google.customCode || '');

    const payload: MarketingPixelsConfig = {
      meta: {
        ...config.meta,
        pixelId: (config.meta.pixelId || metaExtracted.primaryId || '').trim(),
        domainVerification: extractMetaDomainVerificationCode(config.meta.domainVerification),
        customCode: (config.meta.customCode || '').trim(),
      },
      tiktok: {
        ...config.tiktok,
        pixelId: (config.tiktok.pixelId || tiktokExtracted.primaryId || '').trim(),
        customCode: (config.tiktok.customCode || '').trim(),
      },
      google: {
        ...config.google,
        pixelId: (config.google.pixelId || googleExtracted.primaryId || '').trim(),
        gtmId: (config.google.gtmId || googleExtracted.gtmId || '').trim().toUpperCase(),
        adsId: (config.google.adsId || googleExtracted.secondaryAdsId || '').trim(),
        purchaseConversionLabel: (config.google.purchaseConversionLabel || '').trim(),
        addToCartConversionLabel: (config.google.addToCartConversionLabel || '').trim(),
        beginCheckoutConversionLabel: (config.google.beginCheckoutConversionLabel || '').trim(),
        leadConversionLabel: (config.google.leadConversionLabel || '').trim(),
        contactConversionLabel: (config.google.contactConversionLabel || '').trim(),
        customCode: (config.google.customCode || '').trim(),
      },
      catalogSettings: {
        ...config.catalogSettings,
        brandName: (config.catalogSettings.brandName || 'GIVORA').trim(),
        currency: (config.catalogSettings.currency || 'EGP').trim().toUpperCase(),
      },
      requireExplicitConsent: Boolean(config.requireExplicitConsent),
      updatedAt: new Date().toISOString(),
    };

    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      let savedViaApi = false;
      try {
        const res = await fetch('/api/admin/settings', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            docId: 'pixels',
            data: payload,
            merge: true,
          }),
        });
        if (res.ok) savedViaApi = true;
      } catch {}

      if (!savedViaApi) {
        await setDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'pixels'), payload, { merge: true });
      }

      setConfig(payload);
      setSaveSuccess(true);
      loadCatalogPreview();
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err: any) {
      console.error('Failed to save pixel settings:', err);
      setSaveError(
        err?.message ||
          (isAr
            ? 'تعذر حفظ إعدادات البيكسل، تأكد من تسجيل الدخول كأدمن.'
            : 'Failed to save pixel settings. Please make sure you are signed in as admin.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  const feedUrls = {
    metaXml: `${SITE_ORIGIN}/api/feeds/catalog?platform=meta&format=xml`,
    metaCsv: `${SITE_ORIGIN}/api/feeds/catalog?platform=meta&format=csv`,
    tiktokCsv: `${SITE_ORIGIN}/api/feeds/catalog?platform=tiktok&format=csv`,
    tiktokXml: `${SITE_ORIGIN}/api/feeds/catalog?platform=tiktok&format=xml`,
    googleXml: `${SITE_ORIGIN}/api/feeds/catalog?platform=google&format=xml`,
  };

  const platformMeta = [
    {
      id: 'meta' as const,
      name: isAr ? 'ميتا بيكسل (Meta)' : 'Meta Pixel',
      subtitle: 'Facebook & Instagram Ads + Commerce Catalog',
      badge: 'META',
      enabled: config.meta.enabled,
      pixelId: config.meta.pixelId,
      accent: 'bg-blue-600 text-white',
    },
    {
      id: 'tiktok' as const,
      name: isAr ? 'تيك توك بيكسل (TikTok)' : 'TikTok Pixel',
      subtitle: 'TikTok Ads Manager + Live Product Catalog',
      badge: 'TIKTOK',
      enabled: config.tiktok.enabled,
      pixelId: config.tiktok.pixelId,
      accent: 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950',
    },
    {
      id: 'google' as const,
      name: isAr ? 'جوجل بيكسل (Google)' : 'Google Pixel',
      subtitle: 'GA4 + Google Ads + Merchant Center Feed',
      badge: 'GOOGLE',
      enabled: config.google.enabled,
      pixelId: config.google.pixelId || config.google.adsId || '',
      accent: 'bg-emerald-600 text-white',
    },
  ];

  if (isLoading) {
    return (
      <div className="py-20 flex justify-center">
        <div className="w-7 h-7 border-2 border-black dark:border-white border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-main)] flex items-center gap-2.5">
            <Radio className="h-6 w-6 text-[#D4AF37]" />
            <span>{isAr ? 'البيكسل وربط كتالوج الإعلانات' : 'Tracking Pixels & Ad Catalog Feeds'}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'ربط Meta Pixel و TikTok Pixel و Google Pixel مع مزامنة تلقائية فورية لكتالوج المنتجات وأحداث الشراء في الموقع والتطبيق'
              : 'Connect Meta Pixel, TikTok Pixel, and Google Tags with live product catalog sync and e-commerce event tracking across web and app'}
          </p>
        </div>

        <Button
          onClick={handleSave}
          isLoading={isSaving}
          leftIcon={<Save className="h-4 w-4" />}
          size="md"
        >
          {isAr ? 'حفظ وتفعيل الإعدادات' : 'Save & Activate Settings'}
        </Button>
      </div>

      {/* Feedback Alerts */}
      {saveSuccess && (
        <div className="p-3.5 rounded-sm bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            {isAr
              ? 'تم حفظ إعدادات البيكسل وتحديث المتجر بنجاح! المنصات المفعّلة تعمل الآن تلقائياً على الموقع والتطبيق.'
              : 'Pixel settings saved and storefront updated! Enabled platforms are now live automatically on web and app.'}
          </span>
        </div>
      )}

      {saveError && (
        <div className="p-3.5 rounded-sm bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {extractNote && (
        <div className="p-3 rounded-sm bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0" />
          <span>{extractNote}</span>
        </div>
      )}

      {/* 3 Platform Selector / Live Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {platformMeta.map((p) => {
          const isSelected = activePlatform === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setActivePlatform(p.id)}
              className={`text-start p-4 rounded-sm border transition-all cursor-pointer ${
                isSelected
                  ? 'border-neutral-950 dark:border-white bg-[var(--card-bg)] ring-1 ring-neutral-950 dark:ring-white shadow-sm'
                  : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-neutral-400 dark:hover:border-neutral-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className={`px-2 py-0.5 rounded-xs text-[10px] font-black tracking-wider ${p.accent}`}>
                  {p.badge}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    p.enabled && p.pixelId
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-neutral-200/70 dark:bg-neutral-800 text-neutral-500'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      p.enabled && p.pixelId ? 'bg-emerald-500' : 'bg-neutral-400'
                    }`}
                  />
                  {p.enabled && p.pixelId ? (isAr ? 'مفعّل' : 'Active') : isAr ? 'غير مربوط' : 'Not Connected'}
                </span>
              </div>
              <h2 className="text-sm font-extrabold text-[var(--text-main)]">{p.name}</h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{p.subtitle}</p>
              <p className="text-[11px] font-mono text-[var(--text-secondary)] mt-2 truncate" dir="ltr">
                {p.pixelId ? `ID: ${p.pixelId}` : isAr ? 'لم تتم إضافة المعرّف بعد' : 'No ID added yet'}
              </p>
            </button>
          );
        })}
      </div>

      {/* Main Workspace: Selected Platform Config + Live Feed URL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left / Primary: Pixel ID & Code Form */}
        <div className="lg:col-span-7 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-6 space-y-5">
          {/* META PIXEL */}
          {activePlatform === 'meta' && (
            <>
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-4">
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-main)]">
                    {isAr
                      ? 'إعدادات ميتا بيكسل (Meta / Facebook & Instagram)'
                      : 'Meta Pixel Settings (Facebook & Instagram)'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {isAr
                      ? 'أضف معرّف Meta Pixel أو الصق كود البيكسل الكامل من Meta Events Manager'
                      : 'Add your Meta Pixel ID or paste the full snippet from Meta Events Manager'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.meta.enabled}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        meta: { ...prev.meta, enabled: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-neutral-950 dark:accent-white"
                  />
                  <span className="text-xs font-extrabold text-[var(--text-main)]">
                    {isAr ? 'تفعيل' : 'Enable'}
                  </span>
                </label>
              </div>

              <Input
                label={isAr ? 'معرّف ميتا بيكسل (Meta Pixel ID)' : 'Meta Pixel ID'}
                placeholder={isAr ? 'مثال: 123456789012345' : 'e.g. 123456789012345'}
                value={config.meta.pixelId}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, pixelId: e.target.value.replace(/\s+/g, '') },
                  }))
                }
                dir="ltr"
              />

              <Textarea
                label={
                  isAr
                    ? 'كود ميتا بيكسل الكامل (اختياري — يستخرج المعرّف تلقائياً عند اللصق)'
                    : 'Full Meta Pixel Code (Optional — auto-extracts ID on paste)'
                }
                placeholder="<!-- Meta Pixel Code -->&#10;<script>...</script>"
                value={config.meta.customCode || ''}
                onChange={(e) => handleSnippetChange('meta', e.target.value)}
                rows={5}
                dir="ltr"
                className="font-mono text-xs"
              />

              <Input
                label={
                  isAr
                    ? 'كود توثيق النطاق في ميتا (Meta Domain Verification — اختياري)'
                    : 'Meta Domain Verification Code (Optional)'
                }
                placeholder={
                  isAr
                    ? 'مثال: abcdef1234567890xyz (قيمة content فقط)'
                    : 'e.g. abcdef1234567890xyz (content value only)'
                }
                value={config.meta.domainVerification || ''}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, domainVerification: e.target.value },
                  }))
                }
                dir="ltr"
              />
            </>
          )}

          {/* TIKTOK PIXEL */}
          {activePlatform === 'tiktok' && (
            <>
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-4">
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-main)]">
                    {isAr ? 'إعدادات تيك توك بيكسل (TikTok Pixel)' : 'TikTok Pixel Settings'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {isAr
                      ? 'أضف معرّف TikTok Pixel أو الصق كود البيكسل الكامل من TikTok Ads Manager'
                      : 'Add your TikTok Pixel ID or paste the full snippet from TikTok Ads Manager'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.tiktok.enabled}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        tiktok: { ...prev.tiktok, enabled: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-neutral-950 dark:accent-white"
                  />
                  <span className="text-xs font-extrabold text-[var(--text-main)]">
                    {isAr ? 'تفعيل' : 'Enable'}
                  </span>
                </label>
              </div>

              <Input
                label={isAr ? 'معرّف تيك توك بيكسل (TikTok Pixel ID)' : 'TikTok Pixel ID'}
                placeholder={isAr ? 'مثال: CXXXXXXXXXXXXXXXXX' : 'e.g. CXXXXXXXXXXXXXXXXX'}
                value={config.tiktok.pixelId}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    tiktok: { ...prev.tiktok, pixelId: e.target.value.trim() },
                  }))
                }
                dir="ltr"
              />

              <Textarea
                label={
                  isAr
                    ? 'كود تيك توك بيكسل الكامل (اختياري — يستخرج المعرّف تلقائياً عند اللصق)'
                    : 'Full TikTok Pixel Code (Optional — auto-extracts ID on paste)'
                }
                placeholder="<!-- TikTok Pixel Code -->&#10;<script>...</script>"
                value={config.tiktok.customCode || ''}
                onChange={(e) => handleSnippetChange('tiktok', e.target.value)}
                rows={6}
                dir="ltr"
                className="font-mono text-xs"
              />
            </>
          )}

          {/* GOOGLE PIXEL */}
          {activePlatform === 'google' && (
            <>
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-4">
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-main)]">
                    {isAr
                      ? 'إعدادات جوجل بيكسل (Google Tag / GA4 & Google Ads)'
                      : 'Google Tag Settings (GA4 & Google Ads)'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {isAr
                      ? 'أضف معرّف Google Analytics 4 أو Google Ads أو الصق كود Google Tag الكامل'
                      : 'Add your Google Analytics 4 or Google Ads ID, or paste the full Google Tag snippet'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.google.enabled}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        google: { ...prev.google, enabled: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-neutral-950 dark:accent-white"
                  />
                  <span className="text-xs font-extrabold text-[var(--text-main)]">
                    {isAr ? 'تفعيل' : 'Enable'}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label={isAr ? 'معرّف Google Tag / GA4' : 'Google Tag / GA4 ID'}
                  placeholder={isAr ? 'G-XXXXXXXXXX أو AW-XXXXXXXXX' : 'G-XXXXXXXXXX or AW-XXXXXXXXX'}
                  value={config.google.pixelId}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      google: { ...prev.google, pixelId: e.target.value.trim() },
                    }))
                  }
                  dir="ltr"
                />
                <Input
                  label={
                    isAr
                      ? 'معرّف Google Tag Manager (GTM — اختياري)'
                      : 'Google Tag Manager ID (GTM — Optional)'
                  }
                  placeholder="GTM-XXXXXXX"
                  value={config.google.gtmId || ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      google: { ...prev.google, gtmId: e.target.value.trim().toUpperCase() },
                    }))
                  }
                  dir="ltr"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label={
                    isAr
                      ? 'معرّف إعلانات جوجل (Google Ads ID — اختياري)'
                      : 'Google Ads ID (Optional)'
                  }
                  placeholder="AW-XXXXXXXXX"
                  value={config.google.adsId || ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      google: { ...prev.google, adsId: e.target.value.trim() },
                    }))
                  }
                  dir="ltr"
                />
                <Input
                  label={isAr ? 'Conversion Label: إتمام الشراء (Purchase)' : 'Conversion Label: Purchase'}
                  placeholder="AbCdEfGhIjKlMnOpQrS"
                  value={config.google.purchaseConversionLabel || ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      google: { ...prev.google, purchaseConversionLabel: e.target.value.trim() },
                    }))
                  }
                  dir="ltr"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label={
                    isAr
                      ? 'Conversion Label: إضافة للسلة (Add to Cart — اختياري)'
                      : 'Conversion Label: Add to Cart (Optional)'
                  }
                  placeholder={isAr ? 'اختياري' : 'Optional'}
                  value={config.google.addToCartConversionLabel || ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      google: { ...prev.google, addToCartConversionLabel: e.target.value.trim() },
                    }))
                  }
                  dir="ltr"
                />
                <Input
                  label={
                    isAr
                      ? 'Conversion Label: بدء الدفع (Begin Checkout — اختياري)'
                      : 'Conversion Label: Begin Checkout (Optional)'
                  }
                  placeholder={isAr ? 'اختياري' : 'Optional'}
                  value={config.google.beginCheckoutConversionLabel || ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      google: { ...prev.google, beginCheckoutConversionLabel: e.target.value.trim() },
                    }))
                  }
                  dir="ltr"
                />
                <Input
                  label={
                    isAr
                      ? 'Conversion Label: عميل محتمل (Lead — اختياري)'
                      : 'Conversion Label: Lead (Optional)'
                  }
                  placeholder={isAr ? 'اختياري' : 'Optional'}
                  value={config.google.leadConversionLabel || ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      google: { ...prev.google, leadConversionLabel: e.target.value.trim() },
                    }))
                  }
                  dir="ltr"
                />
                <Input
                  label={
                    isAr
                      ? 'Conversion Label: تواصل (Contact — اختياري)'
                      : 'Conversion Label: Contact (Optional)'
                  }
                  placeholder={isAr ? 'اختياري' : 'Optional'}
                  value={config.google.contactConversionLabel || ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      google: { ...prev.google, contactConversionLabel: e.target.value.trim() },
                    }))
                  }
                  dir="ltr"
                />
              </div>

              <Textarea
                label={
                  isAr
                    ? 'كود Google Tag الكامل (اختياري — يستخرج المعرّفات تلقائياً عند اللصق)'
                    : 'Full Google Tag Code (Optional — auto-extracts IDs on paste)'
                }
                placeholder="<!-- Google tag (gtag.js) -->&#10;<script async src='https://www.googletagmanager.com/gtag/js?id=G-...'></script>"
                value={config.google.customCode || ''}
                onChange={(e) => handleSnippetChange('google', e.target.value)}
                rows={5}
                dir="ltr"
                className="font-mono text-xs"
              />
            </>
          )}

          {/* Server-Side CAPI & Consent Mode Status Bar */}
          <div className="p-3.5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-[var(--text-main)]">
                {isAr ? 'حالة التتبع من السيرفر (Server-Side APIs):' : 'Server-Side Tracking (APIs):'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    capiStatus?.metaCapiConfigured
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30'
                  }`}
                >
                  Meta CAPI:{' '}
                  {capiStatus?.metaCapiConfigured
                    ? isAr
                      ? 'متصل ✓'
                      : 'Connected ✓'
                    : isAr
                    ? 'أضف META_CAPI_ACCESS_TOKEN في Vercel'
                    : 'Add META_CAPI_ACCESS_TOKEN in Vercel'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    capiStatus?.tiktokEventsApiConfigured
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30'
                  }`}
                >
                  TikTok Events API:{' '}
                  {capiStatus?.tiktokEventsApiConfigured
                    ? isAr
                      ? 'متصل ✓'
                      : 'Connected ✓'
                    : isAr
                    ? 'أضف TIKTOK_EVENTS_API_ACCESS_TOKEN'
                    : 'Add TIKTOK_EVENTS_API_ACCESS_TOKEN'}
                </span>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-main)] cursor-pointer select-none pt-1.5 border-t border-[var(--border-color)]">
              <input
                type="checkbox"
                checked={Boolean(config.requireExplicitConsent)}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    requireExplicitConsent: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-neutral-950 dark:accent-white"
              />
              <span className="font-bold">
                {isAr
                  ? 'طلب موافقة العميل الصريحة على ملفات الارتباط قبل التتبع الإعلاني (Consent Banner / GDPR)'
                  : 'Require explicit customer cookie consent before ad tracking (Consent Banner / GDPR)'}
              </span>
            </label>
          </div>

          {/* Save Button Footer */}
          <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-between gap-3">
            <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
              <Code2 className="h-3.5 w-3.5" />
              <span>
                {isAr
                  ? 'يتم حقن البيكسل المفعّل تلقائياً في الموقع وتطبيق العملاء فوراً بعد الحفظ'
                  : 'Enabled pixels are injected automatically into the web storefront and customer app immediately after saving'}
              </span>
            </span>
            <Button onClick={handleSave} isLoading={isSaving} leftIcon={<Save className="h-4 w-4" />}>
              {isAr ? 'حفظ الإعدادات' : 'Save Settings'}
            </Button>
          </div>
        </div>

        {/* Right: Platform-Specific Auto-Updating Product Catalog Feed URL */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
              <Rss className="h-4 w-4 text-[#D4AF37]" />
              <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                {isAr
                  ? `رابط كتالوج المنتجات التلقائي (${activePlatform === 'meta' ? 'Meta' : activePlatform === 'tiktok' ? 'TikTok' : 'Google'})`
                  : `Auto-Updating Product Catalog Feed (${activePlatform === 'meta' ? 'Meta' : activePlatform === 'tiktok' ? 'TikTok' : 'Google'})`}
              </h3>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {isAr ? (
                <>
                  انسخ الرابط ده وحطه في خانة <strong>Data Feed / Scheduled Feed</strong> داخل منصة الإعلانات — وأي منتج تضيفه أو تعدّل سعره أو تعمل عليه خصم في لوحة التحكم بيتحدث تلقائياً في الكتالوج بدون أي تدخل يدوي!
                </>
              ) : (
                <>
                  Copy this URL into your ad platform&apos;s <strong>Data Feed / Scheduled Feed</strong> — every product you add, reprice, or discount in the admin panel updates automatically in your catalog with zero manual effort!
                </>
              )}
            </p>

            {/* Primary Feed URL */}
            {activePlatform === 'meta' && (
              <div className="space-y-3">
                <FeedUrlBox
                  label={isAr ? 'رابط Meta Commerce (XML — الموصى به)' : 'Meta Commerce Feed (XML — Recommended)'}
                  url={feedUrls.metaXml}
                  copied={copiedKey === 'metaXml'}
                  onCopy={() => copyText(feedUrls.metaXml, 'metaXml')}
                  isAr={isAr}
                />
                <FeedUrlBox
                  label={isAr ? 'رابط Meta Commerce بديل (CSV)' : 'Meta Commerce Alternative Feed (CSV)'}
                  url={feedUrls.metaCsv}
                  copied={copiedKey === 'metaCsv'}
                  onCopy={() => copyText(feedUrls.metaCsv, 'metaCsv')}
                  isAr={isAr}
                />
              </div>
            )}

            {activePlatform === 'tiktok' && (
              <div className="space-y-3">
                <FeedUrlBox
                  label={isAr ? 'رابط TikTok Catalog (CSV — الموصى به)' : 'TikTok Catalog Feed (CSV — Recommended)'}
                  url={feedUrls.tiktokCsv}
                  copied={copiedKey === 'tiktokCsv'}
                  onCopy={() => copyText(feedUrls.tiktokCsv, 'tiktokCsv')}
                  isAr={isAr}
                />
                <FeedUrlBox
                  label={isAr ? 'رابط TikTok Catalog بديل (XML)' : 'TikTok Catalog Alternative Feed (XML)'}
                  url={feedUrls.tiktokXml}
                  copied={copiedKey === 'tiktokXml'}
                  onCopy={() => copyText(feedUrls.tiktokXml, 'tiktokXml')}
                  isAr={isAr}
                />
              </div>
            )}

            {activePlatform === 'google' && (
              <div className="space-y-3">
                <FeedUrlBox
                  label={
                    isAr
                      ? 'رابط Google Merchant Center (XML — الرسمي)'
                      : 'Google Merchant Center Feed (XML — Official)'
                  }
                  url={feedUrls.googleXml}
                  copied={copiedKey === 'googleXml'}
                  onCopy={() => copyText(feedUrls.googleXml, 'googleXml')}
                  isAr={isAr}
                />
              </div>
            )}
          </div>

          {/* Standard E-Commerce Events Linked Automatically */}
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-5 space-y-3">
            <h3 className="text-xs font-extrabold text-[var(--text-main)] flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-500" />
              <span>
                {isAr ? 'أحداث التتبع المربوطة تلقائياً بالكتالوج' : 'E-Commerce Events Linked Automatically'}
              </span>
            </h3>
            <div className="space-y-2">
              {TRACKED_EVENTS.map((ev) => (
                <div
                  key={ev.key}
                  className="flex items-start justify-between gap-2 p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--text-main)]">{isAr ? ev.ar : ev.en}</p>
                    <p className="text-[10px] text-[var(--text-secondary)] mt-0.5">
                      {isAr ? ev.descAr : ev.descEn}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                    {ev.key}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Catalog Settings + Live Feed Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Catalog Settings */}
        <div className="lg:col-span-5 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
            <Sliders className="h-4 w-4" />
            <h3 className="text-sm font-extrabold text-[var(--text-main)]">
              {isAr ? 'إعدادات كتالوج المنتجات التلقائي' : 'Auto Product Catalog Settings'}
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label={isAr ? 'اسم البراند في الكتالوج' : 'Catalog Brand Name'}
              value={config.catalogSettings.brandName}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  catalogSettings: { ...prev.catalogSettings, brandName: e.target.value },
                }))
              }
            />
            <Input
              label={isAr ? 'العملة' : 'Currency'}
              value={config.catalogSettings.currency}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  catalogSettings: { ...prev.catalogSettings, currency: e.target.value.toUpperCase() },
                }))
              }
              dir="ltr"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[var(--text-main)] block">
              {isAr ? 'لغة عناوين ووصف المنتجات في الكتالوج' : 'Catalog Titles & Descriptions Language'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['ar', 'en'] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      catalogSettings: { ...prev.catalogSettings, defaultLocale: loc },
                    }))
                  }
                  className={`py-2 px-3 rounded-xs border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    config.catalogSettings.defaultLocale === loc
                      ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 border-neutral-950 dark:border-white'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-color)]'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>{loc === 'ar' ? (isAr ? 'العربية (مصر)' : 'Arabic (Egypt)') : 'English'}</span>
                </button>
              ))}
            </div>
          </div>

          <Input
            label={
              isAr ? 'تصنيف Google Product Category الافتراضي' : 'Default Google Product Category'
            }
            value={config.catalogSettings.googleProductCategory}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                catalogSettings: { ...prev.catalogSettings, googleProductCategory: e.target.value },
              }))
            }
            dir="ltr"
          />

          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.catalogSettings.includeOutOfStock}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  catalogSettings: { ...prev.catalogSettings, includeOutOfStock: e.target.checked },
                }))
              }
              className="h-4 w-4 accent-neutral-950 dark:accent-white"
            />
            <span>
              {isAr
                ? 'تضمين المنتجات النافدة من المخزون (مع تعليمها Out of Stock)'
                : 'Include out-of-stock products (marked as Out of Stock)'}
            </span>
          </label>
        </div>

        {/* Live Catalog Preview Table */}
        <div className="lg:col-span-7 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#D4AF37]" />
              <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                {isAr
                  ? 'معاينة حية لكتالوج المنتجات المصدّر للمنصات'
                  : 'Live Exported Product Catalog Preview'}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {catalogPreview && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  {isAr
                    ? `${catalogPreview.totalProducts} منتج جاهز (${catalogPreview.discountedProducts} عليه خصم)`
                    : `${catalogPreview.totalProducts} ready (${catalogPreview.discountedProducts} discounted)`}
                </span>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={loadCatalogPreview}
                leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loadingCatalog ? 'animate-spin' : ''}`} />}
              >
                {isAr ? 'تحديث' : 'Refresh'}
              </Button>
            </div>
          </div>

          {loadingCatalog && !catalogPreview ? (
            <div className="py-10 flex justify-center">
              <div className="w-6 h-6 border-2 border-black dark:border-white border-t-transparent rounded-full animate-spin" />
            </div>
          ) : catalogPreview && catalogPreview.items.length > 0 ? (
            <div className="space-y-2.5">
              {catalogPreview.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]"
                >
                  <img
                    src={item.imageLink}
                    alt={item.title}
                    className="w-11 h-11 rounded-xs object-cover border border-[var(--border-color)] shrink-0 bg-neutral-100"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-extrabold text-[var(--text-main)] truncate">{item.title}</p>
                    <p className="text-[10px] font-mono text-[var(--text-secondary)] truncate" dir="ltr">
                      ID: {item.id}
                    </p>
                  </div>
                  <div className="text-end shrink-0">
                    <p className="text-xs font-black text-[var(--text-main)] font-mono" dir="ltr">
                      {item.salePrice || item.price}
                    </p>
                    {item.salePrice && (
                      <p className="text-[10px] text-[var(--text-secondary)] line-through font-mono" dir="ltr">
                        {item.price}
                      </p>
                    )}
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      {item.availability === 'in stock'
                        ? isAr
                          ? 'متوفر'
                          : 'In Stock'
                        : isAr
                        ? 'غير متوفر'
                        : 'Out of Stock'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)] text-center py-8">
              {isAr
                ? 'لا توجد منتجات منشورة حالياً في الكتالوج — بمجرد نشر أي منتج هيظهر هنا ويتحدث تلقائياً في المنصات.'
                : 'No published products in the catalog yet — as soon as you publish a product, it will appear here and sync automatically.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function FeedUrlBox({
  label,
  url,
  copied,
  onCopy,
  isAr,
}: {
  label: string;
  url: string;
  copied: boolean;
  onCopy: () => void;
  isAr: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <span className="text-[11px] font-bold text-[var(--text-main)] block">{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          readOnly
          value={url}
          dir="ltr"
          className="flex-1 h-9 px-2.5 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[11px] font-mono text-[var(--text-main)] focus:outline-none"
        />
        <button
          type="button"
          onClick={onCopy}
          className="h-9 px-3 rounded-xs bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer shrink-0"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="h-9 w-9 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--card-bg)] inline-flex items-center justify-center text-[var(--text-main)] shrink-0"
          title={isAr ? 'معاينة الملف' : 'Preview feed'}
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}
