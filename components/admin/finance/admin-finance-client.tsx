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

interface FinanceApiResponse {
  success: boolean;
  todayDate: string;
  currentMonth: string;
  selectedMonth: string;
  selectedMonthSummary: MonthlyAuditBucket;
  monthlySeries: MonthlyAuditBucket[];
  selectedMonthEntries: FinanceEntry[];
  selectedMonthSoldItems: SoldItemBreakdownRow[];
  partnersCount: number;
  savedMonthIncome: SavedMonthIncome;
  monthlyIncomeMap: Record<string, SavedMonthIncome>;
}

type PinAction =
  | { kind: 'edit_entry'; entry: FinanceEntry }
  | { kind: 'delete_entry'; entry: FinanceEntry }
  | { kind: 'update_income'; nextIncome: number };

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

  // 1. Partners Count ONLY (no partner names!)
  const [partnersCount, setPartnersCount] = useState<number>(2);
  const [savingPartnersCount, setSavingPartnersCount] = useState(false);

  // 2. Three Simple Expense Cards (Amount + Description ONLY)
  const [goodsAmount, setGoodsAmount] = useState('');
  const [goodsTitle, setGoodsTitle] = useState('');
  const [savingGoods, setSavingGoods] = useState(false);

  const [adsAmount, setAdsAmount] = useState('');
  const [adsTitle, setAdsTitle] = useState('');
  const [savingAds, setSavingAds] = useState(false);

  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // 3. Optional Extra / Offline Income (added on top of automatic website sales if any)
  const [extraIncomeInput, setExtraIncomeInput] = useState('');
  const [savingIncome, setSavingIncome] = useState(false);

  // 4. PIN Protection Modal State (442001 required for edit/delete)
  const [pinAction, setPinAction] = useState<PinAction | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);

  // 5. Edit Entry Modal State (unlocked only after PIN verification)
  const [editingEntry, setEditingEntry] = useState<{
    entry: FinanceEntry;
    pin: string;
    title: string;
    amount: string;
    date: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const showToast = useCallback((msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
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

  // Split Selected Month Manual Entries into the 3 cards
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

  // Manual Expense Totals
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

  // Automatic Live Sales & Option-Aware Cost from Store Orders for Selected Month!
  const summary = data?.selectedMonthSummary;
  const autoOrdersCount = summary?.ordersCount || 0;
  const autoItemsSold = summary?.itemsSold || 0;
  const autoSales = roundMoney(summary?.productSales || 0);
  const autoCost = roundMoney(summary?.cogsTotal || 0);
  const autoShippingExcl = roundMoney(summary?.shippingFeesTotal || 0);
  const autoSalesGrossProfit = roundMoney(autoSales - autoCost);

  // Optional Manual Extra / Offline Income (added on top of automatic website sales)
  const draftExtraIncome = useMemo(() => {
    const n = parseFloat(normalizeDigits(extraIncomeInput));
    return Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0;
  }, [extraIncomeInput]);
  const savedExtraIncome = data?.savedMonthIncome?.monthlyIncome || 0;

  // Grand Automatic Settlement:
  // Total Income = Automatic Store Product Sales (Excl. Shipping) + Optional Extra Offline Income
  // Total Cost & Expenses = Automatic Product Cost (COGS with option costs!) + Paid Ads + Other Expenses
  // Final Net Profit = Total Income - (Automatic Product Cost + Paid Ads + Other Expenses)
  const totalRevenue = roundMoney(autoSales + draftExtraIncome);
  const totalCostAndExpenses = roundMoney(autoCost + totalOperatingExpenses);
  const finalNetProfit = roundMoney(totalRevenue - totalCostAndExpenses);
  const finalMarginPct =
    totalRevenue > 0 ? Math.round((finalNetProfit / totalRevenue) * 1000) / 10 : 0;

  // Equal Split by Number of Partners (÷ N)
  const safePartnersCount = Math.max(1, partnersCount);
  const revenuePerPartner = roundMoney(totalRevenue / safePartnersCount);
  const costAndExpPerPartner = roundMoney(totalCostAndExpenses / safePartnersCount);
  const netProfitPerPartner = roundMoney(finalNetProfit / safePartnersCount);
  const goodsPerPartner = roundMoney(totalGoods / safePartnersCount);
  const adsPerPartner = roundMoney(totalAds / safePartnersCount);
  const expensesPerPartner = roundMoney(totalExpenses / safePartnersCount);

  const soldItems = data?.selectedMonthSoldItems || [];
  const missingCostCount = useMemo(
    () => soldItems.filter((item) => item.missingCost).length,
    [soldItems]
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

  // Add Entry Helper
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

  // Save Optional Extra / Offline Income (PIN 442001 when modifying an already-saved value)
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
      if (!res.ok) {
        const targetDb = adminAuth.currentUser ? adminClientDb : db;
        await setDoc(
          doc(targetDb, COLLECTIONS.FINANCE_SETTINGS, `month_${selectedMonth}`),
          {
            month: selectedMonth,
            monthlyIncome: cleanIncome,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      }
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
      } else if (pinAction.kind === 'delete_entry') {
        const entry = pinAction.entry;
        const res = await fetch(`/api/admin/finance?id=${encodeURIComponent(entry.id)}`, {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ id: entry.id, pin: cleanPin }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح — لم يتم الحذف' : 'Incorrect PIN');
          return;
        }
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || (isAr ? 'تعذر الحذف' : 'Delete failed'));
        setPinAction(null);
        showToast(
          isAr
            ? `تم حذف «${entry.title}» (${entry.amount.toLocaleString('en-US')} ج.م) ✓`
            : `Deleted "${entry.title}" ✓`
        );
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
    if (!Number.isFinite(num) || num <= 0) {
      alert(isAr ? 'اكتب مبلغاً صحيحاً أكبر من صفر' : 'Enter a valid amount');
      return;
    }
    if (!editingEntry.title.trim()) {
      alert(isAr ? 'اكتب البيان / التفاصيل' : 'Description is required');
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

  const handleCopyWhatsAppReport = () => {
    const cur = isAr ? 'ج.م' : 'EGP';
    const fmt = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${cur}`;
    const monthLabel = formatMonthLabel(selectedMonth, locale);

    const lines = [
      `📊 ${isAr ? 'الجرد الشهري التلقائي — متجر جيفورا' : 'GIVORA Automatic Monthly Audit'} — ${monthLabel}`,
      `👥 ${isAr ? 'عدد الشركاء' : 'Partners'}: ${safePartnersCount}`,
      '',
      `🛒 ${isAr ? 'المبيعات والتكلفة (تلقائي من طلبات الشهر — بدون الشحن):' : 'Automatic Store Sales & Cost (Excl. Shipping):'}`,
      `• ${isAr ? 'عدد الطلبات والقطع' : 'Orders & Units'}: ${autoOrdersCount} ${isAr ? 'طلب' : 'orders'} (${autoItemsSold} ${isAr ? 'قطعة' : 'pcs'})`,
      `• ${isAr ? 'إجمالي سعر البيع' : 'Total Selling Price'}: ${fmt(autoSales)}`,
      `• ${isAr ? 'إجمالي سعر التكلفة (حسب تكلفة كل منتج وخيار)' : 'Total Product Cost (Option-Aware)'}: ${fmt(autoCost)}`,
      `• ${isAr ? 'ربح المبيعات (البيع − التكلفة)' : 'Gross Sales Profit'}: ${fmt(autoSalesGrossProfit)}`,
      ...(draftExtraIncome > 0
        ? [`• ${isAr ? 'إيراد إضافي (خارج الموقع)' : 'Extra Offline Income'}: +${fmt(draftExtraIncome)}`]
        : []),
      '',
      `🧾 ${isAr ? 'الإعلانات والمصروفات المسجلة:' : 'Ads & Operating Expenses:'}`,
      `• ${isAr ? 'الإعلانات الممولة' : 'Paid Ads'}: ${fmt(totalAds)} (${isAr ? 'للفرد' : 'each'}: ${fmt(adsPerPartner)})`,
      `• ${isAr ? 'المصروفات (فلايرات، تغليف...)' : 'Expenses'}: ${fmt(totalExpenses)} (${isAr ? 'للفرد' : 'each'}: ${fmt(expensesPerPartner)})`,
      ...(totalGoods > 0
        ? [`• ${isAr ? 'رأس مال بضاعة إضافية (مخزون)' : 'Extra Stock Capital'}: ${fmt(totalGoods)} (${isAr ? 'للفرد' : 'each'}: ${fmt(goodsPerPartner)})`]
        : []),
      '',
      `━━━━━━━━━━━━━━━`,
      `🏆 ${isAr ? 'صافي الربح النهائي للشهر' : 'Final Monthly Net Profit'}: ${fmt(finalNetProfit)} (${finalMarginPct}%)`,
      `🎯 ${isAr ? `نصيب كل شريك من صافي الربح (÷ ${safePartnersCount})` : `Net Profit Per Partner (÷ ${safePartnersCount})`}: ${fmt(netProfitPerPartner)}`,
      `💰 ${isAr ? `نصيب كل شريك من إجمالي البيع (÷ ${safePartnersCount})` : `Revenue Per Partner`}: ${fmt(revenuePerPartner)}`,
      `📉 ${isAr ? `نصيب كل شريك من التكلفة والمصاريف (÷ ${safePartnersCount})` : `Cost & Exp Per Partner`}: ${fmt(costAndExpPerPartner)}`,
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
      {/* 1. HEADER + MONTH PICKER */}
      <div className="relative overflow-hidden rounded-xl bg-[#09090B] text-white border border-white/10 p-5 sm:p-6 shadow-xl">
        <div className="absolute -top-20 -end-16 w-56 h-56 rounded-full bg-[#D4AF37]/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E8C868] text-[10px] font-extrabold mb-2">
              <Sparkles className="h-3 w-3" />
              <span>{isAr ? 'نظام الجرد الذكي التلقائي' : 'AUTO MONTHLY AUDIT & SPLIT'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {isAr ? 'الجرد الشهري التلقائي وتوزيع صافي الربح' : 'Auto Monthly Sales, Cost, Profit & Split'}
            </h1>
            <p className="text-xs text-neutral-400 mt-1">
              {isAr
                ? 'يحسب تلقائياً من مبيعات الشهر: سعر البيع + سعر التكلفة (لكل منتج وخيار) − الإعلانات والمصروفات = صافي الربح ÷ عدد الشركاء'
                : 'Auto-calculates monthly selling total, option-level product cost, ads & expenses, final net profit, and equal partner split'}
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

        <div className="relative z-10 mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-[#E8C868]">
            {isAr ? `شهر الجرد: ${formatMonthLabel(selectedMonth, locale)}` : `Month: ${formatMonthLabel(selectedMonth, locale)}`}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-400 font-semibold">
            <Lock className="h-3 w-3 text-[#E8C868]" />
            {isAr ? 'تعديل أو حذف أي بيانات محمي بالرقم السري' : 'Editing & deleting is PIN-protected'}
          </span>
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

      {/* 2. PARTNERS COUNT BAR (العدد فقط) */}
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

      {/* 3. AUTOMATIC MONTHLY SALES, COST, NET PROFIT & EQUAL SPLIT DASHBOARD */}
      <div className="rounded-xl border-2 border-emerald-500/40 bg-[var(--card-bg)] p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[var(--text-main)]">
                {isAr
                  ? `الحساب التلقائي من مبيعات ${formatMonthLabel(selectedMonth, locale)}`
                  : `Automatic Sales Settlement — ${formatMonthLabel(selectedMonth, locale)}`}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr
                  ? `${autoOrdersCount} طلب فعّال (${autoItemsSold} قطعة) • بدون رسوم الشحن (${autoShippingExcl.toLocaleString('en-US')} ج.م منفصلة للشحن)`
                  : `${autoOrdersCount} active orders (${autoItemsSold} pcs) • Excludes shipping (${autoShippingExcl.toLocaleString('en-US')} EGP)`}
              </p>
            </div>
          </div>

          {missingCostCount > 0 && (
            <Link
              href={`/${locale}/admin/products`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500/12 border border-amber-500/35 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold hover:bg-amber-500/20"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isAr
                  ? `${missingCostCount} منتج/خيار مباع بدون سعر تكلفة — اضغط لإضافته`
                  : `${missingCostCount} sold item(s) missing cost price`}
              </span>
            </Link>
          )}
        </div>

        {/* 4 Automatic Breakdown KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Selling Price Total */}
          <div className="p-4 rounded-xl bg-sky-500/8 border border-sky-500/25">
            <span className="text-[11px] font-extrabold text-sky-700 dark:text-sky-300 block">
              {isAr ? 'إجمالي سعر البيع (تلقائي)' : 'Total Sales (Auto)'}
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

          {/* Product Cost (Option-Aware COGS) */}
          <div className="p-4 rounded-xl bg-indigo-500/8 border border-indigo-500/25">
            <span className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 block">
              {isAr ? 'إجمالي سعر التكلفة (تلقائي)' : 'Total Product Cost (Auto)'}
            </span>
            <strong className="text-xl sm:text-2xl font-black font-mono text-[var(--text-main)] block mt-1">
              {formatPrice(autoCost, 'EGP', locale)}
            </strong>
            <span className="text-[10px] text-[var(--text-secondary)] font-bold block mt-1">
              {isAr
                ? `ربح المبيعات قبل المصاريف: ${autoSalesGrossProfit.toLocaleString('en-US')} ج.م`
                : `Gross order profit: ${autoSalesGrossProfit.toLocaleString('en-US')} EGP`}
            </span>
          </div>

          {/* Ads + Other Expenses */}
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

          {/* Total Cost + Expenses */}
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

        {/* Hero Final Net Profit + Per Partner Distribution Banner */}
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
                {isAr ? 'صافي الربح النهائي التلقائي للشهر' : 'Final Automatic Net Profit'}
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
                ? `البيع (${totalRevenue.toLocaleString('en-US')}) − التكلفة (${autoCost.toLocaleString('en-US')}) − الإعلانات والمصروفات (${totalOperatingExpenses.toLocaleString('en-US')})`
                : `Sales (${totalRevenue.toLocaleString('en-US')}) − Cost (${autoCost.toLocaleString('en-US')}) − Ads & Exp (${totalOperatingExpenses.toLocaleString('en-US')})`}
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
                ? `التوزيع بالتساوي على ${safePartnersCount} ${safePartnersCount === 1 ? 'شريك' : 'شركاء'} من صافي الربح الحقيقي`
                : `Split equally across ${safePartnersCount} partner(s)`}
            </p>
          </div>
        </div>

        {/* Optional Extra Offline Income (for orders outside website) */}
        <form
          onSubmit={handleSaveExtraIncome}
          className="pt-3 border-t border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-secondary)]">
            <Banknote className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>
              {isAr
                ? 'مبيعات خارج الموقع / إيراد إضافي للشهر (اختياري — يُضاف تلقائياً فوق مبيعات الموقع):'
                : 'Optional offline / extra monthly income (added on top of store sales):'}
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

      {/* 4. AUTOMATIC SOLD PRODUCTS & OPTIONS BREAKDOWN TABLE (سعر التكلفة والبيع والربح لكل منتج وخيار) */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4.5 w-4.5 text-emerald-600" />
            <div>
              <h2 className="text-sm sm:text-base font-black text-[var(--text-main)]">
                {isAr
                  ? `جرد المبيعات التلقائي حسب المنتج والخيار (${soldItems.length})`
                  : `Automatic Sales Breakdown by Product & Option (${soldItems.length})`}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? 'كل خيار (حجم / شكل / خامة / لون) بيتحسب بتكلفته وسعر بيعه الفعلي تلقائياً'
                  : 'Every option (size / shape / material / color) uses its own selling price & cost price'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-black text-emerald-600 dark:text-emerald-400">
            {isAr ? 'إجمالي ربح المبيعات:' : 'Total Sales Profit:'}{' '}
            {formatPrice(autoSalesGrossProfit, 'EGP', locale)}
          </span>
        </div>

        {soldItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
            {isAr
              ? 'لا توجد طلبات مسجلة في هذا الشهر بعد — فور وصول أي طلب سيظهر هنا بتكلفته وسعر بيعه وصافي ربحه تلقائياً.'
              : 'No orders recorded for this month yet — sales, costs & profit will appear automatically.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                <tr>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? 'المنتج والخيار' : 'Product & Option'}</th>
                  <th className="py-3 px-3 text-center font-bold">{isAr ? 'الكمية' : 'Qty'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'بيع القطعة' : 'Unit Sell'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'تكلفة القطعة' : 'Unit Cost'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'إجمالي البيع' : 'Total Sell'}</th>
                  <th className="py-3 px-3 text-start font-bold">{isAr ? 'إجمالي التكلفة' : 'Total Cost'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? 'صافي الربح' : 'Net Profit'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {soldItems.map((row) => (
                  <tr key={row.key} className="hover:bg-[var(--bg-secondary)]/50">
                    <td className="py-3 px-4">
                      <div className="font-extrabold text-[var(--text-main)]">
                        {isAr ? row.nameAr : row.nameEn}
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
                    <td className="py-3 px-3 font-mono font-bold text-[var(--text-main)] whitespace-nowrap">
                      {formatPrice(row.avgUnitSell, 'EGP', locale)}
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
                    <td className="py-3 px-3 font-mono font-extrabold text-[var(--text-main)] whitespace-nowrap">
                      {formatPrice(row.totalSell, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-[var(--text-secondary)] whitespace-nowrap">
                      {formatPrice(row.totalCost, 'EGP', locale)}
                    </td>
                    <td className="py-3 px-4 font-mono font-black whitespace-nowrap">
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
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[var(--bg-secondary)] border-t-2 border-[var(--border-color)] font-black">
                <tr>
                  <td className="py-3 px-4 text-[var(--text-main)]">
                    {isAr ? 'الإجمالي الكلي لمبيعات الشهر' : 'Monthly Sales Total'}
                  </td>
                  <td className="py-3 px-3 text-center font-mono text-[var(--text-main)]">
                    {autoItemsSold}
                  </td>
                  <td className="py-3 px-3" />
                  <td className="py-3 px-3" />
                  <td className="py-3 px-3 font-mono text-[var(--text-main)] whitespace-nowrap">
                    {formatPrice(autoSales, 'EGP', locale)}
                  </td>
                  <td className="py-3 px-3 font-mono text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                    {formatPrice(autoCost, 'EGP', locale)}
                  </td>
                  <td className="py-3 px-4 font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {formatPrice(autoSalesGrossProfit, 'EGP', locale)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* 5. THREE SIMPLE MANUAL CARDS (الإعلانات + المصروفات + مشتريات بضاعة/مخزون) */}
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

        {/* CARD 3: رأس المال / مشتريات البضاعة والمخزون (لتسجيل رأس المال المدفوع) */}
        <div className="rounded-xl border border-indigo-500/30 bg-[var(--card-bg)] shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 bg-indigo-500/8 border-b border-indigo-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Package className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[var(--text-main)]">
                  {isAr ? '3) رأس المال / شراء بضاعة' : '3) Stock Capital Purchased'}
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

      {/* 6. QUICK 6-MONTH ARCHIVE STRIP (Shows Automatic Sales, Cost, Expenses & Net Profit) */}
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
                <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 text-[#9A7A14] dark:text-[#E8C868] flex items-center justify-center">
                  <Lock className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-black">
                    {pinAction.kind === 'delete_entry'
                      ? isAr ? 'حذف القيد بالرقم السري' : 'Delete Entry (PIN)'
                      : pinAction.kind === 'edit_entry'
                      ? isAr ? 'تعديل القيد بالرقم السري' : 'Edit Entry (PIN)'
                      : isAr ? 'تعديل الإيراد الإضافي بالرقم السري' : 'Update Extra Income (PIN)'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {isAr ? 'أدخل الرقم السري للمتابعة' : 'Enter the security PIN to proceed'}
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
                    pinAction.kind === 'delete_entry'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-neutral-950 hover:bg-neutral-800 dark:bg-white dark:text-neutral-950'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>
                    {verifyingPin
                      ? isAr ? 'جاري التحقق...' : 'Checking...'
                      : isAr ? 'تأكيد' : 'Confirm'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT ENTRY MODAL (UNLOCKED AFTER PIN VERIFICATION) */}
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
    </div>
  );
}
