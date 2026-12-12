'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import { Truck, Search, Edit2, Check, X, ShieldCheck, RefreshCw, Smartphone } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getCachedData, setCachedData } from '@/lib/cache/admin-cache';
import { EGYPTIAN_GOVERNORATES } from '@/lib/data/egyptian-locations';
import { saveShippingConfig } from '@/lib/shipping/config';
import type { Locale } from '@/types';

/**
 * Converts Eastern Arabic (٠-٩) and Persian/Urdu (۰-۹) digits + Arabic decimal comma
 * into standard Western ASCII digits (0-9) so numbers can be typed & edited smoothly
 * on any Arabic or English keyboard across Android, iOS, and Desktop.
 */
function normalizeNumericInput(raw: string, allowDecimal = false): string {
  const western = String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, '.');

  if (!allowDecimal) {
    return western.replace(/[^0-9]/g, '');
  }

  let out = '';
  let dotSeen = false;
  for (const ch of western) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '.' && !dotSeen) {
      out += '.';
      dotSeen = true;
    }
  }
  return out;
}

function formatWesternAmount(value: number, isAr: boolean): string {
  const num = Number.isFinite(value) ? value : 0;
  return `${num.toLocaleString('en-US')} ${isAr ? 'ج.م' : 'EGP'}`;
}

interface EditableGovernorateShipping {
  id: string;
  nameAr: string;
  nameEn: string;
  code: string;
  fee: number;
  freeThreshold: number;
  deliveryMin: number;
  deliveryMax: number;
  isActive: boolean;
  cityCount: number;
}

const DEFAULT_SHIPPING: EditableGovernorateShipping[] = EGYPTIAN_GOVERNORATES.map((g) => ({
  id: g.id,
  nameAr: g.name.ar,
  nameEn: g.name.en,
  code: g.code,
  fee: g.shippingFee,
  freeThreshold: 1000,
  deliveryMin: g.deliveryEstimateDays.min,
  deliveryMax: g.deliveryEstimateDays.max,
  isActive: g.isActive,
  cityCount: g.cities.length,
}));

const CACHE_KEY = 'admin_shipping_config';

export default function AdminShippingPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const cached = getCachedData<{
    list: EditableGovernorateShipping[];
    threshold: string;
    enabled?: boolean;
    appFirstOrderEnabled?: boolean;
  }>(CACHE_KEY);
  const [shippingList, setShippingList] = useState<EditableGovernorateShipping[]>(cached?.list || DEFAULT_SHIPPING);
  const [search, setSearch] = useState('');
  const [globalThreshold, setGlobalThreshold] = useState(
    normalizeNumericInput(cached?.threshold || '1000', true) || '1000'
  );
  const [freeShippingEnabled, setFreeShippingEnabled] = useState(cached?.enabled ?? false);
  const [appFirstOrderFreeShippingEnabled, setAppFirstOrderFreeShippingEnabled] = useState(
    cached?.appFirstOrderEnabled ?? false
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFee, setEditFee] = useState<string>('50');
  const [editMinDays, setEditMinDays] = useState<string>('1');
  const [editMaxDays, setEditMaxDays] = useState<string>('2');
  const [isLoading, setIsLoading] = useState(!cached);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Fetch real settings from Firestore
  useEffect(() => {
    const fetchShipping = async (isBackground = false) => {
      if (!isBackground && !cached) setIsLoading(true);
      try {
        const [snap, globalSnap] = await Promise.all([
          getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'shipping')),
          getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global')),
        ]);
        const data = snap.exists() ? snap.data() : {};
        const globalData = globalSnap.exists() ? globalSnap.data() : {};

        let finalThreshold = globalThreshold;
        let finalList = shippingList;
        let finalEnabled = freeShippingEnabled;
        let finalAppFirstOrder = appFirstOrderFreeShippingEnabled;

        if (data.freeShippingEnabled !== undefined) {
          finalEnabled = Boolean(data.freeShippingEnabled);
          setFreeShippingEnabled(finalEnabled);
        } else if (globalData.freeShippingEnabled !== undefined) {
          finalEnabled = Boolean(globalData.freeShippingEnabled);
          setFreeShippingEnabled(finalEnabled);
        }

        // Strict opt-in: ONLY true if explicitly enabled and not disabled on either doc
        finalAppFirstOrder =
          globalData.appFirstOrderFreeShippingEnabled === true &&
          data.appFirstOrderFreeShippingEnabled !== false;
        setAppFirstOrderFreeShippingEnabled(finalAppFirstOrder);

        if (data.globalThreshold) {
          finalThreshold = String(data.globalThreshold);
          setGlobalThreshold(finalThreshold);
        }
        if (Array.isArray(data.governorates) && data.governorates.length > 0) {
          finalList = data.governorates;
          setShippingList(finalList);
        }
        setCachedData(CACHE_KEY, {
          list: finalList,
          threshold: finalThreshold,
          enabled: finalEnabled,
          appFirstOrderEnabled: finalAppFirstOrder,
        });
      } catch (err) {
        console.error('Failed to load shipping settings from Firestore:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchShipping(!!cached);
  }, []);

  const persistToFirestore = async (
    updatedList: EditableGovernorateShipping[],
    threshold: string,
    enabled: boolean = freeShippingEnabled,
    appFirstOrderEnabled: boolean = appFirstOrderFreeShippingEnabled
  ) => {
    setIsSaving(true);
    setSaveError(null);
    const cleanThreshold = normalizeNumericInput(threshold, true);
    const parsedThreshold = parseFloat(cleanThreshold) || 1000;
    try {
      await saveShippingConfig({
        freeShippingEnabled: enabled,
        appFirstOrderFreeShippingEnabled: appFirstOrderEnabled,
        globalThreshold: parsedThreshold,
        governorates: updatedList,
      });

      setCachedData(CACHE_KEY, {
        list: updatedList,
        threshold: String(parsedThreshold),
        enabled,
        appFirstOrderEnabled,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err: any) {
      console.error('Failed to persist shipping to Firestore:', err);
      setSaveError(
        err?.message ||
          (isAr
            ? 'تعذر حفظ تعديلات الشحن. حاول مرة أخرى.'
            : 'Failed to save shipping changes. Please try again.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  const filteredList = shippingList.filter(
    (item) =>
      item.nameAr.toLowerCase().includes(search.toLowerCase()) ||
      item.nameEn.toLowerCase().includes(search.toLowerCase()) ||
      item.code.toLowerCase().includes(search.toLowerCase())
  );

  const startEdit = (item: EditableGovernorateShipping) => {
    setEditingId(item.id);
    setEditFee(String(item.fee ?? 0));
    setEditMinDays(String(item.deliveryMin ?? 1));
    setEditMaxDays(String(item.deliveryMax ?? 2));
  };

  const saveEdit = async (id: string) => {
    const parsedFee = parseFloat(normalizeNumericInput(editFee, true));
    const safeFee = Number.isFinite(parsedFee) && parsedFee >= 0 ? parsedFee : 0;
    const parsedMin = parseInt(normalizeNumericInput(editMinDays, false), 10);
    const safeMin = Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : 1;
    const parsedMax = parseInt(normalizeNumericInput(editMaxDays, false), 10);
    const safeMax = Number.isFinite(parsedMax) && parsedMax >= safeMin ? parsedMax : Math.max(safeMin, 2);

    const nextList = shippingList.map((item) =>
      item.id === id
        ? { ...item, fee: safeFee, deliveryMin: safeMin, deliveryMax: safeMax }
        : item
    );
    setShippingList(nextList);
    setEditingId(null);
    await persistToFirestore(nextList, globalThreshold);
  };

  const toggleActive = async (id: string) => {
    const nextList = shippingList.map((item) =>
      item.id === id ? { ...item, isActive: !item.isActive } : item
    );
    setShippingList(nextList);
    await persistToFirestore(nextList, globalThreshold);
  };

  const handleToggleFreeShipping = async () => {
    const nextEnabled = !freeShippingEnabled;
    setFreeShippingEnabled(nextEnabled);
    await persistToFirestore(shippingList, globalThreshold, nextEnabled, appFirstOrderFreeShippingEnabled);
  };

  const handleToggleAppFirstOrderFreeShipping = async () => {
    const nextEnabled = !appFirstOrderFreeShippingEnabled;
    setAppFirstOrderFreeShippingEnabled(nextEnabled);
    await persistToFirestore(shippingList, globalThreshold, freeShippingEnabled, nextEnabled);
  };

  const applyGlobalThreshold = async () => {
    const clean = normalizeNumericInput(globalThreshold, true);
    const thresholdNum = parseFloat(clean) || 1000;
    setGlobalThreshold(String(thresholdNum));
    const nextList = shippingList.map((item) => ({ ...item, freeThreshold: thresholdNum }));
    setShippingList(nextList);
    await persistToFirestore(nextList, String(thresholdNum), freeShippingEnabled);
  };

  return (
    <div className="space-y-6">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {isAr ? 'إدارة الشحن والتوصيل لمحافظات مصر (27 محافظة)' : 'Egyptian Governorates Shipping (27 Governorates)'}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {isAr
              ? 'التحكم في تفعيل أو تعطيل عرض الشحن المجاني، تحديد الحد الأدنى لقيمة الطلب، وتعديل أسعار الشحن للمحافظات'
              : 'Control free shipping promo toggle, set custom order threshold, and configure governorate rates'}
          </p>
        </div>
        {saveSuccess && (
          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-xs border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5">
            <Check className="h-4 w-4" />
            <span>{isAr ? 'تم حفظ التعديلات وتطبيقها على الموقع فوراً!' : 'Saved to database!'}</span>
          </span>
        )}
      </div>

      {saveError && (
        <div className="p-3.5 rounded-sm border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-semibold">
          {saveError}
        </div>
      )}

      {/* Global Free Shipping Control Card */}
      <div className="bg-white dark:bg-[#1A1A1A] p-6 border border-neutral-200 dark:border-neutral-800 rounded-sm shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className={`p-3 rounded-sm border shrink-0 ${freeShippingEnabled ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400' : 'bg-neutral-100 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-500'}`}>
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'عرض الشحن المجاني للعملاء' : 'Free Shipping Promotion'}
                </h3>
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${freeShippingEnabled ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'}`}>
                  {freeShippingEnabled ? (isAr ? 'مفعل حالياً' : 'Enabled') : (isAr ? 'معطل حالياً' : 'Disabled')}
                </span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                {freeShippingEnabled
                  ? (isAr
                      ? `أي طلب يصل إلى ${globalThreshold} ج.م فأكثر يحصل العميل تلقائياً على شحن مجاني 0 ج.م في السلة وصفحة الدفع.`
                      : `Orders reaching ${globalThreshold} EGP or more get automatic free shipping.`)
                  : (isAr
                      ? 'العرض معطل الآن: يتم احتساب رسوم الشحن المقررة لكل محافظة على جميع الطلبات دون استثناء.'
                      : 'Promo disabled: Standard shipping fee is charged for all orders.')}
              </p>
            </div>
          </div>

          {/* Toggle Switch Button */}
          <button
            type="button"
            onClick={handleToggleFreeShipping}
            disabled={isSaving}
            className={`px-4 py-2 text-xs font-bold rounded-sm transition-all border shrink-0 flex items-center gap-2 ${
              freeShippingEnabled
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs'
                : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 border-neutral-300 dark:border-neutral-700'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${freeShippingEnabled ? 'bg-white animate-pulse' : 'bg-neutral-400'}`} />
            <span>
              {freeShippingEnabled
                ? (isAr ? 'العرض مفعل (اضغط للتعطيل)' : 'Active (Click to Disable)')
                : (isAr ? 'تفعيل عرض الشحن المجاني' : 'Enable Free Shipping')}
            </span>
          </button>
        </div>

        {/* Threshold Configuration row */}
        <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-neutral-600 dark:text-neutral-400">
            <span className="font-semibold text-neutral-900 dark:text-white">
              {isAr ? 'تحديد الحد الأدنى لقيمة الطلب (ج.م):' : 'Minimum order threshold (EGP):'}
            </span>{' '}
            {isAr ? 'يمكنك تغيير المبلغ بحرية في أي وقت وتطبيقه على الفور' : 'You can adjust and save this amount anytime'}
          </div>

          <div className="flex items-center gap-2">
            <div className="w-32">
              <Input
                type="text"
                inputMode="decimal"
                dir="ltr"
                lang="en"
                value={globalThreshold}
                onChange={(e) => setGlobalThreshold(normalizeNumericInput(e.target.value, true))}
                placeholder="1000"
                className="font-mono text-center"
              />
            </div>
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {isAr ? 'ج.م' : 'EGP'}
            </span>
            <Button onClick={applyGlobalThreshold} size="sm" isLoading={isSaving}>
              {isAr ? 'حفظ وتطبيق الحد الأدنى' : 'Save & Apply'}
            </Button>
          </div>
        </div>

        {/* App 1st-Order Free Shipping Promo Toggle */}
        <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className={`p-3 rounded-sm border shrink-0 ${appFirstOrderFreeShippingEnabled ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400' : 'bg-neutral-100 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-500'}`}>
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'عرض تطبيق GIVORA: شحن مجاني لأول أوردر فقط' : 'GIVORA App Offer: Free Shipping on 1st Order Only'}
                </h3>
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${appFirstOrderFreeShippingEnabled ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'}`}>
                  {appFirstOrderFreeShippingEnabled ? (isAr ? 'مفعل حالياً' : 'Enabled') : (isAr ? 'معطل حالياً' : 'Disabled')}
                </span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                {appFirstOrderFreeShippingEnabled
                  ? (isAr
                      ? 'عند التفعيل: يحصل عميل التطبيق المسجل على شحن مجاني لأول طلب فقط، ويُمنع تكراره تلقائياً عبر السيرفر (الحساب + الموبايل + الواتساب + الإيميل + العنوان + الجهاز).'
                      : 'Enabled: Signed-in App customers get free shipping on their 1st order only, strictly enforced server-side across account, phone, WhatsApp, email, address & device.')
                  : (isAr
                      ? 'معطل الآن: لن يحصل أي عميل في التطبيق على شحن مجاني لأول طلب، وتُحتسب مصاريف الشحن الطبيعية فوراً.'
                      : 'Disabled: No App first-order free shipping is applied; standard governorate shipping fees apply immediately.')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleAppFirstOrderFreeShipping}
            disabled={isSaving}
            className={`px-4 py-2 text-xs font-bold rounded-sm transition-all border shrink-0 flex items-center gap-2 cursor-pointer ${
              appFirstOrderFreeShippingEnabled
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs'
                : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 border-neutral-300 dark:border-neutral-700'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${appFirstOrderFreeShippingEnabled ? 'bg-white animate-pulse' : 'bg-neutral-400'}`} />
            <span>
              {appFirstOrderFreeShippingEnabled
                ? (isAr ? 'العرض مفعل (اضغط للتعطيل)' : 'Active (Click to Disable)')
                : (isAr ? 'تفعيل عرض شحن التطبيق' : 'Enable App Free Shipping')}
            </span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-4 max-w-md">
        <Input
          placeholder={isAr ? 'بحث عن محافظة...' : 'Search governorate...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftElement={<Search className="h-4 w-4" />}
        />
      </div>

      {/* Governorates Table */}
      <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{isAr ? 'المحافظة' : 'Governorate'}</th>
                <th>{isAr ? 'كود المنطقة' : 'Code'}</th>
                <th>{isAr ? 'المدن المغطاة' : 'Cities'}</th>
                <th>{isAr ? 'مصاريف الشحن' : 'Shipping Fee'}</th>
                <th>{isAr ? 'مدة التوصيل المقدرة' : 'Delivery Estimate'}</th>
                <th>{isAr ? 'الشحن المجاني' : 'Free Shipping'}</th>
                <th>{isAr ? 'الحالة' : 'Status'}</th>
                <th className="text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((gov) => {
                const isEditing = editingId === gov.id;
                return (
                  <tr key={gov.id}>
                    <td>
                      <div>
                        <p className="font-semibold text-xs text-neutral-900 dark:text-white">
                          {isAr ? gov.nameAr : gov.nameEn}
                        </p>
                        <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
                          {isAr ? gov.nameEn : gov.nameAr}
                        </p>
                      </div>
                    </td>

                    <td className="font-mono text-xs text-neutral-500 uppercase">{gov.code}</td>

                    <td>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
                        {gov.cityCount} {isAr ? 'مدينة' : 'cities'}
                      </span>
                    </td>

                    <td>
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            dir="ltr"
                            lang="en"
                            value={editFee}
                            onChange={(e) => setEditFee(normalizeNumericInput(e.target.value, true))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(gov.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            placeholder="0"
                            className="w-24 h-9 px-2.5 rounded-xs border-2 border-neutral-900 dark:border-neutral-300 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white font-mono font-bold text-center text-sm"
                            autoFocus
                          />
                          <span className="text-[11px] font-bold">{isAr ? 'ج.م' : 'EGP'}</span>
                        </div>
                      ) : (
                        <span className="font-mono font-bold text-xs text-neutral-900 dark:text-white" dir="ltr">
                          {formatWesternAmount(gov.fee, isAr)}
                        </span>
                      )}
                    </td>

                    <td className="text-xs text-neutral-600 dark:text-neutral-400">
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            lang="en"
                            value={editMinDays}
                            onChange={(e) => setEditMinDays(normalizeNumericInput(e.target.value, false))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(gov.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="w-12 h-9 px-1.5 rounded-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white font-mono font-bold text-center text-xs"
                          />
                          <span>-</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            lang="en"
                            value={editMaxDays}
                            onChange={(e) => setEditMaxDays(normalizeNumericInput(e.target.value, false))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(gov.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="w-12 h-9 px-1.5 rounded-xs border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white font-mono font-bold text-center text-xs"
                          />
                          <span className="text-[10px]">{isAr ? 'أيام' : 'days'}</span>
                        </div>
                      ) : (
                        <span className="font-mono">
                          {gov.deliveryMin} - {gov.deliveryMax} {isAr ? 'أيام عمل' : 'business days'}
                        </span>
                      )}
                    </td>

                    <td className="text-emerald-600 dark:text-emerald-400 font-semibold text-xs">
                      {isAr
                        ? `فوق ${Number(gov.freeThreshold || 0).toLocaleString('en-US')} ج.م`
                        : `Over ${Number(gov.freeThreshold || 0).toLocaleString('en-US')} EGP`}
                    </td>

                    <td>
                      <button
                        onClick={() => toggleActive(gov.id)}
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-xs transition-colors border ${
                          gov.isActive
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                            : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20'
                        }`}
                      >
                        {gov.isActive ? (isAr ? 'مفعل للتوصيل' : 'Active') : (isAr ? 'معطل' : 'Disabled')}
                      </button>
                    </td>

                    <td className="text-end">
                      {isEditing ? (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => saveEdit(gov.id)}
                            className="p-1.5 rounded-xs bg-black text-white dark:bg-white dark:text-black transition-colors"
                            title={isAr ? 'حفظ التعديل' : 'Save'}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-black dark:hover:text-white transition-colors"
                            title={isAr ? 'إلغاء' : 'Cancel'}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => startEdit(gov)}
                          className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-black dark:hover:text-white transition-colors"
                          title={isAr ? 'تعديل السعر والمدة' : 'Edit Fee & Timeline'}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
