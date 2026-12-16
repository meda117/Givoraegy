// ============================================================
// GIVORA — UNIFIED ORDER FINANCIALS, NET PROFIT & DEPOSIT ENGINE
// Single source of truth used across:
//  - Admin Overview Dashboard
//  - Admin Analytics & Profit Reports (Daily / Historical / All-Time)
//  - Admin Orders Table, Details Modal, Copy Summary & Shipping Waybill
//  - Server API routes (/api/orders, /api/admin/analytics)
//
// Core Accounting Rules:
//  1. Product Sales = max(0, subtotal - discountAmount)  [NEVER includes shipping!]
//  2. Product Cost (COGS) = sum(item.quantity * unitCost)
//  3. Net Profit = Product Sales - Product Cost          [Independent of shipping!]
//  4. Shipping Fee is tracked separately (`shippingFeePaid: boolean`)
//  5. Product Deposit (`depositPaid` + `depositAmount`) is deducted ONLY from
//     Product Sales — completely separate from the Shipping Fee!
//  6. Remaining COD = (Product Sales - Deposit) + (shippingFeePaid ? 0 : shippingAmount)
// ============================================================

export interface OrderFinancialBreakdown {
  subtotal: number;
  discountAmount: number;
  /** Product sales strictly excluding shipping fees */
  productSales: number;
  /** Courier shipping fee (kept separate from store sales) */
  shippingAmount: number;
  /** Customer-facing invoice grand total (productSales + shippingAmount) */
  grandTotal: number;
  /** Whether the customer transferred the shipping fee */
  shippingFeePaid: boolean;
  /** Shipping fee portion already transferred */
  shippingPaidAmount: number;
  /** Shipping fee still due on delivery */
  remainingShippingDue: number;
  /** Whether the customer paid a product deposit (separate from shipping) */
  depositPaid: boolean;
  /** Product deposit in EGP deducted ONLY from productSales */
  depositAmount: number;
  /** Remaining product price after deducting ONLY depositAmount */
  remainingProductDue: number;
  /** Total cash transferred by customer so far (shippingPaidAmount + depositAmount) */
  totalTransferred: number;
  /** Final cash due to courier on delivery (remainingProductDue + remainingShippingDue) */
  remainingAmountDue: number;
  /** Total product cost (COGS) */
  totalCost: number;
  /** Net profit = productSales - totalCost (excludes shipping!) */
  netProfit: number;
  /** Net profit margin percentage relative to productSales */
  profitMarginPct: number;
  /** True if cost data was found for at least one item */
  hasCostData: boolean;
  /** Number of items with no costPrice configured */
  missingCostItemsCount: number;
}

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function isRevenueEligibleOrder(status?: string | null): boolean {
  const s = String(status || '').toLowerCase();
  return s !== 'cancelled' && s !== 'returned';
}

function normalizeKeyPart(val?: unknown): string {
  return String(val ?? '').trim().toLowerCase();
}

export function buildProductCostMap(products: Array<Record<string, any>>): Record<string, number> {
  const map: Record<string, number> = {};
  const variantGroups: Array<{ prop: string; groupKey: string }> = [
    { prop: 'colors', groupKey: 'color' },
    { prop: 'sizes', groupKey: 'size' },
    { prop: 'materials', groupKey: 'material' },
    { prop: 'shapes', groupKey: 'shape' },
    { prop: 'customOptions', groupKey: 'custom' },
  ];

  for (const p of products || []) {
    const prodKeys: string[] = [];
    if (p?.id) prodKeys.push(String(p.id).trim());
    const slugAr = typeof p?.slug === 'object' ? p.slug?.ar : p?.slug;
    const slugEn = typeof p?.slug === 'object' ? p.slug?.en : p?.slug;
    const nameAr = typeof p?.name === 'object' ? p.name?.ar : p?.name;
    const nameEn = typeof p?.name === 'object' ? p.name?.en : p?.name;
    if (slugAr) prodKeys.push(`slug:${normalizeKeyPart(slugAr)}`);
    if (slugEn) prodKeys.push(`slug:${normalizeKeyPart(slugEn)}`);
    if (nameAr) prodKeys.push(`name:${normalizeKeyPart(nameAr)}`);
    if (nameEn) prodKeys.push(`name:${normalizeKeyPart(nameEn)}`);

    // 1. Base product costPrice
    const baseCost = Number(p?.costPrice);
    if (Number.isFinite(baseCost) && baseCost > 0) {
      for (const pk of prodKeys) {
        map[pk] = baseCost;
      }
    }

    // 2. Per-option costPrice (Colors, Sizes, Materials, Shapes, Custom Options)
    for (const { prop, groupKey } of variantGroups) {
      const arr = p?.[prop];
      if (!Array.isArray(arr)) continue;
      for (const opt of arr) {
        const optCost = Number(opt?.costPrice);
        const optName = normalizeKeyPart(opt?.name);
        if (!optName || !Number.isFinite(optCost) || optCost <= 0) continue;
        for (const pk of prodKeys) {
          map[`${pk}::${groupKey}::${optName}`] = optCost;
          if (!map[`${pk}::opt::${optName}`]) {
            map[`${pk}::opt::${optName}`] = optCost;
          }
        }
      }
    }
  }
  return map;
}

export function extractOrderItemOptionLabel(item: Record<string, any>): string {
  const snap = item?.customizationSnapshot || item?.customizationData || item?.customization || {};
  const parts: string[] = [];
  const seen = new Set<string>();
  const pushVal = (v?: unknown) => {
    const s = String(v ?? '').trim();
    if (!s) return;
    const lc = s.toLowerCase();
    if (!seen.has(lc)) {
      seen.add(lc);
      parts.push(s);
    }
  };
  pushVal(snap.selectedColor);
  pushVal(snap.selectedSize);
  pushVal(snap.selectedMaterial);
  pushVal(snap.selectedShape);
  if (snap.selectedAttributes && typeof snap.selectedAttributes === 'object') {
    for (const v of Object.values(snap.selectedAttributes)) {
      pushVal(v);
    }
  }
  return parts.join(' / ');
}

export function resolveItemUnitCost(
  item: Record<string, any>,
  productCostMap?: Record<string, number>
): number {
  const directCost = Number(item?.unitCost ?? item?.costPrice);
  if (Number.isFinite(directCost) && directCost > 0) return directCost;

  if (!productCostMap) return 0;

  // Candidate product identifier keys in priority order
  const prodKeys: string[] = [];
  const pid = String(item?.productId || item?.id || '').trim();
  if (pid) prodKeys.push(pid);

  const rawSlug =
    typeof item?.productSlug === 'object'
      ? item.productSlug?.ar || item.productSlug?.en
      : item?.productSlug || item?.slug || '';
  if (rawSlug) prodKeys.push(`slug:${normalizeKeyPart(rawSlug)}`);

  const nameAr =
    typeof item?.productName === 'object'
      ? item.productName?.ar
      : typeof item?.name === 'object'
      ? item.name?.ar
      : item?.productName || item?.name || '';
  const nameEn =
    typeof item?.productName === 'object'
      ? item.productName?.en
      : typeof item?.name === 'object'
      ? item.name?.en
      : '';
  if (nameAr) prodKeys.push(`name:${normalizeKeyPart(nameAr)}`);
  if (nameEn) prodKeys.push(`name:${normalizeKeyPart(nameEn)}`);

  // 1. Check option-specific costPrice first (matches storefront selling-price priority:
  //    color -> size -> material -> shape -> custom / selectedAttributes)
  const snap = item?.customizationSnapshot || item?.customizationData || item?.customization || {};
  const specificChecks: Array<{ groupKey: string; value: string }> = [];
  if (snap.selectedColor) specificChecks.push({ groupKey: 'color', value: normalizeKeyPart(snap.selectedColor) });
  if (snap.selectedSize) specificChecks.push({ groupKey: 'size', value: normalizeKeyPart(snap.selectedSize) });
  if (snap.selectedMaterial) specificChecks.push({ groupKey: 'material', value: normalizeKeyPart(snap.selectedMaterial) });
  if (snap.selectedShape) specificChecks.push({ groupKey: 'shape', value: normalizeKeyPart(snap.selectedShape) });

  for (const { groupKey, value } of specificChecks) {
    if (!value) continue;
    for (const pk of prodKeys) {
      const hit = productCostMap[`${pk}::${groupKey}::${value}`];
      if (hit > 0) return hit;
    }
  }

  if (snap.selectedAttributes && typeof snap.selectedAttributes === 'object') {
    for (const rawVal of Object.values(snap.selectedAttributes)) {
      const val = normalizeKeyPart(rawVal);
      if (!val) continue;
      for (const pk of prodKeys) {
        const customHit = productCostMap[`${pk}::custom::${val}`];
        if (customHit > 0) return customHit;
        const anyHit = productCostMap[`${pk}::opt::${val}`];
        if (anyHit > 0) return anyHit;
      }
    }
  }

  // 2. Fallback to base product costPrice
  for (const pk of prodKeys) {
    const baseHit = productCostMap[pk];
    if (baseHit > 0) return baseHit;
  }

  return 0;
}

export function computeOrderFinancials(
  order: Record<string, any>,
  productCostMap?: Record<string, number>
): OrderFinancialBreakdown {
  const items = Array.isArray(order?.items) ? order.items : [];
  const shippingAmount = Math.max(0, roundMoney(Number(order?.shippingAmount ?? order?.shippingFee) || 0));
  const discountAmount = Math.max(0, roundMoney(Number(order?.discountAmount) || 0));

  // Derive reliable subtotal (prefer explicit order.subtotal, else sum of items, else total - shipping + discount)
  let subtotal = Number(order?.subtotal);
  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    if (items.length > 0) {
      subtotal = items.reduce((sum: number, it: any) => {
        const qty = Math.max(1, Number(it?.quantity) || 1);
        const unit = (Number(it?.unitPrice ?? it?.price) || 0) + (Number(it?.customizationPrice) || 0);
        return sum + qty * unit;
      }, 0);
    } else {
      subtotal = Math.max(0, (Number(order?.total) || 0) - shippingAmount + discountAmount);
    }
  }
  subtotal = Math.max(0, roundMoney(subtotal));

  // 1. Product Sales strictly EXCLUDING shipping!
  const productSales = Math.max(0, roundMoney(subtotal - discountAmount));
  const grandTotal = roundMoney(productSales + shippingAmount);

  // 2. Shipping Fee Paid status (explicit boolean takes precedence over legacy inference)
  let shippingFeePaid: boolean;
  if (typeof order?.shippingFeePaid === 'boolean') {
    shippingFeePaid = order.shippingFeePaid;
  } else if (shippingAmount <= 0) {
    shippingFeePaid = true;
  } else {
    shippingFeePaid =
      order?.paymentStatus === 'paid' ||
      order?.paymentStatus === 'advance_paid' ||
      order?.paymentVerificationStatus === 'verified';
  }

  // 3. Product Deposit (SEPARATE from shipping fee — ONLY deducted from productSales!)
  let depositPaid: boolean;
  let depositAmount: number;

  if (typeof order?.depositPaid === 'boolean' || typeof order?.depositAmount === 'number') {
    const rawDep = Math.max(0, roundMoney(Number(order?.depositAmount) || 0));
    depositPaid = typeof order?.depositPaid === 'boolean' ? order.depositPaid && rawDep > 0 : rawDep > 0;
    depositAmount = depositPaid ? Math.min(productSales, rawDep) : 0;
  } else {
    // Legacy backward-compatibility inference
    if (order?.paymentStatus === 'paid') {
      depositPaid = productSales > 0;
      depositAmount = productSales;
    } else {
      const legacyAdvance = Math.max(0, Number(order?.advanceShippingAmount) || 0);
      if (legacyAdvance > shippingAmount) {
        depositAmount = Math.min(productSales, roundMoney(legacyAdvance - shippingAmount));
        depositPaid = depositAmount > 0;
      } else {
        depositPaid = false;
        depositAmount = 0;
      }
    }
  }

  // 4. Separate Remaining Calculations
  const shippingPaidAmount = shippingFeePaid ? shippingAmount : 0;
  const remainingShippingDue = shippingFeePaid ? 0 : shippingAmount;
  const remainingProductDue = Math.max(0, roundMoney(productSales - depositAmount));
  const totalTransferred = roundMoney(shippingPaidAmount + depositAmount);
  const remainingAmountDue = roundMoney(remainingProductDue + remainingShippingDue);

  // 5. COGS & Net Profit (strictly independent of shipping!)
  let totalCost = 0;
  let hasCostData = false;
  let missingCostItemsCount = 0;

  for (const it of items) {
    const qty = Math.max(1, Number(it?.quantity) || 1);
    const unitCost = resolveItemUnitCost(it, productCostMap);
    if (unitCost > 0) {
      totalCost += qty * unitCost;
      hasCostData = true;
    } else {
      missingCostItemsCount += 1;
    }
  }

  if (!hasCostData && Number(order?.costTotal) > 0) {
    totalCost = Number(order.costTotal);
    hasCostData = true;
  }
  totalCost = roundMoney(totalCost);

  const netProfit = roundMoney(productSales - totalCost);
  const profitMarginPct =
    productSales > 0 ? Math.round((netProfit / productSales) * 1000) / 10 : 0;

  return {
    subtotal,
    discountAmount,
    productSales,
    shippingAmount,
    grandTotal,
    shippingFeePaid,
    shippingPaidAmount,
    remainingShippingDue,
    depositPaid,
    depositAmount,
    remainingProductDue,
    totalTransferred,
    remainingAmountDue,
    totalCost,
    netProfit,
    profitMarginPct,
    hasCostData,
    missingCostItemsCount,
  };
}
