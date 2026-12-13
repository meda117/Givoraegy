'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Wallet,
  Plus,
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
  UserPlus,
  Banknote,
  Calculator,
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

interface FinanceApiResponse {
  success: boolean;
  todayDate: string;
  currentMonth: string;
  selectedMonth: string;
  selectedMonthSummary: MonthlyAuditBucket;
  monthlySeries: MonthlyAuditBucket[];
  selectedMonthEntries: FinanceEntry[];
  configuredPartners: string[];
  hasPartnersConfig?: boolean;
  knownPartners: string[];
  savedMonthIncome: SavedMonthIncome;
  monthlyIncomeMap: Record<string, SavedMonthIncome>;
}

type PinAction =
  | { kind: 'edit_entry'; entry: FinanceEntry }
  | { kind: 'delete_entry'; entry: FinanceEntry }
  | { kind: 'remove_partner'; partnerName: string }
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

  // 1. Partners Management State
  const [newPartnerName, setNewPartnerName] = useState('');
  const [savingPartners, setSavingPartners] = useState(false);

  // 2. Three Simple Section Add-Forms State
  // Section A: Goods / Capital (البضاعة ورأس المال)
  const [goodsPartner, setGoodsPartner] = useState('');
  const [goodsAmount, setGoodsAmount] = useState('');
  const [goodsTitle, setGoodsTitle] = useState('');
  const [savingGoods, setSavingGoods] = useState(false);

  // Section B: Paid Ads (الإعلانات الممولة)
  const [adsPartner, setAdsPartner] = useState('');
  const [adsAmount, setAdsAmount] = useState('');
  const [adsTitle, setAdsTitle] = useState('');
  const [savingAds, setSavingAds] = useState(false);

  // Section C: General Expenses (المصروفات - فلايرات، تغليف، وغيرها)
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expPartner, setExpPartner] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // 3. Monthly Income State (إجمالي الدخل الشهري)
  const [incomeInput, setIncomeInput] = useState('');
  const [savingIncome, setSavingIncome] = useState(false);

  // 4. PIN Protection Modal State (442001 required for edit/delete)
  const [pinAction, setPinAction] = useState<PinAction | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);

  // 5. Edit Entry Modal State (opens ONLY after PIN is verified!)
  const [editingEntry, setEditingEntry] = useState<{
    entry: FinanceEntry;
    pin: string;
    title: string;
    amount: string;
    paidBy: string;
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
        const savedInc = json.savedMonthIncome?.monthlyIncome || 0;
        setIncomeInput(savedInc > 0 ? String(savedInc) : '');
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

  // Active Partners List:
  // Once partners have been saved in finance_settings/partners (even if empty []),
  // ALWAYS respect configuredPartners strictly so deleted partners NEVER reappear!
  const partners = useMemo(() => {
    if (data?.hasPartnersConfig) {
      return data.configuredPartners || [];
    }
    if (data?.configuredPartners && data.configuredPartners.length > 0) {
      return data.configuredPartners;
    }
    if (data?.knownPartners && data.knownPartners.length > 0) {
      return data.knownPartners;
    }
    return [];
  }, [data]);

  // Keep selected partner in forms synced with active partners list
  useEffect(() => {
    if (partners.length > 0) {
      if (!goodsPartner || !partners.includes(goodsPartner)) setGoodsPartner(partners[0]);
      if (!adsPartner || !partners.includes(adsPartner)) setAdsPartner(partners[0]);
      if (
        !expPartner ||
        (expPartner !== (isAr ? 'خزنة المتجر' : 'Store Safe') && !partners.includes(expPartner))
      ) {
        setExpPartner(partners[0]);
      }
    } else {
      setGoodsPartner('');
      setAdsPartner('');
      setExpPartner('');
    }
  }, [partners, isAr]);

  // Split Selected Month Entries cleanly into the 3 requested buckets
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

  // Totals for the selected month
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
  const totalAllSpent = useMemo(
    () => roundMoney(totalGoods + totalAds + totalExpenses),
    [totalGoods, totalAds, totalExpenses]
  );

  // Live Draft Monthly Income for real-time calculation
  const draftIncomeNum = useMemo(() => {
    const n = parseFloat(normalizeDigits(incomeInput));
    return Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0;
  }, [incomeInput]);

  const savedMonthlyIncome = data?.savedMonthIncome?.monthlyIncome || 0;
  const activeMonthlyIncome = draftIncomeNum;
  const netProfit = useMemo(
    () => roundMoney(activeMonthlyIncome - totalAllSpent),
    [activeMonthlyIncome, totalAllSpent]
  );

  const partnersCount = Math.max(1, partners.length);
  const perPartnerExpenseShare = useMemo(
    () => roundMoney(totalAllSpent / partnersCount),
    [totalAllSpent, partnersCount]
  );
  const perPartnerProfitShare = useMemo(
    () => roundMoney(netProfit / partnersCount),
    [netProfit, partnersCount]
  );

  // Per-Partner Detailed Breakdown (includes ALL configured partners + any extra payer name in this month's entries)
  const partnerBreakdowns = useMemo(() => {
    const allNames: string[] = [...partners];
    const lowerSet = new Set(allNames.map((n) => n.toLowerCase()));
    for (const e of [...goodsEntries, ...adsEntries, ...expenseEntries]) {
      const p = (e.paidBy || '').trim();
      if (p && !lowerSet.has(p.toLowerCase())) {
        lowerSet.add(p.toLowerCase());
        allNames.push(p);
      }
    }

    return allNames.map((name) => {
      const lc = name.toLowerCase();
      const goods = roundMoney(
        goodsEntries
          .filter((e) => e.paidBy.trim().toLowerCase() === lc)
          .reduce((s, e) => s + e.amount, 0)
      );
      const ads = roundMoney(
        adsEntries
          .filter((e) => e.paidBy.trim().toLowerCase() === lc)
          .reduce((s, e) => s + e.amount, 0)
      );
      const expenses = roundMoney(
        expenseEntries
          .filter((e) => e.paidBy.trim().toLowerCase() === lc)
          .reduce((s, e) => s + e.amount, 0)
      );
      const totalPaid = roundMoney(goods + ads + expenses);
      const isConfiguredPartner = partners.some((p) => p.toLowerCase() === lc);
      const expenseShare = isConfiguredPartner ? perPartnerExpenseShare : 0;
      const expenseDiff = roundMoney(totalPaid - expenseShare);
      const profitShare = isConfiguredPartner ? perPartnerProfitShare : 0;
      const finalPayout = roundMoney(totalPaid + profitShare);

      return {
        name,
        isConfiguredPartner,
        goods,
        ads,
        expenses,
        totalPaid,
        expenseShare,
        expenseDiff,
        profitShare,
        finalPayout,
      };
    });
  }, [
    partners,
    goodsEntries,
    adsEntries,
    expenseEntries,
    perPartnerExpenseShare,
    perPartnerProfitShare,
  ]);

  // Helper: default date inside selected month
  const defaultEntryDate =
    selectedMonth === currentMonth ? todayCairo : `${selectedMonth}-01`;

  // Save Partners List (Add partner without PIN; Remove partner triggers PIN modal)
  const handleAddPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPartnerName.trim();
    if (!clean) return;
    if (partners.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      alert(isAr ? 'هذا الشريك مضاف بالفعل' : 'Partner already exists');
      return;
    }

    const nextPartners = [...partners, clean];
    setSavingPartners(true);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/finance', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'save_partners', partners: nextPartners }),
      });
      if (!res.ok) {
        const targetDb = adminAuth.currentUser ? adminClientDb : db;
        await setDoc(
          doc(targetDb, COLLECTIONS.FINANCE_SETTINGS, 'partners'),
          { partners: nextPartners, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      }
      setNewPartnerName('');
      showToast(isAr ? `تمت إضافة الشريك «${clean}» بنجاح ✓` : `Added partner "${clean}" ✓`);
      await fetchFinance(selectedMonth);
    } catch (err: any) {
      alert(err?.message || 'Failed to add partner');
    } finally {
      setSavingPartners(false);
    }
  };

  // Add Entry Helper for any of the 3 sections
  const createQuickEntry = async (opts: {
    category: FinanceEntryCategory;
    paidBy: string;
    amountStr: string;
    title: string;
    defaultTitle: string;
    onSuccess: () => void;
    setBusy: (b: boolean) => void;
  }) => {
    const num = parseFloat(normalizeDigits(opts.amountStr));
    const payer = opts.paidBy.trim();
    const cleanTitle = opts.title.trim() || opts.defaultTitle;

    if (!Number.isFinite(num) || num <= 0) {
      alert(isAr ? 'اكتب المبلغ بالجنيه بشكل صحيح' : 'Please enter a valid amount');
      return;
    }
    if (!payer) {
      alert(isAr ? 'اكتب أو اختر اسم الشخص اللي دفع' : 'Please enter or select who paid');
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
        paidBy: payer,
        paymentSource: 'personal',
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
          ? `تم التسجيل بنجاح ✓ (${payer} — ${roundMoney(num).toLocaleString('en-US')} ج.م)`
          : `Saved ✓ (${payer} — ${roundMoney(num).toLocaleString('en-US')} EGP)`
      );
      await fetchFinance(selectedMonth);
    } catch (err: any) {
      alert(err?.message || (isAr ? 'تعذر حفظ القيد' : 'Failed to save'));
    } finally {
      opts.setBusy(false);
    }
  };

  // Save Monthly Income (if previously saved > 0 and changed, require PIN 442001!)
  const handleSaveMonthlyIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(normalizeDigits(incomeInput));
    const cleanIncome = Number.isFinite(num) && num >= 0 ? roundMoney(num) : 0;

    if (savedMonthlyIncome > 0 && cleanIncome !== savedMonthlyIncome) {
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
          ? `تم حفظ إجمالي الدخل الشهري (${cleanIncome.toLocaleString('en-US')} ج.م) ✓`
          : `Saved monthly income (${cleanIncome.toLocaleString('en-US')} EGP) ✓`
      );
      await fetchFinance(selectedMonth);
    } catch (err: any) {
      alert(err?.message || 'Failed to save monthly income');
    } finally {
      setSavingIncome(false);
    }
  };

  // Open PIN Verification Modal
  const openPinModal = (action: PinAction) => {
    setPinAction(action);
    setPinInput('');
    setShowPin(false);
    setPinError(null);
  };

  // Execute PIN-protected action after verifying with server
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
          paidBy: entry.paidBy,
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
        if (!res.ok) throw new Error(isAr ? 'تعذر الحذف' : 'Delete failed');
        setPinAction(null);
        showToast(
          isAr
            ? `تم حذف «${entry.title}» (${entry.amount.toLocaleString('en-US')} ج.م) ✓`
            : `Deleted "${entry.title}" ✓`
        );
        await fetchFinance(selectedMonth);
      } else if (pinAction.kind === 'remove_partner') {
        const res = await fetch('/api/admin/finance', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'remove_partner',
            partnerName: pinAction.partnerName,
            currentPartners: partners,
            pin: cleanPin,
          }),
        });
        if (res.status === 403) {
          setPinError(isAr ? 'الرقم السري غير صحيح' : 'Incorrect PIN');
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || (isAr ? 'تعذر حذف الشريك' : 'Failed to remove partner'));
        }
        const removed = pinAction.partnerName;
        const nextPartnersList: string[] = Array.isArray(json?.partners)
          ? json.partners
          : partners.filter((p) => p.trim().toLowerCase() !== removed.trim().toLowerCase());

        setData((prev) =>
          prev
            ? {
                ...prev,
                configuredPartners: nextPartnersList,
                hasPartnersConfig: true,
              }
            : prev
        );
        setPinAction(null);
        showToast(isAr ? `تم حذف الشريك «${removed}» ✓` : `Removed partner "${removed}" ✓`);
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
        if (!res.ok) throw new Error('Failed to update monthly income');
        const val = pinAction.nextIncome;
        setPinAction(null);
        showToast(
          isAr
            ? `تم تعديل إجمالي الدخل الشهري إلى ${val.toLocaleString('en-US')} ج.م ✓`
            : `Updated monthly income to ${val.toLocaleString('en-US')} EGP ✓`
        );
        await fetchFinance(selectedMonth);
      }
    } catch (err: any) {
      setPinError(err?.message || (isAr ? 'حدث خطأ' : 'Error occurred'));
    } finally {
      setVerifyingPin(false);
    }
  };

  // Save Edited Entry (uses verified PIN)
  const handleSaveEditedEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const num = parseFloat(normalizeDigits(editingEntry.amount));
    if (!Number.isFinite(num) || num <= 0) {
      alert(isAr ? 'اكتب مبلغاً صحيحاً أكبر من صفر' : 'Enter a valid amount');
      return;
    }
    if (!editingEntry.paidBy.trim() || !editingEntry.title.trim()) {
      alert(isAr ? 'تأكد من كتابة البيان واسم الشخص' : 'Description and name are required');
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
          paidBy: editingEntry.paidBy.trim(),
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

  // Copy Complete Simplified Monthly Settlement Report for WhatsApp
  const handleCopyWhatsAppReport = () => {
    const cur = isAr ? 'ج.م' : 'EGP';
    const fmt = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${cur}`;
    const monthLabel = formatMonthLabel(selectedMonth, locale);

    const goodsLines = goodsEntries.map(
      (e) => `  • ${e.paidBy}: ${fmt(e.amount)}${e.title ? ` (${e.title})` : ''}`
    );
    const adsLines = adsEntries.map(
      (e) => `  • ${e.paidBy}: ${fmt(e.amount)}${e.title ? ` (${e.title})` : ''}`
    );
    const expLines = expenseEntries.map(
      (e) => `  • ${e.title}: ${fmt(e.amount)} (${e.paidBy})`
    );
    const partnerLines = partnerBreakdowns.map(
      (p) =>
        `• ${p.name}:\n   - ${isAr ? 'دفع' : 'Paid'}: ${fmt(p.totalPaid)} (${isAr ? 'بضاعة' : 'Goods'} ${p.goods} + ${isAr ? 'إعلانات' : 'Ads'} ${p.ads} + ${isAr ? 'مصروفات' : 'Exp'} ${p.expenses})\n   - ${isAr ? 'نصيبه من صافي الربح' : 'Profit share'}: ${fmt(p.profitShare)}\n   - ${isAr ? 'الإجمالي المستحق له عند التصفية' : 'Final payout'}: ${fmt(p.finalPayout)}`
    );

    const lines = [
      `📊 ${isAr ? 'تصفية وجرد شهر' : 'Monthly Settlement'} — ${monthLabel}`,
      `👥 ${isAr ? 'الشركاء' : 'Partners'} (${partners.length}): ${partners.join(' • ') || '—'}`,
      '',
      `📦 ${isAr ? '1) البضاعة ورأس المال' : '1) Goods & Capital'}: ${fmt(totalGoods)}`,
      ...(goodsLines.length > 0 ? goodsLines : [`  • ${isAr ? 'لا يوجد' : 'None'}`]),
      '',
      `📢 ${isAr ? '2) الإعلانات الممولة' : '2) Paid Ads'}: ${fmt(totalAds)}`,
      ...(adsLines.length > 0 ? adsLines : [`  • ${isAr ? 'لا يوجد' : 'None'}`]),
      '',
      `🧾 ${isAr ? '3) المصروفات' : '3) Expenses'}: ${fmt(totalExpenses)}`,
      ...(expLines.length > 0 ? expLines : [`  • ${isAr ? 'لا يوجد' : 'None'}`]),
      '',
      `━━━━━━━━━━━━━━━`,
      `💰 ${isAr ? 'إجمالي الدخل الشهري' : 'Total Monthly Income'}: ${fmt(activeMonthlyIncome)}`,
      `➖ ${isAr ? 'إجمالي المنصرف (بضاعة + إعلانات + مصروفات)' : 'Total Spent'}: ${fmt(totalAllSpent)}`,
      `   (${isAr ? 'نصيب كل شريك من المصاريف' : 'Expense per partner'}: ${fmt(perPartnerExpenseShare)})`,
      `🏆 ${isAr ? 'صافي الربح الشهري' : 'Monthly Net Profit'}: ${fmt(netProfit)}`,
      `🎯 ${isAr ? 'نصيب كل شريك من صافي الربح' : 'Net Profit per Partner'}: ${fmt(perPartnerProfitShare)}`,
      ...(partnerLines.length > 0
        ? ['', `🤝 ${isAr ? 'تصفية كل شريك:' : 'Partner Settlement:'}`, ...partnerLines]
        : []),
    ];

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(lines.join('\n')).then(() => {
        setCopiedReport(true);
        setTimeout(() => setCopiedReport(false), 2500);
      });
    }
  };

  const websiteMonthSales = data?.selectedMonthSummary?.productSales || 0;

  return (
    <div className="space-y-6 pb-10">
      {/* 1. CLEAN EXECUTIVE HEADER + MONTH PICKER */}
      <div className="relative overflow-hidden rounded-xl bg-[#09090B] text-white border border-white/10 p-5 sm:p-6 shadow-xl">
        <div className="absolute -top-20 -end-16 w-56 h-56 rounded-full bg-[#D4AF37]/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E8C868] text-[10px] font-extrabold mb-2">
              <Sparkles className="h-3 w-3" />
              <span>{isAr ? 'نظام الجرد الشهري المبسط' : 'SIMPLE MONTHLY AUDIT'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {isAr ? 'جرد الشهر وتقسيم الأرباح على الشركاء' : 'Monthly Ledger & Partner Profit Split'}
            </h1>
            <p className="text-xs text-neutral-400 mt-1">
              {isAr
                ? 'سجّل البضاعة + الإعلانات + المصروفات + إجمالي دخل الشهر — والنظام يصفّي صافي الربح ويقسمه على الشركاء تلقائياً'
                : 'Log goods, ads, expenses & monthly income — automatically calculates net profit and splits among partners'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {/* Month Picker */}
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

        {/* Active Month Badge + Security Notice */}
        <div className="relative z-10 mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-[#E8C868]">
            {isAr ? `شهر الجرد الحالي: ${formatMonthLabel(selectedMonth, locale)}` : `Auditing: ${formatMonthLabel(selectedMonth, locale)}`}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-400 font-semibold">
            <Lock className="h-3 w-3 text-[#E8C868]" />
            {isAr ? 'تعديل أو حذف أي بيانات محمي بالرقم السري' : 'Editing & deleting entries is PIN-protected'}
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

      {/* 2. PARTNERS SETUP BAR (أضف عدد الشركاء بأسمائهم) */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 text-[#9A7A14] dark:text-[#E8C868] flex items-center justify-center shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-[var(--text-main)]">
                {isAr
                  ? `الشركاء (${partners.length} ${partners.length === 1 ? 'شريك' : 'شركاء'})`
                  : `Partners (${partners.length})`}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? 'أضف أسماء الشركاء هنا ليتم تقسيم المصاريف وصافي الربح عليهم تلقائياً'
                  : 'Add partner names here — all expenses & net profit split equally across them'}
              </p>
            </div>
          </div>

          <form onSubmit={handleAddPartner} className="flex items-center gap-2 print:hidden">
            <input
              type="text"
              value={newPartnerName}
              onChange={(e) => setNewPartnerName(e.target.value)}
              placeholder={isAr ? 'اسم شريك جديد (مثال: يوسف)' : 'New partner name'}
              className="h-9 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-main)] text-xs font-bold w-48 sm:w-56"
            />
            <button
              type="submit"
              disabled={savingPartners || !newPartnerName.trim()}
              className="h-9 px-3.5 rounded-md bg-neutral-950 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>{isAr ? 'إضافة شريك' : 'Add Partner'}</span>
            </button>
          </form>
        </div>

        {/* Partner Chips */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {partners.length === 0 ? (
            <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">
              {isAr
                ? 'أضف أسماء الشركاء أولاً (مثلاً: يوسف، عبد الرحمن) عشان النظام يقسم عليهم المصاريف والأرباح تلقائياً.'
                : 'Add your partner names first so the system can split expenses & profit automatically.'}
            </span>
          ) : (
            partners.map((name, idx) => (
              <div
                key={name}
                className="inline-flex items-center gap-2 ps-2.5 pe-2 py-1.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-extrabold text-[var(--text-main)]"
              >
                <span className="w-5 h-5 rounded-full bg-neutral-950 text-[#E8C868] dark:bg-white dark:text-neutral-950 text-[10px] font-black flex items-center justify-center">
                  {idx + 1}
                </span>
                <span>{name}</span>
                <button
                  type="button"
                  onClick={() => openPinModal({ kind: 'remove_partner', partnerName: name })}
                  className="p-1 rounded-full text-red-500/80 hover:text-red-600 hover:bg-red-500/15 cursor-pointer transition-colors print:hidden"
                  title={isAr ? 'حذف الشريك (يتطلب الرقم السري)' : 'Remove partner (PIN required)'}
                  aria-label={isAr ? `حذف الشريك ${name}` : `Remove partner ${name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 3. THE THREE SIMPLE EXPENSE CARDS (1. البضاعة | 2. الإعلانات | 3. المصروفات) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* CARD 1: البضاعة ورأس المال */}
        <div className="rounded-xl border border-indigo-500/30 bg-[var(--card-bg)] shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 bg-indigo-500/8 border-b border-indigo-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Package className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[var(--text-main)]">
                  {isAr ? '1) البضاعة ورأس المال' : '1) Goods & Capital'}
                </h3>
                <p className="text-[10px] text-[var(--text-secondary)] font-semibold">
                  {isAr ? 'دفعنا كام بضاعة + اسم اللي دفع' : 'Goods paid + partner name'}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-base font-black font-mono text-indigo-700 dark:text-indigo-300 block">
                {formatPrice(totalGoods, 'EGP', locale)}
              </span>
              <span className="text-[10px] text-[var(--text-secondary)]">
                {goodsEntries.length} {isAr ? 'قيد' : 'items'}
              </span>
            </div>
          </div>

          {/* Quick Add Goods Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createQuickEntry({
                category: 'capital_goods',
                paidBy: goodsPartner,
                amountStr: goodsAmount,
                title: goodsTitle,
                defaultTitle: isAr ? 'شراء بضاعة' : 'Goods Purchase',
                setBusy: setSavingGoods,
                onSuccess: () => {
                  setGoodsAmount('');
                  setGoodsTitle('');
                },
              });
            }}
            className="p-3.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-2 print:hidden"
          >
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold text-[var(--text-secondary)] block mb-1">
                  {isAr ? 'مين اللي دفع؟ *' : 'Who paid? *'}
                </label>
                {partners.length > 0 ? (
                  <select
                    value={goodsPartner}
                    onChange={(e) => setGoodsPartner(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
                  >
                    {partners.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={goodsPartner}
                    onChange={(e) => setGoodsPartner(e.target.value)}
                    placeholder={isAr ? 'مثال: يوسف' : 'Partner name'}
                    className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
                  />
                )}
              </div>

              <div>
                <label className="text-[10px] font-bold text-[var(--text-secondary)] block mb-1">
                  {isAr ? 'المبلغ (ج.م) *' : 'Amount (EGP) *'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  lang="en"
                  required
                  value={goodsAmount}
                  onChange={(e) => setGoodsAmount(normalizeDigits(e.target.value))}
                  placeholder="1000"
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-xs text-[var(--text-main)]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={goodsTitle}
                onChange={(e) => setGoodsTitle(e.target.value)}
                placeholder={isAr ? 'تفاصيل البضاعة (اختياري)' : 'Goods details (optional)'}
                className="flex-1 h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold text-[var(--text-main)]"
              />
              <button
                type="submit"
                disabled={savingGoods}
                className="h-9 px-3.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isAr ? 'إضافة' : 'Add'}</span>
              </button>
            </div>
          </form>

          {/* Goods Entries List */}
          <div className="flex-1 divide-y divide-[var(--border-color)] max-h-72 overflow-y-auto">
            {goodsEntries.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'لم يتم تسجيل مشتريات بضاعة في هذا الشهر' : 'No goods recorded this month'}
              </p>
            ) : (
              goodsEntries.map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-secondary)]/40">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-xs text-[var(--text-main)]">{entry.paidBy}</span>
                      <span className="text-[11px] text-[var(--text-secondary)] truncate">
                        • {entry.title}
                      </span>
                    </div>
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

        {/* CARD 2: الإعلانات الممولة */}
        <div className="rounded-xl border border-rose-500/30 bg-[var(--card-bg)] shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 bg-rose-500/8 border-b border-rose-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                <Megaphone className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[var(--text-main)]">
                  {isAr ? '2) الإعلانات الممولة' : '2) Paid Advertising'}
                </h3>
                <p className="text-[10px] text-[var(--text-secondary)] font-semibold">
                  {isAr ? 'دفعنا كام إعلانات + اسم اللي دفع' : 'Ad spend + partner name'}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-base font-black font-mono text-rose-600 dark:text-rose-400 block">
                {formatPrice(totalAds, 'EGP', locale)}
              </span>
              <span className="text-[10px] text-[var(--text-secondary)]">
                {adsEntries.length} {isAr ? 'قيد' : 'items'}
              </span>
            </div>
          </div>

          {/* Quick Add Ads Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createQuickEntry({
                category: 'ads',
                paidBy: adsPartner,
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
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold text-[var(--text-secondary)] block mb-1">
                  {isAr ? 'مين اللي دفع؟ *' : 'Who paid? *'}
                </label>
                {partners.length > 0 ? (
                  <select
                    value={adsPartner}
                    onChange={(e) => setAdsPartner(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
                  >
                    {partners.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={adsPartner}
                    onChange={(e) => setAdsPartner(e.target.value)}
                    placeholder={isAr ? 'مثال: عبد الرحمن' : 'Partner name'}
                    className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
                  />
                )}
              </div>

              <div>
                <label className="text-[10px] font-bold text-[var(--text-secondary)] block mb-1">
                  {isAr ? 'المبلغ (ج.م) *' : 'Amount (EGP) *'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  lang="en"
                  required
                  value={adsAmount}
                  onChange={(e) => setAdsAmount(normalizeDigits(e.target.value))}
                  placeholder="1000"
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-xs text-[var(--text-main)]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={adsTitle}
                onChange={(e) => setAdsTitle(e.target.value)}
                placeholder={isAr ? 'المنصة / التفاصيل (فيسبوك، تيك توك...)' : 'Platform (Meta, TikTok...)'}
                className="flex-1 h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold text-[var(--text-main)]"
              />
              <button
                type="submit"
                disabled={savingAds}
                className="h-9 px-3.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isAr ? 'إضافة' : 'Add'}</span>
              </button>
            </div>
          </form>

          {/* Ads Entries List */}
          <div className="flex-1 divide-y divide-[var(--border-color)] max-h-72 overflow-y-auto">
            {adsEntries.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'لم يتم تسجيل إعلانات في هذا الشهر' : 'No ads recorded this month'}
              </p>
            ) : (
              adsEntries.map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-secondary)]/40">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-xs text-[var(--text-main)]">{entry.paidBy}</span>
                      <span className="text-[11px] text-[var(--text-secondary)] truncate">
                        • {entry.title}
                      </span>
                    </div>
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

        {/* CARD 3: المصروفات (فلايرات الشحن، تغليف، وأي مصاريف أخرى) */}
        <div className="rounded-xl border border-amber-500/30 bg-[var(--card-bg)] shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 bg-amber-500/8 border-b border-amber-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
                <Receipt className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[var(--text-main)]">
                  {isAr ? '3) المصروفات' : '3) Expenses'}
                </h3>
                <p className="text-[10px] text-[var(--text-secondary)] font-semibold">
                  {isAr ? 'اسم الحاجة + سعرها + مين دفعها' : 'Item description + price + payer'}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-base font-black font-mono text-amber-700 dark:text-amber-300 block">
                {formatPrice(totalExpenses, 'EGP', locale)}
              </span>
              <span className="text-[10px] text-[var(--text-secondary)]">
                {expenseEntries.length} {isAr ? 'قيد' : 'items'}
              </span>
            </div>
          </div>

          {/* Quick Add Expense Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!expTitle.trim()) {
                alert(isAr ? 'اكتب الحاجة اللي دفعنا فيها (مثلاً: فلايرات شحن)' : 'Enter expense description');
                return;
              }
              createQuickEntry({
                category: 'other_expenses',
                paidBy: expPartner || (isAr ? 'خزنة المتجر' : 'Store Safe'),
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
            <div>
              <label className="text-[10px] font-bold text-[var(--text-secondary)] block mb-1">
                {isAr ? 'الحاجة اللي دفعنا فيها *' : 'What was paid for? *'}
              </label>
              <input
                type="text"
                required
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder={isAr ? 'مثال: فلايرات شحن، بوكسات، أكياس، طباعة...' : 'e.g. Shipping flyers, boxes, printing...'}
                className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold text-[var(--text-main)]"
              />
            </div>

            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-4">
                <label className="text-[10px] font-bold text-[var(--text-secondary)] block mb-1">
                  {isAr ? 'السعر (ج.م) *' : 'Price *'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  lang="en"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(normalizeDigits(e.target.value))}
                  placeholder="250"
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] font-mono font-black text-xs text-[var(--text-main)]"
                />
              </div>

              <div className="col-span-5">
                <label className="text-[10px] font-bold text-[var(--text-secondary)] block mb-1">
                  {isAr ? 'مين اللي دفع؟' : 'Paid by'}
                </label>
                {partners.length > 0 ? (
                  <select
                    value={expPartner}
                    onChange={(e) => setExpPartner(e.target.value)}
                    className="w-full h-9 px-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
                  >
                    {partners.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                    <option value={isAr ? 'خزنة المتجر' : 'Store Safe'}>
                      {isAr ? 'خزنة المتجر' : 'Store Safe'}
                    </option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={expPartner}
                    onChange={(e) => setExpPartner(e.target.value)}
                    placeholder={isAr ? 'الاسم أو الخزنة' : 'Name / Safe'}
                    className="w-full h-9 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold text-[var(--text-main)]"
                  />
                )}
              </div>

              <div className="col-span-3">
                <button
                  type="submit"
                  disabled={savingExp}
                  className="w-full h-9 px-2 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isAr ? 'إضافة' : 'Add'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Expenses Entries List */}
          <div className="flex-1 divide-y divide-[var(--border-color)] max-h-72 overflow-y-auto">
            {expenseEntries.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'لم يتم تسجيل مصروفات في هذا الشهر' : 'No expenses recorded this month'}
              </p>
            ) : (
              expenseEntries.map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-secondary)]/40">
                  <div className="min-w-0">
                    <div className="font-black text-xs text-[var(--text-main)] truncate">
                      {entry.title}
                    </div>
                    <span className="text-[10px] text-[var(--text-secondary)] font-semibold">
                      {entry.paidBy} • <span className="font-mono">{entry.date}</span>
                    </span>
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
      </div>

      {/* 4. MONTHLY INCOME INPUT + FINAL NET PROFIT & PARTNER SPLIT */}
      <div className="rounded-xl border-2 border-emerald-500/40 bg-[var(--card-bg)] p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-color)]">
          <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-[var(--text-main)]">
              {isAr
                ? `التصفية النهائية وصافي الربح — ${formatMonthLabel(selectedMonth, locale)}`
                : `Final Monthly Settlement — ${formatMonthLabel(selectedMonth, locale)}`}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr
                ? 'اكتب إجمالي الدخل الشهري والنظام يصفي منه البضاعة + الإعلانات + المصروفات ويقسم صافي الربح على الشركاء'
                : 'Enter total monthly income to automatically deduct goods, ads & expenses and split net profit'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Monthly Income Input Box */}
          <form
            onSubmit={handleSaveMonthlyIncome}
            className="lg:col-span-5 p-4 rounded-xl bg-[var(--bg-secondary)]/70 border border-[var(--border-color)] space-y-3"
          >
            <label className="text-xs font-black text-[var(--text-main)] flex items-center gap-1.5">
              <Banknote className="h-4 w-4 text-emerald-600" />
              <span>{isAr ? 'إجمالي الدخل الشهري (ج.م)' : 'Total Monthly Income (EGP)'}</span>
            </label>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  lang="en"
                  value={incomeInput}
                  onChange={(e) => setIncomeInput(normalizeDigits(e.target.value))}
                  placeholder="0"
                  className="w-full h-12 px-4 pe-12 rounded-lg border-2 border-emerald-500/50 bg-[var(--bg-main)] text-[var(--text-main)] font-mono font-black text-xl focus:outline-none focus:border-emerald-600"
                />
                <span className="absolute end-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-[var(--text-secondary)]">
                  {isAr ? 'ج.م' : 'EGP'}
                </span>
              </div>

              <button
                type="submit"
                disabled={savingIncome}
                className="h-12 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 print:hidden"
              >
                {savedMonthlyIncome > 0 && draftIncomeNum !== savedMonthlyIncome ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                <span>{isAr ? 'حفظ' : 'Save'}</span>
              </button>
            </div>

            {websiteMonthSales > 0 && (
              <div className="flex items-center justify-between gap-2 pt-1 text-[11px] print:hidden">
                <span className="text-[var(--text-secondary)] font-semibold">
                  {isAr ? 'مبيعات الموقع هذا الشهر (بدون الشحن):' : 'Store sales this month (excl. ship):'}{' '}
                  <strong className="font-mono text-[var(--text-main)]">
                    {formatPrice(websiteMonthSales, 'EGP', locale)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setIncomeInput(String(websiteMonthSales))}
                  className="text-emerald-600 dark:text-emerald-400 font-extrabold hover:underline cursor-pointer shrink-0"
                >
                  {isAr ? 'استخدام الرقم' : 'Use value'}
                </button>
              </div>
            )}

            {savedMonthlyIncome > 0 && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">
                {isAr
                  ? `الدخل المحفوظ للشهر: ${formatPrice(savedMonthlyIncome, 'EGP', locale)} ✓`
                  : `Saved income: ${formatPrice(savedMonthlyIncome, 'EGP', locale)} ✓`}
              </p>
            )}
          </form>

          {/* Clean Accounting Summary Equation */}
          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              <div className="p-3 rounded-lg bg-indigo-500/8 border border-indigo-500/20">
                <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 block">
                  {isAr ? 'البضاعة ورأس المال' : 'Goods'}
                </span>
                <strong className="text-sm font-black font-mono text-[var(--text-main)] block mt-0.5">
                  {formatPrice(totalGoods, 'EGP', locale)}
                </strong>
              </div>
              <div className="p-3 rounded-lg bg-rose-500/8 border border-rose-500/20">
                <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 block">
                  {isAr ? 'الإعلانات' : 'Ads'}
                </span>
                <strong className="text-sm font-black font-mono text-[var(--text-main)] block mt-0.5">
                  {formatPrice(totalAds, 'EGP', locale)}
                </strong>
              </div>
              <div className="p-3 rounded-lg bg-amber-500/8 border border-amber-500/20">
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 block">
                  {isAr ? 'المصروفات' : 'Expenses'}
                </span>
                <strong className="text-sm font-black font-mono text-[var(--text-main)] block mt-0.5">
                  {formatPrice(totalExpenses, 'EGP', locale)}
                </strong>
              </div>
              <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                <span className="text-[10px] font-bold text-[var(--text-secondary)] block">
                  {isAr ? 'إجمالي المنصرف' : 'Total Spent'}
                </span>
                <strong className="text-sm font-black font-mono text-[var(--text-main)] block mt-0.5">
                  {formatPrice(totalAllSpent, 'EGP', locale)}
                </strong>
                <span className="text-[9px] text-[var(--text-secondary)] font-bold block mt-0.5">
                  {isAr
                    ? `لكل شريك: ${perPartnerExpenseShare.toLocaleString('en-US')}`
                    : `Per partner: ${perPartnerExpenseShare.toLocaleString('en-US')}`}
                </span>
              </div>
            </div>

            {/* Big Final Net Profit & Split Banner */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                className={`p-4 rounded-xl border-2 ${
                  netProfit >= 0
                    ? 'border-emerald-500/50 bg-emerald-500/10 dark:bg-emerald-950/30'
                    : 'border-red-500/50 bg-red-500/10 dark:bg-red-950/30'
                }`}
              >
                <span className="text-xs font-extrabold text-[var(--text-secondary)] block">
                  {isAr ? 'صافي الربح الشهري (بعد تصفية كل حاجة)' : 'Final Monthly Net Profit'}
                </span>
                <strong
                  className={`text-2xl sm:text-3xl font-black font-mono block mt-1 ${
                    netProfit >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatPrice(netProfit, 'EGP', locale)}
                </strong>
                <span className="text-[10px] text-[var(--text-secondary)] font-semibold block mt-1">
                  {isAr
                    ? `الدخل (${activeMonthlyIncome.toLocaleString('en-US')}) − إجمالي المنصرف (${totalAllSpent.toLocaleString('en-US')})`
                    : `Income (${activeMonthlyIncome.toLocaleString('en-US')}) − Spent (${totalAllSpent.toLocaleString('en-US')})`}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-neutral-950 text-white border border-[#D4AF37]/50 shadow-md">
                <span className="text-xs font-extrabold text-[#E8C868] block">
                  {isAr
                    ? `نصيب كل شريك من صافي الربح (÷ ${partnersCount})`
                    : `Net Profit Per Partner (÷ ${partnersCount})`}
                </span>
                <strong className="text-2xl sm:text-3xl font-black font-mono text-white block mt-1">
                  {formatPrice(perPartnerProfitShare, 'EGP', locale)}
                </strong>
                <span className="text-[10px] text-neutral-400 font-semibold block mt-1">
                  {isAr
                    ? `نصيب كل شريك من المصاريف: ${formatPrice(perPartnerExpenseShare, 'EGP', locale)}`
                    : `Expense share per partner: ${formatPrice(perPartnerExpenseShare, 'EGP', locale)}`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. PER-PARTNER FINAL SETTLEMENT CARDS (تصفية حساب كل شريك بالتفصيل) */}
      {partnerBreakdowns.length > 0 && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
            <Wallet className="h-5 w-5 text-[#D4AF37]" />
            <div>
              <h2 className="text-sm sm:text-base font-black text-[var(--text-main)]">
                {isAr ? 'حساب وتصفية كل شريك في نهاية الشهر' : 'Partner-by-Partner Final Settlement'}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? 'كل شريك يسترد إجمالي اللي دفعه (بضاعة + إعلانات + مصروفات) + نصيبه من صافي الربح'
                  : 'Each partner receives back what they paid + their equal share of net profit'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {partnerBreakdowns.map((p) => (
              <div
                key={p.name}
                className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/45 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-neutral-950 text-[#E8C868] dark:bg-white dark:text-neutral-950 font-black text-sm flex items-center justify-center shrink-0">
                      {p.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="font-black text-sm text-[var(--text-main)]">{p.name}</h3>
                      <span className="text-[10px] font-bold text-[var(--text-secondary)]">
                        {p.isConfiguredPartner
                          ? isAr ? 'شريك أساسي' : 'Partner'
                          : isAr ? 'مدفوعات مسجلة' : 'Recorded Payer'}
                      </span>
                    </div>
                  </div>
                  <div className="text-end">
                    <span className="text-[10px] text-[var(--text-secondary)] block font-bold">
                      {isAr ? 'إجمالي اللي دفعه' : 'Total Paid'}
                    </span>
                    <strong className="font-mono font-black text-sm text-[var(--text-main)]">
                      {formatPrice(p.totalPaid, 'EGP', locale)}
                    </strong>
                  </div>
                </div>

                {/* 3 Breakdown Mini Pills */}
                <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                  <div className="p-2 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)]">
                    <span className="text-[9px] text-indigo-600 dark:text-indigo-400 font-bold block">
                      {isAr ? 'بضاعة' : 'Goods'}
                    </span>
                    <strong className="font-mono font-extrabold text-[var(--text-main)]">
                      {p.goods.toLocaleString('en-US')}
                    </strong>
                  </div>
                  <div className="p-2 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)]">
                    <span className="text-[9px] text-rose-600 dark:text-rose-400 font-bold block">
                      {isAr ? 'إعلانات' : 'Ads'}
                    </span>
                    <strong className="font-mono font-extrabold text-[var(--text-main)]">
                      {p.ads.toLocaleString('en-US')}
                    </strong>
                  </div>
                  <div className="p-2 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)]">
                    <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold block">
                      {isAr ? 'مصروفات' : 'Expenses'}
                    </span>
                    <strong className="font-mono font-extrabold text-[var(--text-main)]">
                      {p.expenses.toLocaleString('en-US')}
                    </strong>
                  </div>
                </div>

                {p.isConfiguredPartner && (
                  <div className="pt-2.5 border-t border-[var(--border-color)] space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--text-secondary)] font-semibold">
                        {isAr ? 'نصيبه من المصاريف الكلية:' : 'Expense share:'}
                      </span>
                      <span className="font-mono font-bold text-[var(--text-main)]">
                        {formatPrice(p.expenseShare, 'EGP', locale)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[var(--text-secondary)] font-semibold">
                        {isAr ? 'فرق المصاريف:' : 'Expense diff:'}
                      </span>
                      <span
                        className={`font-mono font-extrabold ${
                          p.expenseDiff > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : p.expenseDiff < 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {p.expenseDiff > 0
                          ? isAr
                            ? `دافع زيادة +${p.expenseDiff.toLocaleString('en-US')} ج.م`
                            : `+${p.expenseDiff.toLocaleString('en-US')} EGP`
                          : p.expenseDiff < 0
                          ? isAr
                            ? `أقل بـ ${Math.abs(p.expenseDiff).toLocaleString('en-US')} ج.م`
                            : `${p.expenseDiff.toLocaleString('en-US')} EGP`
                          : isAr
                          ? 'متعادل ✓'
                          : 'Balanced ✓'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[var(--text-secondary)] font-semibold">
                        {isAr ? 'نصيبه من صافي الربح:' : 'Net profit share:'}
                      </span>
                      <span
                        className={`font-mono font-black ${
                          p.profitShare >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-500'
                        }`}
                      >
                        {p.profitShare >= 0 ? '+' : ''}
                        {formatPrice(p.profitShare, 'EGP', locale)}
                      </span>
                    </div>

                    <div className="mt-2 p-2.5 rounded-lg bg-emerald-600 text-white flex items-center justify-between">
                      <span className="text-[11px] font-extrabold">
                        {isAr ? 'إجمالي المستحق له:' : 'Final Payout:'}
                      </span>
                      <strong className="font-mono font-black text-sm">
                        {formatPrice(p.finalPayout, 'EGP', locale)}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. QUICK 6-MONTH ARCHIVE STRIP */}
      {data?.monthlySeries && data.monthlySeries.length > 0 && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-5 shadow-xs space-y-3 print:hidden">
          <h3 className="text-xs font-black text-[var(--text-secondary)] uppercase tracking-wider">
            {isAr ? 'أرشيف الشهور الأخيرة (اضغط على أي شهر لمراجعته)' : 'Recent Months Archive'}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {data.monthlySeries.map((m) => {
              const inc = data.monthlyIncomeMap?.[m.month]?.monthlyIncome || 0;
              const spent = m.totalCashSpent;
              const profit = roundMoney(inc - spent);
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
                    {isAr ? 'منصرف:' : 'Spent:'} <span className="font-mono">{spent.toLocaleString('en-US')}</span>
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)] font-semibold">
                    {isAr ? 'دخل:' : 'Income:'} <span className="font-mono">{inc.toLocaleString('en-US')}</span>
                  </div>
                  <div
                    className={`text-[11px] font-mono font-black ${
                      profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                    }`}
                  >
                    {isAr ? 'ربح:' : 'Profit:'} {profit.toLocaleString('en-US')}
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
                      : pinAction.kind === 'remove_partner'
                      ? isAr ? 'حذف الشريك بالرقم السري' : 'Remove Partner (PIN)'
                      : isAr ? 'تعديل الدخل الشهري بالرقم السري' : 'Update Monthly Income (PIN)'}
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
                    pinAction.kind === 'delete_entry' || pinAction.kind === 'remove_partner'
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
                  <label className="text-xs font-bold block mb-1">{isAr ? 'اسم الشخص' : 'Paid By'}</label>
                  <input
                    type="text"
                    required
                    value={editingEntry.paidBy}
                    onChange={(e) => setEditingEntry({ ...editingEntry, paidBy: e.target.value })}
                    className="w-full h-10 px-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-bold"
                  />
                </div>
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
