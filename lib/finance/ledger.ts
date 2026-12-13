// ============================================================
// GIVORA — SMART MONTHLY ACCOUNTING, CAPITAL & PARTNER LEDGER ENGINE
// Tracks:
//  - Product Capital / Stock Purchases (رأس المال / بضاعة ومنتجات)
//  - Paid Ads Spend (إعلانات ممولة)
//  - Shipping Flyers & Packaging (فلايرات الشحن والتغليف)
//  - Other Operating Expenses (مصاريف أخرى)
//  - Partner Withdrawals / Payouts (مسحوبات / توزيع أرباح)
//  - Extra Income / Opening Cash (إيرادات أخرى / رصيد)
// Combined with live Monthly Orders Revenue (Excl. Shipping), COGS,
// Gross Order Profit, Final True Net Profit, Cash Flow, and Partner Settlements.
// ============================================================

import { roundMoney } from '@/lib/orders/financials';

export type FinanceEntryCategory =
  | 'capital_goods'
  | 'ads'
  | 'packaging_flyers'
  | 'other_expenses'
  | 'partner_withdrawal'
  | 'extra_income';

export type FinancePaymentSource = 'personal' | 'store_safe' | 'instapay' | 'wallet' | 'bank';

export interface FinanceEntry {
  id: string;
  /** YYYY-MM-DD (Cairo date) */
  date: string;
  /** YYYY-MM derived from date */
  month: string;
  category: FinanceEntryCategory;
  /** Short title / item description (e.g. "بضاعة رمضان", "إعلانات تيك توك", "فلايرات شحن") */
  title: string;
  /** Amount in EGP (> 0) */
  amount: number;
  /** Name of the partner/person who paid or received (e.g. "يوسف", "عبد الرحمن") */
  paidBy: string;
  /** How it was paid */
  paymentSource: FinancePaymentSource;
  /** Optional extra notes */
  notes?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceCategoryMeta {
  key: FinanceEntryCategory;
  labelAr: string;
  labelEn: string;
  shortAr: string;
  shortEn: string;
  exampleAr: string;
  exampleEn: string;
  /** Whether this counts as money PAID OUT by the partner/store */
  direction: 'out' | 'in' | 'draw';
  colorClass: string;
  badgeClass: string;
}

export const FINANCE_CATEGORIES: Record<FinanceEntryCategory, FinanceCategoryMeta> = {
  capital_goods: {
    key: 'capital_goods',
    labelAr: 'رأس مال / بضاعة ومنتجات',
    labelEn: 'Product Capital / Stock',
    shortAr: 'بضاعة ورأس مال',
    shortEn: 'Goods Capital',
    exampleAr: 'شراء بضاعة، خامات، منتجات جديدة',
    exampleEn: 'Stock purchase, inventory, raw goods',
    direction: 'out',
    colorClass: 'text-indigo-600 dark:text-indigo-400',
    badgeClass: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25',
  },
  ads: {
    key: 'ads',
    labelAr: 'إعلانات ممولة',
    labelEn: 'Paid Advertising',
    shortAr: 'إعلانات ممولة',
    shortEn: 'Paid Ads',
    exampleAr: 'إعلانات فيسبوك، تيك توك، إنستجرام، جوجل',
    exampleEn: 'Meta, TikTok, Instagram, Google Ads',
    direction: 'out',
    colorClass: 'text-rose-600 dark:text-rose-400',
    badgeClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25',
  },
  packaging_flyers: {
    key: 'packaging_flyers',
    labelAr: 'فلايرات الشحن والتغليف',
    labelEn: 'Shipping Flyers & Packaging',
    shortAr: 'فلايرات وتغليف',
    shortEn: 'Flyers & Packaging',
    exampleAr: 'أكياس شحن، فلايرات، بوكسات، استيكرات، سولوتيب',
    exampleEn: 'Shipping flyers, gift boxes, bags, tape',
    direction: 'out',
    colorClass: 'text-amber-600 dark:text-amber-400',
    badgeClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25',
  },
  other_expenses: {
    key: 'other_expenses',
    labelAr: 'مصاريف تشغيل أخرى',
    labelEn: 'Other Operating Expenses',
    shortAr: 'مصاريف أخرى',
    shortEn: 'Other Expenses',
    exampleAr: 'طباعة، مواصلات، إنترنت، اشتراكات، صيانة',
    exampleEn: 'Printing, transport, tools, subscriptions',
    direction: 'out',
    colorClass: 'text-slate-600 dark:text-slate-300',
    badgeClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border border-slate-500/25',
  },
  partner_withdrawal: {
    key: 'partner_withdrawal',
    labelAr: 'مسحوبات / توزيع أرباح شريك',
    labelEn: 'Partner Withdrawal / Payout',
    shortAr: 'مسحوبات شريك',
    shortEn: 'Partner Draw',
    exampleAr: 'سحب أرباح أو استرداد رأس مال لشريك',
    exampleEn: 'Profit share payout or capital return',
    direction: 'draw',
    colorClass: 'text-purple-600 dark:text-purple-400',
    badgeClass: 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border border-purple-500/25',
  },
  extra_income: {
    key: 'extra_income',
    labelAr: 'إيرادات أخرى / رصيد إضافي',
    labelEn: 'Extra Income / Cash In',
    shortAr: 'إيراد إضافي',
    shortEn: 'Extra Income',
    exampleAr: 'بيع جملة خارج الموقع، رصيد مرحّل، تعويض شحن',
    exampleEn: 'Offline wholesale, carried balance, refund',
    direction: 'in',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
    badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
  },
};

export const FINANCE_CATEGORY_KEYS: FinanceEntryCategory[] = [
  'capital_goods',
  'ads',
  'packaging_flyers',
  'other_expenses',
  'partner_withdrawal',
  'extra_income',
];

export const PAYMENT_SOURCE_META: Record<FinancePaymentSource, { ar: string; en: string }> = {
  personal: { ar: 'دفع شخصي من الشريك', en: 'Partner Personal' },
  store_safe: { ar: 'خزنة المتجر / كاش', en: 'Store Safe / Cash' },
  instapay: { ar: 'إنستاباي (InstaPay)', en: 'InstaPay' },
  wallet: { ar: 'محفظة إلكترونية', en: 'Mobile Wallet' },
  bank: { ar: 'تحويل بنكي / كارت', en: 'Bank / Card' },
};

export interface PartnerSummaryRow {
  name: string;
  entriesCount: number;
  capitalGoods: number;
  ads: number;
  packagingFlyers: number;
  otherExpenses: number;
  /** Total out-of-pocket contributions (capitalGoods + ads + packagingFlyers + otherExpenses) */
  totalContributed: number;
  /** Share of total partner contributions (0..100) */
  contributionSharePct: number;
  /** Withdrawals / payouts received back */
  withdrawals: number;
  /** Extra income logged under this partner */
  extraIncome: number;
  /** Net balance still owed to this partner (totalContributed - withdrawals) */
  netBalance: number;
}

export interface MonthlyAuditBucket {
  /** YYYY-MM or 'all' */
  month: string;
  /** Automatic from live Orders (Excl. Shipping & Cancelled/Returned) */
  ordersCount: number;
  itemsSold: number;
  productSales: number;
  shippingFeesTotal: number;
  cogsTotal: number;
  /** Gross profit from orders alone = productSales - cogsTotal */
  grossOrderProfit: number;
  /** Manual Ledger Totals */
  capitalGoodsSpent: number;
  adsSpent: number;
  packagingFlyersSpent: number;
  otherExpensesSpent: number;
  /** Operating expenses (ads + packagingFlyers + otherExpenses) */
  operatingExpensesTotal: number;
  /** Total cash out spent (capitalGoods + ads + packagingFlyers + otherExpenses) */
  totalCashSpent: number;
  partnerWithdrawals: number;
  extraIncome: number;
  /**
   * True Final Net Profit (Accrual/Accounting):
   * grossOrderProfit + extraIncome - operatingExpensesTotal
   * (Because COGS already accounts for the cost of goods SOLD in orders!)
   */
  finalNetProfit: number;
  finalProfitMarginPct: number;
  /**
   * Real Cash Flow (جرد الكاش الفعلي):
   * productSales + extraIncome - totalCashSpent - partnerWithdrawals
   * (Actual cash collected from sales minus ALL cash paid for stock, ads, flyers, expenses & draws)
   */
  realCashFlow: number;
  /** Ad ROAS = productSales / adsSpent */
  roas: number;
  /** Entries logged in this period */
  entriesCount: number;
}

export function isValidMonthKey(val?: string | null): boolean {
  return Boolean(val && /^\d{4}-\d{2}$/.test(val));
}

export function isValidDateKey(val?: string | null): boolean {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val));
}

export function getMonthFromDate(dateStr: string): string {
  if (isValidDateKey(dateStr)) return dateStr.slice(0, 7);
  if (isValidMonthKey(dateStr)) return dateStr;
  return new Date().toISOString().slice(0, 7);
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || 1) - 1;
  const d = new Date(Date.UTC(y, m + deltaMonths, 1));
  const ny = d.getUTCFullYear();
  const nm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${ny}-${nm}`;
}

export function formatMonthLabel(monthKey: string, locale: 'ar' | 'en'): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 15));
  try {
    return d.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US', {
      year: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
  } catch {
    return monthKey;
  }
}

export function createEmptyAuditBucket(month: string): MonthlyAuditBucket {
  return {
    month,
    ordersCount: 0,
    itemsSold: 0,
    productSales: 0,
    shippingFeesTotal: 0,
    cogsTotal: 0,
    grossOrderProfit: 0,
    capitalGoodsSpent: 0,
    adsSpent: 0,
    packagingFlyersSpent: 0,
    otherExpensesSpent: 0,
    operatingExpensesTotal: 0,
    totalCashSpent: 0,
    partnerWithdrawals: 0,
    extraIncome: 0,
    finalNetProfit: 0,
    finalProfitMarginPct: 0,
    realCashFlow: 0,
    roas: 0,
    entriesCount: 0,
  };
}

export function applyEntryToBucket(bucket: MonthlyAuditBucket, entry: FinanceEntry): void {
  const amt = Math.max(0, Number(entry.amount) || 0);
  bucket.entriesCount += 1;
  switch (entry.category) {
    case 'capital_goods':
      bucket.capitalGoodsSpent += amt;
      break;
    case 'ads':
      bucket.adsSpent += amt;
      break;
    case 'packaging_flyers':
      bucket.packagingFlyersSpent += amt;
      break;
    case 'other_expenses':
      bucket.otherExpensesSpent += amt;
      break;
    case 'partner_withdrawal':
      bucket.partnerWithdrawals += amt;
      break;
    case 'extra_income':
      bucket.extraIncome += amt;
      break;
  }
}

export function finalizeAuditBucket(b: MonthlyAuditBucket): MonthlyAuditBucket {
  b.productSales = roundMoney(b.productSales);
  b.shippingFeesTotal = roundMoney(b.shippingFeesTotal);
  b.cogsTotal = roundMoney(b.cogsTotal);
  b.grossOrderProfit = roundMoney(b.productSales - b.cogsTotal);

  b.capitalGoodsSpent = roundMoney(b.capitalGoodsSpent);
  b.adsSpent = roundMoney(b.adsSpent);
  b.packagingFlyersSpent = roundMoney(b.packagingFlyersSpent);
  b.otherExpensesSpent = roundMoney(b.otherExpensesSpent);
  b.operatingExpensesTotal = roundMoney(
    b.adsSpent + b.packagingFlyersSpent + b.otherExpensesSpent
  );
  b.totalCashSpent = roundMoney(b.capitalGoodsSpent + b.operatingExpensesTotal);
  b.partnerWithdrawals = roundMoney(b.partnerWithdrawals);
  b.extraIncome = roundMoney(b.extraIncome);

  // True Accounting Net Profit: Gross Order Profit + Extra Income - Operating Expenses (Ads + Flyers + Other)
  b.finalNetProfit = roundMoney(b.grossOrderProfit + b.extraIncome - b.operatingExpensesTotal);
  const totalRevenueBase = b.productSales + b.extraIncome;
  b.finalProfitMarginPct =
    totalRevenueBase > 0 ? Math.round((b.finalNetProfit / totalRevenueBase) * 1000) / 10 : 0;

  // Real Cash Flow (Total Cash In minus ALL Cash Out including Goods Capital & Draws)
  b.realCashFlow = roundMoney(
    b.productSales + b.extraIncome - b.totalCashSpent - b.partnerWithdrawals
  );

  // ROAS = Product Sales / Ads Spend
  b.roas = b.adsSpent > 0 ? Math.round((b.productSales / b.adsSpent) * 100) / 100 : 0;
  return b;
}

export function computePartnerSummaries(entries: FinanceEntry[]): PartnerSummaryRow[] {
  const map = new Map<string, PartnerSummaryRow>();

  for (const e of entries) {
    const rawName = (e.paidBy || '').trim() || 'الإدارة';
    const key = rawName.toLowerCase();
    let row = map.get(key);
    if (!row) {
      row = {
        name: rawName,
        entriesCount: 0,
        capitalGoods: 0,
        ads: 0,
        packagingFlyers: 0,
        otherExpenses: 0,
        totalContributed: 0,
        contributionSharePct: 0,
        withdrawals: 0,
        extraIncome: 0,
        netBalance: 0,
      };
      map.set(key, row);
    }

    const amt = Math.max(0, Number(e.amount) || 0);
    row.entriesCount += 1;
    switch (e.category) {
      case 'capital_goods':
        row.capitalGoods += amt;
        break;
      case 'ads':
        row.ads += amt;
        break;
      case 'packaging_flyers':
        row.packagingFlyers += amt;
        break;
      case 'other_expenses':
        row.otherExpenses += amt;
        break;
      case 'partner_withdrawal':
        row.withdrawals += amt;
        break;
      case 'extra_income':
        row.extraIncome += amt;
        break;
    }
  }

  const rows = Array.from(map.values());
  let grandContributed = 0;
  for (const r of rows) {
    r.capitalGoods = roundMoney(r.capitalGoods);
    r.ads = roundMoney(r.ads);
    r.packagingFlyers = roundMoney(r.packagingFlyers);
    r.otherExpenses = roundMoney(r.otherExpenses);
    r.totalContributed = roundMoney(
      r.capitalGoods + r.ads + r.packagingFlyers + r.otherExpenses
    );
    r.withdrawals = roundMoney(r.withdrawals);
    r.extraIncome = roundMoney(r.extraIncome);
    r.netBalance = roundMoney(r.totalContributed - r.withdrawals);
    grandContributed += r.totalContributed;
  }

  for (const r of rows) {
    r.contributionSharePct =
      grandContributed > 0 ? Math.round((r.totalContributed / grandContributed) * 1000) / 10 : 0;
  }

  return rows.sort((a, b) => b.totalContributed - a.totalContributed);
}
