'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Plus,
  Minus,
  RefreshCw,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Users,
  Package,
  Megaphone,
  Receipt,
  Edit3,
  Trash2,
  Copy,
  Check,
  Printer,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  Lock,
  Eye,
  EyeOff,
  Banknote,
  Calculator,
  ShoppingBag,
  TrendingUp,
  RotateCcw,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { adminClientDb, adminAuth, db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { formatPrice } from '@/lib/utils';
import { getCairoDateString } from '@/lib/analytics/sources';
import { roundMoney } from '@/lib/orders/financials';
import {
  formatMonthLabel,
  shiftMonthKey,
  type FinanceEntry,
  type FinanceEntryCategory,
  type MonthlyAuditBucket,
} from '@/lib/finance/ledger';
import type { Locale } from '@/types';

interface SavedMonthIncome {
  monthlyIncome: number;
  notes: string;
  saved: boolean;
  ignoreAutoOrders?: boolean;
}

interface SoldItemBreakdownRow {
  key: string;
  nameAr: string;
  nameEn: string;
  optionLabel: string;
  quantity: number;
  totalSell: number;
  totalCost: number;
  totalProfit: number;
  avgUnitSell: number;
  avgUnitCost: number;
  missingCost: boolean;
}

interface ManualSaleBatch {
  id: string;
  date: string;
  month: string;
  productId: string;
  productName: string;
  optionLabel: string;
  quantity: number;
  unitCost: number;
  unitSell: number;
  totalCost: number;
  totalSell: number;
  totalProfit: number;
}

interface CatalogProductOption {
  group: string;
  name: string;
  price: number;
  costPrice: number;
}

interface CatalogProductItem {
  id: string;
  nameAr: string;
  nameEn: string;
  sellPrice: number;
  costPrice: number;
  options: CatalogProductOption[];
}

interface FinanceApiResponse {
  success: boolean;
  todayDate: string;
  currentMonth: string;
  selectedMonth: string;
  ignoreAutoOrders: boolean;
  selectedMonthSummary: MonthlyAuditBucket;
  monthlySeries: MonthlyAuditBucket[];
  selectedMonthEntries: FinanceEntry[];
  selectedMonthSoldItems: SoldItemBreakdownRow[];
  selectedMonthManualSales: ManualSaleBatch[];
  catalogProducts: CatalogProductItem[];
  partnersCount: number;
  savedMonthIncome: SavedMonthIncome;
  monthlyIncomeMap: Record<string, SavedMonthIncome>;
}

type PinAction =
  | { kind: 'edit_entry'; entry: FinanceEntry }
  | { kind: 'delete_entry'; entry: FinanceEntry }
  | { kind: 'edit_manual_sale'; batch: ManualSaleBatch }
  | { kind: 'delete_manual_sale'; batch: ManualSaleBatch }
  | { kind: 'update_income'; nextIncome: number }
  | { kind: 'toggle_auto_orders'; nextIgnore: boolean }
  | { kind: 'reset_month' };

function normalizeDigits(raw: string): string {
  const western = String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, '.');
  let out = '';
  let dotSeen = false;
  for (const ch of western) {
    if (ch >= '0' && ch <= '9') out += ch;
    else if (ch === '.' && !dotSeen) {
      out += '.';
      dotSeen = true;
    }
  }
  return out;
}

export function AdminFinanceClient({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const todayCairo = useMemo(() => getCairoDateString(), []);
  const currentMonth = useMemo(() => todayCairo.slice(0, 7), [todayCairo]);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [data, setData] = useState<FinanceApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  // 1. Partners Count ONLY
  const [partnersCount, setPartnersCount] = useState<number>(2);
  const [savingPartnersCount, setSavingPartnersCount] = useState(false);

  // 2. Manual Product Sale Batch Form (Product + Option/Note + Qty + Unit Cost + Unit Sell)
  const [saleProductId, setSaleProductId] = useState<string>('');
  const [saleCustomName, setSaleCustomName] = useState<string>('');
  const [saleOptionLabel, setSaleOptionLabel] = useState<string>('');
  const [saleQty, setSaleQty] = useState<string>('1');
  const [saleUnitCost, setSaleUnitCost] = useState<string>('');
  const [saleUnitSell, setSaleUnitSell] = useState<string>('');
  const [savingSaleBatch, setSavingSaleBatch] = useState(false);

  // 3. Three Simple Expense Cards (Amount + Description ONLY)
  const [goodsAmount, setGoodsAmount] = useState('');
  const [goodsTitle, setGoodsTitle] = useState('');
  const [savingGoods, setSavingGoods] = useState(false);

  const [adsAmount, setAdsAmount] = useState('');
  const [adsTitle, setAdsTitle] = useState('');
  const [savingAds, setSavingAds] = useState(false);

  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // 4. Optional Extra Income
  const [extraIncomeInput, setExtraIncomeInput] = useState('');
  const [savingIncome, setSavingIncome] = useState(false);

  // 5. PIN Protection Modal State (442001 required for edit/delete/reset/toggle)
  const [pinAction, setPinAction] = useState<PinAction | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);

  // 6. Edit Expense Entry Modal State
  const [editingEntry, setEditingEntry] = useState<{
    entry: FinanceEntry;
    pin: string;
    title: string;
    amount: string;
    date: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // 7. Edit Manual Sale Batch Modal State
  const [editingSaleBatch, setEditingSaleBatch] = useState<{
    batch: ManualSaleBatch;
    pin: string;
    productName: string;
    optionLabel: string;
    quantity: string;
    unitCost: string;
    unitSell: string;
    date: string;
  } | null>(null);
  const [savingEditSale, setSavingEditSale] = useState(false);

  const showToast = useCallback((msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4500);
  }, []);

  const fetchFinance = useCallback(
    async (monthKey: string) => {
      setLoading(true);
      setError(null);
      try {
        const headers = await getAdminAuthHeaders();
        const res = await fetch(
          `/api/admin/finance?month=${encodeURIComponent(monthKey)}&months=6`,
          { cache: 'no-store', headers }
        );
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j?.error || `HTTP ${res.status}`);
        }
        const json: FinanceApiResponse = await res.json();
        setData(json);
        setPartnersCount(Math.max(1, Number(json.partnersCount) || 2));
        const savedExtra = json.savedMonthIncome?.monthlyIncome || 0;
        setExtraIncomeInput(savedExtra > 0 ? String(savedExtra) : '');
      } catch (e: any) {
        setError(
          e?.message ||
            (isAr ? 'تعذر تحميل بيانات الجرد الشهري' : 'Failed to load monthly audit')
        );
      } finally {
        setLoading(false);
      }
    },
    [isAr]
  );

  useEffect(() => {
    fetchFinance(selectedMonth);
  }, [selectedMonth, fetchFinance]);

  const catalogProducts = data?.catalogProducts || [];
  const selectedCatalogProduct = useMemo(
    () => catalogProducts.find((p) => p.id === saleProductId) || null,
    [catalogProducts, saleProductId]
  );

  const handleSelectCatalogProduct = (pid: string) => {
    setSaleProductId(pid);
    setSaleOptionLabel('');
    if (!pid || pid === '__custom__') {
      setSaleUnitCost('');
      setSaleUnitSell('');
      return;
    }
    const found = catalogProducts.find((p) => p.id === pid);
    if (found) {
      setSaleCustomName('');
      setSaleUnitSell(found.sellPrice > 0 ? String(found.sellPrice) : '');
      setSaleUnitCost(found.costPrice > 0 ? String(found.costPrice) : '');
    }
  };

  // Live preview for the Manual Product Sale Batch being added
  const draftSalePreview = useMemo(() => {
    const qty = Math.max(1, Math.round(parseFloat(normalizeDigits(saleQty)) || 0));
    const uCost = Math.max(0, parseFloat(normalizeDigits(saleUnitCost)) || 0);
    const uSell = Math.max(0, parseFloat(normalizeDigits(saleUnitSell)) || 0);
    const totalCost = roundMoney(qty * uCost);
    const totalSell = roundMoney(qty * uSell);
    const totalProfit = roundMoney(totalSell - totalCost);
    return { qty, uCost, uSell, totalCost, totalSell, totalProfit };
  }, [saleQty, saleUnitCost, saleUnitSell]);

  // Split Selected Month Manual Entries into the 3 expense cards
  const entries = data?.selectedMonthEntries || [];
  const goodsEntries = useMemo(
    () => entries.filter((e) => e.category === 'capital_goods'),
    [entries]
  );
  const adsEntries = useMemo(
    () => entries.filter((e) => e.category === 'ads'),
    [entries]
  );
  const expenseEntries = useMemo(
    () =>
      entries.filter(
        (e) => e.category === 'packaging_flyers' || e.category === 'other_expenses'
      ),
    [entries]
  );

  const totalGoods = useMemo(
    () => roundMoney(goodsEntries.reduce((s, e) => s + e.amount, 0)),
    [goodsEntries]
  );
  const totalAds = useMemo(
    () => roundMoney(adsEntries.reduce((s, e) => s + e.amount, 0)),
    [adsEntries]
  );
  const totalExpenses = useMemo(
    () => roundMoney(expenseEntries.reduce((s, e) => s + e.amount, 0)),
    [expenseEntries]
  );
  const totalOperatingExpenses = useMemo(
    () => roundMoney(totalAds + totalExpenses),
    [totalAds, totalExpenses]
  );

  // Combined Monthly Sales & Cost (Automatic Orders [if enabled] + Manual Product Sales Batches!)
  const ignoreAutoOrders = Boolean(data?.ignoreAutoOrders);
  const summary = data?.selectedMonthSummary;
  const autoOrdersCount = summary?.ordersCount || 0;
  const totalItemsSold = summary?.itemsSold || 0;
  const totalProductSales = roundMoney(summary?.productSales || 0);
  const totalProductCost = roundMoney(summary?.cogsTotal || 0);
  const autoShippingExcl = roundMoney(summary?.shippingFeesTotal || 0);
  const grossSalesProfit = roundMoney(totalProductSales - totalProductCost);

  const draftExtraIncome = useMemo(() => {
    const n = parseFloat(normalizeDigits(extraIncomeInput));
    return Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0;
  }, [extraIncomeInput]);
  const savedExtraIncome = data?.savedMonthIncome?.monthlyIncome || 0;

  const totalRevenue = roundMoney(totalProductSales + draftExtraIncome);
  const totalCostAndExpenses = roundMoney(totalProductCost + totalOperatingExpenses);
  const finalNetProfit = roundMoney(totalRevenue - totalCostAndExpenses);
  const finalMarginPct =
    totalRevenue > 0 ? Math.round((finalNetProfit / totalRevenue) * 1000) / 10 : 0;

  const safePartnersCount = Math.max(1, partnersCount);
  const revenuePerPartner = roundMoney(totalRevenue / safePartnersCount);
  const costAndExpPerPartner = roundMoney(totalCostAndExpenses / safePartnersCount);
  const netProfitPerPartner = roundMoney(finalNetProfit / safePartnersCount);
  const goodsPerPartner = roundMoney(totalGoods / safePartnersCount);
  const adsPerPartner = roundMoney(totalAds / safePartnersCount);
  const expensesPerPartner = roundMoney(totalExpenses / safePartnersCount);

  const autoSoldItems = data?.selectedMonthSoldItems || [];
  const manualSaleBatches = data?.selectedMonthManualSales || [];
  const missingCostCount = useMemo(
    () => autoSoldItems.filter((item) => item.missingCost).length,
    [autoSoldItems]
  );

  const defaultEntryDate =
    selectedMonth === currentMonth ? todayCairo : `${selectedMonth}-01`;

  // Save Partners Count (1..30)
  const handleUpdatePartnersCount = async (nextCount: number) => {
    const cleanCount = Math.min(30, Math.max(1, Math.floor(nextCount)));
    setPartnersCount(cleanCount);
    setSavingPartnersCount(true);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/finance', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'save_partners_count', partnersCount: cleanCount }),
      });
      if (!res.ok) {
        const targetDb = adminAuth.currentUser ? adminClientDb : db;
        const slots = Array.from({ length: cleanCount }, (_, idx) => String(idx + 1));
        await setDoc(
          doc(targetDb, COLLECTIONS.FINANCE_SETTINGS, 'partners'),
          { partners: slots, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      }
      showToast(
        isAr
          ? `تم تحديث عدد الشركاء إلى ${cleanCount} ✓`
          : `Partners count updated to ${cleanCount} ✓`
      );
    } catch (err: any) {
      alert(err?.message || 'Failed to save partners count');
    } finally {
      setSavingPartnersCount(false);
    }
  };

  // Add Manual Product Sales Batch (supports adding the SAME product multiple times with different cost/sell/qty!)
  const handleAddManualSaleBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const isCustom = !saleProductId || saleProductId === '__custom__';
    const resolvedName = isCustom
      ? saleCustomName.trim()
      : (isAr ? selectedCatalogProduct?.nameAr : selectedCatalogProduct?.nameEn || selectedCatalogProduct?.nameAr) || '';

    const qty = Math.max(1, Math.round(parseFloat(normalizeDigits(saleQty)) || 0));
    const uCost = Math.max(0, parseFloat(normalizeDigits(saleUnitCost)) || 0);
    const uSell = Math.max(0, parseFloat(normalizeDigits(saleUnitSell)) || 0);

    if (!resolvedName) {
      alert(isAr ? 'اختر منتجاً من القائمة أو اكتب اسمه' : 'Please select or enter a product name');
      return;
    }
    if (qty <= 0 || uSell <= 0) {
      alert(isAr ? 'اكتب العدد وسعر البيع بشكل صحيح' : 'Please enter valid quantity and selling price');
      return;
    }

    setSavingSaleBatch(true);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/finance', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'create_manual_sale',
          date: defaultEntryDate,
          productId: isCustom ? '' : saleProductId,
          productName: resolvedName,
          optionLabel: saleOptionLabel.trim(),
          quantity: qty,
          unitCost: roundMoney(uCost),
          unitSell: roundMoney(uSell),
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.error || 'Failed to add manual product sale');
      }

      // Reset quantity & option note so you can immediately add another batch of the same product with a different cost!
      setSaleQty('1');
      setSaleOptionLabel('');
      showToast(
        isAr
          ? `تمت إضافة مبيعات «${resolvedName}» (${qty} قطعة • ربح ${roundMoney((uSell - uCost) * qty).toLocaleString('en-US')} ج.م) ✓`
          : `Added ${qty}× "${resolvedName}" ✓`
      );
      await fetchFinance(selectedMonth);
    } catch (err: any) {
      alert(err?.message || (isAr ? 'تعذر إضافة الدفعة' : 'Failed to add batch'));
    } finally {
      setSavingSaleBatch(false);
    }
  };

  // Add Expense Entry Helper
  const createQuickEntry = async (opts: {
    category: FinanceEntryCategory;
    amountStr: string;
    title: string;
    defaultTitle: string;
    onSuccess: () => void;
    setBusy: (b: boolean) => void;
  }) => {
    const num = parseFloat(normalizeDigits(opts.amountStr));
    const cleanTitle = opts.title.trim() || opts.defaultTitle;

    if (!Number.isFinite(num) || num <= 0) {
      alert(isAr ? 'اكتب المبلغ بالجنيه بشكل صحيح' : 'Please enter a valid amount');
      return;
    }

    opts.setBusy(true);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const payload = {
        date: defaultEntryDate,
        category: opts.category,
        title: cleanTitle,
        amount: roundMoney(num),
        paidBy: 'المتجر',
        paymentSource: 'store_safe',
        notes: '',
      };
      const res = await fetch('/api/admin/finance', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const targetDb = adminAuth.currentUser ? adminClientDb : db;
        const docId = `fin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const nowIso = new Date().toISOString();
        await setDoc(doc(targetDb, COLLECTIONS.FINANCE_ENTRIES, docId), {
          id: docId,
          ...payload,
          month: defaultEntryDate.slice(0, 7),
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      opts.onSuccess();
      showToast(
        isAr
          ? `تم التسجيل بنجاح ✓ (${cleanTitle} — ${roundMoney(num).toLocaleString('en-US')} ج.م)`
          : `Saved ✓ (${cleanTitle} — ${roundMoney(num).toLocaleString('en-US')} EGP)`
      );
      await fetchFinance(selectedMonth);
    } catch (err: any) {
      alert(err?.message || (isAr ? 'تعذر حفظ القيد' : 'Failed to save'));
    } finally {
      opts.setBusy(false);
    }
  };

  // Save Optional Extra Income
  const handleSaveExtraIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(normalizeDigits(extraIncomeInput));
    const cleanIncome = Number.isFinite(num) && num >= 0 ? roundMoney(num) : 0;

    if (savedExtraIncome > 0 && cleanIncome !== savedExtraIncome) {
      openPinModal({ kind: 'update_income', nextIncome: cleanIncome });
      return;
    }

    setSavingIncome(true);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/finance', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'save_monthly_income',
          month: selectedMonth,
          monthlyIncome: cleanIncome,
        }),
      });
      if (res.status === 403) {
        openPinModal({ kind: 'update_income', nextIncome: cleanIncome });
        return;
      }
      if (!res.ok) throw new Error('Failed to save extra income');
      showToast(
        isAr
          ? `تم حفظ الإيراد الإضافي (${cleanIncome.toLocaleString('en-US')} ج.م) ✓`
          : `Saved extra income (${cleanIncome.toLocaleString('en-US')} EGP) ✓`
      );
      await fetchFinance(selectedMonth);
    } catch (err: any) {
      alert(err?.message || 'Failed to save extra income');
    } finally {
      setSavingIncome(false);
    }
  };

  const openPinModal = (action: PinAction) => {
    setPinAction(action);
    setPinInput('');
    setShowPin(false);
    setPinError(null);
  };

  const handleConfirmPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinAction) return;
    const cleanPin = normalizeDigits(pinInput).replace(/\./g, '');
    if (!cleanPin) {
      setPinError(isAr ? 'أدخل الرقم السري أولاً' : 'Please enter the PIN');
      return;
    }

    setVerifyingPin(true);
    setPinError(null);
    try {
      const headers = await getAdminAuthHeaders({
        'Content-Type': 'application/json',
        'x-finance-pin': cleanPin,
      });

      if (pinAction.kind === 'edit_entry') {
        const res = await fetch('/api/admin/finance', {
          method: 'PUT',
          headers,
          body: JSON.stringify({ pin: cleanPin }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح — حاول مرة أخرى' : 'Incorrect PIN');
          return;
        }
        if (!res.ok) throw new Error('PIN check failed');
        const entry = pinAction.entry;
        setPinAction(null);
        setEditingEntry({
          entry,
          pin: cleanPin,
          title: entry.title,
          amount: String(entry.amount),
          date: entry.date,
        });
      } else if (pinAction.kind === 'edit_manual_sale') {
        const res = await fetch('/api/admin/finance', {
          method: 'PUT',
          headers,
          body: JSON.stringify({ pin: cleanPin }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح — حاول مرة أخرى' : 'Incorrect PIN');
          return;
        }
        if (!res.ok) throw new Error('PIN check failed');
        const batch = pinAction.batch;
        setPinAction(null);
        setEditingSaleBatch({
          batch,
          pin: cleanPin,
          productName: batch.productName,
          optionLabel: batch.optionLabel,
          quantity: String(batch.quantity),
          unitCost: String(batch.unitCost),
          unitSell: String(batch.unitSell),
          date: batch.date,
        });
      } else if (pinAction.kind === 'delete_entry' || pinAction.kind === 'delete_manual_sale') {
        const id = pinAction.kind === 'delete_entry' ? pinAction.entry.id : pinAction.batch.id;
        const label =
          pinAction.kind === 'delete_entry' ? pinAction.entry.title : pinAction.batch.productName;
        const res = await fetch(`/api/admin/finance?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ id, pin: cleanPin }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح — لم يتم الحذف' : 'Incorrect PIN');
          return;
        }
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || (isAr ? 'تعذر الحذف' : 'Delete failed'));
        setPinAction(null);
        showToast(isAr ? `تم حذف «${label}» بنجاح ✓` : `Deleted "${label}" ✓`);
        await fetchFinance(selectedMonth);
      } else if (pinAction.kind === 'update_income') {
        const res = await fetch('/api/admin/finance', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'save_monthly_income',
            month: selectedMonth,
            monthlyIncome: pinAction.nextIncome,
            pin: cleanPin,
          }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح' : 'Incorrect PIN');
          return;
        }
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || 'Failed to update extra income');
        const val = pinAction.nextIncome;
        setPinAction(null);
        showToast(
          isAr
            ? `تم تعديل الإيراد الإضافي إلى ${val.toLocaleString('en-US')} ج.م ✓`
            : `Updated extra income to ${val.toLocaleString('en-US')} EGP ✓`
        );
        await fetchFinance(selectedMonth);
      } else if (pinAction.kind === 'toggle_auto_orders') {
        const res = await fetch('/api/admin/finance', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'toggle_auto_orders',
            month: selectedMonth,
            ignoreAutoOrders: pinAction.nextIgnore,
            pin: cleanPin,
          }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح' : 'Incorrect PIN');
          return;
        }
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || 'Failed to update setting');
        const nextIgn = pinAction.nextIgnore;
        setPinAction(null);
        showToast(
          nextIgn
            ? isAr
              ? 'تم إيقاف سحب طلبات الموقع التلقائية لهذا الشهر — يمكنك الإضافة يدوياً من الصفر ✓'
              : 'Disabled auto website orders for this month ✓'
            : isAr
            ? 'تم إعادة تفعيل سحب طلبات الموقع التلقائية لهذا الشهر ✓'
            : 'Re-enabled auto website orders for this month ✓'
        );
        await fetchFinance(selectedMonth);
      } else if (pinAction.kind === 'reset_month') {
        const res = await fetch('/api/admin/finance', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'reset_month',
            month: selectedMonth,
            clearEntries: true,
            ignoreAutoOrders: true,
            pin: cleanPin,
          }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح — لم يتم التصفير' : 'Incorrect PIN');
          return;
        }
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || 'Failed to reset month');
        setPinAction(null);
        setExtraIncomeInput('');
        showToast(
          isAr
            ? `تم تصفير جرد شهر ${formatMonthLabel(selectedMonth, locale)} بالكامل — كل الأرقام الآن 0 وتقدر تضيف كل حاجة من الأول ✓`
            : `Month ${selectedMonth} reset to 0 cleanly ✓`
        );
        await fetchFinance(selectedMonth);
      }
    } catch (err: any) {
      setPinError(err?.message || (isAr ? 'حدث خطأ' : 'Error occurred'));
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleSaveEditedEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const num = parseFloat(normalizeDigits(editingEntry.amount));
    if (!Number.isFinite(num) || num <= 0 || !editingEntry.title.trim()) {
      alert(isAr ? 'تأكد من إدخال البيان والمبلغ بشكل صحيح' : 'Enter valid description & amount');
      return;
    }

    setSavingEdit(true);
    try {
      const headers = await getAdminAuthHeaders({
        'Content-Type': 'application/json',
        'x-finance-pin': editingEntry.pin,
      });
      const res = await fetch('/api/admin/finance', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          id: editingEntry.entry.id,
          pin: editingEntry.pin,
          category: editingEntry.entry.category,
          title: editingEntry.title.trim(),
          amount: roundMoney(num),
          paidBy: editingEntry.entry.paidBy || 'المتجر',
          date: editingEntry.date,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.error || 'Failed to update');
      }
      setEditingEntry(null);
      showToast(isAr ? 'تم حفظ التعديل بنجاح ✓' : 'Changes saved ✓');
      await fetchFinance(selectedMonth);
    } catch (err: any) {
      alert(err?.message || 'Update failed');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEditedSaleBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSaleBatch) return;
    const qty = Math.max(1, Math.round(parseFloat(normalizeDigits(editingSaleBatch.quantity)) || 0));
    const uCost = Math.max(0, parseFloat(normalizeDigits(editingSaleBatch.unitCost)) || 0);
    const uSell = Math.max(0, parseFloat(normalizeDigits(editingSaleBatch.unitSell)) || 0);

    if (!editingSaleBatch.productName.trim() || qty <= 0 || uSell <= 0) {
      alert(isAr ? 'تأكد من اسم المنتج والعدد وسعر البيع' : 'Check product name, qty, and sell price');
      return;
    }

    setSavingEditSale(true);
    try {
      const headers = await getAdminAuthHeaders({
        'Content-Type': 'application/json',
        'x-finance-pin': editingSaleBatch.pin,
      });
      const res = await fetch('/api/admin/finance', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          id: editingSaleBatch.batch.id,
          pin: editingSaleBatch.pin,
          isManualSale: true,
          productId: editingSaleBatch.batch.productId,
          productName: editingSaleBatch.productName.trim(),
          optionLabel: editingSaleBatch.optionLabel.trim(),
          quantity: qty,
          unitCost: roundMoney(uCost),
          unitSell: roundMoney(uSell),
          date: editingSaleBatch.date,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.error || 'Failed to update batch');
      }
      setEditingSaleBatch(null);
      showToast(isAr ? 'تم تعديل دفعة المبيعات بنجاح ✓' : 'Sales batch updated ✓');
      await fetchFinance(selectedMonth);
    } catch (err: any) {
      alert(err?.message || 'Update failed');
    } finally {
      setSavingEditSale(false);
    }
  };

  const handleCopyWhatsAppReport = () => {
    const cur = isAr ? 'ج.م' : 'EGP';
    const fmt = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${cur}`;
    const monthLabel = formatMonthLabel(selectedMonth, locale);

    const manualLines = manualSaleBatches.map(
      (b) =>
        `  • ${b.productName}${b.optionLabel ? ` (${b.optionLabel})` : ''}: ${b.quantity} ${
          isAr ? 'قطعة' : 'pcs'
        } | ${isAr ? 'تكلفة' : 'Cost'} ${b.unitCost} | ${isAr ? 'بيع' : 'Sell'} ${b.unitSell} | ${
          isAr ? 'ربح' : 'Profit'
        }: ${fmt(b.totalProfit)}`
    );

    const lines = [
      `📊 ${isAr ? 'الجرد الشهري — متجر جيفورا' : 'GIVORA Monthly Audit'} — ${monthLabel}`,
      `👥 ${isAr ? 'عدد الشركاء' : 'Partners'}: ${safePartnersCount}`,
      '',
      `🛒 ${isAr ? 'المبيعات والتكلفة (بدون الشحن):' : 'Sales & Cost (Excl. Shipping):'}`,
      `• ${isAr ? 'إجمالي القطع المباعة' : 'Total Units Sold'}: ${totalItemsSold}`,
      `• ${isAr ? 'إجمالي سعر البيع' : 'Total Selling Price'}: ${fmt(totalProductSales)}`,
      `• ${isAr ? 'إجمالي سعر التكلفة' : 'Total Product Cost'}: ${fmt(totalProductCost)}`,
      `• ${isAr ? 'ربح المبيعات (البيع − التكلفة)' : 'Gross Sales Profit'}: ${fmt(grossSalesProfit)}`,
      ...(manualLines.length > 0 ? ['', `📦 ${isAr ? 'تفاصيل الدفعات المضافة:' : 'Sales Batches:'}`, ...manualLines] : []),
      ...(draftExtraIncome > 0
        ? [`• ${isAr ? 'إيراد إضافي' : 'Extra Income'}: +${fmt(draftExtraIncome)}`]
        : []),
      '',
      `🧾 ${isAr ? 'الإعلانات والمصروفات:' : 'Ads & Expenses:'}`,
      `• ${isAr ? 'الإعلانات الممولة' : 'Paid Ads'}: ${fmt(totalAds)} (${isAr ? 'للفرد' : 'each'}: ${fmt(adsPerPartner)})`,
      `• ${isAr ? 'المصروفات' : 'Expenses'}: ${fmt(totalExpenses)} (${isAr ? 'للفرد' : 'each'}: ${fmt(expensesPerPartner)})`,
      '',
      `━━━━━━━━━━━━━━━`,
      `🏆 ${isAr ? 'صافي الربح النهائي للشهر' : 'Final Monthly Net Profit'}: ${fmt(finalNetProfit)} (${finalMarginPct}%)`,
      `🎯 ${isAr ? `نصيب كل شريك من صافي الربح (÷ ${safePartnersCount})` : `Net Profit Per Partner (÷ ${safePartnersCount})`}: ${fmt(netProfitPerPartner)}`,
    ];

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(lines.join('\n')).then(() => {
        setCopiedReport(true);
        setTimeout(() => setCopiedReport(false), 2500);
      });
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* 1. HEADER + MONTH PICKER + RESET MONTH TO 0 */}
      <div className="relative overflow-hidden rounded-xl bg-[#09090B] text-white border border-white/10 p-5 sm:p-6 shadow-xl">
        <div className="absolute -top-20 -end-16 w-56 h-56 rounded-full bg-[#D4AF37]/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E8C868] text-[10px] font-extrabold mb-2">
              <Sparkles className="h-3 w-3" />
              <span>{isAr ? 'نظام الجرد الذكي التلقائي واليدوي' : 'SMART MONTHLY AUDIT'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {isAr ? 'الجرد الشهري، المبيعات، التكلفة وتوزيع الأرباح' : 'Monthly Sales, Cost, Profit & Split'}
            </h1>
            <p className="text-xs text-neutral-400 mt-1">
              {isAr
                ? 'يحسب تلقائياً من مبيعات الموقع أو تقدر تصفّر الشهر وتضيف كل منتج بعدده وتكلفته وسعر بيعه يدوياً'
                : 'Auto-tracks store sales or reset any month to 0 and add exact product batches with custom cost, sell price & quantity'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="inline-flex items-center gap-1 bg-white/10 border border-white/15 rounded-md px-1.5 py-1">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
                className="p-1 rounded hover:bg-white/15 text-neutral-200 cursor-pointer"
                title={isAr ? 'الشهر السابق' : 'Previous month'}
              >
                {isAr ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
              <label className="inline-flex items-center gap-1.5 px-2 text-xs font-extrabold text-white cursor-pointer">
                <Calendar className="h-3.5 w-3.5 text-[#E8C868]" />
                <input
                  type="month"
                  value={selectedMonth}
                  max={currentMonth}
                  onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                  className="bg-transparent font-mono text-xs font-black text-white focus:outline-none cursor-pointer"
                />
              </label>
              <button
                type="button"
                disabled={selectedMonth >= currentMonth}
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
                className="p-1 rounded hover:bg-white/15 text-neutral-200 disabled:opacity-30 cursor-pointer"
                title={isAr ? 'الشهر التالي' : 'Next month'}
              >
                {isAr ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyWhatsAppReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer transition-colors"
            >
              {copiedReport ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>
                {copiedReport
                  ? isAr ? 'تم النسخ ✓' : 'Copied ✓'
                  : isAr ? 'نسخ للواتساب' : 'Copy Report'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{isAr ? 'طباعة' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={() => fetchFinance(selectedMonth)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Month Mode Controls: Toggle Auto Orders + Reset Month to 0 (PIN Protected) */}
        <div className="relative z-10 mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5 text-xs print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold text-[#E8C868]">
              {isAr ? `شهر الجرد: ${formatMonthLabel(selectedMonth, locale)}` : `Month: ${formatMonthLabel(selectedMonth, locale)}`}
            </span>

            <button
              type="button"
              onClick={() =>
                openPinModal({ kind: 'toggle_auto_orders', nextIgnore: !ignoreAutoOrders })
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition-colors cursor-pointer ${
                ignoreAutoOrders
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/25'
              }`}
            >
              {ignoreAutoOrders ? (
                <ToggleLeft className="h-3.5 w-3.5" />
              ) : (
                <ToggleRight className="h-3.5 w-3.5" />
              )}
              <span>
                {ignoreAutoOrders
                  ? isAr
                    ? 'سحب طلبات الموقع: متوقف (وضع يدوي من الصفر)'
                    : 'Auto Orders: OFF (Manual Mode)'
                  : isAr
                  ? 'سحب طلبات الموقع التلقائي: مفعّل'
                  : 'Auto Orders: ON'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openPinModal({ kind: 'reset_month' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600/20 hover:bg-red-600/35 border border-red-500/45 text-red-200 text-[11px] font-extrabold cursor-pointer transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>
              {isAr
                ? 'تصفير أرقام هذا الشهر والبدء من الصفر (0)'
                : 'Reset This Month to 0'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-600 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* 2. PARTNERS COUNT BAR */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/15 text-[#9A7A14] dark:text-[#E8C868] flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black text-[var(--text-main)]">
              {isAr ? 'عدد الشركاء للتوزيع التلقائي' : 'Number of Partners for Split'}
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {isAr
                ? 'المبيعات، التكلفة، المصاريف، وصافي الربح النهائي بيتقسموا تلقائياً على هذا العدد'
                : 'Sales, cost, expenses & final net profit automatically divide by this count'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]">
            <button
              type="button"
              disabled={savingPartnersCount || safePartnersCount <= 1}
              onClick={() => handleUpdatePartnersCount(safePartnersCount - 1)}
              className="w-9 h-9 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-main)] hover:bg-neutral-950 hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer disabled:opacity-35"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-[64px] text-center font-mono font-black text-lg text-[var(--text-main)]">
              {safePartnersCount}
            </span>
            <button
              type="button"
              disabled={savingPartnersCount || safePartnersCount >= 30}
              onClick={() => handleUpdatePartnersCount(safePartnersCount + 1)}
              className="w-9 h-9 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-main)] hover:bg-neutral-950 hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer disabled:opacity-35"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                disabled={savingPartnersCount}
                onClick={() => handleUpdatePartnersCount(n)}
                className={`w-8 h-8 rounded-md text-xs font-mono font-black border transition-colors cursor-pointer ${
                  safePartnersCount === n
                    ? 'bg-neutral-950 text-white border-neutral-950 dark:bg-white dark:text-neutral-950'
                    : 'bg-[var(--bg-main)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-main)]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. MONTHLY SETTLEMENT KPI SUMMARY (Sales + Cost + Expenses + Net Profit + Split) */}
      <div className="rounded-xl border-2 border-emerald-500/40 bg-[var(--card-bg)] p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[var(--text-main)]">
                {isAr
                  ? `ملخص الجرد وصافي الربح — ${formatMonthLabel(selectedMonth, locale)}`
                  : `Monthly Audit & Net Profit — ${formatMonthLabel(selectedMonth, locale)}`}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {ignoreAutoOrders
                  ? isAr
                    ? `وضع يدوي من الصفر • ${manualSaleBatches.length} دفعة مبيعات مضافة (${totalItemsSold} قطعة)`
                    : `Manual mode from 0 • ${manualSaleBatches.length} manual batches (${totalItemsSold} pcs)`
                  : isAr
                  ? `${autoOrdersCount} طلب تلقائي + ${manualSaleBatches.length} دفعة يدوية (${totalItemsSold} قطعة إجمالي) • بدون الشحن (${autoShippingExcl.toLocaleString('en-US')} ج.م)`
                  : `${autoOrdersCount} auto orders + ${manualSaleBatches.length} manual batches (${totalItemsSold} pcs)`}
              </p>
            </div>
          </div>

          {!ignoreAutoOrders && missingCostCount > 0 && (
            <Link
              href={`/${locale}/admin/products`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500/12 border border-amber-500/35 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold hover:bg-amber-500/20"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isAr
                  ? `${missingCostCount} منتج/خيار تلقائي بدون سعر تكلفة`
                  : `${missingCostCount} auto item(s) missing cost price`}
              </span>
            </Link>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-sky-500/8 border border-sky-500/25">
            <span className="text-[11px] font-extrabold text-sky-700 dark:text-sky-300 block">
              {isAr ? 'إجمالي سعر البيع' : 'Total Selling Price'}
            </span>
            <strong className="text-xl sm:text-2xl font-black font-mono text-[var(--text-main)] block mt-1">
              {formatPrice(totalRevenue, 'EGP', locale)}
            </strong>
            <span className="text-[10px] text-[var(--text-secondary)] font-bold block mt-1">
              {isAr
                ? `نصيب الفرد (÷ ${safePartnersCount}): ${revenuePerPartner.toLocaleString('en-US')} ج.م`
                : `Each (÷ ${safePartnersCount}): ${revenuePerPartner.toLocaleString('en-US')} EGP`}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-indigo-500/8 border border-indigo-500/25">
            <span className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 block">
              {isAr ? 'إجمالي سعر التكلفة' : 'Total Product Cost'}
            </span>
            <strong className="text-xl sm:text-2xl font-black font-mono text-[var(--text-main)] block mt-1">
              {formatPrice(totalProductCost, 'EGP', locale)}
            </strong>
            <span className="text-[10px] text-[var(--text-secondary)] font-bold block mt-1">
              {isAr
                ? `ربح المبيعات قبل المصاريف: ${grossSalesProfit.toLocaleString('en-US')} ج.م`
                : `Gross sales profit: ${grossSalesProfit.toLocaleString('en-US')} EGP`}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-rose-500/8 border border-rose-500/25">
            <span className="text-[11px] font-extrabold text-rose-600 dark:text-rose-400 block">
              {isAr ? 'الإعلانات والمصروفات' : 'Ads & Expenses'}
            </span>
            <strong className="text-xl sm:text-2xl font-black font-mono text-[var(--text-main)] block mt-1">
              {formatPrice(totalOperatingExpenses, 'EGP', locale)}
            </strong>
            <span className="text-[10px] text-[var(--text-secondary)] font-bold block mt-1">
              {isAr
                ? `إعلانات ${totalAds.toLocaleString('en-US')} + مصروفات ${totalExpenses.toLocaleString('en-US')}`
                : `Ads ${totalAds.toLocaleString('en-US')} + Exp ${totalExpenses.toLocaleString('en-US')}`}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)]">
            <span className="text-[11px] font-extrabold text-[var(--text-secondary)] block">
              {isAr ? 'إجمالي التكلفة + المصاريف' : 'Total Cost + Expenses'}
            </span>
            <strong className="text-xl sm:text-2xl font-black font-mono text-[var(--text-main)] block mt-1">
              {formatPrice(totalCostAndExpenses, 'EGP', locale)}
            </strong>
            <span className="text-[10px] text-[var(--text-secondary)] font-bold block mt-1">
              {isAr
                ? `نصيب الفرد (÷ ${safePartnersCount}): ${costAndExpPerPartner.toLocaleString('en-US')} ج.م`
                : `Each (÷ ${safePartnersCount}): ${costAndExpPerPartner.toLocaleString('en-US')} EGP`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div
            className={`p-5 rounded-xl border-2 ${
              finalNetProfit >= 0
                ? 'border-emerald-500/50 bg-emerald-500/10 dark:bg-emerald-950/30'
                : 'border-red-500/50 bg-red-500/10 dark:bg-red-950/30'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[var(--text-secondary)]">
                {isAr ? 'صافي الربح النهائي للشهر' : 'Final Monthly Net Profit'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black font-mono ${
                  finalNetProfit >= 0 ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}
              >
                {finalMarginPct}%
              </span>
            </div>
            <strong
              className={`text-3xl font-black font-mono block mt-1.5 ${
                finalNetProfit >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatPrice(finalNetProfit, 'EGP', locale)}
            </strong>
            <p className="text-[11px] text-[var(--text-secondary)] font-semibold mt-1">
              {isAr
                ? `البيع (${totalRevenue.toLocaleString('en-US')}) − التكلفة (${totalProductCost.toLocaleString('en-US')}) − الإعلانات والمصروفات (${totalOperatingExpenses.toLocaleString('en-US')})`
                : `Sales (${totalRevenue.toLocaleString('en-US')}) − Cost (${totalProductCost.toLocaleString('en-US')}) − Ads & Exp (${totalOperatingExpenses.toLocaleString('en-US')})`}
            </p>
          </div>

          <div className="p-5 rounded-xl bg-neutral-950 text-white border border-[#D4AF37]/50 shadow-md flex flex-col justify-between">
            <span className="text-xs font-extrabold text-[#E8C868] block">
              {isAr
                ? `نصيب كل شريك من صافي الربح (÷ ${safePartnersCount})`
                : `Net Profit Per Partner (÷ ${safePartnersCount})`}
            </span>
            <strong className="text-3xl font-black font-mono text-white block mt-1.5">
              {formatPrice(netProfitPerPartner, 'EGP', locale)}
            </strong>
            <p className="text-[11px] text-neutral-400 font-semibold mt-1">
              {isAr
                ? `التوزيع بالتساوي على ${safePartnersCount} ${safePartnersCount === 1 ? 'شريك' : 'شركاء'}`
                : `Split equally across ${safePartnersCount} partner(s)`}
            </p>
          </div>
        </div>

        {/* Optional Extra Income */}
        <form
          onSubmit={handleSaveExtraIncome}
          className="pt-3 border-t border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-secondary)]">
            <Banknote className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>
              {isAr
                ? 'إيراد إضافي آخر للشهر (اختياري):'
                : 'Optional extra monthly income:'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-40">
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                lang="en"
                value={extraIncomeInput}
                onChange={(e) => setExtraIncomeInput(normalizeDigits(e.target.value))}
                placeholder="0"
                className="w-full h-9 px-3 pe-10 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-xs text-[var(--text-main)]"
              />
              <span className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[var(--text-secondary)]">
                {isAr ? 'ج.م' : 'EGP'}
              </span>
            </div>
            <button
              type="submit"
              disabled={savingIncome}
              className="h-9 px-4 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
            >
              {savedExtraIncome > 0 && draftExtraIncome !== savedExtraIncome ? (
                <Lock className="h-3 w-3" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span>{isAr ? 'حفظ' : 'Save'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* 4. ADD MANUAL PRODUCT SALES BATCHES + UNIFIED MONTHLY SALES TABLE */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="text-sm sm:text-base font-black text-[var(--text-main)]">
                {isAr
                  ? 'مبيعات المنتجات (إضافة دفعات بتكلفة وسعر بيع وعدد محدد)'
                  : 'Product Sales Batches (Custom Cost, Sell Price & Qty)'}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? 'اختار أي منتج من الموقع (مثلاً: عروسة رمضان) واكتب العدد وتكلفة القطعة وسعر البيع — وتقدر تضيف نفس المنتج تاني بتكلفة وعدد مختلفين'
                  : 'Pick any store product, enter qty, unit cost & unit sell price — add the same product multiple times with different costs'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-black text-emerald-600 dark:text-emerald-400">
            {isAr ? 'إجمالي ربح المبيعات:' : 'Sales Profit:'}{' '}
            {formatPrice(grossSalesProfit, 'EGP', locale)}
          </span>
        </div>

        {/* Add Product Sales Batch Form */}
        <form
          onSubmit={handleAddManualSaleBatch}
          className="p-4 sm:p-5 bg-emerald-500/5 border-b border-[var(--border-color)] space-y-3 print:hidden"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            {/* Product Picker from Website */}
            <div className="sm:col-span-4">
              <label className="text-[11px] font-extrabold text-[var(--text-main)] block mb-1">
                {isAr ? '1) اختر المنتج من الموقع *' : '1) Select Store Product *'}
              </label>
              <select
                value={saleProductId}
                onChange={(e) => handleSelectCatalogProduct(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
              >
                <option value="">{isAr ? '— اختر منتج من الموقع —' : '— Select a product —'}</option>
                {catalogProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {isAr ? p.nameAr : p.nameEn} ({p.sellPrice} {isAr ? 'ج.م' : 'EGP'})
                  </option>
                ))}
                <option value="__custom__">{isAr ? '+ منتج آخر (كتابة الاسم يدوياً)' : '+ Custom product name'}</option>
              </select>
            </div>

            {/* Custom Name (only if __custom__ or empty) OR Option/Batch Note */}
            {saleProductId === '__custom__' ? (
              <div className="sm:col-span-3">
                <label className="text-[11px] font-extrabold text-[var(--text-main)] block mb-1">
                  {isAr ? 'اسم المنتج *' : 'Product Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={saleCustomName}
                  onChange={(e) => setSaleCustomName(e.target.value)}
                  placeholder={isAr ? 'مثال: عروسة رمضان' : 'Product name'}
                  className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
                />
              </div>
            ) : (
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-[var(--text-secondary)] block mb-1">
                  {isAr ? 'خيار / ملاحظة (اختياري)' : 'Option / Note'}
                </label>
                <input
                  type="text"
                  value={saleOptionLabel}
                  onChange={(e) => setSaleOptionLabel(e.target.value)}
                  placeholder={isAr ? 'دفعة 1 / مقاس...' : 'Batch 1 / Size...'}
                  className="w-full h-10 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold text-[var(--text-main)]"
                />
              </div>
            )}

            {/* Quantity */}
            <div className={saleProductId === '__custom__' ? 'sm:col-span-1' : 'sm:col-span-2'}>
              <label className="text-[11px] font-extrabold text-[var(--text-main)] block mb-1">
                {isAr ? '2) العدد *' : '2) Qty *'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                lang="en"
                required
                value={saleQty}
                onChange={(e) => setSaleQty(normalizeDigits(e.target.value).replace(/\./g, ''))}
                placeholder="5"
                className="w-full h-10 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-sm text-center text-[var(--text-main)]"
              />
            </div>

            {/* Unit Cost Price */}
            <div className="sm:col-span-2">
              <label className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 block mb-1">
                {isAr ? '3) تكلفة القطعة *' : '3) Unit Cost *'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                lang="en"
                required
                value={saleUnitCost}
                onChange={(e) => setSaleUnitCost(normalizeDigits(e.target.value))}
                placeholder="200"
                className="w-full h-10 px-2.5 rounded-md border border-indigo-500/40 bg-[var(--bg-main)] font-mono font-black text-sm text-[var(--text-main)]"
              />
            </div>

            {/* Unit Selling Price */}
            <div className="sm:col-span-2">
              <label className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 block mb-1">
                {isAr ? '4) بيع القطعة *' : '4) Unit Sell *'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                lang="en"
                required
                value={saleUnitSell}
                onChange={(e) => setSaleUnitSell(normalizeDigits(e.target.value))}
                placeholder="350"
                className="w-full h-10 px-2.5 rounded-md border border-emerald-500/40 bg-[var(--bg-main)] font-mono font-black text-sm text-[var(--text-main)]"
              />
            </div>
          </div>

          {/* Quick Option Chips if selected product has options with prices/costs */}
          {selectedCatalogProduct && selectedCatalogProduct.options.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-bold text-[var(--text-secondary)]">
                {isAr ? 'خيارات المنتج (اضغط لملء التكلفة والبيع تلقائياً):' : 'Product options:'}
              </span>
              {selectedCatalogProduct.options.map((opt, idx) => (
                <button
                  key={`${opt.group}_${opt.name}_${idx}`}
                  type="button"
                  onClick={() => {
                    setSaleOptionLabel(`${opt.group}: ${opt.name}`);
                    if (opt.price > 0) setSaleUnitSell(String(opt.price));
                    if (opt.costPrice > 0) setSaleUnitCost(String(opt.costPrice));
                  }}
                  className="px-2.5 py-1 rounded-full bg-[var(--card-bg)] border border-[var(--border-color)] hover:border-emerald-600 text-[11px] font-bold text-[var(--text-main)] cursor-pointer transition-colors"
                >
                  {opt.name} ({isAr ? 'بيع' : 'Sell'} {opt.price}
                  {opt.costPrice > 0 ? ` • ${isAr ? 'تكلفة' : 'Cost'} ${opt.costPrice}` : ''})
                </button>
              ))}
            </div>
          )}

          {/* Live Batch Calculation Bar + Add Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
              <span className="text-[var(--text-secondary)]">
                {isAr ? 'إجمالي التكلفة:' : 'Total Cost:'}{' '}
                <strong className="font-mono text-indigo-700 dark:text-indigo-300">
                  {formatPrice(draftSalePreview.totalCost, 'EGP', locale)}
                </strong>
              </span>
              <span className="text-[var(--text-secondary)]">
                {isAr ? 'إجمالي البيع:' : 'Total Sell:'}{' '}
                <strong className="font-mono text-[var(--text-main)]">
                  {formatPrice(draftSalePreview.totalSell, 'EGP', locale)}
                </strong>
              </span>
              <span className="text-[var(--text-secondary)]">
                {isAr ? 'صافي ربح الدفعة:' : 'Batch Profit:'}{' '}
                <strong
                  className={`font-mono ${
                    draftSalePreview.totalProfit >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-500'
                  }`}
                >
                  {draftSalePreview.totalProfit >= 0 ? '+' : ''}
                  {formatPrice(draftSalePreview.totalProfit, 'EGP', locale)}
                </strong>
              </span>
            </div>

            <button
              type="submit"
              disabled={savingSaleBatch}
              className="h-10 px-5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-xs"
            >
              <Plus className="h-4 w-4" />
              <span>
                {savingSaleBatch
                  ? isAr ? 'جاري الإضافة...' : 'Adding...'
                  : isAr ? 'إضافة دفعة المبيعات للجرد' : 'Add Sales Batch'}
              </span>
            </button>
          </div>
        </form>

        {/* Unified Table: Manual Product Sales Batches + Automatic Store Sales */}
        {manualSaleBatches.length === 0 && autoSoldItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
            {isAr
              ? 'كل الأرقام حالياً 0 — اختر منتجاً من الأعلى وأدخل العدد وتكلفة القطعة وسعر البيع ليبدأ الحساب تلقائياً.'
              : 'All figures are currently 0 — select a product above to log your sales batches.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                <tr>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? 'المنتج / الدفعة' : 'Product / Batch'}</th>
                  <th className="py-3 px-3 text-center font-bold">{isAr ? 'العدد' : 'Qty'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'تكلفة القطعة' : 'Unit Cost'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'بيع القطعة' : 'Unit Sell'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'إجمالي التكلفة' : 'Total Cost'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'إجمالي البيع' : 'Total Sell'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'صافي الربح' : 'Profit'}</th>
                  <th className="py-3 px-4 text-end font-bold print:hidden">{isAr ? 'تعديل/حذف' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {/* Manual Sales Batches (Editable & Deletable with PIN 442001) */}
                {manualSaleBatches.map((batch) => (
                  <tr key={batch.id} className="hover:bg-[var(--bg-secondary)]/50">
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-extrabold text-[var(--text-main)]">{batch.productName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-[9px] font-black">
                          {isAr ? 'يدوي' : 'Manual'}
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)] mt-0.5 flex items-center gap-2">
                        {batch.optionLabel && <span>{batch.optionLabel} •</span>}
                        <span className="font-mono">{batch.date}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-black text-[var(--text-main)]">
                      {batch.quantity}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                      {formatPrice(batch.unitCost, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-[var(--text-main)] whitespace-nowrap">
                      {formatPrice(batch.unitSell, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-[var(--text-secondary)] whitespace-nowrap">
                      {formatPrice(batch.totalCost, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-3 font-mono font-extrabold text-[var(--text-main)] whitespace-nowrap">
                      {formatPrice(batch.totalSell, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-3 font-mono font-black whitespace-nowrap">
                      <span
                        className={
                          batch.totalProfit >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-500'
                        }
                      >
                        {formatPrice(batch.totalProfit, 'EGP', locale)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap print:hidden">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openPinModal({ kind: 'edit_manual_sale', batch })}
                          className="p-1.5 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                          title={isAr ? 'تعديل (برقم سري)' : 'Edit (PIN)'}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openPinModal({ kind: 'delete_manual_sale', batch })}
                          className="p-1.5 rounded border border-red-200 dark:border-red-900/60 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white cursor-pointer"
                          title={isAr ? 'حذف (برقم سري)' : 'Delete (PIN)'}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {/* Automatic Website Order Sales (shown when Auto Orders is ON) */}
                {autoSoldItems.map((row) => (
                  <tr key={row.key} className="hover:bg-[var(--bg-secondary)]/50">
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-extrabold text-[var(--text-main)]">
                          {isAr ? row.nameAr : row.nameEn}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-700 dark:text-sky-400 text-[9px] font-black">
                          {isAr ? 'تلقائي من الطلبات' : 'Auto'}
                        </span>
                      </div>
                      {row.optionLabel && (
                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[10px] font-bold text-[var(--text-secondary)]">
                          {row.optionLabel}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-black text-[var(--text-main)]">
                      {row.quantity}
                    </td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap">
                      {row.avgUnitCost > 0 ? (
                        <span className="font-bold text-indigo-700 dark:text-indigo-300">
                          {formatPrice(row.avgUnitCost, 'EGP', locale)}
                        </span>
                      ) : (
                        <span className="text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
                          {isAr ? 'غير مسجلة' : 'Not set'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-[var(--text-main)] whitespace-nowrap">
                      {formatPrice(row.avgUnitSell, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-[var(--text-secondary)] whitespace-nowrap">
                      {formatPrice(row.totalCost, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-3 font-mono font-extrabold text-[var(--text-main)] whitespace-nowrap">
                      {formatPrice(row.totalSell, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-3 font-mono font-black whitespace-nowrap">
                      <span
                        className={
                          row.totalProfit >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-500'
                        }
                      >
                        {formatPrice(row.totalProfit, 'EGP', locale)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end text-[10px] text-[var(--text-secondary)] print:hidden">
                      {isAr ? 'تلقائي' : 'Auto'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[var(--bg-secondary)] border-t-2 border-[var(--border-color)] font-black">
                <tr>
                  <td className="py-3 px-4 text-[var(--text-main)]">
                    {isAr ? 'الإجمالي الكلي لمبيعات الشهر' : 'Monthly Sales Total'}
                  </td>
                  <td className="py-3 px-3 text-center font-mono text-[var(--text-main)]">
                    {totalItemsSold}
                  </td>
                  <td className="py-3 px-3" />
                  <td className="py-3 px-3" />
                  <td className="py-3 px-3 font-mono text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                    {formatPrice(totalProductCost, 'EGP', locale)}
                  </td>
                  <td className="py-3 px-3 font-mono text-[var(--text-main)] whitespace-nowrap">
                    {formatPrice(totalProductSales, 'EGP', locale)}
                  </td>
                  <td className="py-3 px-3 font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {formatPrice(grossSalesProfit, 'EGP', locale)}
                  </td>
                  <td className="py-3 px-4 print:hidden" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* 5. THREE SIMPLE MANUAL CARDS (الإعلانات + المصروفات + رأس مال البضاعة) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* CARD 1: الإعلانات الممولة */}
        <div className="rounded-xl border border-rose-500/30 bg-[var(--card-bg)] shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 bg-rose-500/8 border-b border-rose-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                <Megaphone className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[var(--text-main)]">
                  {isAr ? '1) الإعلانات الممولة' : '1) Paid Ads'}
                </h3>
                <p className="text-[10px] text-rose-600 dark:text-rose-400 font-bold">
                  {isAr
                    ? `تُخصم من الربح • للفرد: ${formatPrice(adsPerPartner, 'EGP', locale)}`
                    : `Deducted from profit • Each: ${formatPrice(adsPerPartner, 'EGP', locale)}`}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-base font-black font-mono text-rose-600 dark:text-rose-400 block">
                {formatPrice(totalAds, 'EGP', locale)}
              </span>
              <span className="text-[10px] text-[var(--text-secondary)]">
                {adsEntries.length} {isAr ? 'بند' : 'items'}
              </span>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              createQuickEntry({
                category: 'ads',
                amountStr: adsAmount,
                title: adsTitle,
                defaultTitle: isAr ? 'إعلانات ممولة' : 'Paid Ads',
                setBusy: setSavingAds,
                onSuccess: () => {
                  setAdsAmount('');
                  setAdsTitle('');
                },
              });
            }}
            className="p-3.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-2 print:hidden"
          >
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-5">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  lang="en"
                  required
                  value={adsAmount}
                  onChange={(e) => setAdsAmount(normalizeDigits(e.target.value))}
                  placeholder={isAr ? 'المبلغ (ج.م)' : 'Amount'}
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-xs text-[var(--text-main)]"
                />
              </div>
              <div className="col-span-7">
                <input
                  type="text"
                  value={adsTitle}
                  onChange={(e) => setAdsTitle(e.target.value)}
                  placeholder={isAr ? 'المنصة (فيسبوك، تيك توك...)' : 'Platform (Meta, TikTok...)'}
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold text-[var(--text-main)]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingAds}
              className="w-full h-9 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isAr ? 'إضافة إعلانات' : 'Add Ads'}</span>
            </button>
          </form>

          <div className="flex-1 divide-y divide-[var(--border-color)] max-h-64 overflow-y-auto">
            {adsEntries.length === 0 ? (
              <p className="p-5 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'لم يتم تسجيل إعلانات هذا الشهر' : 'No ads recorded this month'}
              </p>
            ) : (
              adsEntries.map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-secondary)]/40">
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-[var(--text-main)] truncate">{entry.title}</div>
                    <span className="text-[10px] font-mono text-[var(--text-secondary)]">{entry.date}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-black text-xs text-rose-600 dark:text-rose-400">
                      {formatPrice(entry.amount, 'EGP', locale)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openPinModal({ kind: 'edit_entry', entry })}
                      className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] cursor-pointer print:hidden"
                      title={isAr ? 'تعديل (برقم سري)' : 'Edit (PIN)'}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openPinModal({ kind: 'delete_entry', entry })}
                      className="p-1 rounded text-red-500 hover:bg-red-500/10 cursor-pointer print:hidden"
                      title={isAr ? 'حذف (برقم سري)' : 'Delete (PIN)'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* CARD 2: المصروفات */}
        <div className="rounded-xl border border-amber-500/30 bg-[var(--card-bg)] shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 bg-amber-500/8 border-b border-amber-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
                <Receipt className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[var(--text-main)]">
                  {isAr ? '2) المصروفات' : '2) Expenses'}
                </h3>
                <p className="text-[10px] text-amber-700 dark:text-amber-300 font-bold">
                  {isAr
                    ? `تُخصم من الربح • للفرد: ${formatPrice(expensesPerPartner, 'EGP', locale)}`
                    : `Deducted from profit • Each: ${formatPrice(expensesPerPartner, 'EGP', locale)}`}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-base font-black font-mono text-amber-700 dark:text-amber-300 block">
                {formatPrice(totalExpenses, 'EGP', locale)}
              </span>
              <span className="text-[10px] text-[var(--text-secondary)]">
                {expenseEntries.length} {isAr ? 'بند' : 'items'}
              </span>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!expTitle.trim()) {
                alert(isAr ? 'اكتب الحاجة اللي دفعنا فيها (مثلاً: فلايرات شحن)' : 'Enter item description');
                return;
              }
              createQuickEntry({
                category: 'other_expenses',
                amountStr: expAmount,
                title: expTitle,
                defaultTitle: isAr ? 'مصروفات' : 'Expense',
                setBusy: setSavingExp,
                onSuccess: () => {
                  setExpTitle('');
                  setExpAmount('');
                },
              });
            }}
            className="p-3.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-2 print:hidden"
          >
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-7">
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder={isAr ? 'الحاجة (فلايرات، بوكسات، أكياس...)' : 'Item (flyers, boxes...)'}
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold text-[var(--text-main)]"
                />
              </div>
              <div className="col-span-5">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  lang="en"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(normalizeDigits(e.target.value))}
                  placeholder={isAr ? 'السعر (ج.م)' : 'Price'}
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-xs text-[var(--text-main)]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingExp}
              className="w-full h-9 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isAr ? 'إضافة مصروف' : 'Add Expense'}</span>
            </button>
          </form>

          <div className="flex-1 divide-y divide-[var(--border-color)] max-h-64 overflow-y-auto">
            {expenseEntries.length === 0 ? (
              <p className="p-5 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'لم يتم تسجيل مصروفات هذا الشهر' : 'No expenses recorded this month'}
              </p>
            ) : (
              expenseEntries.map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-secondary)]/40">
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-[var(--text-main)] truncate">{entry.title}</div>
                    <span className="text-[10px] font-mono text-[var(--text-secondary)]">{entry.date}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-black text-xs text-amber-700 dark:text-amber-300">
                      {formatPrice(entry.amount, 'EGP', locale)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openPinModal({ kind: 'edit_entry', entry })}
                      className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] cursor-pointer print:hidden"
                      title={isAr ? 'تعديل (برقم سري)' : 'Edit (PIN)'}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openPinModal({ kind: 'delete_entry', entry })}
                      className="p-1 rounded text-red-500 hover:bg-red-500/10 cursor-pointer print:hidden"
                      title={isAr ? 'حذف (برقم سري)' : 'Delete (PIN)'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* CARD 3: رأس المال / شراء بضاعة */}
        <div className="rounded-xl border border-indigo-500/30 bg-[var(--card-bg)] shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 bg-indigo-500/8 border-b border-indigo-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Package className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[var(--text-main)]">
                  {isAr ? '3) رأس المال / شراء بضاعة' : '3) Stock Capital'}
                </h3>
                <p className="text-[10px] text-indigo-700 dark:text-indigo-300 font-bold">
                  {isAr
                    ? `سجل رأس المال • للفرد: ${formatPrice(goodsPerPartner, 'EGP', locale)}`
                    : `Capital log • Each: ${formatPrice(goodsPerPartner, 'EGP', locale)}`}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-base font-black font-mono text-indigo-700 dark:text-indigo-300 block">
                {formatPrice(totalGoods, 'EGP', locale)}
              </span>
              <span className="text-[10px] text-[var(--text-secondary)]">
                {goodsEntries.length} {isAr ? 'بند' : 'items'}
              </span>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              createQuickEntry({
                category: 'capital_goods',
                amountStr: goodsAmount,
                title: goodsTitle,
                defaultTitle: isAr ? 'شراء بضاعة / رأس مال' : 'Stock Capital',
                setBusy: setSavingGoods,
                onSuccess: () => {
                  setGoodsAmount('');
                  setGoodsTitle('');
                },
              });
            }}
            className="p-3.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-2 print:hidden"
          >
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-5">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  lang="en"
                  required
                  value={goodsAmount}
                  onChange={(e) => setGoodsAmount(normalizeDigits(e.target.value))}
                  placeholder={isAr ? 'المبلغ (ج.م)' : 'Amount'}
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-xs text-[var(--text-main)]"
                />
              </div>
              <div className="col-span-7">
                <input
                  type="text"
                  value={goodsTitle}
                  onChange={(e) => setGoodsTitle(e.target.value)}
                  placeholder={isAr ? 'البيان (مثال: بضاعة رمضان)' : 'Details (optional)'}
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold text-[var(--text-main)]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingGoods}
              className="w-full h-9 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isAr ? 'تسجيل رأس مال بضاعة' : 'Log Stock Capital'}</span>
            </button>
          </form>

          <div className="flex-1 divide-y divide-[var(--border-color)] max-h-64 overflow-y-auto">
            {goodsEntries.length === 0 ? (
              <p className="p-5 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'لم يتم تسجيل مشتريات بضاعة هذا الشهر' : 'No stock purchases logged this month'}
              </p>
            ) : (
              goodsEntries.map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-secondary)]/40">
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-[var(--text-main)] truncate">{entry.title}</div>
                    <span className="text-[10px] font-mono text-[var(--text-secondary)]">{entry.date}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-black text-xs text-indigo-700 dark:text-indigo-300">
                      {formatPrice(entry.amount, 'EGP', locale)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openPinModal({ kind: 'edit_entry', entry })}
                      className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] cursor-pointer print:hidden"
                      title={isAr ? 'تعديل (برقم سري)' : 'Edit (PIN)'}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openPinModal({ kind: 'delete_entry', entry })}
                      className="p-1 rounded text-red-500 hover:bg-red-500/10 cursor-pointer print:hidden"
                      title={isAr ? 'حذف (برقم سري)' : 'Delete (PIN)'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 6. QUICK 6-MONTH ARCHIVE STRIP */}
      {data?.monthlySeries && data.monthlySeries.length > 0 && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs space-y-3 print:hidden">
          <h3 className="text-xs font-black text-[var(--text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>{isAr ? 'أرشيف آخر 6 شهور (اضغط على أي شهر لمراجعته)' : 'Last 6 Months Archive'}</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {data.monthlySeries.map((m) => {
              const extraInc = data.monthlyIncomeMap?.[m.month]?.monthlyIncome || 0;
              const rev = roundMoney(m.productSales + extraInc);
              const costAndOp = roundMoney(m.cogsTotal + m.operatingExpensesTotal);
              const profit = roundMoney(rev - costAndOp);
              const eachProfit = roundMoney(profit / safePartnersCount);
              const isSelected = m.month === selectedMonth;
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => setSelectedMonth(m.month)}
                  className={`p-3 rounded-lg border text-start transition-all cursor-pointer space-y-1 ${
                    isSelected
                      ? 'border-[#D4AF37] bg-[#D4AF37]/12 ring-1 ring-[#D4AF37]'
                      : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/50 hover:border-neutral-500'
                  }`}
                >
                  <span className="text-xs font-black font-mono text-[var(--text-main)] block">
                    {m.month}
                  </span>
                  <div className="text-[10px] text-[var(--text-secondary)] font-semibold">
                    {isAr ? 'بيع:' : 'Sales:'} <span className="font-mono">{rev.toLocaleString('en-US')}</span>
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)] font-semibold">
                    {isAr ? 'تكلفة+مصاريف:' : 'Cost+Exp:'}{' '}
                    <span className="font-mono">{costAndOp.toLocaleString('en-US')}</span>
                  </div>
                  <div
                    className={`text-[11px] font-mono font-black ${
                      profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                    }`}
                  >
                    {isAr ? 'ربح:' : 'Profit:'} {profit.toLocaleString('en-US')}
                  </div>
                  <div className="text-[9px] font-mono font-bold text-[var(--text-secondary)]">
                    {isAr ? `للفرد: ${eachProfit.toLocaleString('en-US')}` : `Each: ${eachProfit.toLocaleString('en-US')}`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* PIN VERIFICATION MODAL (442001) */}
      {pinAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)] shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                    pinAction.kind === 'reset_month' ||
                    pinAction.kind === 'delete_entry' ||
                    pinAction.kind === 'delete_manual_sale'
                      ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                      : 'bg-[#D4AF37]/15 text-[#9A7A14] dark:text-[#E8C868]'
                  }`}
                >
                  <Lock className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-black">
                    {pinAction.kind === 'reset_month'
                      ? isAr
                        ? `تصفير جرد شهر ${formatMonthLabel(selectedMonth, locale)} بالكامل`
                        : `Reset ${selectedMonth} to 0`
                      : pinAction.kind === 'toggle_auto_orders'
                      ? isAr
                        ? pinAction.nextIgnore
                          ? 'إيقاف سحب طلبات الموقع التلقائية'
                          : 'تفعيل سحب طلبات الموقع التلقائية'
                        : 'Toggle Automatic Website Orders'
                      : pinAction.kind === 'delete_entry' || pinAction.kind === 'delete_manual_sale'
                      ? isAr
                        ? 'حذف القيد بالرقم السري'
                        : 'Delete Entry (PIN)'
                      : pinAction.kind === 'edit_entry' || pinAction.kind === 'edit_manual_sale'
                      ? isAr
                        ? 'تعديل البيانات بالرقم السري'
                        : 'Edit Data (PIN)'
                      : isAr
                      ? 'تعديل الإيراد الإضافي بالرقم السري'
                      : 'Update Extra Income (PIN)'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {pinAction.kind === 'reset_month'
                      ? isAr
                        ? 'سيتم تصفير كل أرقام الجرد لهذا الشهر وإيقاف سحب الطلبات القديمة (بدون حذف أي طلب من صفحة الطلبات).'
                        : 'All audit numbers for this month will become 0 (customer orders in Orders page remain untouched).'
                      : isAr
                      ? 'أدخل الرقم السري للمتابعة'
                      : 'Enter the security PIN to proceed'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPinAction(null)}
                className="p-1.5 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPin} className="p-4 sm:p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold block">
                  {isAr ? 'الرقم السري (PIN)' : 'Security PIN'}
                </label>
                <div className="relative">
                  <input
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    dir="ltr"
                    lang="en"
                    autoFocus
                    required
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(normalizeDigits(e.target.value).replace(/\./g, ''));
                      if (pinError) setPinError(null);
                    }}
                    placeholder="••••••"
                    className="w-full h-11 px-3.5 pe-11 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] font-mono font-black text-base tracking-[0.25em] text-center focus:outline-none focus:border-neutral-900 dark:focus:border-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((s) => !s)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {pinError && (
                  <p className="text-xs font-extrabold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{pinError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPinAction(null)}
                  className="h-10 px-4 rounded-md border border-[var(--border-color)] text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={verifyingPin}
                  className={`h-10 px-5 rounded-md text-xs font-black text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    pinAction.kind === 'reset_month' ||
                    pinAction.kind === 'delete_entry' ||
                    pinAction.kind === 'delete_manual_sale'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-neutral-950 hover:bg-neutral-800 dark:bg-white dark:text-neutral-950'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>
                    {verifyingPin
                      ? isAr ? 'جاري التحقق...' : 'Checking...'
                      : pinAction.kind === 'reset_month'
                      ? isAr ? 'تصفير الشهر الآن' : 'Reset Month Now'
                      : isAr ? 'تأكيد' : 'Confirm'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT EXPENSE ENTRY MODAL */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)] shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <Edit3 className="h-4 w-4 text-[#D4AF37]" />
                <span>{isAr ? 'تعديل القيد المالي' : 'Edit Entry'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="p-1.5 rounded hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedEntry} className="p-4 sm:p-5 space-y-3">
              <div>
                <label className="text-xs font-bold block mb-1">{isAr ? 'البيان / التفاصيل' : 'Description'}</label>
                <input
                  type="text"
                  required
                  value={editingEntry.title}
                  onChange={(e) => setEditingEntry({ ...editingEntry, title: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold block mb-1">{isAr ? 'المبلغ (ج.م)' : 'Amount (EGP)'}</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    lang="en"
                    required
                    value={editingEntry.amount}
                    onChange={(e) =>
                      setEditingEntry({ ...editingEntry, amount: normalizeDigits(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">{isAr ? 'التاريخ' : 'Date'}</label>
                  <input
                    type="date"
                    value={editingEntry.date}
                    onChange={(e) => setEditingEntry({ ...editingEntry, date: e.target.value })}
                    className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono text-xs font-bold"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  className="h-10 px-4 rounded-md border border-[var(--border-color)] text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-10 px-5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ التعديل' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MANUAL PRODUCT SALES BATCH MODAL */}
      {editingSaleBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)] shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <Edit3 className="h-4 w-4 text-emerald-500" />
                <span>{isAr ? 'تعديل دفعة مبيعات المنتج' : 'Edit Product Sales Batch'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingSaleBatch(null)}
                className="p-1.5 rounded hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedSaleBatch} className="p-4 sm:p-5 space-y-3">
              <div>
                <label className="text-xs font-bold block mb-1">{isAr ? 'اسم المنتج' : 'Product Name'}</label>
                <input
                  type="text"
                  required
                  value={editingSaleBatch.productName}
                  onChange={(e) =>
                    setEditingSaleBatch({ ...editingSaleBatch, productName: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold block mb-1">
                  {isAr ? 'ملاحظة / خيار (اختياري)' : 'Option / Note'}
                </label>
                <input
                  type="text"
                  value={editingSaleBatch.optionLabel}
                  onChange={(e) =>
                    setEditingSaleBatch({ ...editingSaleBatch, optionLabel: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-xs font-bold block mb-1">{isAr ? 'العدد' : 'Qty'}</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    lang="en"
                    required
                    value={editingSaleBatch.quantity}
                    onChange={(e) =>
                      setEditingSaleBatch({
                        ...editingSaleBatch,
                        quantity: normalizeDigits(e.target.value).replace(/\./g, ''),
                      })
                    }
                    className="w-full h-10 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-sm text-center"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-indigo-700 dark:text-indigo-300 block mb-1">
                    {isAr ? 'تكلفة القطعة' : 'Unit Cost'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    lang="en"
                    required
                    value={editingSaleBatch.unitCost}
                    onChange={(e) =>
                      setEditingSaleBatch({
                        ...editingSaleBatch,
                        unitCost: normalizeDigits(e.target.value),
                      })
                    }
                    className="w-full h-10 px-2.5 rounded-md border border-indigo-500/40 bg-[var(--bg-main)] font-mono font-black text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-emerald-700 dark:text-emerald-400 block mb-1">
                    {isAr ? 'بيع القطعة' : 'Unit Sell'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    lang="en"
                    required
                    value={editingSaleBatch.unitSell}
                    onChange={(e) =>
                      setEditingSaleBatch({
                        ...editingSaleBatch,
                        unitSell: normalizeDigits(e.target.value),
                      })
                    }
                    className="w-full h-10 px-2.5 rounded-md border border-emerald-500/40 bg-[var(--bg-main)] font-mono font-black text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold block mb-1">{isAr ? 'التاريخ' : 'Date'}</label>
                <input
                  type="date"
                  value={editingSaleBatch.date}
                  onChange={(e) => setEditingSaleBatch({ ...editingSaleBatch, date: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono text-xs font-bold"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSaleBatch(null)}
                  className="h-10 px-4 rounded-md border border-[var(--border-color)] text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingEditSale}
                  className="h-10 px-5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {savingEditSale ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ التعديل' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
