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
  isRevenueEligibleOrder,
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

    const [rawEntries, rawOrders, rawProducts] = await Promise.all([
      restListCollection(COLLECTIONS.FINANCE_ENTRIES, auth.authToken, 500).catch(() => []),
      restListCollection(COLLECTIONS.ORDERS, auth.authToken, 500).catch(() => []),
      restListCollection(COLLECTIONS.PRODUCTS, auth.authToken, 500).catch(() => []),
    ]);

    const entries: FinanceEntry[] = rawEntries
      .map(normalizeEntry)
      .filter((e): e is FinanceEntry => e !== null)
      .sort((a, b) => {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });

    const productCostMap = buildProductCostMap(rawProducts);

    // 1. Live Warehouse Stock Valuation (الجرد الفعلي للمخزن بالتكلفة وسعر البيع)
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

    // 2. Build Monthly Audit Buckets (merging Live Orders + Manual Ledger Entries)
    const monthBuckets = new Map<string, MonthlyAuditBucket>();
    const getBucket = (monthKey: string): MonthlyAuditBucket => {
      let b = monthBuckets.get(monthKey);
      if (!b) {
        b = createEmptyAuditBucket(monthKey);
        monthBuckets.set(monthKey, b);
      }
      return b;
    };

    // Seed last `monthsWindow` months + selectedMonth so charts always have clean continuity
    const windowMonths: string[] = [];
    for (let i = monthsWindow - 1; i >= 0; i--) {
      const mk = shiftMonthKey(currentMonth, -i);
      windowMonths.push(mk);
      getBucket(mk);
    }
    getBucket(selectedMonth);

    const allTimeBucket = createEmptyAuditBucket('all');

    // Apply live revenue-eligible orders to their respective month & all-time
    for (const ord of rawOrders) {
      if (!isRevenueEligibleOrder(ord?.status)) continue;
      const fin = computeOrderFinancials(ord, productCostMap);
      const mk = resolveOrderMonth(ord?.createdAt);
      const itemsSold = Array.isArray(ord?.items)
        ? ord.items.reduce((sum: number, it: any) => sum + Math.max(1, Number(it?.quantity) || 1), 0)
        : 0;

      const applyOrder = (b: MonthlyAuditBucket) => {
        b.ordersCount += 1;
        b.itemsSold += itemsSold;
        b.productSales += fin.productSales;
        b.shippingFeesTotal += fin.shippingAmount;
        b.cogsTotal += fin.totalCost;
      };

      applyOrder(allTimeBucket);
      if (isValidMonthKey(mk)) {
        applyOrder(getBucket(mk));
      }
    }

    // Apply manual finance entries to their respective month & all-time
    for (const entry of entries) {
      applyEntryToBucket(allTimeBucket, entry);
      if (isValidMonthKey(entry.month)) {
        applyEntryToBucket(getBucket(entry.month), entry);
      }
    }

    // Finalize all buckets
    finalizeAuditBucket(allTimeBucket);
    for (const b of monthBuckets.values()) {
      finalizeAuditBucket(b);
    }

    const selectedMonthSummary = getBucket(selectedMonth);
    const monthlySeries = windowMonths.map((mk) => getBucket(mk));

    const availableMonths = Array.from(monthBuckets.keys()).sort((a, b) => b.localeCompare(a));

    const selectedMonthEntries = entries.filter((e) => e.month === selectedMonth);
    const partnersSelectedMonth = computePartnerSummaries(selectedMonthEntries);
    const partnersAllTime = computePartnerSummaries(entries);

    const knownPartnersSet = new Set<string>();
    for (const p of partnersAllTime) {
      if (p.name) knownPartnersSet.add(p.name);
    }

    return NextResponse.json(
      {
        success: true,
        todayDate: todayCairo,
        currentMonth,
        selectedMonth,
        selectedMonthSummary,
        allTimeSummary: allTimeBucket,
        monthlySeries,
        availableMonths,
        selectedMonthEntries,
        allEntries: entries,
        partnersSelectedMonth,
        partnersAllTime,
        knownPartners: Array.from(knownPartnersSet),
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
    const rawDate = String(body?.date || '').trim();
    const date = isValidDateKey(rawDate) ? rawDate : getCairoDateString();
    const month = getMonthFromDate(date);
    const category = String(body?.category || '') as FinanceEntryCategory;
    const title = String(body?.title || '').trim().slice(0, 300);
    const amount = roundMoney(Number(body?.amount) || 0);
    const paidBy = String(body?.paidBy || '').trim().slice(0, 120);
    const paymentSource = VALID_PAYMENT_SOURCES.includes(body?.paymentSource)
      ? (body.paymentSource as FinancePaymentSource)
      : 'personal';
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
    if (!paidBy) {
      return NextResponse.json({ error: 'Partner / payer name is required' }, { status: 400 });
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
      { error: err?.message || 'Failed to create finance entry' },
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
