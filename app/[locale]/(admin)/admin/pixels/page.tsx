'use client';
import { useState, useEffect } from 'react';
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
  { key: 'PageView', ar: 'زيارة الصفحات', desc: 'تُرسل تلقائياً في كل صفحة يتصفحها العميل' },
  { key: 'ViewContent', ar: 'مشاهدة منتج', desc: 'Browser + Server CAPI مع رقم المنتج (ID) والسعر' },
  { key: 'Search', ar: 'البحث في المتجر', desc: 'عند البحث عن أي منتج في المتجر' },
  { key: 'AddToCart', ar: 'إضافة للسلة', desc: 'Browser + Server CAPI + Google Ads عند الإضافة للسلة' },
  { key: 'ViewCart / Remove', ar: 'السلة والحذف', desc: 'GA4 view_cart & remove_from_cart' },
  { key: 'InitiateCheckout', ar: 'بدء إتمام الطلب', desc: 'Browser + Server CAPI + Google Ads عند فتح الدفع' },
  { key: 'AddPaymentInfo', ar: 'اختيار طريقة الدفع', desc: 'Meta & TikTok AddPaymentInfo + GA4 add_payment_info' },
  { key: 'Purchase', ar: 'إتمام الشراء', desc: 'Browser + Server CAPI مع event_id موحد لمنع التكرار 100%' },
  { key: 'CompleteRegistration', ar: 'تسجيل حساب جديد', desc: 'Meta & TikTok CompleteRegistration + GA4 sign_up' },
  { key: 'Contact / Lead', ar: 'تواصل واتساب / هاتف', desc: 'Meta Contact + TikTok Contact + GA4 generate_lead' },
];

export default function AdminPixelsPage() {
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
      setExtractNote(`تم استخراج المعرّف تلقائياً من الكود: ${extracted.primaryId}`);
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
      setSaveError(err?.message || 'تعذر حفظ إعدادات البيكسل، تأكد من تسجيل الدخول كأدمن.');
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
      name: 'ميتا بيكسل (Meta)',
      subtitle: 'Facebook & Instagram Ads + Commerce Catalog',
      badge: 'META',
      enabled: config.meta.enabled,
      pixelId: config.meta.pixelId,
      accent: 'bg-blue-600 text-white',
    },
    {
      id: 'tiktok' as const,
      name: 'تيك توك بيكسل (TikTok)',
      subtitle: 'TikTok Ads Manager + Live Product Catalog',
      badge: 'TIKTOK',
      enabled: config.tiktok.enabled,
      pixelId: config.tiktok.pixelId,
      accent: 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950',
    },
    {
      id: 'google' as const,
      name: 'جوجل بيكسل (Google)',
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
            <span>البيكسل وربط كتالوج الإعلانات</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            ربط Meta Pixel و TikTok Pixel و Google Pixel مع مزامنة تلقائية فورية لكتالوج المنتجات وأحداث الشراء في الموقع والتطبيق
          </p>
        </div>

        <Button
          onClick={handleSave}
          isLoading={isSaving}
          leftIcon={<Save className="h-4 w-4" />}
          size="md"
        >
          حفظ وتفعيل الإعدادات
        </Button>
      </div>

      {/* Feedback Alerts */}
      {saveSuccess && (
        <div className="p-3.5 rounded-sm bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>تم حفظ إعدادات البيكسل وتحديث المتجر بنجاح! المنصات المفعّلة تعمل الآن تلقائياً على الموقع والتطبيق.</span>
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
                  {p.enabled && p.pixelId ? 'مفعّل' : 'غير مربوط'}
                </span>
              </div>
              <h2 className="text-sm font-extrabold text-[var(--text-main)]">{p.name}</h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{p.subtitle}</p>
              <p className="text-[11px] font-mono text-[var(--text-secondary)] mt-2 truncate" dir="ltr">
                {p.pixelId ? `ID: ${p.pixelId}` : 'لم تتم إضافة المعرّف بعد'}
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
                    إعدادات ميتا بيكسل (Meta / Facebook & Instagram)
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    أضف معرّف Meta Pixel أو الصق كود البيكسل الكامل من Meta Events Manager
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
                  <span className="text-xs font-extrabold text-[var(--text-main)]">تفعيل</span>
                </label>
              </div>

              <Input
                label="معرّف ميتا بيكسل (Meta Pixel ID)"
                placeholder="مثال: 123456789012345"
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
                label="كود ميتا بيكسل الكامل (اختياري — يستخرج المعرّف تلقائياً عند اللصق)"
                placeholder="<!-- Meta Pixel Code -->&#10;<script>...</script>"
                value={config.meta.customCode || ''}
                onChange={(e) => handleSnippetChange('meta', e.target.value)}
                rows={5}
                dir="ltr"
                className="font-mono text-xs"
              />

              <Input
                label="كود توثيق النطاق في ميتا (Meta Domain Verification — اختياري)"
                placeholder="مثال: abcdef1234567890xyz (قيمة content فقط)"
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
                    إعدادات تيك توك بيكسل (TikTok Pixel)
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    أضف معرّف TikTok Pixel أو الصق كود البيكسل الكامل من TikTok Ads Manager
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
                  <span className="text-xs font-extrabold text-[var(--text-main)]">تفعيل</span>
                </label>
              </div>

              <Input
                label="معرّف تيك توك بيكسل (TikTok Pixel ID)"
                placeholder="مثال: CXXXXXXXXXXXXXXXXX"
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
                label="كود تيك توك بيكسل الكامل (اختياري — يستخرج المعرّف تلقائياً عند اللصق)"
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
                    إعدادات جوجل بيكسل (Google Tag / GA4 & Google Ads)
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    أضف معرّف Google Analytics 4 أو Google Ads أو الصق كود Google Tag الكامل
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
                  <span className="text-xs font-extrabold text-[var(--text-main)]">تفعيل</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="معرّف Google Tag / GA4"
                  placeholder="G-XXXXXXXXXX أو AW-XXXXXXXXX"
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
                  label="معرّف Google Tag Manager (GTM — اختياري)"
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
                  label="معرّف إعلانات جوجل (Google Ads ID — اختياري)"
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
                  label="Conversion Label: إتمام الشراء (Purchase)"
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
                  label="Conversion Label: إضافة للسلة (Add to Cart — اختياري)"
                  placeholder="اختياري"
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
                  label="Conversion Label: بدء الدفع (Begin Checkout — اختياري)"
                  placeholder="اختياري"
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
                  label="Conversion Label: عميل محتمل (Lead — اختياري)"
                  placeholder="اختياري"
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
                  label="Conversion Label: تواصل (Contact — اختياري)"
                  placeholder="اختياري"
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
                label="كود Google Tag الكامل (اختياري — يستخرج المعرّفات تلقائياً عند اللصق)"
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
                حالة التتبع من السيرفر (Server-Side APIs):
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    capiStatus?.metaCapiConfigured
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30'
                  }`}
                >
                  Meta CAPI: {capiStatus?.metaCapiConfigured ? 'متصل ✓' : 'أضف META_CAPI_ACCESS_TOKEN في Vercel'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    capiStatus?.tiktokEventsApiConfigured
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30'
                  }`}
                >
                  TikTok Events API: {capiStatus?.tiktokEventsApiConfigured ? 'متصل ✓' : 'أضف TIKTOK_EVENTS_API_ACCESS_TOKEN'}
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
                طلب موافقة العميل الصريحة على ملفات الارتباط قبل التتبع الإعلاني (Consent Banner / GDPR)
              </span>
            </label>
          </div>

          {/* Save Button Footer */}
          <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-between gap-3">
            <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
              <Code2 className="h-3.5 w-3.5" />
              <span>يتم حقن البيكسل المفعّل تلقائياً في الموقع وتطبيق العملاء فوراً بعد الحفظ</span>
            </span>
            <Button onClick={handleSave} isLoading={isSaving} leftIcon={<Save className="h-4 w-4" />}>
              حفظ الإعدادات
            </Button>
          </div>
        </div>

        {/* Right: Platform-Specific Auto-Updating Product Catalog Feed URL */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
              <Rss className="h-4 w-4 text-[#D4AF37]" />
              <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                رابط كتالوج المنتجات التلقائي ({activePlatform === 'meta' ? 'Meta' : activePlatform === 'tiktok' ? 'TikTok' : 'Google'})
              </h3>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              انسخ الرابط ده وحطه في خانة <strong>Data Feed / Scheduled Feed</strong> داخل منصة الإعلانات — وأي منتج تضيفه أو تعدّل سعره أو تعمل عليه خصم في لوحة التحكم بيتحدث تلقائياً في الكتالوج بدون أي تدخل يدوي!
            </p>

            {/* Primary Feed URL */}
            {activePlatform === 'meta' && (
              <div className="space-y-3">
                <FeedUrlBox
                  label="رابط Meta Commerce (XML — الموصى به)"
                  url={feedUrls.metaXml}
                  copied={copiedKey === 'metaXml'}
                  onCopy={() => copyText(feedUrls.metaXml, 'metaXml')}
                />
                <FeedUrlBox
                  label="رابط Meta Commerce بديل (CSV)"
                  url={feedUrls.metaCsv}
                  copied={copiedKey === 'metaCsv'}
                  onCopy={() => copyText(feedUrls.metaCsv, 'metaCsv')}
                />
              </div>
            )}

            {activePlatform === 'tiktok' && (
              <div className="space-y-3">
                <FeedUrlBox
                  label="رابط TikTok Catalog (CSV — الموصى به)"
                  url={feedUrls.tiktokCsv}
                  copied={copiedKey === 'tiktokCsv'}
                  onCopy={() => copyText(feedUrls.tiktokCsv, 'tiktokCsv')}
                />
                <FeedUrlBox
                  label="رابط TikTok Catalog بديل (XML)"
                  url={feedUrls.tiktokXml}
                  copied={copiedKey === 'tiktokXml'}
                  onCopy={() => copyText(feedUrls.tiktokXml, 'tiktokXml')}
                />
              </div>
            )}

            {activePlatform === 'google' && (
              <div className="space-y-3">
                <FeedUrlBox
                  label="رابط Google Merchant Center (XML — الرسمي)"
                  url={feedUrls.googleXml}
                  copied={copiedKey === 'googleXml'}
                  onCopy={() => copyText(feedUrls.googleXml, 'googleXml')}
                />
              </div>
            )}
          </div>

          {/* Standard E-Commerce Events Linked Automatically */}
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-5 space-y-3">
            <h3 className="text-xs font-extrabold text-[var(--text-main)] flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-500" />
              <span>أحداث التتبع المربوطة تلقائياً بالكتالوج</span>
            </h3>
            <div className="space-y-2">
              {TRACKED_EVENTS.map((ev) => (
                <div
                  key={ev.key}
                  className="flex items-start justify-between gap-2 p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--text-main)]">{ev.ar}</p>
                    <p className="text-[10px] text-[var(--text-secondary)] mt-0.5">{ev.desc}</p>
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
              إعدادات كتالوج المنتجات التلقائي
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="اسم البراند في الكتالوج"
              value={config.catalogSettings.brandName}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  catalogSettings: { ...prev.catalogSettings, brandName: e.target.value },
                }))
              }
            />
            <Input
              label="العملة"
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
            <label className="text-xs font-bold text-[var(--text-main)] block">لغة عناوين ووصف المنتجات في الكتالوج</label>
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
                  <span>{loc === 'ar' ? 'العربية (مصر)' : 'English'}</span>
                </button>
              ))}
            </div>
          </div>

          <Input
            label="تصنيف Google Product Category الافتراضي"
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
            <span>تضمين المنتجات النافدة من المخزون (مع تعليمها Out of Stock)</span>
          </label>
        </div>

        {/* Live Catalog Preview Table */}
        <div className="lg:col-span-7 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#D4AF37]" />
              <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                معاينة حية لكتالوج المنتجات المصدّر للمنصات
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {catalogPreview && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  {catalogPreview.totalProducts} منتج جاهز ({catalogPreview.discountedProducts} عليه خصم)
                </span>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={loadCatalogPreview}
                leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loadingCatalog ? 'animate-spin' : ''}`} />}
              >
                تحديث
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
                      {item.availability === 'in stock' ? 'متوفر' : 'غير متوفر'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)] text-center py-8">
              لا توجد منتجات منشورة حالياً في الكتالوج — بمجرد نشر أي منتج هيظهر هنا ويتحدث تلقائياً في المنصات.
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
}: {
  label: string;
  url: string;
  copied: boolean;
  onCopy: () => void;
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
          <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="h-9 w-9 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--card-bg)] inline-flex items-center justify-center text-[var(--text-main)] shrink-0"
          title="معاينة الملف"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}
