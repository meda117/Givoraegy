'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  Plus,
  RefreshCw,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Users,
  Package,
  Megaphone,
  Box,
  Receipt,
  ArrowDownLeft,
  ArrowUpRight,
  Edit3,
  Trash2,
  Copy,
  Check,
  Printer,
  Search,
  Filter,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  Scale,
  Warehouse,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { collection, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { adminClientDb, adminAuth, db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { formatPrice } from '@/lib/utils';
import { getCairoDateString } from '@/lib/analytics/sources';
import {
  FINANCE_CATEGORIES,
  FINANCE_CATEGORY_KEYS,
  PAYMENT_SOURCE_META,
  formatMonthLabel,
  shiftMonthKey,
  type FinanceEntry,
  type FinanceEntryCategory,
  type FinancePaymentSource,
  type MonthlyAuditBucket,
  type PartnerSummaryRow,
} from '@/lib/finance/ledger';
import type { Locale } from '@/types';

interface WarehouseInventoryStats {
  totalProducts: number;
  totalUnitsInStock: number;
  inventoryCostValue: number;
  inventoryRetailValue: number;
  expectedInventoryProfit: number;
  productsMissingCost: number;
}

interface FinanceApiResponse {
  success: boolean;
  todayDate: string;
  currentMonth: string;
  selectedMonth: string;
  selectedMonthSummary: MonthlyAuditBucket;
  allTimeSummary: MonthlyAuditBucket;
  monthlySeries: MonthlyAuditBucket[];
  availableMonths: string[];
  selectedMonthEntries: FinanceEntry[];
  allEntries: FinanceEntry[];
  partnersSelectedMonth: PartnerSummaryRow[];
  partnersAllTime: PartnerSummaryRow[];
  knownPartners: string[];
  warehouseInventory: WarehouseInventoryStats;
}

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

function CategoryIcon({ category, className = 'h-4 w-4' }: { category: FinanceEntryCategory; className?: string }) {
  switch (category) {
    case 'capital_goods':
      return <Package className={className} />;
    case 'ads':
      return <Megaphone className={className} />;
    case 'packaging_flyers':
      return <Box className={className} />;
    case 'other_expenses':
      return <Receipt className={className} />;
    case 'partner_withdrawal':
      return <ArrowUpRight className={className} />;
    case 'extra_income':
      return <ArrowDownLeft className={className} />;
  }
}

export function AdminFinanceClient({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const numLocale = isAr ? 'ar-EG' : 'en-US';
  const todayCairo = useMemo(() => getCairoDateString(), []);
  const currentMonth = useMemo(() => todayCairo.slice(0, 7), [todayCairo]);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [data, setData] = useState<FinanceApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Quick Entry / Edit Form State
  const [showForm, setShowForm] = useState(true);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [category, setCategory] = useState<FinanceEntryCategory>('capital_goods');
  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [entryDate, setEntryDate] = useState(todayCairo);
  const [paymentSource, setPaymentSource] = useState<FinancePaymentSource>('personal');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [partnerFilter, setPartnerFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  // PIN Protection Modal State (required for editing or deleting any ledger entry)
  const [pinModalAction, setPinModalAction] = useState<{
    mode: 'edit' | 'delete';
    entry: FinanceEntry;
  } | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [authorizedEditPin, setAuthorizedEditPin] = useState<string>('');

  const fetchFinance = useCallback(async (monthKey: string) => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch(
        `/api/admin/finance?month=${encodeURIComponent(monthKey)}&months=12`,
        { cache: 'no-store', headers }
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.error || `HTTP ${res.status}`);
      }
      const json: FinanceApiResponse = await res.json();
      setData(json);
    } catch (e: any) {
      setError(e?.message || (isAr ? 'تعذر تحميل بيانات الجرد والمالية' : 'Failed to load finance data'));
    } finally {
      setLoading(false);
    }
  }, [isAr]);

  useEffect(() => {
    fetchFinance(selectedMonth);
  }, [selectedMonth, fetchFinance]);

  // Keep default entryDate aligned with selectedMonth when adding new entries
  useEffect(() => {
    if (editingEntryId) return;
    if (selectedMonth === currentMonth) {
      setEntryDate(todayCairo);
    } else if (!entryDate.startsWith(selectedMonth)) {
      setEntryDate(`${selectedMonth}-01`);
    }
  }, [selectedMonth, currentMonth, todayCairo, editingEntryId]);

  const activeSummary: MonthlyAuditBucket | null = useMemo(() => {
    if (!data) return null;
    return scope === 'all' ? data.allTimeSummary : data.selectedMonthSummary;
  }, [data, scope]);

  const activePartners: PartnerSummaryRow[] = useMemo(() => {
    if (!data) return [];
    return scope === 'all' ? data.partnersAllTime : data.partnersSelectedMonth;
  }, [data, scope]);

  const activeEntries: FinanceEntry[] = useMemo(() => {
    if (!data) return [];
    return scope === 'all' ? data.allEntries : data.selectedMonthEntries;
  }, [data, scope]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeEntries.filter((e) => {
      if (categoryFilter && e.category !== categoryFilter) return false;
      if (partnerFilter && e.paidBy.trim().toLowerCase() !== partnerFilter.trim().toLowerCase()) {
        return false;
      }
      if (q) {
        const hay = `${e.title} ${e.paidBy} ${e.notes || ''} ${e.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeEntries, categoryFilter, partnerFilter, searchQuery]);

  const filteredTotalAmount = useMemo(
    () => filteredEntries.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [filteredEntries]
  );

  // Quick partner suggestion chips
  const partnerChips = useMemo(() => {
    const known = data?.knownPartners || [];
    if (known.length > 0) return known;
    return isAr ? ['يوسف', 'عبد الرحمن', 'خزنة المتجر'] : ['Youssef', 'Abdelrahman', 'Store Safe'];
  }, [data?.knownPartners, isAr]);

  // Smart Partner Settlement calculation (when 2+ partners contributed)
  const partnerSettlement = useMemo(() => {
    const contributors = activePartners.filter((p) => p.totalContributed > 0 || p.withdrawals > 0);
    if (contributors.length < 2) return null;
    const totalNetContributions = contributors.reduce((s, p) => s + p.netBalance, 0);
    const avgPerPartner = totalNetContributions / contributors.length;
    const profitPerPartner = (activeSummary?.finalNetProfit || 0) / contributors.length;
    return {
      count: contributors.length,
      totalNetContributions,
      avgPerPartner: Math.round(avgPerPartner * 100) / 100,
      profitPerPartner: Math.round(profitPerPartner * 100) / 100,
      rows: contributors.map((p) => ({
        name: p.name,
        netBalance: p.netBalance,
        diffFromAvg: Math.round((p.netBalance - avgPerPartner) * 100) / 100,
      })),
    };
  }, [activePartners, activeSummary]);

  const resetForm = () => {
    setEditingEntryId(null);
    setAuthorizedEditPin('');
    setTitle('');
    setAmountInput('');
    setNotes('');
    setEntryDate(selectedMonth === currentMonth ? todayCairo : `${selectedMonth}-01`);
  };

  const openPinModal = (mode: 'edit' | 'delete', entry: FinanceEntry) => {
    setPinModalAction({ mode, entry });
    setPinInput('');
    setShowPin(false);
    setPinError(null);
  };

  const applyEditEntry = (entry: FinanceEntry, verifiedPin: string) => {
    setEditingEntryId(entry.id);
    setAuthorizedEditPin(verifiedPin);
    setCategory(entry.category);
    setTitle(entry.title);
    setAmountInput(String(entry.amount));
    setPaidBy(entry.paidBy);
    setEntryDate(entry.date);
    setPaymentSource(entry.paymentSource || 'personal');
    setNotes(entry.notes || '');
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmPinAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalAction) return;
    const cleanPin = normalizeDigits(pinInput).replace(/\./g, '');
    if (!cleanPin) {
      setPinError(isAr ? 'يرجى إدخال الرقم السري' : 'Please enter the PIN');
      return;
    }

    setVerifyingPin(true);
    setPinError(null);
    try {
      const headers = await getAdminAuthHeaders({
        'Content-Type': 'application/json',
        'x-finance-pin': cleanPin,
      });

      if (pinModalAction.mode === 'edit') {
        const res = await fetch('/api/admin/finance', {
          method: 'PUT',
          headers,
          body: JSON.stringify({ pin: cleanPin }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح — حاول مرة أخرى' : 'Incorrect PIN — please try again');
          return;
        }
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j?.error || `HTTP ${res.status}`);
        }
        const target = pinModalAction.entry;
        setPinModalAction(null);
        setPinInput('');
        applyEditEntry(target, cleanPin);
      } else {
        // Delete mode: send PIN directly to DELETE endpoint
        const target = pinModalAction.entry;
        setDeletingId(target.id);
        const res = await fetch(`/api/admin/finance?id=${encodeURIComponent(target.id)}`, {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ id: target.id, pin: cleanPin }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح — لم يتم الحذف' : 'Incorrect PIN — entry was not deleted');
          return;
        }
        if (!res.ok) {
          // Verify PIN first before any client fallback
          const verifyRes = await fetch('/api/admin/finance', {
            method: 'PUT',
            headers,
            body: JSON.stringify({ pin: cleanPin }),
          });
          if (!verifyRes.ok) {
            setPinError(isAr ? 'الرقم السري غير صحيح — لم يتم الحذف' : 'Incorrect PIN — entry was not deleted');
            return;
          }
          const targetDb = adminAuth.currentUser ? adminClientDb : db;
          await deleteDoc(doc(targetDb, COLLECTIONS.FINANCE_ENTRIES, target.id));
        }

        if (editingEntryId === target.id) resetForm();
        setPinModalAction(null);
        setPinInput('');
        setFeedback(
          isAr
            ? `تم حذف قيد "${target.title}" (${target.amount.toLocaleString('en-US')} ج.م) بنجاح ✓`
            : `Deleted "${target.title}" (${target.amount.toLocaleString('en-US')} EGP) ✓`
        );
        setTimeout(() => setFeedback(null), 4000);
        await fetchFinance(selectedMonth);
      }
    } catch (err: any) {
      setPinError(err?.message || (isAr ? 'حدث خطأ أثناء التحقق من الرقم السري' : 'Verification failed'));
    } finally {
      setVerifyingPin(false);
      setDeletingId(null);
    }
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(normalizeDigits(amountInput));
    const cleanPaidBy = paidBy.trim();
    const cleanTitle =
      title.trim() ||
      (isAr ? FINANCE_CATEGORIES[category].shortAr : FINANCE_CATEGORIES[category].shortEn);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      alert(isAr ? 'اكتب مبلغاً صحيحاً أكبر من صفر' : 'Please enter a valid amount greater than 0');
      return;
    }
    if (!cleanPaidBy) {
      alert(isAr ? 'اكتب أو اختر اسم الشخص اللي دفع' : 'Please enter or select the person who paid');
      return;
    }

    if (editingEntryId && !authorizedEditPin) {
      const target = activeEntries.find((x) => x.id === editingEntryId);
      if (target) openPinModal('edit', target);
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const payload = {
        ...(editingEntryId ? { id: editingEntryId, pin: authorizedEditPin } : {}),
        date: entryDate,
        category,
        title: cleanTitle,
        amount: Math.round(numericAmount * 100) / 100,
        paidBy: cleanPaidBy,
        paymentSource,
        notes: notes.trim(),
      };

      const headers = await getAdminAuthHeaders({
        'Content-Type': 'application/json',
        ...(editingEntryId && authorizedEditPin ? { 'x-finance-pin': authorizedEditPin } : {}),
      });
      const res = await fetch('/api/admin/finance', {
        method: editingEntryId ? 'PATCH' : 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (res.status === 403) {
        alert(
          isAr
            ? 'الرقم السري غير صحيح — لا يمكن تعديل القيد بدون الرقم السري الصحيح'
            : 'Invalid PIN — cannot edit entry without valid PIN'
        );
        return;
      }

      if (!res.ok) {
        if (editingEntryId) {
          throw new Error(isAr ? 'تعذر حفظ التعديل على السيرفر' : 'Failed to save edit on server');
        }
        // Fallback to direct authenticated adminClientDb write for new entries only
        const targetDb = adminAuth.currentUser ? adminClientDb : db;
        const docId = `fin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const nowIso = new Date().toISOString();
        await setDoc(
          doc(targetDb, COLLECTIONS.FINANCE_ENTRIES, docId),
          {
            id: docId,
            date: entryDate,
            month: entryDate.slice(0, 7),
            category,
            title: cleanTitle,
            amount: Math.round(numericAmount * 100) / 100,
            paidBy: cleanPaidBy,
            paymentSource,
            notes: notes.trim(),
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }

      const targetMonth = entryDate.slice(0, 7);
      const wasEditing = Boolean(editingEntryId);
      resetForm();

      setFeedback(
        wasEditing
          ? isAr
            ? `تم تعديل القيد بنجاح ✓ (${cleanPaidBy} — ${numericAmount.toLocaleString('en-US')} ج.م)`
            : `Entry updated successfully ✓ (${cleanPaidBy} — ${numericAmount.toLocaleString('en-US')} EGP)`
          : isAr
          ? `تم تسجيل القيد في الجرد بنجاح ✓ (${cleanPaidBy} دفع ${numericAmount.toLocaleString('en-US')} ج.م — ${FINANCE_CATEGORIES[category].shortAr})`
          : `Entry recorded successfully ✓ (${cleanPaidBy} paid ${numericAmount.toLocaleString('en-US')} EGP)`
      );
      setTimeout(() => setFeedback(null), 4500);

      if (targetMonth !== selectedMonth) {
        setSelectedMonth(targetMonth);
      } else {
        await fetchFinance(selectedMonth);
      }
    } catch (err: any) {
      console.error('Failed to save finance entry:', err);
      alert(
        isAr
          ? `تعذر حفظ القيد المالي: ${err?.message || ''}`
          : `Failed to save entry: ${err?.message || ''}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Build WhatsApp-ready Monthly Smart Audit & Partner Settlement Report
  const handleCopyMonthlyReport = () => {
    if (!activeSummary) return;
    const cur = isAr ? 'ج.م' : 'EGP';
    const fmt = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${cur}`;
    const periodLabel =
      scope === 'all'
        ? isAr
          ? 'الإجمالي الكلي (كل الشهور)'
          : 'All-Time Summary'
        : formatMonthLabel(selectedMonth, locale);

    const partnerLines = activePartners.map(
      (p) =>
        `• ${p.name}: ${fmt(p.totalContributed)} (${p.contributionSharePct}%) — ${
          isAr ? 'بضاعة' : 'Goods'
        }: ${fmt(p.capitalGoods)} | ${isAr ? 'إعلانات' : 'Ads'}: ${fmt(p.ads)} | ${
          isAr ? 'فلايرات/مصاريف' : 'Flyers/Other'
        }: ${fmt(p.packagingFlyers + p.otherExpenses)}${
          p.withdrawals > 0 ? ` | ${isAr ? 'مسحوبات' : 'Draws'}: -${fmt(p.withdrawals)}` : ''
        }`
    );

    const lines = [
      `📊 ${isAr ? 'تقرير الجرد الشهري والمالية — متجر جيفورا' : 'GIVORA Smart Monthly Audit Report'}`,
      `🗓️ ${isAr ? 'الفترة' : 'Period'}: ${periodLabel}`,
      '',
      `💰 ${isAr ? 'المبيعات والأرباح (بدون رسوم الشحن):' : 'Sales & Profits (Excl. Shipping):'}`,
      `• ${isAr ? 'عدد الطلبات' : 'Orders'}: ${activeSummary.ordersCount} (${activeSummary.itemsSold} ${isAr ? 'قطعة' : 'pcs'})`,
      `• ${isAr ? 'مبيعات المنتجات (بدون الشحن)' : 'Product Sales (Excl. Ship)'}: ${fmt(activeSummary.productSales)}`,
      `• ${isAr ? 'تكلفة البضاعة المباعة (COGS)' : 'Cost of Goods Sold'}: ${fmt(activeSummary.cogsTotal)}`,
      `• ${isAr ? 'مجمل ربح المبيعات' : 'Gross Order Profit'}: ${fmt(activeSummary.grossOrderProfit)}`,
      ...(activeSummary.extraIncome > 0
        ? [`• ${isAr ? 'إيرادات إضافية' : 'Extra Income'}: +${fmt(activeSummary.extraIncome)}`]
        : []),
      '',
      `🧾 ${isAr ? 'رأس المال والمصروفات المسجلة:' : 'Recorded Capital & Expenses:'}`,
      `• ${isAr ? 'رأس مال / شراء بضاعة' : 'Goods Capital'}: ${fmt(activeSummary.capitalGoodsSpent)}`,
      `• ${isAr ? 'إعلانات ممولة' : 'Paid Ads'}: ${fmt(activeSummary.adsSpent)}${activeSummary.roas > 0 ? ` (ROAS: ${activeSummary.roas}x)` : ''}`,
      `• ${isAr ? 'فلايرات الشحن والتغليف' : 'Flyers & Packaging'}: ${fmt(activeSummary.packagingFlyersSpent)}`,
      `• ${isAr ? 'مصاريف تشغيل أخرى' : 'Other Expenses'}: ${fmt(activeSummary.otherExpensesSpent)}`,
      `• ${isAr ? 'إجمالي المنصرف الكلي' : 'Total Cash Spent'}: ${fmt(activeSummary.totalCashSpent)}`,
      '',
      `✅ ${isAr ? 'النتيجة النهائية:' : 'Bottom Line:'}`,
      `• ${isAr ? 'صافي الربح النهائي الحقيقي' : 'True Final Net Profit'}: ${fmt(activeSummary.finalNetProfit)} (${activeSummary.finalProfitMarginPct}%)`,
      `• ${isAr ? 'صافي حركة الكاش (الداخل − الخارج)' : 'Real Cash Flow (In − Out)'}: ${fmt(activeSummary.realCashFlow)}`,
      `• ${isAr ? 'رسوم الشحن لشركة الشحن (منفصلة)' : 'Courier Shipping (Excl.)'}: ${fmt(activeSummary.shippingFeesTotal)}`,
      ...(partnerLines.length > 0
        ? ['', `👥 ${isAr ? 'كشف حسابات الشركاء:' : 'Partner Contributions:'}`, ...partnerLines]
        : []),
    ];

    const text = lines.join('\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedReport(true);
        setTimeout(() => setCopiedReport(false), 2500);
      });
    }
  };

  const maxChartVal = useMemo(() => {
    if (!data?.monthlySeries?.length) return 1;
    return Math.max(
      1,
      ...data.monthlySeries.map((m) =>
        Math.max(m.productSales, m.totalCashSpent, Math.abs(m.finalNetProfit))
      )
    );
  }, [data?.monthlySeries]);

  return (
    <div className="space-y-6 pb-8">
      {/* Executive Command Header */}
      <div className="relative overflow-hidden rounded-xl bg-[#09090B] text-white border border-white/10 p-5 sm:p-6 shadow-xl">
        <div className="absolute -top-20 -end-16 w-60 h-60 rounded-full bg-[#D4AF37]/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-20 -start-16 w-52 h-52 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E8C868] text-[10px] font-extrabold uppercase tracking-wider mb-2">
              <Sparkles className="h-3 w-3" />
              <span>{isAr ? 'نظام الجرد الذكي وحسابات الشركاء' : 'SMART MONTHLY AUDIT & PARTNER LEDGER'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              {isAr ? 'الجرد الشهري، رأس المال، الإعلانات والأرباح' : 'Smart Finance, Capital, Ads & Net Profit'}
            </h1>
            <p className="text-xs text-neutral-400 mt-1">
              {isAr
                ? 'سجّل كل ما يدفعه كل شريك (بضاعة، إعلانات ممولة، فلايرات شحن، مصاريف) مع حساب تلقائي لصافي الربح الحقيقي كل شهر'
                : 'Log partner payments (stock capital, paid ads, shipping flyers, expenses) with live monthly net profit & partner settlement'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#c5a02c] text-neutral-950 text-xs font-black cursor-pointer transition-colors shadow-sm"
            >
              <Plus className="h-4 w-4" />
              <span>
                {showForm
                  ? isAr ? 'إخفاء نموذج التسجيل' : 'Hide Entry Form'
                  : isAr ? 'تسجيل مصروف / رأس مال' : 'Add Entry'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleCopyMonthlyReport}
              disabled={!activeSummary}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer transition-colors disabled:opacity-50"
            >
              {copiedReport ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>
                {copiedReport
                  ? isAr ? 'تم نسخ تقرير الجرد ✓' : 'Report Copied ✓'
                  : isAr ? 'نسخ تقرير للواتساب' : 'Copy Audit Report'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{isAr ? 'طباعة' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={() => fetchFinance(selectedMonth)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث' : 'Sync'}</span>
            </button>
          </div>
        </div>

        {/* Month Navigation & Scope Bar */}
        <div className="relative z-10 mt-5 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md bg-white/10 p-0.5 border border-white/10">
              <button
                type="button"
                onClick={() => setScope('month')}
                className={`px-3 py-1.5 rounded text-xs font-extrabold transition-colors cursor-pointer ${
                  scope === 'month' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-300 hover:text-white'
                }`}
              >
                {isAr ? 'جرد الشهر المحدد' : 'Selected Month'}
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1.5 rounded text-xs font-extrabold transition-colors cursor-pointer ${
                  scope === 'all' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-300 hover:text-white'
                }`}
              >
                {isAr ? 'الإجمالي الكلي (كل الشهور)' : 'All-Time Total'}
              </button>
            </div>

            {scope === 'month' && (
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
                    onChange={(e) => {
                      if (e.target.value) setSelectedMonth(e.target.value);
                    }}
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
            )}

            {scope === 'month' && selectedMonth !== currentMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonth)}
                className="px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-bold text-[#E8C868] cursor-pointer"
              >
                {isAr ? 'العودة للشهر الحالي' : 'Back to Current Month'}
              </button>
            )}
          </div>

          <div className="text-xs font-bold text-neutral-300">
            {scope === 'all' ? (
              <span>
                {isAr
                  ? `إجمالي كل الفترات • ${data?.allEntries.length || 0} قيد مالي مسجل`
                  : `All-time ledger • ${data?.allEntries.length || 0} entries`}
              </span>
            ) : (
              <span>
                {formatMonthLabel(selectedMonth, locale)} •{' '}
                {isAr
                  ? `${data?.selectedMonthEntries.length || 0} قيد مسجل`
                  : `${data?.selectedMonthEntries.length || 0} entries`}
              </span>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-2">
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

      {/* QUICK SMART ENTRY FORM (Log Goods Capital, Ads, Flyers, Other Expenses + Partner Name in 3 Seconds) */}
      {showForm && (
        <form
          onSubmit={handleSubmitEntry}
          className="rounded-xl border-2 border-[#D4AF37]/40 bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs space-y-4 print:hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-md bg-[#D4AF37]/15 text-[#B59224] dark:text-[#E8C868] flex items-center justify-center">
                {editingEntryId ? <Edit3 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
                  {editingEntryId
                    ? isAr
                      ? 'تعديل القيد المالي'
                      : 'Edit Ledger Entry'
                    : isAr
                    ? 'تسجيل قيد جديد في الجرد (بضاعة • إعلانات • فلايرات • مصاريف)'
                    : 'Record New Financial Entry'}
                </h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {isAr
                    ? 'مثال: يوسف دفع 1000 ج بضاعة • عبد الرحمن دفع 1000 ج إعلانات ممولة'
                    : 'e.g. Youssef paid 1000 EGP for goods • Abdelrahman paid 1000 EGP for ads'}
                </p>
              </div>
            </div>
            {editingEntryId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-color)] text-xs font-bold text-red-600 hover:bg-red-500/10 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>{isAr ? 'إلغاء التعديل' : 'Cancel Edit'}</span>
              </button>
            )}
          </div>

          {/* 1. Category Selector Pills */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-[var(--text-main)] block">
              {isAr ? '1) نوع العملية / البند' : '1) Category'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {FINANCE_CATEGORY_KEYS.map((key) => {
                const meta = FINANCE_CATEGORIES[key];
                const selected = category === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategory(key)}
                    className={`p-2.5 rounded-lg border text-start transition-all cursor-pointer flex items-center gap-2 ${
                      selected
                        ? 'bg-neutral-950 text-white border-neutral-950 dark:bg-white dark:text-neutral-950 dark:border-white shadow-sm'
                        : 'bg-[var(--bg-secondary)]/60 text-[var(--text-main)] border-[var(--border-color)] hover:border-neutral-500'
                    }`}
                  >
                    <CategoryIcon
                      category={key}
                      className={`h-4 w-4 shrink-0 ${selected ? '' : meta.colorClass}`}
                    />
                    <span className="text-[11px] font-extrabold leading-tight">
                      {isAr ? meta.shortAr : meta.shortEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Main Inputs Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            {/* Paid By / Partner Name */}
            <div className="lg:col-span-3 space-y-1.5">
              <label className="text-xs font-extrabold text-[var(--text-main)] block">
                {category === 'partner_withdrawal'
                  ? isAr
                    ? '2) اسم الشريك المستلم *'
                    : '2) Partner Name *'
                  : isAr
                  ? '2) مين اللي دفع؟ (اسم الشخص) *'
                  : '2) Paid By (Person Name) *'}
              </label>
              <input
                type="text"
                required
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                placeholder={isAr ? 'مثال: يوسف / عبد الرحمن' : 'e.g. Youssef / Abdelrahman'}
                className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] text-xs font-bold focus:outline-none focus:border-neutral-900 dark:focus:border-white"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {partnerChips.slice(0, 6).map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setPaidBy(name)}
                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold border transition-colors cursor-pointer ${
                      paidBy.trim() === name
                        ? 'bg-neutral-950 text-white border-neutral-950 dark:bg-white dark:text-neutral-950'
                        : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>

            {/* Amount EGP */}
            <div className="lg:col-span-2 space-y-1.5">
              <label className="text-xs font-extrabold text-[var(--text-main)] block">
                {isAr ? '3) المبلغ (ج.م) *' : '3) Amount (EGP) *'}
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  lang="en"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(normalizeDigits(e.target.value))}
                  placeholder="1000"
                  className="w-full h-10 px-3 pe-11 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] font-mono font-black text-sm focus:outline-none focus:border-neutral-900 dark:focus:border-white"
                />
                <span className="absolute end-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[var(--text-secondary)]">
                  {isAr ? 'ج.م' : 'EGP'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {[500, 1000, 2000, 5000].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmountInput(String(v))}
                    className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border-color)] hover:text-[var(--text-main)] cursor-pointer"
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            {/* Description / Title */}
            <div className="lg:col-span-4 space-y-1.5">
              <label className="text-xs font-extrabold text-[var(--text-main)] block">
                {isAr ? '4) البيان / التفاصيل *' : '4) Description / Item *'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  isAr
                    ? `مثال: ${FINANCE_CATEGORIES[category].exampleAr}`
                    : `e.g. ${FINANCE_CATEGORIES[category].exampleEn}`
                }
                className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] text-xs font-bold focus:outline-none focus:border-neutral-900 dark:focus:border-white"
              />
              <div className="h-[22px] flex items-center text-[10px] text-[var(--text-secondary)] truncate">
                {isAr ? FINANCE_CATEGORIES[category].labelAr : FINANCE_CATEGORIES[category].labelEn}
              </div>
            </div>

            {/* Date */}
            <div className="lg:col-span-3 space-y-1.5">
              <label className="text-xs font-extrabold text-[var(--text-main)] block">
                {isAr ? '5) التاريخ' : '5) Date'}
              </label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] font-mono text-xs font-bold focus:outline-none focus:border-neutral-900 dark:focus:border-white"
              />
              <div className="h-[22px] flex items-center text-[10px] text-[var(--text-secondary)]">
                {isAr ? `يُسجّل تلقائياً في شهر: ${entryDate.slice(0, 7)}` : `Logged in month: ${entryDate.slice(0, 7)}`}
              </div>
            </div>
          </div>

          {/* 3. Payment Source + Optional Notes + Save CTA */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
            <div className="sm:col-span-4">
              <label className="text-[11px] font-bold text-[var(--text-secondary)] block mb-1">
                {isAr ? 'مصدر / طريقة الدفع' : 'Payment Source'}
              </label>
              <select
                value={paymentSource}
                onChange={(e) => setPaymentSource(e.target.value as FinancePaymentSource)}
                className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] text-xs font-bold"
              >
                {(Object.keys(PAYMENT_SOURCE_META) as FinancePaymentSource[]).map((k) => (
                  <option key={k} value={k}>
                    {isAr ? PAYMENT_SOURCE_META[k].ar : PAYMENT_SOURCE_META[k].en}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <label className="text-[11px] font-bold text-[var(--text-secondary)] block mb-1">
                {isAr ? 'ملاحظات إضافية (اختياري)' : 'Notes (Optional)'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={isAr ? 'رقم فاتورة، اسم المورد، تفاصيل الحملة...' : 'Invoice #, supplier, campaign details...'}
                className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] text-xs font-medium"
              />
            </div>

            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 px-4 rounded-md bg-neutral-950 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 shadow-sm"
              >
                <Check className="h-4 w-4" />
                <span>
                  {submitting
                    ? isAr ? 'جاري الحفظ...' : 'Saving...'
                    : editingEntryId
                    ? isAr ? 'حفظ التعديلات' : 'Save Changes'
                    : isAr ? 'إضافة إلى الجرد' : 'Add to Ledger'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* EXECUTIVE MONTHLY KPI SUMMARY CARDS (6 Cards) */}
      {activeSummary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {/* 1. True Final Net Profit */}
          <div
            className={`p-5 rounded-xl border-2 shadow-xs ${
              activeSummary.finalNetProfit >= 0
                ? 'border-emerald-500/45 bg-emerald-500/8 dark:bg-emerald-950/25'
                : 'border-red-500/45 bg-red-500/8 dark:bg-red-950/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[var(--text-main)]">
                {isAr ? 'صافي الربح النهائي الحقيقي' : 'True Final Net Profit'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black font-mono ${
                  activeSummary.finalNetProfit >= 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-red-600 text-white'
                }`}
              >
                {activeSummary.finalProfitMarginPct}%
              </span>
            </div>
            <p
              className={`text-2xl sm:text-3xl font-black font-mono mt-2 ${
                activeSummary.finalNetProfit >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatPrice(activeSummary.finalNetProfit, 'EGP', locale)}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] font-semibold mt-1.5 leading-relaxed">
              {isAr
                ? `مجمل ربح الطلبات (${activeSummary.grossOrderProfit.toLocaleString('en-US')}) − إعلانات ومصاريف (${activeSummary.operatingExpensesTotal.toLocaleString('en-US')})${activeSummary.extraIncome > 0 ? ` + إيراد إضافي (${activeSummary.extraIncome.toLocaleString('en-US')})` : ''}`
                : `Order profit (${activeSummary.grossOrderProfit.toLocaleString('en-US')}) − Ads & OpEx (${activeSummary.operatingExpensesTotal.toLocaleString('en-US')})`}
            </p>
          </div>

          {/* 2. Product Sales (Excl. Shipping) & Order Profit */}
          <div className="p-5 rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[var(--text-secondary)]">
                {isAr ? 'مبيعات المنتجات (بدون الشحن)' : 'Product Sales (Excl. Ship)'}
              </span>
              <TrendingUp className="h-4 w-4 text-sky-500" />
            </div>
            <p className="text-2xl font-black font-mono text-[var(--text-main)] mt-2">
              {formatPrice(activeSummary.productSales, 'EGP', locale)}
            </p>
            <div className="mt-1.5 space-y-0.5 text-[11px] text-[var(--text-secondary)] font-semibold">
              <div className="flex justify-between">
                <span>{isAr ? 'تكلفة البضاعة المباعة (COGS):' : 'Sold Goods Cost:'}</span>
                <span className="font-mono font-bold text-[var(--text-main)]">
                  {formatPrice(activeSummary.cogsTotal, 'EGP', locale)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>{isAr ? 'مجمل ربح المبيعات (قبل الإعلانات):' : 'Gross Order Profit:'}</span>
                <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                  {formatPrice(activeSummary.grossOrderProfit, 'EGP', locale)}
                </span>
              </div>
              <div className="text-[10px] text-[var(--text-secondary)]/80 pt-0.5">
                {isAr
                  ? `${activeSummary.ordersCount} طلب (${activeSummary.itemsSold} قطعة) • شحن منفصل: ${activeSummary.shippingFeesTotal.toLocaleString('en-US')} ج.م`
                  : `${activeSummary.ordersCount} orders (${activeSummary.itemsSold} pcs) • Ship excl: ${activeSummary.shippingFeesTotal.toLocaleString('en-US')} EGP`}
              </div>
            </div>
          </div>

          {/* 3. Product Capital Paid (Goods Purchases) */}
          <div className="p-5 rounded-xl border border-indigo-500/30 bg-[var(--card-bg)] shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                {isAr ? 'رأس المال المدفوع في البضاعة' : 'Product Capital / Goods Paid'}
              </span>
              <Package className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="text-2xl font-black font-mono text-[var(--text-main)] mt-2">
              {formatPrice(activeSummary.capitalGoodsSpent, 'EGP', locale)}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] font-semibold mt-1.5">
              {isAr
                ? `قيمة المخزون المتبقي بالموقع بالتكلفة: ${formatPrice(data?.warehouseInventory.inventoryCostValue || 0, 'EGP', locale)}`
                : `Current stock value at cost: ${formatPrice(data?.warehouseInventory.inventoryCostValue || 0, 'EGP', locale)}`}
            </p>
          </div>

          {/* 4. Paid Ads Spend + ROAS */}
          <div className="p-5 rounded-xl border border-rose-500/30 bg-[var(--card-bg)] shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-rose-700 dark:text-rose-300">
                {isAr ? 'فلوس الإعلانات الممولة' : 'Paid Advertising Spend'}
              </span>
              <Megaphone className="h-4 w-4 text-rose-500" />
            </div>
            <p className="text-2xl font-black font-mono text-[var(--text-main)] mt-2">
              {formatPrice(activeSummary.adsSpent, 'EGP', locale)}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] font-semibold mt-1.5">
              {activeSummary.adsSpent > 0 ? (
                isAr ? (
                  <>
                    عائد الإعلانات (ROAS):{' '}
                    <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                      {activeSummary.roas}x
                    </strong>{' '}
                    مبيعات لكل جنيه إعلان
                  </>
                ) : (
                  <>
                    Ad ROAS: <strong className="font-mono text-emerald-600">{activeSummary.roas}x</strong>
                  </>
                )
              ) : isAr ? (
                'لم تُسجّل مصاريف إعلانات في هذه الفترة بعد'
              ) : (
                'No ad spend logged for this period'
              )}
            </p>
          </div>

          {/* 5. Shipping Flyers + Other Expenses */}
          <div className="p-5 rounded-xl border border-amber-500/30 bg-[var(--card-bg)] shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-amber-700 dark:text-amber-300">
                {isAr ? 'فلايرات الشحن ومصاريف أخرى' : 'Flyers & Other Expenses'}
              </span>
              <Box className="h-4 w-4 text-amber-500" />
            </div>
            <p className="text-2xl font-black font-mono text-[var(--text-main)] mt-2">
              {formatPrice(
                activeSummary.packagingFlyersSpent + activeSummary.otherExpensesSpent,
                'EGP',
                locale
              )}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-secondary)] font-semibold">
              <span>
                {isAr ? 'فلايرات وتغليف:' : 'Flyers:'}{' '}
                <strong className="font-mono text-[var(--text-main)]">
                  {activeSummary.packagingFlyersSpent.toLocaleString('en-US')}
                </strong>
              </span>
              <span>
                {isAr ? 'مصاريف أخرى:' : 'Other:'}{' '}
                <strong className="font-mono text-[var(--text-main)]">
                  {activeSummary.otherExpensesSpent.toLocaleString('en-US')}
                </strong>
              </span>
            </div>
          </div>

          {/* 6. Total Cash Out & Real Cash Flow */}
          <div className="p-5 rounded-xl border border-[var(--border-color)] bg-neutral-950 text-white dark:bg-[#111114] shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-neutral-300">
                {isAr ? 'إجمالي المنصرف وجرد الكاش' : 'Total Spent & Cash Flow'}
              </span>
              <Wallet className="h-4 w-4 text-[#E8C868]" />
            </div>
            <p className="text-2xl font-black font-mono text-white mt-2">
              {formatPrice(activeSummary.totalCashSpent, 'EGP', locale)}
            </p>
            <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold">
              <span className="text-neutral-400">{isAr ? 'صافي الكاش (داخل − خارج):' : 'Net Cash Flow:'}</span>
              <span
                className={`font-mono ${
                  activeSummary.realCashFlow >= 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {activeSummary.realCashFlow >= 0 ? '+' : ''}
                {formatPrice(activeSummary.realCashFlow, 'EGP', locale)}
              </span>
            </div>
            {activeSummary.partnerWithdrawals > 0 && (
              <div className="text-[10px] text-purple-300 font-semibold mt-0.5">
                {isAr
                  ? `مسحوبات شركاء: ${formatPrice(activeSummary.partnerWithdrawals, 'EGP', locale)}`
                  : `Partner draws: ${formatPrice(activeSummary.partnerWithdrawals, 'EGP', locale)}`}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SMART PARTNER ACCOUNTS & FAIR SETTLEMENT SECTION */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#D4AF37]" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
                {isAr ? 'كشف حسابات الشركاء — من دفع كم؟' : 'Partner Contributions & Accounts'}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? 'اضغط على بطاقة أي شخص لفلترة كل مصروفاته بالأسفل'
                  : 'Click any partner card to filter their transactions below'}
              </p>
            </div>
          </div>

          {partnerFilter && (
            <button
              type="button"
              onClick={() => setPartnerFilter('')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-neutral-900 text-white dark:bg-white dark:text-black text-[11px] font-extrabold cursor-pointer self-start"
            >
              <X className="h-3.5 w-3.5" />
              <span>
                {isAr ? `إلغاء فلتر: ${partnerFilter}` : `Clear partner: ${partnerFilter}`}
              </span>
            </button>
          )}
        </div>

        {activePartners.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
            {isAr
              ? 'لم يتم تسجيل أي مدفوعات للشركاء في هذه الفترة بعد — أضف أول قيد بالأعلى (مثلاً: يوسف دفع 1000 ج بضاعة).'
              : 'No partner entries recorded for this period yet — add your first entry above.'}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {activePartners.map((partner) => {
                const isSelected = partnerFilter.toLowerCase() === partner.name.toLowerCase();
                return (
                  <button
                    key={partner.name}
                    type="button"
                    onClick={() =>
                      setPartnerFilter((prev) =>
                        prev.toLowerCase() === partner.name.toLowerCase() ? '' : partner.name
                      )
                    }
                    className={`p-4 rounded-xl border text-start transition-all cursor-pointer space-y-3 ${
                      isSelected
                        ? 'border-neutral-950 dark:border-white bg-neutral-950/5 dark:bg-white/5 ring-2 ring-[#D4AF37]/50'
                        : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/40 hover:border-[#D4AF37]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-neutral-950 text-[#E8C868] dark:bg-white dark:text-neutral-950 font-black text-sm flex items-center justify-center shrink-0">
                          {partner.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-black text-sm text-[var(--text-main)] truncate">
                            {partner.name}
                          </p>
                          <p className="text-[10px] text-[var(--text-secondary)] font-bold">
                            {partner.entriesCount} {isAr ? 'عملية مسجلة' : 'entries'}
                          </p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/15 text-[#9A7A14] dark:text-[#E8C868] text-[11px] font-black font-mono shrink-0">
                        {partner.contributionSharePct}%
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div className="p-2 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)]">
                        <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold block">
                          {isAr ? 'بضاعة ورأس مال' : 'Goods Capital'}
                        </span>
                        <strong className="font-mono font-extrabold text-[var(--text-main)]">
                          {formatPrice(partner.capitalGoods, 'EGP', locale)}
                        </strong>
                      </div>
                      <div className="p-2 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)]">
                        <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold block">
                          {isAr ? 'إعلانات ممولة' : 'Paid Ads'}
                        </span>
                        <strong className="font-mono font-extrabold text-[var(--text-main)]">
                          {formatPrice(partner.ads, 'EGP', locale)}
                        </strong>
                      </div>
                      <div className="p-2 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)]">
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold block">
                          {isAr ? 'فلايرات وتغليف' : 'Flyers'}
                        </span>
                        <strong className="font-mono font-extrabold text-[var(--text-main)]">
                          {formatPrice(partner.packagingFlyers, 'EGP', locale)}
                        </strong>
                      </div>
                      <div className="p-2 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)]">
                        <span className="text-[10px] text-slate-600 dark:text-slate-400 font-bold block">
                          {isAr ? 'مصاريف أخرى' : 'Other'}
                        </span>
                        <strong className="font-mono font-extrabold text-[var(--text-main)]">
                          {formatPrice(partner.otherExpenses, 'EGP', locale)}
                        </strong>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--text-secondary)]">
                        {isAr ? 'إجمالي ما دفعه:' : 'Total Paid:'}
                      </span>
                      <span className="font-mono font-black text-sm text-[var(--text-main)]">
                        {formatPrice(partner.totalContributed, 'EGP', locale)}
                      </span>
                    </div>

                    {partner.withdrawals > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-purple-600 dark:text-purple-400 font-bold">
                        <span>{isAr ? 'مسحوبات / استرداد:' : 'Withdrawals:'}</span>
                        <span className="font-mono">
                          -{formatPrice(partner.withdrawals, 'EGP', locale)} ({isAr ? 'صافي:' : 'Net:'}{' '}
                          {formatPrice(partner.netBalance, 'EGP', locale)})
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Smart Fair Settlement Box when 2+ partners exist */}
            {partnerSettlement && (
              <div className="p-4 rounded-lg bg-[var(--bg-secondary)]/80 border border-[var(--border-color)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-main)]">
                    <Scale className="h-4 w-4 text-[#D4AF37]" />
                    <span>
                      {isAr
                        ? `التسوية الذكية بين ${partnerSettlement.count} شركاء (بالتساوي)`
                        : `Smart Equal Settlement (${partnerSettlement.count} Partners)`}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-[var(--text-secondary)] flex flex-wrap gap-3">
                    <span>
                      {isAr ? 'المتوسط العادل لكل شريك:' : 'Fair avg paid/partner:'}{' '}
                      <strong className="font-mono text-[var(--text-main)]">
                        {formatPrice(partnerSettlement.avgPerPartner, 'EGP', locale)}
                      </strong>
                    </span>
                    <span>
                      {isAr ? 'نصيب كل شريك من صافي الربح:' : 'Equal net profit share:'}{' '}
                      <strong
                        className={`font-mono ${
                          partnerSettlement.profitPerPartner >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-500'
                        }`}
                      >
                        {formatPrice(partnerSettlement.profitPerPartner, 'EGP', locale)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {partnerSettlement.rows.map((r) => (
                    <div
                      key={r.name}
                      className={`px-3 py-1.5 rounded-md border text-[11px] font-extrabold flex items-center gap-2 ${
                        r.diffFromAvg > 0
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : r.diffFromAvg < 0
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300'
                          : 'bg-[var(--card-bg)] border-[var(--border-color)] text-[var(--text-main)]'
                      }`}
                    >
                      <span>{r.name}:</span>
                      <span className="font-mono">
                        {r.diffFromAvg > 0
                          ? isAr
                            ? `دافع زيادة +${r.diffFromAvg.toLocaleString('en-US')} ج.م`
                            : `Overpaid +${r.diffFromAvg.toLocaleString('en-US')} EGP`
                          : r.diffFromAvg < 0
                          ? isAr
                            ? `عليه فرق ${Math.abs(r.diffFromAvg).toLocaleString('en-US')} ج.م`
                            : `Owes ${Math.abs(r.diffFromAvg).toLocaleString('en-US')} EGP`
                          : isAr
                          ? 'متعادل 0 ج.م ✓'
                          : 'Balanced 0 EGP ✓'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* LIVE WAREHOUSE STOCK VALUATION STRIP + 12-MONTH COMPARISON CHART */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 12-Month Audit Bar Chart */}
        <div className="lg:col-span-8 rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
                {isAr ? 'مقارنة الأداء الشهري (آخر 12 شهراً)' : 'Monthly Performance Comparison (12 Months)'}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? 'اضغط على أي شهر لمراجعة جرده ومصروفاته وأرباحه بالتفصيل'
                  : 'Click any month column to inspect its full audit'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-bold">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" />
                {isAr ? 'مبيعات' : 'Sales'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
                {isAr ? 'مصروفات' : 'Spent'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                {isAr ? 'صافي ربح' : 'Net Profit'}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[560px] grid grid-cols-12 gap-1.5 items-end h-44 pt-4">
              {(data?.monthlySeries || []).map((m) => {
                const isSelected = scope === 'month' && m.month === selectedMonth;
                const salesH = Math.max(4, Math.round((m.productSales / maxChartVal) * 100));
                const spentH = Math.max(4, Math.round((m.totalCashSpent / maxChartVal) * 100));
                const profitH = Math.max(4, Math.round((Math.abs(m.finalNetProfit) / maxChartVal) * 100));
                const shortMonth = m.month.slice(5);
                return (
                  <button
                    key={m.month}
                    type="button"
                    onClick={() => {
                      setScope('month');
                      setSelectedMonth(m.month);
                    }}
                    title={`${m.month} | ${isAr ? 'مبيعات' : 'Sales'}: ${m.productSales} | ${isAr ? 'منصرف' : 'Spent'}: ${m.totalCashSpent} | ${isAr ? 'ربح' : 'Profit'}: ${m.finalNetProfit}`}
                    className={`flex flex-col items-center justify-end h-full p-1 rounded-md transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#D4AF37]/15 ring-1 ring-[#D4AF37]'
                        : 'hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <div className="w-full flex-1 flex items-end justify-center gap-0.5">
                      <div
                        className="w-2 rounded-t bg-sky-500/85 transition-all"
                        style={{ height: `${m.productSales > 0 ? salesH : 2}%` }}
                      />
                      <div
                        className="w-2 rounded-t bg-rose-500/85 transition-all"
                        style={{ height: `${m.totalCashSpent > 0 ? spentH : 2}%` }}
                      />
                      <div
                        className={`w-2 rounded-t transition-all ${
                          m.finalNetProfit >= 0 ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                        style={{ height: `${m.finalNetProfit !== 0 ? profitH : 2}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-mono mt-1.5 ${
                        isSelected ? 'font-black text-[var(--text-main)]' : 'font-bold text-[var(--text-secondary)]'
                      }`}
                    >
                      {shortMonth}/{m.month.slice(2, 4)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Warehouse Inventory Card */}
        <div className="lg:col-span-4 rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Warehouse className="h-5 w-5 text-indigo-500" />
              <div>
                <h2 className="text-sm font-extrabold text-[var(--text-main)]">
                  {isAr ? 'جرد المخزون الحالي بالموقع' : 'Live Warehouse Stock Audit'}
                </h2>
                <p className="text-[10px] text-[var(--text-secondary)]">
                  {isAr ? 'محسوب تلقائياً من كمية وتكلفة كل منتج' : 'Auto-calculated from product stock & cost'}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--bg-secondary)]/70">
              <span className="text-[var(--text-secondary)] font-semibold">
                {isAr ? 'إجمالي المنتجات والقطع المتاحة:' : 'Products & Units in Stock:'}
              </span>
              <strong className="font-mono font-black text-[var(--text-main)]">
                {(data?.warehouseInventory.totalProducts || 0).toLocaleString(numLocale)} •{' '}
                {(data?.warehouseInventory.totalUnitsInStock || 0).toLocaleString(numLocale)}{' '}
                {isAr ? 'قطعة' : 'pcs'}
              </strong>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-indigo-500/8 border border-indigo-500/20">
              <span className="text-indigo-700 dark:text-indigo-300 font-bold">
                {isAr ? 'قيمة البضاعة بالتكلفة (رأس المال):' : 'Inventory Cost Value:'}
              </span>
              <strong className="font-mono font-black text-indigo-700 dark:text-indigo-300">
                {formatPrice(data?.warehouseInventory.inventoryCostValue || 0, 'EGP', locale)}
              </strong>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--bg-secondary)]/70">
              <span className="text-[var(--text-secondary)] font-semibold">
                {isAr ? 'القيمة البيعية المتوقعة للمخزون:' : 'Expected Retail Value:'}
              </span>
              <strong className="font-mono font-black text-[var(--text-main)]">
                {formatPrice(data?.warehouseInventory.inventoryRetailValue || 0, 'EGP', locale)}
              </strong>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-emerald-500/8 border border-emerald-500/20">
              <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                {isAr ? 'الربح المتوقع عند بيع المخزون:' : 'Projected Stock Profit:'}
              </span>
              <strong className="font-mono font-black text-emerald-700 dark:text-emerald-300">
                {formatPrice(data?.warehouseInventory.expectedInventoryProfit || 0, 'EGP', locale)}
              </strong>
            </div>
          </div>

          {(data?.warehouseInventory.productsMissingCost || 0) > 0 && (
            <Link
              href={`/${locale}/admin/products`}
              className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] font-bold flex items-center justify-between gap-2 hover:bg-amber-500/15 transition-colors"
            >
              <span>
                {isAr
                  ? `تنبيه: ${data?.warehouseInventory.productsMissingCost} منتج بدون سعر تكلفة`
                  : `Note: ${data?.warehouseInventory.productsMissingCost} products missing cost price`}
              </span>
              <span className="underline shrink-0">{isAr ? 'تعديل' : 'Edit'}</span>
            </Link>
          )}
        </div>
      </div>

      {/* DETAILED TRANSACTIONS LEDGER TABLE + FILTERS */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-color)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-main)]">
                {isAr
                  ? `سجل الجرد والقيود المالية (${filteredEntries.length})`
                  : `Financial Ledger Entries (${filteredEntries.length})`}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? `إجمالي القيود المعروضة: ${formatPrice(filteredTotalAmount, 'EGP', locale)}`
                  : `Sum of displayed entries: ${formatPrice(filteredTotalAmount, 'EGP', locale)}`}
              </p>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 print:hidden">
            <div className="sm:col-span-5 relative">
              <Search className="h-4 w-4 text-[var(--text-secondary)] absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'بحث بالبيان، اسم الشريك، الملاحظات...' : 'Search description, partner, notes...'}
                className="w-full h-9 ps-9 pe-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold text-[var(--text-main)]"
              />
            </div>

            <div className="sm:col-span-4">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
              >
                <option value="">{isAr ? 'كل البنود والتصنيفات' : 'All Categories'}</option>
                {FINANCE_CATEGORY_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {isAr ? FINANCE_CATEGORIES[k].labelAr : FINANCE_CATEGORIES[k].labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <select
                value={partnerFilter}
                onChange={(e) => setPartnerFilter(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
              >
                <option value="">{isAr ? 'كل الشركاء والأشخاص' : 'All Partners'}</option>
                {(data?.knownPartners || []).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {loading && !data ? (
          <div className="p-12 text-center text-xs text-[var(--text-secondary)]">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" />
            <span>{isAr ? 'جاري تحميل سجل الجرد...' : 'Loading ledger...'}</span>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Filter className="h-8 w-8 mx-auto text-[var(--text-secondary)] opacity-35" />
            <p className="text-sm font-bold text-[var(--text-main)]">
              {isAr ? 'لا توجد قيود مالية في هذا العرض' : 'No ledger entries in this view'}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr
                ? 'استخدم نموذج التسجيل بالأعلى لإضافة رأس مال البضاعة أو الإعلانات أو الفلايرات.'
                : 'Use the form above to record stock capital, ads, flyers, or other expenses.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[var(--border-color)]">
              {filteredEntries.map((entry) => {
                const meta = FINANCE_CATEGORIES[entry.category];
                return (
                  <div key={entry.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold ${meta.badgeClass}`}
                        >
                          <CategoryIcon category={entry.category} className="h-3 w-3" />
                          {isAr ? meta.shortAr : meta.shortEn}
                        </span>
                        <p className="text-sm font-extrabold text-[var(--text-main)]">{entry.title}</p>
                        <p className="text-[11px] text-[var(--text-secondary)] font-semibold">
                          {isAr ? 'بواسطة:' : 'By:'}{' '}
                          <strong className="text-[var(--text-main)]">{entry.paidBy}</strong> •{' '}
                          <span className="font-mono">{entry.date}</span>
                        </p>
                        {entry.notes && (
                          <p className="text-[11px] text-[var(--text-secondary)]">{entry.notes}</p>
                        )}
                      </div>
                      <div className="text-end shrink-0">
                        <span
                          className={`font-mono font-black text-sm block ${
                            entry.category === 'extra_income'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-[var(--text-main)]'
                          }`}
                        >
                          {entry.category === 'extra_income' ? '+' : ''}
                          {formatPrice(entry.amount, 'EGP', locale)}
                        </span>
                        <span className="text-[10px] text-[var(--text-secondary)]">
                          {isAr
                            ? PAYMENT_SOURCE_META[entry.paymentSource]?.ar
                            : PAYMENT_SOURCE_META[entry.paymentSource]?.en}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1 print:hidden">
                      <button
                        type="button"
                        onClick={() => openPinModal('edit', entry)}
                        className="px-2.5 py-1 rounded border border-[var(--border-color)] text-[11px] font-bold text-[var(--text-main)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Lock className="h-3 w-3 text-[#D4AF37]" />
                        <span>{isAr ? 'تعديل' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === entry.id}
                        onClick={() => openPinModal('delete', entry)}
                        className="px-2.5 py-1 rounded border border-red-300 dark:border-red-900 bg-red-500/10 text-red-600 dark:text-red-400 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{isAr ? 'حذف' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                  <tr>
                    <th className="py-3 px-4 text-start font-bold">{isAr ? 'التاريخ' : 'Date'}</th>
                    <th className="py-3 px-4 text-start font-bold">{isAr ? 'البند / التصنيف' : 'Category'}</th>
                    <th className="py-3 px-4 text-start font-bold">{isAr ? 'البيان والتفاصيل' : 'Description'}</th>
                    <th className="py-3 px-4 text-start font-bold">{isAr ? 'الشخص (الشريك)' : 'Paid By'}</th>
                    <th className="py-3 px-4 text-start font-bold">{isAr ? 'طريقة الدفع' : 'Source'}</th>
                    <th className="py-3 px-4 text-start font-bold">{isAr ? 'المبلغ' : 'Amount'}</th>
                    <th className="py-3 px-4 text-end font-bold print:hidden">{isAr ? 'إجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {filteredEntries.map((entry) => {
                    const meta = FINANCE_CATEGORIES[entry.category];
                    return (
                      <tr key={entry.id} className="hover:bg-[var(--bg-secondary)]/50 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-[var(--text-secondary)] whitespace-nowrap">
                          {entry.date}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-extrabold ${meta.badgeClass}`}
                          >
                            <CategoryIcon category={entry.category} className="h-3.5 w-3.5" />
                            {isAr ? meta.shortAr : meta.shortEn}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-[var(--text-main)]">{entry.title}</div>
                          {entry.notes && (
                            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                              {entry.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setPartnerFilter(entry.paidBy)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] font-extrabold text-[var(--text-main)] hover:border-[#D4AF37] cursor-pointer"
                          >
                            <span className="w-4 h-4 rounded-full bg-neutral-950 text-[#E8C868] dark:bg-white dark:text-black text-[9px] flex items-center justify-center">
                              {entry.paidBy.charAt(0).toUpperCase()}
                            </span>
                            <span>{entry.paidBy}</span>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-[var(--text-secondary)] whitespace-nowrap">
                          {isAr
                            ? PAYMENT_SOURCE_META[entry.paymentSource]?.ar
                            : PAYMENT_SOURCE_META[entry.paymentSource]?.en}
                        </td>
                        <td className="py-3 px-4 font-mono font-black text-sm whitespace-nowrap">
                          <span
                            className={
                              entry.category === 'extra_income'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-[var(--text-main)]'
                            }
                          >
                            {entry.category === 'extra_income' ? '+' : ''}
                            {formatPrice(entry.amount, 'EGP', locale)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap print:hidden">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openPinModal('edit', entry)}
                              className="p-1.5 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                              title={isAr ? 'تعديل (يتطلب الرقم السري)' : 'Edit (PIN required)'}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === entry.id}
                              onClick={() => openPinModal('delete', entry)}
                              className="p-1.5 rounded border border-red-200 dark:border-red-900/60 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white cursor-pointer disabled:opacity-40"
                              title={isAr ? 'حذف (يتطلب الرقم السري)' : 'Delete (PIN required)'}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      {/* PIN PROTECTION MODAL FOR EDITING OR DELETING LEDGER ENTRIES */}
      {pinModalAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 sm:p-5 border-b border-[var(--border-color)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    pinModalAction.mode === 'delete'
                      ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                      : 'bg-[#D4AF37]/15 text-[#9A7A14] dark:text-[#E8C868]'
                  }`}
                >
                  <Lock className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-black">
                    {pinModalAction.mode === 'delete'
                      ? isAr
                        ? 'تأكيد حذف القيد بالرقم السري'
                        : 'Confirm Entry Deletion (PIN Required)'
                      : isAr
                      ? 'تأكيد تعديل القيد بالرقم السري'
                      : 'Unlock Entry Editing (PIN Required)'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {isAr
                      ? 'أدخل الرقم السري الخاص بنظام الجرد للمتابعة'
                      : 'Enter the ledger security PIN to proceed'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPinModalAction(null)}
                className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPinAction} className="p-4 sm:p-5 space-y-4">
              {/* Target Entry Summary */}
              <div className="p-3 rounded-lg bg-[var(--bg-secondary)]/80 border border-[var(--border-color)] text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[var(--text-main)] truncate">
                    {pinModalAction.entry.title}
                  </span>
                  <span className="font-mono font-black text-sm shrink-0">
                    {formatPrice(pinModalAction.entry.amount, 'EGP', locale)}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between">
                  <span>
                    {isAr ? 'بواسطة:' : 'By:'} <strong>{pinModalAction.entry.paidBy}</strong>
                  </span>
                  <span className="font-mono">{pinModalAction.entry.date}</span>
                </div>
              </div>

              {/* PIN Input */}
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
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-main)] cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {pinError && (
                  <p className="text-xs font-extrabold text-red-600 dark:text-red-400 flex items-center gap-1.5 pt-0.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{pinError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPinModalAction(null)}
                  className="h-10 px-4 rounded-md border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={verifyingPin}
                  className={`h-10 px-5 rounded-md text-xs font-black text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    pinModalAction.mode === 'delete'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-neutral-950 hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>
                    {verifyingPin
                      ? isAr ? 'جاري التحقق...' : 'Verifying...'
                      : pinModalAction.mode === 'delete'
                      ? isAr ? 'تأكيد الحذف نهائياً' : 'Confirm Delete'
                      : isAr ? 'فتح للتعديل' : 'Unlock & Edit'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
