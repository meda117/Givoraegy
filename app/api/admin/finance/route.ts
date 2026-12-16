import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { getAdminSession, verifyFirebaseIdToken } from '@/lib/firebase/admin-auth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  extractBearerToken,
  restDeleteDoc,
  restGetDoc,
  restListCollection,
  restSetDoc,
} from '@/lib/firebase/server-firestore';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import { getCairoDateString } from '@/lib/analytics/sources';
import {
  buildProductCostMap,
  computeOrderFinancials,
  extractOrderItemOptionLabel,
  isRevenueEligibleOrder,
  resolveItemUnitCost,
  roundMoney,
} from '@/lib/orders/financials';
import {
  FINANCE_CATEGORY_KEYS,
  applyEntryToBucket,
  computePartnerSummaries,
  createEmptyAuditBucket,
  finalizeAuditBucket,
  getMonthFromDate,
  isValidDateKey,
  isValidMonthKey,
  shiftMonthKey,
  type FinanceEntry,
  type FinanceEntryCategory,
  type FinancePaymentSource,
  type MonthlyAuditBucket,
} from '@/lib/finance/ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_PAYMENT_SOURCES: FinancePaymentSource[] = [
  'personal',
  'store_safe',
  'instapay',
  'wallet',
  'bank',
];

const FINANCE_LEDGER_PIN = (process.env.FINANCE_LEDGER_PIN || '442001').trim();

function normalizePinInput(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
}

function isValidFinancePin(raw: unknown): boolean {
  const provided = normalizePinInput(raw);
  if (!provided || provided.length !== FINANCE_LEDGER_PIN.length) return false;
  try {
    return timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(FINANCE_LEDGER_PIN, 'utf8'));
  } catch {
    return false;
  }
}

async function authenticateAdmin(req: NextRequest) {
  const session = await getAdminSession();
  const bearerToken = extractBearerToken(req);
  let verifiedUser: { uid: string; email?: string } | null = null;
  if (!session && bearerToken) {
    verifiedUser = await verifyFirebaseIdToken(bearerToken);
  }
  if (!session && !verifiedUser) {
    return null;
  }
  const serviceAuth = await getGoogleServiceAccessToken().catch(() => null);
  const authToken = serviceAuth?.accessToken || bearerToken;
  const actor = session?.email || verifiedUser?.email || session?.uid || verifiedUser?.uid || 'admin';
  return { authToken, actor };
}

function normalizeEntry(raw: Record<string, any>): FinanceEntry | null {
  if (!raw || !raw.id) return null;
  const rawDate = String(raw.date || '').trim();
  const safeDate = isValidDateKey(rawDate) ? rawDate : getCairoDateString();
  const safeMonth = isValidMonthKey(raw.month) ? String(raw.month) : getMonthFromDate(safeDate);
  const cat = FINANCE_CATEGORY_KEYS.includes(raw.category)
    ? (raw.category as FinanceEntryCategory)
    : 'other_expenses';
  const paySrc = VALID_PAYMENT_SOURCES.includes(raw.paymentSource)
    ? (raw.paymentSource as FinancePaymentSource)
    : 'personal';
  const amount = roundMoney(Math.max(0, Number(raw.amount) || 0));
  if (amount <= 0) return null;

  return {
    id: String(raw.id),
    date: safeDate,
    month: safeMonth,
    category: cat,
    title: String(raw.title || '').trim() || 'قيد مالي',
    amount,
    paidBy: String(raw.paidBy || '').trim() || 'الإدارة',
    paymentSource: paySrc,
    notes: raw.notes ? String(raw.notes).trim() : '',
    createdBy: raw.createdBy ? String(raw.createdBy) : '',
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || raw.createdAt || new Date().toISOString()),
  };
}

function resolveOrderMonth(createdAt?: string): string {
  if (!createdAt) return '';
  try {
    const d = new Date(createdAt);
    if (Number.isNaN(d.getTime())) return '';
    return getCairoDateString(d).slice(0, 7);
  } catch {
    return '';
  }
}

function parseMonthNotesMeta(rawNotes?: string): { ignoreAutoOrders: boolean; text: string } {
  const s = String(rawNotes || '').trim();
  if (!s) return { ignoreAutoOrders: false, text: '' };
  if (s.startsWith('{')) {
    try {
      const parsed = JSON.parse(s);
      return {
        ignoreAutoOrders: Boolean(parsed?.ignoreAutoOrders),
        text: String(parsed?.text || ''),
      };
    } catch {}
  }
  return { ignoreAutoOrders: false, text: s };
}

function serializeMonthNotesMeta(ignoreAutoOrders: boolean, text = ''): string {
  if (!ignoreAutoOrders) return text.slice(0, 1000);
  return JSON.stringify({ ignoreAutoOrders: true, ...(text ? { text } : {}) }).slice(0, 1000);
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

function parseManualSaleEntry(entry: FinanceEntry): ManualSaleBatch | null {
  if (entry.category !== 'extra_income' || !entry.notes) return null;
  const trimmed = entry.notes.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const meta = JSON.parse(trimmed);
    if (meta?.type !== 'manual_sale') return null;
    const quantity = Math.max(1, Math.round(Number(meta.quantity) || 1));
    const unitCost = roundMoney(Math.max(0, Number(meta.unitCost) || 0));
    const unitSell = roundMoney(Math.max(0, Number(meta.unitSell) || entry.amount / quantity));
    const totalCost = roundMoney(quantity * unitCost);
    const totalSell = roundMoney(quantity * unitSell);
    const totalProfit = roundMoney(totalSell - totalCost);
    return {
      id: entry.id,
      date: entry.date,
      month: entry.month,
      productId: String(meta.productId || ''),
      productName: String(meta.productName || entry.title || 'منتج'),
      optionLabel: String(meta.optionLabel || ''),
      quantity,
      unitCost,
      unitSell,
      totalCost,
      totalSell,
      totalProfit,
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateAdmin(req);
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const todayCairo = getCairoDateString();
    const currentMonth = todayCairo.slice(0, 7);
    const reqMonth = searchParams.get('month') || currentMonth;
    const selectedMonth = isValidMonthKey(reqMonth) ? reqMonth : currentMonth;
    const monthsWindow = Math.min(24, Math.max(3, Number(searchParams.get('months')) || 12));

    const [rawEntries, rawOrders, rawProducts, rawSettings] = await Promise.all([
      restListCollection(COLLECTIONS.FINANCE_ENTRIES, auth.authToken, 500).catch(() => []),
      restListCollection(COLLECTIONS.ORDERS, auth.authToken, 500).catch(() => []),
      restListCollection(COLLECTIONS.PRODUCTS, auth.authToken, 500).catch(() => []),
      restListCollection(COLLECTIONS.FINANCE_SETTINGS, auth.authToken, 200).catch(() => []),
    ]);

    // Extract saved partners list & saved manual monthly incomes / ignoreAutoOrders flags from finance_settings
    let configuredPartners: string[] = [];
    let hasPartnersConfig = false;
    const monthlyIncomeMap: Record<
      string,
      { monthlyIncome: number; notes: string; saved: boolean; ignoreAutoOrders: boolean }
    > = {};

    for (const s of rawSettings) {
      if (s.id === 'partners') {
        hasPartnersConfig = true;
        configuredPartners = Array.isArray(s.partners)
          ? s.partners.map((p: any) => String(p || '').trim()).filter(Boolean)
          : [];
      } else if (typeof s.id === 'string' && s.id.startsWith('month_')) {
        const mk = s.id.slice(6);
        if (isValidMonthKey(mk)) {
          const meta = parseMonthNotesMeta(s.notes);
          monthlyIncomeMap[mk] = {
            monthlyIncome: roundMoney(Math.max(0, Number(s.monthlyIncome) || 0)),
            notes: meta.text,
            saved: true,
            ignoreAutoOrders: meta.ignoreAutoOrders,
          };
        }
      }
    }

    // Fallback single-doc lookup for `partners` in case list omitted empty doc
    if (!hasPartnersConfig) {
      const directPartnersDoc = await restGetDoc(
        COLLECTIONS.FINANCE_SETTINGS,
        'partners',
        auth.authToken
      ).catch(() => null);
      if (directPartnersDoc) {
        hasPartnersConfig = true;
        configuredPartners = Array.isArray(directPartnersDoc.partners)
          ? directPartnersDoc.partners.map((p: any) => String(p || '').trim()).filter(Boolean)
          : [];
      }
    }

    const entries: FinanceEntry[] = rawEntries
      .map(normalizeEntry)
      .filter((e): e is FinanceEntry => e !== null)
      .sort((a, b) => {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });

    const productCostMap = buildProductCostMap(rawProducts);

    // Catalog list for quick manual product sales entry (with per-option price & costPrice!)
    const catalogProducts = rawProducts
      .map((p: any) => {
        const nameAr = typeof p?.name === 'object' ? p.name?.ar || p.name?.en || '' : String(p?.name || '');
        const nameEn = typeof p?.name === 'object' ? p.name?.en || nameAr : nameAr;
        const base = Number(p?.basePrice) || Number(p?.price) || 0;
        const disc = Number(p?.discountedPrice) || 0;
        const sellPrice = disc > 0 && disc < base ? disc : base;
        const costPrice = Math.max(0, Number(p?.costPrice) || 0);
        const options: Array<{ group: string; name: string; price: number; costPrice: number }> = [];
        const groups: Array<{ prop: string; label: string }> = [
          { prop: 'colors', label: 'لون' },
          { prop: 'sizes', label: 'مقاس' },
          { prop: 'materials', label: 'خامة' },
          { prop: 'shapes', label: 'شكل' },
          { prop: 'customOptions', label: p?.customOptionsLabel || 'خيار' },
        ];
        for (const g of groups) {
          if (Array.isArray(p?.[g.prop])) {
            for (const o of p[g.prop]) {
              if (!o?.name) continue;
              options.push({
                group: g.label,
                name: String(o.name),
                price: Number(o.price) > 0 ? Number(o.price) : sellPrice,
                costPrice: Number(o.costPrice) > 0 ? Number(o.costPrice) : costPrice,
              });
            }
          }
        }
        return {
          id: String(p.id),
          nameAr: nameAr.trim(),
          nameEn: nameEn.trim(),
          sellPrice: roundMoney(sellPrice),
          costPrice: roundMoney(costPrice),
          options,
        };
      })
      .filter((p) => p.nameAr)
      .sort((a, b) => a.nameAr.localeCompare(b.nameAr, 'ar'));

    // 1. Live Warehouse Stock Valuation
    let totalProducts = 0;
    let totalUnitsInStock = 0;
    let inventoryCostValue = 0;
    let inventoryRetailValue = 0;
    let productsMissingCost = 0;

    for (const p of rawProducts) {
      totalProducts += 1;
      const stock = Math.max(0, Number(p?.stock) || 0);
      const costPrice = Math.max(0, Number(p?.costPrice) || 0);
      const sellPrice = Math.max(0, Number(p?.salePrice) || Number(p?.price) || 0);
      if (costPrice <= 0) productsMissingCost += 1;
      totalUnitsInStock += stock;
      inventoryCostValue += stock * costPrice;
      inventoryRetailValue += stock * sellPrice;
    }

    const warehouseInventory = {
      totalProducts,
      totalUnitsInStock,
      inventoryCostValue: roundMoney(inventoryCostValue),
      inventoryRetailValue: roundMoney(inventoryRetailValue),
      expectedInventoryProfit: roundMoney(inventoryRetailValue - inventoryCostValue),
      productsMissingCost,
    };

    // 2. Build Monthly Buckets
    const monthBuckets = new Map<string, MonthlyAuditBucket>();
    const getBucket = (monthKey: string): MonthlyAuditBucket => {
      let b = monthBuckets.get(monthKey);
      if (!b) {
        b = createEmptyAuditBucket(monthKey);
        monthBuckets.set(monthKey, b);
      }
      return b;
    };

    const windowMonths: string[] = [];
    for (let i = monthsWindow - 1; i >= 0; i--) {
      const mk = shiftMonthKey(currentMonth, -i);
      windowMonths.push(mk);
      getBucket(mk);
    }
    getBucket(selectedMonth);

    const allTimeBucket = createEmptyAuditBucket('all');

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
    const selectedMonthSoldMap = new Map<string, SoldItemBreakdownRow>();

    for (const ord of rawOrders) {
      if (!isRevenueEligibleOrder(ord?.status)) continue;
      const fin = computeOrderFinancials(ord, productCostMap);
      const mk = resolveOrderMonth(ord?.createdAt);
      const isMonthAutoIgnored = Boolean(mk && monthlyIncomeMap[mk]?.ignoreAutoOrders);
      const ordItems = Array.isArray(ord?.items) ? ord.items : [];
      const itemsSold = ordItems.reduce(
        (sum: number, it: any) => sum + Math.max(1, Number(it?.quantity) || 1),
        0
      );

      const applyOrder = (b: MonthlyAuditBucket) => {
        b.ordersCount += 1;
        b.itemsSold += itemsSold;
        b.productSales += fin.productSales;
        b.shippingFeesTotal += fin.shippingAmount;
        b.cogsTotal += fin.totalCost;
      };

      if (!isMonthAutoIgnored) {
        applyOrder(allTimeBucket);
        if (isValidMonthKey(mk)) {
          applyOrder(getBucket(mk));
        }
      }

      // Build detailed product + option sales/cost/profit table for selectedMonth (only when auto orders enabled)
      if (mk === selectedMonth && !isMonthAutoIgnored) {
        const discountRatio =
          fin.subtotal > 0 && fin.discountAmount > 0
            ? Math.max(0, (fin.subtotal - fin.discountAmount) / fin.subtotal)
            : 1;

        for (const it of ordItems) {
          const qty = Math.max(1, Number(it?.quantity) || 1);
          const unitSellRaw =
            (Number(it?.unitPrice ?? it?.price) || 0) + (Number(it?.customizationPrice) || 0);
          const lineSell = unitSellRaw * qty * discountRatio;
          const unitCost = resolveItemUnitCost(it, productCostMap);
          const lineCost = unitCost * qty;

          const nameAr =
            typeof it?.productName === 'object'
              ? it.productName?.ar || it.productName?.en || 'منتج'
              : typeof it?.name === 'object'
              ? it.name?.ar || it.name?.en || 'منتج'
              : String(it?.productName || it?.name || 'منتج');
          const nameEn =
            typeof it?.productName === 'object'
              ? it.productName?.en || nameAr
              : typeof it?.name === 'object'
              ? it.name?.en || nameAr
              : nameAr;
          const optionLabel = extractOrderItemOptionLabel(it);
          const baseKey = String(it?.productId || nameAr).trim().toLowerCase();
          const rowKey = optionLabel ? `${baseKey}::${optionLabel.toLowerCase()}` : baseKey;

          let row = selectedMonthSoldMap.get(rowKey);
          if (!row) {
            row = {
              key: rowKey,
              nameAr,
              nameEn,
              optionLabel,
              quantity: 0,
              totalSell: 0,
              totalCost: 0,
              totalProfit: 0,
              avgUnitSell: 0,
              avgUnitCost: 0,
              missingCost: false,
            };
            selectedMonthSoldMap.set(rowKey, row);
          }
          row.quantity += qty;
          row.totalSell += lineSell;
          row.totalCost += lineCost;
          if (unitCost <= 0) row.missingCost = true;
        }
      }
    }

    const selectedMonthSoldItems: SoldItemBreakdownRow[] = Array.from(selectedMonthSoldMap.values())
      .map((r) => {
        const totalSell = roundMoney(r.totalSell);
        const totalCost = roundMoney(r.totalCost);
        const totalProfit = roundMoney(totalSell - totalCost);
        return {
          ...r,
          totalSell,
          totalCost,
          totalProfit,
          avgUnitSell: r.quantity > 0 ? roundMoney(totalSell / r.quantity) : 0,
          avgUnitCost: r.quantity > 0 ? roundMoney(totalCost / r.quantity) : 0,
        };
      })
      .sort((a, b) => b.totalSell - a.totalSell);

    // Separate Manual Product Sales Batches from standard expense entries
    const selectedMonthManualSales: ManualSaleBatch[] = [];
    for (const entry of entries) {
      const manualBatch = parseManualSaleEntry(entry);
      if (manualBatch) {
        // Add manual product sale directly into productSales, cogsTotal & itemsSold (NOT extraIncome!)
        const applyManualSale = (b: MonthlyAuditBucket) => {
          b.itemsSold += manualBatch.quantity;
          b.productSales += manualBatch.totalSell;
          b.cogsTotal += manualBatch.totalCost;
          b.entriesCount += 1;
        };
        applyManualSale(allTimeBucket);
        if (isValidMonthKey(entry.month)) {
          applyManualSale(getBucket(entry.month));
        }
        if (entry.month === selectedMonth) {
          selectedMonthManualSales.push(manualBatch);
        }
        continue;
      }
      applyEntryToBucket(allTimeBucket, entry);
      if (isValidMonthKey(entry.month)) {
        applyEntryToBucket(getBucket(entry.month), entry);
      }
    }

    finalizeAuditBucket(allTimeBucket);
    for (const b of monthBuckets.values()) {
      finalizeAuditBucket(b);
    }

    const selectedMonthSummary = getBucket(selectedMonth);
    const monthlySeries = windowMonths.map((mk) => getBucket(mk));
    const availableMonths = Array.from(monthBuckets.keys()).sort((a, b) => b.localeCompare(a));

    const selectedMonthEntries = entries.filter(
      (e) => e.month === selectedMonth && !parseManualSaleEntry(e)
    );
    const partnersSelectedMonth = computePartnerSummaries(selectedMonthEntries);
    const partnersAllTime = computePartnerSummaries(entries);

    // Combine configured partners + any historical payer names
    const knownPartnersSet = new Set<string>(configuredPartners);
    for (const p of partnersAllTime) {
      if (p.name) knownPartnersSet.add(p.name);
    }

    // Selected month manual income record & ignoreAutoOrders flag
    const savedMonthIncome = monthlyIncomeMap[selectedMonth] || {
      monthlyIncome: 0,
      notes: '',
      saved: false,
      ignoreAutoOrders: false,
    };

    // Total manual income across all saved months
    const totalSavedMonthlyIncomes = roundMoney(
      Object.values(monthlyIncomeMap).reduce((sum, x) => sum + (x.monthlyIncome || 0), 0)
    );

    return NextResponse.json(
      {
        success: true,
        todayDate: todayCairo,
        currentMonth,
        selectedMonth,
        ignoreAutoOrders: savedMonthIncome.ignoreAutoOrders,
        selectedMonthSummary,
        allTimeSummary: allTimeBucket,
        monthlySeries,
        availableMonths,
        selectedMonthEntries,
        selectedMonthSoldItems,
        selectedMonthManualSales,
        catalogProducts,
        allEntries: entries,
        partnersSelectedMonth,
        partnersAllTime,
        configuredPartners,
        hasPartnersConfig,
        partnersCount: Math.max(1, configuredPartners.length || 2),
        knownPartners: Array.from(knownPartnersSet),
        savedMonthIncome,
        monthlyIncomeMap,
        totalSavedMonthlyIncomes,
        warehouseInventory,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('[api/admin/finance GET] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to load financial audit data' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateAdmin(req);
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const action = String(body?.action || 'create_entry');

    // Action 1: Save Partners Count Only (1..30, stored as string slots in `partners` to stay 100% compatible with Firestore rules)
    if (action === 'save_partners_count') {
      const rawCount = Math.floor(Number(body?.partnersCount) || 1);
      const count = Math.min(30, Math.max(1, rawCount));
      const slots = Array.from({ length: count }, (_, idx) => String(idx + 1));
      const docData = {
        partners: slots,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.actor.slice(0, 128),
      };
      await restSetDoc(COLLECTIONS.FINANCE_SETTINGS, 'partners', docData, auth.authToken, false);
      return NextResponse.json({
        success: true,
        partnersCount: count,
        partners: slots,
        hasPartnersConfig: true,
      });
    }

    // Action 1A: Explicit Remove Partner (PIN protected, deterministic)
    if (action === 'remove_partner') {
      const pin = req.headers.get('x-finance-pin') || body?.pin;
      if (!isValidFinancePin(pin)) {
        return NextResponse.json(
          { error: 'الرقم السري غير صحيح — حذف الشريك يتطلب الرقم السري', code: 'INVALID_PIN' },
          { status: 403 }
        );
      }

      const targetName = String(body?.partnerName || '').trim();
      if (!targetName) {
        return NextResponse.json({ error: 'Partner name is required' }, { status: 400 });
      }

      const existingDoc = await restGetDoc(COLLECTIONS.FINANCE_SETTINGS, 'partners', auth.authToken).catch(
        () => null
      );
      const baseList: string[] =
        existingDoc && Array.isArray(existingDoc.partners)
          ? existingDoc.partners.map((p: any) => String(p || '').trim()).filter(Boolean)
          : Array.isArray(body?.currentPartners)
          ? body.currentPartners.map((p: any) => String(p || '').trim()).filter(Boolean)
          : [];

      const cleaned = baseList.filter((n) => n.toLowerCase() !== targetName.toLowerCase());
      const docData = {
        partners: cleaned,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.actor.slice(0, 128),
      };
      await restSetDoc(COLLECTIONS.FINANCE_SETTINGS, 'partners', docData, auth.authToken, false);
      return NextResponse.json({ success: true, partners: cleaned, hasPartnersConfig: true });
    }

    // Action 1B: Save Partners List (Adding is free; removing/renaming existing partner requires PIN!)
    if (action === 'save_partners') {
      const incomingRaw = Array.isArray(body?.partners) ? body.partners : [];
      const cleaned: string[] = [];
      const seen = new Set<string>();
      for (const item of incomingRaw) {
        const name = String(item || '').trim().slice(0, 80);
        if (name && !seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          cleaned.push(name);
        }
      }
      if (cleaned.length > 30) {
        return NextResponse.json({ error: 'Too many partners (max 30)' }, { status: 400 });
      }

      const existingDoc = await restGetDoc(COLLECTIONS.FINANCE_SETTINGS, 'partners', auth.authToken).catch(
        () => null
      );
      const prevPartners: string[] = Array.isArray(existingDoc?.partners)
        ? existingDoc!.partners.map((p: any) => String(p || '').trim()).filter(Boolean)
        : [];
      const removedAny = prevPartners.some(
        (oldName) => !cleaned.some((n) => n.toLowerCase() === oldName.toLowerCase())
      );

      if (removedAny) {
        const pin = req.headers.get('x-finance-pin') || body?.pin;
        if (!isValidFinancePin(pin)) {
          return NextResponse.json(
            { error: 'الرقم السري غير صحيح — حذف أو تعديل شريك يتطلب الرقم السري', code: 'INVALID_PIN' },
            { status: 403 }
          );
        }
      }

      const docData = {
        partners: cleaned,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.actor.slice(0, 128),
      };
      await restSetDoc(COLLECTIONS.FINANCE_SETTINGS, 'partners', docData, auth.authToken, false);
      return NextResponse.json({ success: true, partners: cleaned });
    }

    // Action 2: Save Monthly Total Income (Preserves ignoreAutoOrders meta; PIN required when editing saved > 0)
    if (action === 'save_monthly_income') {
      const month = String(body?.month || '').trim();
      if (!isValidMonthKey(month)) {
        return NextResponse.json({ error: 'Invalid month (YYYY-MM)' }, { status: 400 });
      }
      const monthlyIncome = roundMoney(Math.max(0, Number(body?.monthlyIncome) || 0));
      const docId = `month_${month}`;

      const existingDoc = await restGetDoc(COLLECTIONS.FINANCE_SETTINGS, docId, auth.authToken).catch(
        () => null
      );
      const existingMeta = parseMonthNotesMeta(existingDoc?.notes);
      if (existingDoc && Number(existingDoc.monthlyIncome) > 0) {
        const pin = req.headers.get('x-finance-pin') || body?.pin;
        if (!isValidFinancePin(pin)) {
          return NextResponse.json(
            { error: 'الرقم السري غير صحيح — تعديل الإيراد المحفوظ يتطلب الرقم السري', code: 'INVALID_PIN' },
            { status: 403 }
          );
        }
      }

      const nextNotes = serializeMonthNotesMeta(
        existingMeta.ignoreAutoOrders,
        String(body?.notes ?? existingMeta.text ?? '').trim()
      );

      const docData = {
        month,
        monthlyIncome,
        notes: nextNotes,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.actor.slice(0, 128),
      };
      await restSetDoc(COLLECTIONS.FINANCE_SETTINGS, docId, docData, auth.authToken, false);
      return NextResponse.json({
        success: true,
        savedMonthIncome: {
          monthlyIncome,
          notes: existingMeta.text,
          saved: true,
          ignoreAutoOrders: existingMeta.ignoreAutoOrders,
        },
      });
    }

    // Action 3: Toggle Automatic Website Orders for a Month (PIN 442001 protected!)
    if (action === 'toggle_auto_orders') {
      const pin = req.headers.get('x-finance-pin') || body?.pin;
      if (!isValidFinancePin(pin)) {
        return NextResponse.json(
          { error: 'الرقم السري غير صحيح', code: 'INVALID_PIN' },
          { status: 403 }
        );
      }
      const month = String(body?.month || '').trim();
      if (!isValidMonthKey(month)) {
        return NextResponse.json({ error: 'Invalid month (YYYY-MM)' }, { status: 400 });
      }
      const ignoreAutoOrders = Boolean(body?.ignoreAutoOrders);
      const docId = `month_${month}`;
      const existingDoc = await restGetDoc(COLLECTIONS.FINANCE_SETTINGS, docId, auth.authToken).catch(
        () => null
      );
      const existingMeta = parseMonthNotesMeta(existingDoc?.notes);
      const docData = {
        month,
        monthlyIncome: roundMoney(Math.max(0, Number(existingDoc?.monthlyIncome) || 0)),
        notes: serializeMonthNotesMeta(ignoreAutoOrders, existingMeta.text),
        updatedAt: new Date().toISOString(),
        updatedBy: auth.actor.slice(0, 128),
      };
      await restSetDoc(COLLECTIONS.FINANCE_SETTINGS, docId, docData, auth.authToken, false);
      return NextResponse.json({ success: true, month, ignoreAutoOrders });
    }

    // Action 4: Reset / Zero Entire Month to Start Fresh from 0 (PIN 442001 protected!)
    // Safely zeroes out the audit month (disables old auto-orders for this month, zeroes extra income,
    // and removes manual finance entries for this month — NEVER deletes real customer orders!)
    if (action === 'reset_month') {
      const pin = req.headers.get('x-finance-pin') || body?.pin;
      if (!isValidFinancePin(pin)) {
        return NextResponse.json(
          { error: 'الرقم السري غير صحيح — تصفير الشهر يتطلب الرقم السري', code: 'INVALID_PIN' },
          { status: 403 }
        );
      }
      const month = String(body?.month || '').trim();
      if (!isValidMonthKey(month)) {
        return NextResponse.json({ error: 'Invalid month (YYYY-MM)' }, { status: 400 });
      }
      const clearEntries = body?.clearEntries !== false;
      const ignoreAutoOrders = body?.ignoreAutoOrders !== false;

      let deletedEntriesCount = 0;
      if (clearEntries) {
        const allDocs = await restListCollection(COLLECTIONS.FINANCE_ENTRIES, auth.authToken, 500).catch(
          () => []
        );
        const targetIds = allDocs
          .filter((d) => {
            const m = String(d?.month || (typeof d?.date === 'string' ? d.date.slice(0, 7) : ''));
            return m === month && d?.id;
          })
          .map((d) => String(d.id));
        for (const eid of targetIds) {
          await restDeleteDoc(COLLECTIONS.FINANCE_ENTRIES, eid, auth.authToken).catch(() => {});
          deletedEntriesCount += 1;
        }
      }

      const docId = `month_${month}`;
      await restSetDoc(
        COLLECTIONS.FINANCE_SETTINGS,
        docId,
        {
          month,
          monthlyIncome: 0,
          notes: serializeMonthNotesMeta(ignoreAutoOrders, ''),
          updatedAt: new Date().toISOString(),
          updatedBy: auth.actor.slice(0, 128),
        },
        auth.authToken,
        false
      );

      return NextResponse.json({
        success: true,
        month,
        deletedEntriesCount,
        ignoreAutoOrders,
      });
    }

    // Action 5: Create Manual Product Sales Batch (supports adding the SAME product multiple times with different cost/sell/qty!)
    if (action === 'create_manual_sale') {
      const rawDate = String(body?.date || '').trim();
      const date = isValidDateKey(rawDate) ? rawDate : getCairoDateString();
      const month = getMonthFromDate(date);
      const productId = String(body?.productId || '').trim().slice(0, 128);
      const productName = String(body?.productName || body?.title || '').trim().slice(0, 200);
      const optionLabel = String(body?.optionLabel || '').trim().slice(0, 120);
      const quantity = Math.max(1, Math.round(Number(body?.quantity) || 1));
      const unitCost = roundMoney(Math.max(0, Number(body?.unitCost) || 0));
      const unitSell = roundMoney(Math.max(0, Number(body?.unitSell) || 0));

      if (!productName) {
        return NextResponse.json({ error: 'Product name is required' }, { status: 400 });
      }
      if (!Number.isFinite(unitSell) || unitSell <= 0) {
        return NextResponse.json({ error: 'Selling price must be greater than 0' }, { status: 400 });
      }

      const totalCost = roundMoney(quantity * unitCost);
      const totalSell = roundMoney(quantity * unitSell);
      const totalProfit = roundMoney(totalSell - totalCost);
      const nowIso = new Date().toISOString();
      const id = `fin_sale_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const notesJson = JSON.stringify({
        type: 'manual_sale',
        productId,
        productName,
        optionLabel,
        quantity,
        unitCost,
        unitSell,
        totalCost,
        totalSell,
        totalProfit,
      }).slice(0, 2000);

      const entry: FinanceEntry = {
        id,
        date,
        month,
        category: 'extra_income',
        title: optionLabel ? `${productName} (${optionLabel})` : productName,
        amount: totalSell,
        paidBy: 'المتجر',
        paymentSource: 'store_safe',
        notes: notesJson,
        createdBy: auth.actor.slice(0, 128),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await restSetDoc(COLLECTIONS.FINANCE_ENTRIES, id, entry, auth.authToken, false);
      return NextResponse.json({
        success: true,
        entry,
        batch: parseManualSaleEntry(entry),
      });
    }

    // Default Action: Create new ledger entry
    const rawDate = String(body?.date || '').trim();
    const date = isValidDateKey(rawDate) ? rawDate : getCairoDateString();
    const month = getMonthFromDate(date);
    const category = String(body?.category || '') as FinanceEntryCategory;
    const title = String(body?.title || '').trim().slice(0, 300);
    const amount = roundMoney(Number(body?.amount) || 0);
    const paidBy = String(body?.paidBy || 'المتجر').trim().slice(0, 120) || 'المتجر';
    const paymentSource = VALID_PAYMENT_SOURCES.includes(body?.paymentSource)
      ? (body.paymentSource as FinancePaymentSource)
      : 'store_safe';
    const notes = String(body?.notes || '').trim().slice(0, 2000);

    if (!FINANCE_CATEGORY_KEYS.includes(category)) {
      return NextResponse.json({ error: 'Invalid category' }, { status: 400 });
    }
    if (!title) {
      return NextResponse.json({ error: 'Title/description is required' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
      return NextResponse.json({ error: 'Amount must be greater than 0' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const id = `fin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const entry: FinanceEntry = {
      id,
      date,
      month,
      category,
      title,
      amount,
      paidBy,
      paymentSource,
      notes,
      createdBy: auth.actor.slice(0, 128),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await restSetDoc(COLLECTIONS.FINANCE_ENTRIES, id, entry, auth.authToken, false);

    return NextResponse.json({ success: true, entry });
  } catch (err: any) {
    console.error('[api/admin/finance POST] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to save finance record' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await authenticateAdmin(req);
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const pin = req.headers.get('x-finance-pin') || body?.pin;
    if (!isValidFinancePin(pin)) {
      return NextResponse.json(
        { error: 'الرقم السري غير صحيح', code: 'INVALID_PIN' },
        { status: 403 }
      );
    }
    return NextResponse.json({ success: true, verified: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'PIN verification failed' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authenticateAdmin(req);
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const pin = req.headers.get('x-finance-pin') || body?.pin;
    if (!isValidFinancePin(pin)) {
      return NextResponse.json(
        { error: 'الرقم السري غير صحيح — لا يمكن تعديل القيد بدون الرقم السري الصحيح', code: 'INVALID_PIN' },
        { status: 403 }
      );
    }

    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Entry id is required' }, { status: 400 });
    }

    const existing = await restGetDoc(COLLECTIONS.FINANCE_ENTRIES, id, auth.authToken);
    if (!existing) {
      return NextResponse.json({ error: 'Finance entry not found' }, { status: 404 });
    }

    const rawDate = String(body?.date ?? existing.date ?? '').trim();
    const date = isValidDateKey(rawDate) ? rawDate : String(existing.date || getCairoDateString());
    const month = getMonthFromDate(date);

    // Special handling if editing a Manual Product Sale Batch
    if (body?.isManualSale) {
      const existingBatch = parseManualSaleEntry(normalizeEntry(existing)!);
      const productId = String(body?.productId ?? existingBatch?.productId ?? '').trim().slice(0, 128);
      const productName = String(body?.productName ?? existingBatch?.productName ?? existing.title ?? '')
        .trim()
        .slice(0, 200);
      const optionLabel = String(body?.optionLabel ?? existingBatch?.optionLabel ?? '')
        .trim()
        .slice(0, 120);
      const quantity = Math.max(1, Math.round(Number(body?.quantity ?? existingBatch?.quantity ?? 1) || 1));
      const unitCost = roundMoney(Math.max(0, Number(body?.unitCost ?? existingBatch?.unitCost ?? 0) || 0));
      const unitSell = roundMoney(Math.max(0, Number(body?.unitSell ?? existingBatch?.unitSell ?? 0) || 0));

      if (!productName || unitSell <= 0) {
        return NextResponse.json({ error: 'Invalid manual sale fields' }, { status: 400 });
      }
      const totalCost = roundMoney(quantity * unitCost);
      const totalSell = roundMoney(quantity * unitSell);
      const totalProfit = roundMoney(totalSell - totalCost);
      const nowIso = new Date().toISOString();

      const updated: FinanceEntry = {
        id,
        date,
        month,
        category: 'extra_income',
        title: optionLabel ? `${productName} (${optionLabel})` : productName,
        amount: totalSell,
        paidBy: 'المتجر',
        paymentSource: 'store_safe',
        notes: JSON.stringify({
          type: 'manual_sale',
          productId,
          productName,
          optionLabel,
          quantity,
          unitCost,
          unitSell,
          totalCost,
          totalSell,
          totalProfit,
        }).slice(0, 2000),
        createdBy: String(existing.createdBy || auth.actor).slice(0, 128),
        createdAt: String(existing.createdAt || nowIso),
        updatedAt: nowIso,
      };
      await restSetDoc(COLLECTIONS.FINANCE_ENTRIES, id, updated, auth.authToken, false);
      return NextResponse.json({ success: true, entry: updated, batch: parseManualSaleEntry(updated) });
    }

    const category = FINANCE_CATEGORY_KEYS.includes(body?.category)
      ? (body.category as FinanceEntryCategory)
      : (existing.category as FinanceEntryCategory);
    const title = String(body?.title ?? existing.title ?? '').trim().slice(0, 300);
    const amount = roundMoney(Number(body?.amount ?? existing.amount) || 0);
    const paidBy = String(body?.paidBy ?? existing.paidBy ?? '').trim().slice(0, 120);
    const paymentSource = VALID_PAYMENT_SOURCES.includes(body?.paymentSource)
      ? (body.paymentSource as FinancePaymentSource)
      : ((existing.paymentSource as FinancePaymentSource) || 'personal');
    const notes = String(body?.notes ?? existing.notes ?? '').trim().slice(0, 2000);

    if (!title || !paidBy || amount <= 0 || amount > 100000000) {
      return NextResponse.json({ error: 'Invalid entry fields' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const updated: FinanceEntry = {
      id,
      date,
      month,
      category,
      title,
      amount,
      paidBy,
      paymentSource,
      notes,
      createdBy: String(existing.createdBy || auth.actor).slice(0, 128),
      createdAt: String(existing.createdAt || nowIso),
      updatedAt: nowIso,
    };

    await restSetDoc(COLLECTIONS.FINANCE_ENTRIES, id, updated, auth.authToken, false);

    return NextResponse.json({ success: true, entry: updated });
  } catch (err: any) {
    console.error('[api/admin/finance PATCH] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to update finance entry' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authenticateAdmin(req);
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const pin = req.headers.get('x-finance-pin') || body?.pin || searchParams.get('pin');
    if (!isValidFinancePin(pin)) {
      return NextResponse.json(
        { error: 'الرقم السري غير صحيح — لا يمكن حذف القيد بدون الرقم السري الصحيح', code: 'INVALID_PIN' },
        { status: 403 }
      );
    }

    const id = String(searchParams.get('id') || body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Entry id is required' }, { status: 400 });
    }

    await restDeleteDoc(COLLECTIONS.FINANCE_ENTRIES, id, auth.authToken);
    return NextResponse.json({ success: true, id });
  } catch (err: any) {
    console.error('[api/admin/finance DELETE] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to delete finance entry' },
      { status: 500 }
    );
  }
}
