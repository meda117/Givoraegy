import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession, verifyFirebaseIdToken } from '@/lib/firebase/admin-auth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  extractBearerToken,
  restGetDoc,
  restListCollection,
} from '@/lib/firebase/server-firestore';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import {
  TRAFFIC_SOURCE_KEYS,
  getCairoDateString,
  shiftDateString,
  type TrafficSourceKey,
} from '@/lib/analytics/sources';
import {
  buildProductCostMap,
  computeOrderFinancials,
  isRevenueEligibleOrder,
  resolveItemUnitCost,
  roundMoney,
} from '@/lib/orders/financials';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalizeSources(raw: any): Record<TrafficSourceKey, number> {
  const out = {} as Record<TrafficSourceKey, number>;
  for (const key of TRAFFIC_SOURCE_KEYS) {
    out[key] = Number(raw?.[key]) || 0;
  }
  return out;
}

function normalizeDevices(raw: any): { app: number; mobile: number; desktop: number } {
  return {
    app: Number(raw?.app) || 0,
    mobile: Number(raw?.mobile) || 0,
    desktop: Number(raw?.desktop) || 0,
  };
}

function normalizeHourly(raw: any): Array<{ hour: number; label: string; views: number }> {
  const arr: Array<{ hour: number; label: string; views: number }> = [];
  for (let h = 0; h < 24; h++) {
    const key = `h${String(h).padStart(2, '0')}`;
    const label12 =
      h === 0 ? '12 ص' : h < 12 ? `${h} ص` : h === 12 ? '12 م' : `${h - 12} م`;
    arr.push({
      hour: h,
      label: label12,
      views: Number(raw?.[key]) || 0,
    });
  }
  return arr;
}

function normalizeDayDoc(date: string, doc: Record<string, any> | null) {
  const topProductsRaw = doc?.topProducts && typeof doc.topProducts === 'object' ? doc.topProducts : {};
  const topProducts = Object.entries(topProductsRaw)
    .map(([slugKey, count]) => ({
      slugKey,
      views: Number(count) || 0,
    }))
    .filter((x) => x.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, 8);

  return {
    date,
    totalViews: Number(doc?.totalViews) || 0,
    uniqueVisitors: Number(doc?.uniqueVisitors) || 0,
    sources: normalizeSources(doc?.sources),
    sourceUniques: normalizeSources(doc?.sourceUniques),
    devices: normalizeDevices(doc?.devices),
    hourly: normalizeHourly(doc?.hourly),
    topProducts,
    updatedAt: String(doc?.updatedAt || ''),
  };
}

interface ProfitSummaryBucket {
  ordersCount: number;
  itemsSold: number;
  /** Product sales strictly EXCLUDING shipping fees */
  productSales: number;
  /** Shipping fees charged for courier (tracked separately!) */
  shippingFeesTotal: number;
  /** Total product cost (COGS) */
  totalCost: number;
  /** Net profit = productSales - totalCost */
  netProfit: number;
  /** Net profit margin % */
  profitMarginPct: number;
  /** Customer deposits transferred toward product price */
  collectedDeposits: number;
  /** Shipping fees already transferred by customers */
  collectedShipping: number;
  /** Total remaining cash due on delivery */
  remainingCod: number;
  /** Count of orders missing product costPrice on at least 1 item */
  ordersMissingCost: number;
}

function createEmptyBucket(): ProfitSummaryBucket {
  return {
    ordersCount: 0,
    itemsSold: 0,
    productSales: 0,
    shippingFeesTotal: 0,
    totalCost: 0,
    netProfit: 0,
    profitMarginPct: 0,
    collectedDeposits: 0,
    collectedShipping: 0,
    remainingCod: 0,
    ordersMissingCost: 0,
  };
}

function finalizeBucket(b: ProfitSummaryBucket): ProfitSummaryBucket {
  b.productSales = roundMoney(b.productSales);
  b.shippingFeesTotal = roundMoney(b.shippingFeesTotal);
  b.totalCost = roundMoney(b.totalCost);
  b.netProfit = roundMoney(b.productSales - b.totalCost);
  b.profitMarginPct =
    b.productSales > 0 ? Math.round((b.netProfit / b.productSales) * 1000) / 10 : 0;
  b.collectedDeposits = roundMoney(b.collectedDeposits);
  b.collectedShipping = roundMoney(b.collectedShipping);
  b.remainingCod = roundMoney(b.remainingCod);
  return b;
}

interface OrderProfitRow {
  id: string;
  orderNumber: string;
  createdAt: string;
  date: string;
  customerName: string;
  status: string;
  itemsCount: number;
  productSales: number;
  shippingAmount: number;
  shippingFeePaid: boolean;
  depositPaid: boolean;
  depositAmount: number;
  remainingProductDue: number;
  remainingAmountDue: number;
  totalCost: number;
  netProfit: number;
  profitMarginPct: number;
  hasCostData: boolean;
}

interface ProductProfitRow {
  key: string;
  nameAr: string;
  nameEn: string;
  unitsSold: number;
  sales: number;
  cost: number;
  netProfit: number;
  profitMarginPct: number;
}

/**
 * GET /api/admin/analytics?date=YYYY-MM-DD&days=14
 * Returns live daily & all-time traffic stats, source attribution, AND comprehensive
 * Sales (ex-shipping) + COGS + Net Profit analytics with historical date lookup.
 */
export async function GET(req: NextRequest) {
  try {
    let session: { uid: string; email: string } | null = await getAdminSession();
    if (!session) {
      const bearer = extractBearerToken(req);
      if (bearer) {
        const verified = await verifyFirebaseIdToken(bearer).catch(() => null);
        const initialAdminEmail = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
        if (verified && (!initialAdminEmail || verified.email.toLowerCase() === initialAdminEmail)) {
          session = { uid: verified.uid, email: verified.email };
        }
      }
    }
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const access = await getGoogleServiceAccessToken().catch(() => null);
    const token = access?.accessToken || extractBearerToken(req);
    if (!token) {
      return NextResponse.json({ success: false, error: 'Missing analytics credentials' }, { status: 500 });
    }

    const { searchParams } = new URL(req.url);
    const todayStr = getCairoDateString();
    const yesterdayStr = shiftDateString(todayStr, -1);

    const reqDate = (searchParams.get('date') || '').trim();
    const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(reqDate) ? reqDate : todayStr;
    const daysParam = Math.min(30, Math.max(7, Number(searchParams.get('days')) || 14));

    // Fetch daily traffic docs + totals + orders + products in parallel
    const [allDailyDocs, totalsDoc, allOrders, allProducts] = await Promise.all([
      restListCollection('analytics_daily', token, 300).catch(() => []),
      restGetDoc('analytics_meta', 'totals', token).catch(() => null),
      restListCollection(COLLECTIONS.ORDERS, token, 300).catch(() => []),
      restListCollection(COLLECTIONS.PRODUCTS, token, 300).catch(() => []),
    ]);

    const dayMap = new Map<string, Record<string, any>>();
    for (const d of allDailyDocs) {
      const key = String(d.date || d.id || '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
        dayMap.set(key, d);
      }
    }

    // Build live product cost map so BOTH new and historical orders compute accurate Net Profit!
    const productCostMap = buildProductCostMap(allProducts);

    // Aggregate financials by Cairo calendar date (YYYY-MM-DD) & all-time
    const finByDate = new Map<string, ProfitSummaryBucket>();
    const finTotals = createEmptyBucket();
    const orderRowsSelectedDay: OrderProfitRow[] = [];
    const orderRowsAllTime: OrderProfitRow[] = [];

    const prodMapAll = new Map<string, ProductProfitRow>();
    const prodMapSelectedDay = new Map<string, ProductProfitRow>();

    const addOrderToBucket = (bucket: ProfitSummaryBucket, fin: ReturnType<typeof computeOrderFinancials>, pcs: number) => {
      bucket.ordersCount += 1;
      bucket.itemsSold += pcs;
      bucket.productSales += fin.productSales;
      bucket.shippingFeesTotal += fin.shippingAmount;
      bucket.totalCost += fin.totalCost;
      bucket.collectedDeposits += fin.depositAmount;
      bucket.collectedShipping += fin.shippingPaidAmount;
      bucket.remainingCod += fin.remainingAmountDue;
      if (fin.missingCostItemsCount > 0) bucket.ordersMissingCost += 1;
    };

    const addItemsToProductMap = (
      target: Map<string, ProductProfitRow>,
      order: Record<string, any>,
      discountRatio: number
    ) => {
      const items = Array.isArray(order.items) ? order.items : [];
      for (const it of items) {
        const qty = Math.max(1, Number(it?.quantity) || 1);
        const unitSell = (Number(it?.unitPrice ?? it?.price) || 0) + (Number(it?.customizationPrice) || 0);
        const lineSales = roundMoney(qty * unitSell * discountRatio);
        const unitCost = resolveItemUnitCost(it, productCostMap);
        const lineCost = roundMoney(qty * unitCost);

        const nameAr =
          typeof it?.productName === 'object'
            ? it.productName?.ar || it.productName?.en || 'منتج'
            : typeof it?.name === 'object'
            ? it.name?.ar || it.name?.en || 'منتج'
            : String(it?.productName || it?.name || 'منتج');
        const nameEn =
          typeof it?.productName === 'object'
            ? it.productName?.en || it.productName?.ar || 'Product'
            : typeof it?.name === 'object'
            ? it.name?.en || it.name?.ar || 'Product'
            : String(it?.productName || it?.name || 'Product');

        const key = String(it?.productId || it?.id || nameAr).trim();
        const existing = target.get(key) || {
          key,
          nameAr,
          nameEn,
          unitsSold: 0,
          sales: 0,
          cost: 0,
          netProfit: 0,
          profitMarginPct: 0,
        };
        existing.unitsSold += qty;
        existing.sales = roundMoney(existing.sales + lineSales);
        existing.cost = roundMoney(existing.cost + lineCost);
        existing.netProfit = roundMoney(existing.sales - existing.cost);
        existing.profitMarginPct =
          existing.sales > 0 ? Math.round((existing.netProfit / existing.sales) * 1000) / 10 : 0;
        target.set(key, existing);
      }
    };

    // Sort orders newest first
    const sortedOrders = [...allOrders].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    const orderDateSet = new Set<string>();

    for (const order of sortedOrders) {
      if (!isRevenueEligibleOrder(order?.status)) continue;

      const createdDate = order?.createdAt
        ? getCairoDateString(new Date(order.createdAt))
        : todayStr;
      orderDateSet.add(createdDate);

      const fin = computeOrderFinancials(order, productCostMap);
      const items = Array.isArray(order.items) ? order.items : [];
      const pieces = items.reduce((s: number, i: any) => s + Math.max(1, Number(i?.quantity) || 1), 0);
      const discountRatio = fin.subtotal > 0 ? fin.productSales / fin.subtotal : 1;

      if (!finByDate.has(createdDate)) {
        finByDate.set(createdDate, createEmptyBucket());
      }
      addOrderToBucket(finByDate.get(createdDate)!, fin, pieces);
      addOrderToBucket(finTotals, fin, pieces);

      addItemsToProductMap(prodMapAll, order, discountRatio);
      if (createdDate === selectedDate) {
        addItemsToProductMap(prodMapSelectedDay, order, discountRatio);
      }

      const row: OrderProfitRow = {
        id: String(order.id || ''),
        orderNumber: String(order.orderNumber || order.id || ''),
        createdAt: String(order.createdAt || ''),
        date: createdDate,
        customerName: String(
          order.customerName || order.shippingAddress?.fullName || order.customer?.name || 'عميل جيفورا'
        ),
        status: String(order.status || 'new'),
        itemsCount: pieces,
        productSales: fin.productSales,
        shippingAmount: fin.shippingAmount,
        shippingFeePaid: fin.shippingFeePaid,
        depositPaid: fin.depositPaid,
        depositAmount: fin.depositAmount,
        remainingProductDue: fin.remainingProductDue,
        remainingAmountDue: fin.remainingAmountDue,
        totalCost: fin.totalCost,
        netProfit: fin.netProfit,
        profitMarginPct: fin.profitMarginPct,
        hasCostData: fin.hasCostData,
      };

      if (createdDate === selectedDate) {
        orderRowsSelectedDay.push(row);
      }
      if (orderRowsAllTime.length < 30) {
        orderRowsAllTime.push(row);
      }
    }

    // Finalize all financial buckets
    for (const bucket of finByDate.values()) {
      finalizeBucket(bucket);
    }
    finalizeBucket(finTotals);

    const getFinDay = (dateStr: string): ProfitSummaryBucket =>
      finByDate.get(dateStr) || createEmptyBucket();

    const availableDateSet = new Set<string>([...dayMap.keys(), ...orderDateSet]);
    const availableDates = Array.from(availableDateSet).sort((a, b) => b.localeCompare(a));

    const selectedDay = normalizeDayDoc(selectedDate, dayMap.get(selectedDate) || null);
    const today = normalizeDayDoc(todayStr, dayMap.get(todayStr) || null);
    const yesterday = normalizeDayDoc(yesterdayStr, dayMap.get(yesterdayStr) || null);

    // Build chronological trend series ending on todayStr (Traffic + Sales ex-shipping + Net Profit!)
    const dailySeries = [];
    for (let i = daysParam - 1; i >= 0; i--) {
      const ds = shiftDateString(todayStr, -i);
      const doc = dayMap.get(ds);
      const f = getFinDay(ds);
      dailySeries.push({
        date: ds,
        totalViews: Number(doc?.totalViews) || 0,
        uniqueVisitors: Number(doc?.uniqueVisitors) || 0,
        sources: normalizeSources(doc?.sources),
        ordersCount: f.ordersCount,
        productSales: f.productSales,
        totalCost: f.totalCost,
        netProfit: f.netProfit,
        shippingFeesTotal: f.shippingFeesTotal,
      });
    }

    // Recompute fallback traffic totals from daily docs if totals doc doesn't exist yet
    let totalViews = Number(totalsDoc?.totalViews) || 0;
    let totalUniqueVisitors = Number(totalsDoc?.totalUniqueVisitors) || 0;
    let totalSources = normalizeSources(totalsDoc?.sources);
    let totalSourceUniques = normalizeSources(totalsDoc?.sourceUniques);
    let totalDevices = normalizeDevices(totalsDoc?.devices);

    if (totalViews === 0 && allDailyDocs.length > 0) {
      for (const doc of allDailyDocs) {
        totalViews += Number(doc.totalViews) || 0;
        totalUniqueVisitors += Number(doc.uniqueVisitors) || 0;
        for (const k of TRAFFIC_SOURCE_KEYS) {
          totalSources[k] += Number(doc.sources?.[k]) || 0;
          totalSourceUniques[k] += Number(doc.sourceUniques?.[k]) || 0;
        }
        totalDevices.app += Number(doc.devices?.app) || 0;
        totalDevices.mobile += Number(doc.devices?.mobile) || 0;
        totalDevices.desktop += Number(doc.devices?.desktop) || 0;
      }
    }

    const topProductsAllTime = Array.from(prodMapAll.values())
      .sort((a, b) => b.netProfit - a.netProfit || b.sales - a.sales)
      .slice(0, 15);

    const topProductsSelectedDay = Array.from(prodMapSelectedDay.values())
      .sort((a, b) => b.netProfit - a.netProfit || b.sales - a.sales)
      .slice(0, 15);

    return NextResponse.json(
      {
        success: true,
        todayDate: todayStr,
        selectedDate,
        selectedDay,
        today,
        yesterday,
        dailySeries,
        availableDates,
        totals: {
          totalViews,
          totalUniqueVisitors,
          sumDailyUniques: Number(totalsDoc?.sumDailyUniques) || totalUniqueVisitors,
          sources: totalSources,
          sourceUniques: totalSourceUniques,
          devices: totalDevices,
          firstDate: availableDates[availableDates.length - 1] || todayStr,
          updatedAt: String(totalsDoc?.updatedAt || ''),
        },
        financials: {
          today: getFinDay(todayStr),
          yesterday: getFinDay(yesterdayStr),
          selectedDay: getFinDay(selectedDate),
          totals: finTotals,
          selectedDayOrders: orderRowsSelectedDay,
          recentOrders: orderRowsAllTime,
          topProductsSelectedDay,
          topProductsAllTime,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    console.error('[API /admin/analytics] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load analytics' },
      { status: 500 }
    );
  }
}
