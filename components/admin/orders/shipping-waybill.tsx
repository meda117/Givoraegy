// ============================================================
// GIVORA — PREMIUM PRINTABLE SHIPPING WAYBILL (بوليصة شحن احترافية)
// Prints crisply on A4, A5, and 10x15cm thermal shipping label printers
// Uses an in-app full-screen overlay so Close & Back buttons work 100%
// reliably in Android/iOS WebView apps, PWAs, and Desktop browsers.
// ============================================================
import type { RealAdminOrder } from './admin-orders-client';
import { computeOrderFinancials } from '@/lib/orders/financials';
import type { Locale } from '@/types';

export interface WaybillStoreInfo {
  siteNameAr?: string;
  siteNameEn?: string;
  whatsapp?: string;
  contactPhone?: string;
  website?: string;
}

const OVERLAY_ID = 'givora-waybill-overlay';
let activeOverlayCleanup: (() => void) | null = null;

function escapeHtml(val?: string | number | null): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a crisp deterministic barcode-style SVG representing the order code
 */
function generateBarcodeSvg(code: string): string {
  const clean = (code || 'GIVORA').toUpperCase();
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 6;

  // Start guard
  bars.push({ x: cursor, w: 2.5 }); cursor += 4.5;
  bars.push({ x: cursor, w: 1.5 }); cursor += 3.5;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    const pattern = [
      ((ch >> 0) & 1) ? 2.8 : 1.2,
      ((ch >> 1) & 1) ? 2.4 : 1.1,
      ((ch >> 2) & 1) ? 3.0 : 1.4,
      ((ch >> 3) & 1) ? 2.0 : 1.2,
    ];
    for (let j = 0; j < pattern.length; j++) {
      const w = pattern[j];
      if (j % 2 === 0) {
        bars.push({ x: cursor, w });
      }
      cursor += w + 1.3;
    }
    // Additional dense bar for realistic waybill look
    bars.push({ x: cursor, w: ((ch % 3) + 1) * 0.9 });
    cursor += 3.2;
  }

  // End guard
  bars.push({ x: cursor, w: 1.5 }); cursor += 3.5;
  bars.push({ x: cursor, w: 2.8 }); cursor += 8;

  const rects = bars
    .map((b) => `<rect x="${b.x.toFixed(1)}" y="0" width="${b.w.toFixed(1)}" height="44" fill="#000"/>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cursor.toFixed(1)} 44" width="100%" height="44" preserveAspectRatio="none" aria-hidden="true">${rects}</svg>`;
}

export function printShippingWaybill(
  order: RealAdminOrder,
  storeInfo: WaybillStoreInfo = {},
  locale: Locale = 'ar'
) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const isAr = locale === 'ar';
  const cur = isAr ? 'ج.م' : 'EGP';
  const storeNameAr = storeInfo.siteNameAr || 'جيفورا';
  const storeNameEn = storeInfo.siteNameEn || 'GIVORA';
  const storePhone = storeInfo.contactPhone || storeInfo.whatsapp || '01026027582';
  const storeWebsite = storeInfo.website || 'www.givoraegy.com';

  const hidePrices =
    (order.orderNotes || '').includes('إخفاء الأسعار') ||
    (order.orderNotes || '').toLowerCase().includes('hide price');
  const fin = computeOrderFinancials(order);
  const grandTotal = fin.grandTotal;
  const paidPrepaid = fin.totalTransferred;
  const cashToCollect = fin.remainingAmountDue;
  const isPaidFull = cashToCollect <= 0 && grandTotal > 0;

  const totalPieces = order.items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);

  // Simplified customer-facing payment label (never reveals shipping vs deposit split)
  const paymentMethodLabel = isPaidFull
    ? isAr
      ? 'مدفوع بالكامل مسبقاً'
      : 'Fully Prepaid'
    : paidPrepaid > 0
    ? isAr
      ? 'الدفع عند الاستلام (مدفوع جزء مسبقاً)'
      : 'Cash on Delivery (Partially Prepaid)'
    : order.paymentMethod === 'cash_on_delivery'
    ? isAr
      ? 'الدفع عند الاستلام'
      : 'Cash on Delivery'
    : order.paymentMethod === 'instapay'
    ? isAr
      ? 'إنستاباي (InstaPay)'
      : 'InstaPay'
    : order.paymentMethod === 'wallets'
    ? isAr
      ? 'محفظة إلكترونية'
      : 'Mobile Wallet'
    : order.paymentMethod;

  const formattedDate = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US');

  const fullAddressParts = [
    order.governorateName,
    order.cityName,
    order.districtName,
  ].filter(Boolean);

  const streetDetailsParts = [
    order.street,
    order.buildingNumber ? (isAr ? `عمارة ${order.buildingNumber}` : `Bldg ${order.buildingNumber}`) : '',
    order.floor ? (isAr ? `الدور ${order.floor}` : `Floor ${order.floor}`) : '',
    order.apartmentNumber ? (isAr ? `شقة ${order.apartmentNumber}` : `Apt ${order.apartmentNumber}`) : '',
  ].filter(Boolean);

  const itemsRowsHtml = order.items
    .map((item, idx) => {
      const snap = item.customizationSnapshot || {};
      const attrs: string[] = [];
      if (snap.selectedColor) attrs.push(`${isAr ? 'اللون' : 'Color'}: ${snap.selectedColor}`);
      if (snap.selectedSize) attrs.push(`${isAr ? 'المقاس' : 'Size'}: ${snap.selectedSize}`);
      if (snap.selectedMaterial) attrs.push(`${isAr ? 'الخامة' : 'Material'}: ${snap.selectedMaterial}`);
      if (snap.selectedShape) attrs.push(`${isAr ? 'الشكل' : 'Shape'}: ${snap.selectedShape}`);
      if (snap.selectedAttributes) {
        Object.entries(snap.selectedAttributes).forEach(([k, v]) => {
          const entry = `${k}: ${v}`;
          if (!attrs.some((a) => a.includes(String(v)))) attrs.push(entry);
        });
      }
      if (snap.nameToEngrave || snap.customerText) {
        attrs.push(`${isAr ? 'حفر' : 'Engraving'}: "${snap.nameToEngrave || snap.customerText}"`);
      }

      const itemName = isAr
        ? item.productName?.ar || item.productName?.en || 'منتج'
        : item.productName?.en || item.productName?.ar || 'Product';
      const lineTotal = (item.unitPrice + (item.customizationPrice || 0)) * item.quantity;

      return `
        <tr>
          <td style="text-align:center;font-weight:700;">${idx + 1}</td>
          <td>
            <div style="font-weight:800;font-size:12px;color:#000;">${escapeHtml(itemName)}</div>
            ${
              attrs.length > 0
                ? `<div style="font-size:10px;color:#444;margin-top:2px;">${escapeHtml(attrs.join(' • '))}</div>`
                : ''
            }
          </td>
          <td style="text-align:center;font-weight:800;font-size:13px;">${item.quantity}</td>
          ${
            !hidePrices
              ? `<td style="text-align:${isAr ? 'left' : 'right'};font-weight:700;font-family:monospace;font-size:12px;">${lineTotal.toLocaleString('en-US')} ${cur}</td>`
              : ''
          }
        </tr>
      `;
    })
    .join('');

  const barcodeSvg = generateBarcodeSvg(order.orderNumber);

  const html = `<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${isAr ? 'بوليصة شحن' : 'Shipping Waybill'} #${escapeHtml(order.orderNumber)} — ${escapeHtml(storeNameEn)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Alexandria:wght@400;600;700;800;900&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    @page {
      size: A5 portrait;
      margin: 8mm;
    }
    body {
      font-family: 'Alexandria', Tahoma, Arial, sans-serif;
      background: #f3f3f3;
      color: #000;
      padding: 12px 10px 28px;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .waybill {
      width: 100%;
      max-width: 148mm;
      margin: 0 auto;
      background: #fff;
      border: 2.5px solid #000;
      border-radius: 6px;
      overflow: hidden;
    }
    .wb-header {
      background: #000;
      color: #fff;
      padding: 14px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand-en {
      font-size: 24px;
      font-weight: 900;
      letter-spacing: 0.22em;
      line-height: 1;
    }
    .brand-sub {
      font-size: 10px;
      color: #ccc;
      margin-top: 4px;
    }
    .wb-badge {
      text-align: ${isAr ? 'left' : 'right'};
    }
    .wb-badge-pill {
      display: inline-block;
      border: 1.5px solid #fff;
      padding: 3px 10px;
      font-size: 11px;
      font-weight: 800;
      border-radius: 3px;
      letter-spacing: 0.04em;
    }
    .wb-date {
      font-size: 10px;
      color: #ddd;
      margin-top: 5px;
    }
    .barcode-strip {
      padding: 12px 18px;
      border-bottom: 2px solid #000;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      background: #fafafa;
    }
    .order-code-block {
      flex-shrink: 0;
    }
    .order-code-label {
      font-size: 10px;
      font-weight: 700;
      color: #555;
    }
    .order-code-val {
      font-family: 'Courier New', monospace;
      font-size: 20px;
      font-weight: 900;
      letter-spacing: 0.06em;
      color: #000;
      direction: ltr;
      display: inline-block;
      margin-top: 2px;
    }
    .barcode-box {
      flex: 1;
      max-width: 240px;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1.45fr 1fr;
      border-bottom: 2px solid #000;
    }
    .cell {
      padding: 12px 16px;
    }
    .cell + .cell {
      border-${isAr ? 'right' : 'left'}: 1.5px solid #000;
    }
    .section-tag {
      display: inline-block;
      background: #000;
      color: #fff;
      font-size: 10px;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 2px;
      margin-bottom: 8px;
    }
    .recipient-name {
      font-size: 16px;
      font-weight: 900;
      margin-bottom: 4px;
    }
    .recipient-phone {
      font-family: 'Courier New', monospace;
      font-size: 15px;
      font-weight: 900;
      direction: ltr;
      display: inline-block;
      background: #f0f0f0;
      padding: 2px 8px;
      border-radius: 3px;
      border: 1px solid #ccc;
      margin-bottom: 6px;
    }
    .address-gov {
      font-size: 13px;
      font-weight: 800;
      margin-top: 4px;
    }
    .address-line {
      font-size: 11.5px;
      line-height: 1.55;
      color: #111;
      margin-top: 2px;
    }
    .sender-line {
      font-size: 11px;
      line-height: 1.6;
      color: #222;
    }
    .payment-summary {
      padding: 12px 16px;
      border-bottom: 2px solid #000;
      display: flex;
      align-items: stretch;
      justify-content: space-between;
      gap: 12px;
      background: ${cashToCollect > 0 ? '#fff' : '#f4f4f4'};
    }
    .payment-lines {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 6px;
    }
    .pay-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 5px 10px;
      border: 1px solid #d4d4d4;
      border-radius: 4px;
      background: #fafafa;
      font-size: 12px;
    }
    .pay-row-label {
      font-weight: 700;
      color: #222;
    }
    .pay-row-val {
      font-weight: 900;
      font-family: 'Courier New', monospace;
      font-size: 13.5px;
      color: #000;
      white-space: nowrap;
    }
    .cod-amount-box {
      border: 2.5px solid #000;
      background: #000;
      color: #fff;
      padding: 10px 14px;
      border-radius: 4px;
      text-align: center;
      min-width: 175px;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .cod-amount-label {
      font-size: 10px;
      font-weight: 800;
      color: #e5e5e5;
      line-height: 1.4;
      display: block;
    }
    .cod-amount-num {
      font-size: 21px;
      font-weight: 900;
      font-family: 'Courier New', monospace;
      display: block;
      margin-top: 4px;
    }
    .cod-paid-note {
      font-size: 9.5px;
      color: #d4d4d4;
      margin-top: 4px;
      font-weight: 700;
    }
    .items-section {
      padding: 12px 16px;
      border-bottom: 1.5px solid #000;
    }
    .items-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th {
      font-size: 10.5px;
      font-weight: 800;
      background: #efefef;
      border: 1px solid #000;
      padding: 6px 8px;
      text-align: ${isAr ? 'right' : 'left'};
    }
    td {
      border: 1px solid #999;
      padding: 6px 8px;
      vertical-align: top;
    }
    .notes-strip {
      padding: 10px 16px;
      border-bottom: 1.5px solid #000;
      background: #fafafa;
      font-size: 11px;
      line-height: 1.6;
    }
    .handling-tags {
      padding: 8px 16px;
      border-bottom: 1.5px solid #000;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
      font-size: 10.5px;
      font-weight: 800;
    }
    .handling-pill {
      border: 1.5px solid #000;
      padding: 3px 9px;
      border-radius: 3px;
    }
    .wb-footer {
      padding: 12px 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      font-size: 10.5px;
    }
    .sig-box {
      flex: 1;
    }
    .sig-line {
      margin-top: 18px;
      border-bottom: 1px dashed #444;
    }
    @media screen and (max-width: 520px) {
      .grid-2 {
        grid-template-columns: 1fr;
      }
      .cell + .cell {
        border-right: none;
        border-left: none;
        border-top: 1.5px solid #000;
      }
      .payment-summary {
        flex-direction: column;
      }
      .cod-amount-box {
        min-width: 100%;
      }
      .wb-header {
        flex-direction: column;
        align-items: flex-start;
      }
      .wb-badge {
        text-align: ${isAr ? 'right' : 'left'};
      }
    }
    @media print {
      body { background: #fff; padding: 0; }
      .waybill { margin: 0; border-width: 2px; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="waybill">
    <!-- Top Luxury Brand Header -->
    <div class="wb-header">
      <div>
        <div class="brand-en">${escapeHtml(storeNameEn)}</div>
        <div class="brand-sub">${escapeHtml(isAr ? storeNameAr : storeNameEn)} • ${escapeHtml(storeWebsite)}</div>
      </div>
      <div class="wb-badge">
        <div class="wb-badge-pill">${isAr ? 'بوليصة شحن | WAYBILL' : 'SHIPPING WAYBILL | بوليصة شحن'}</div>
        <div class="wb-date">${escapeHtml(formattedDate)}</div>
      </div>
    </div>

    <!-- Order Code & Barcode -->
    <div class="barcode-strip">
      <div class="order-code-block">
        <div class="order-code-label">${isAr ? 'كود الشحنة / ORDER CODE' : 'ORDER CODE / كود الشحنة'}</div>
        <div class="order-code-val">#${escapeHtml(order.orderNumber)}</div>
      </div>
      <div class="barcode-box">
        ${barcodeSvg}
      </div>
    </div>

    <!-- Recipient & Sender Grid -->
    <div class="grid-2">
      <div class="cell">
        <span class="section-tag">${isAr ? 'بيانات المستلم (العميل)' : 'RECIPIENT (CUSTOMER)'}</span>
        <div class="recipient-name">${escapeHtml(order.recipientName || order.customerName)}</div>
        ${
          order.recipientName && order.recipientName !== order.customerName
            ? `<div style="font-size:10.5px;color:#444;margin-bottom:4px;">${isAr ? 'الطلب باسم:' : 'Ordered by:'} ${escapeHtml(order.customerName)}</div>`
            : ''
        }
        <div>
          <span class="recipient-phone">${escapeHtml(order.phone)}</span>
          ${
            order.whatsappNumber && order.whatsappNumber !== order.phone
              ? `<span class="recipient-phone" style="margin-${isAr ? 'right' : 'left'}:4px;font-size:12px;">${isAr ? 'واتساب:' : 'WhatsApp:'} ${escapeHtml(order.whatsappNumber)}</span>`
              : ''
          }
        </div>
        <div class="address-gov">${escapeHtml(fullAddressParts.join(' — '))}</div>
        <div class="address-line">${escapeHtml(streetDetailsParts.join(isAr ? ' ، ' : ', '))}</div>
        ${
          order.landmark
            ? `<div class="address-line"><strong>${isAr ? 'علامة مميزة:' : 'Landmark:'}</strong> ${escapeHtml(order.landmark)}</div>`
            : ''
        }
      </div>

      <div class="cell">
        <span class="section-tag">${isAr ? 'بيانات المرسل (المتجر)' : 'SENDER (STORE)'}</span>
        <div style="font-weight:900;font-size:14px;margin-bottom:4px;">${escapeHtml(storeNameAr)} (${escapeHtml(storeNameEn)})</div>
        <div class="sender-line">
          <div><strong>${isAr ? 'الموقع:' : 'Website:'}</strong> ${escapeHtml(storeWebsite)}</div>
          <div><strong>${isAr ? 'خدمة العملاء:' : 'Support:'}</strong> <span style="font-family:monospace;direction:ltr;display:inline-block;">${escapeHtml(storePhone)}</span></div>
          <div><strong>${isAr ? 'عدد القطع:' : 'Total Pieces:'}</strong> ${totalPieces} ${isAr ? 'قطعة' : 'pcs'}</div>
          <div><strong>${isAr ? 'طريقة الدفع:' : 'Payment:'}</strong> ${escapeHtml(paymentMethodLabel)}</div>
        </div>
      </div>
    </div>

    <!-- Simplified Customer Payment Summary (Total / Paid in Advance / Due on Delivery) -->
    <div class="payment-summary">
      <div class="payment-lines">
        <div class="pay-row">
          <span class="pay-row-label">${isAr ? 'الإجمالي' : 'Total'}</span>
          <span class="pay-row-val">${grandTotal.toLocaleString('en-US')} ${cur}</span>
        </div>
        <div class="pay-row">
          <span class="pay-row-label">${isAr ? 'ما تم دفعه مسبقاً' : 'Paid in Advance'}</span>
          <span class="pay-row-val">${paidPrepaid.toLocaleString('en-US')} ${cur}</span>
        </div>
      </div>
      <div class="cod-amount-box">
        <span class="cod-amount-label">${isAr ? 'المطلوب دفعه للمندوب عند الاستلام' : 'DUE TO COURIER ON DELIVERY'}</span>
        <span class="cod-amount-num">${cashToCollect.toLocaleString('en-US')} ${cur}</span>
        ${
          cashToCollect === 0
            ? `<span class="cod-paid-note">${isAr ? 'مدفوع بالكامل — لا يُحصّل أي مبلغ' : 'Fully Prepaid — Do Not Collect'}</span>`
            : ''
        }
      </div>
    </div>

    <!-- Contents Table -->
    <div class="items-section">
      <div class="items-header">
        <span class="section-tag" style="margin-bottom:0;">${isAr ? `بيان محتويات الشحنة (${totalPieces} قطعة)` : `SHIPMENT CONTENTS (${totalPieces} pcs)`}</span>
        ${hidePrices ? `<span style="font-size:10px;font-weight:800;border:1px solid #000;padding:1px 6px;">${isAr ? 'هدية — بدون أسعار' : 'Gift — Prices Hidden'}</span>` : ''}
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:28px;text-align:center;">#</th>
            <th>${isAr ? 'المنتج والمواصفات' : 'Item & Specifications'}</th>
            <th style="width:48px;text-align:center;">${isAr ? 'الكمية' : 'Qty'}</th>
            ${!hidePrices ? `<th style="width:76px;text-align:${isAr ? 'left' : 'right'};">${isAr ? 'السعر' : 'Price'}</th>` : ''}
          </tr>
        </thead>
        <tbody>
          ${itemsRowsHtml}
        </tbody>
      </table>
    </div>

    ${
      order.orderNotes || order.giftMessage
        ? `<div class="notes-strip">
            ${order.orderNotes ? `<div><strong>${isAr ? 'ملاحظات التوصيل:' : 'Delivery Notes:'}</strong> ${escapeHtml(order.orderNotes)}</div>` : ''}
            ${order.giftMessage ? `<div><strong>${isAr ? 'رسالة كارت الهدية:' : 'Gift Card Message:'}</strong> "${escapeHtml(order.giftMessage)}"</div>` : ''}
          </div>`
        : ''
    }

    <!-- Handling Tags -->
    <div class="handling-tags">
      <span class="handling-pill">${isAr ? 'قابل للكسر — يُرجى التعامل بعناية' : 'Fragile — Handle with Care'}</span>
      <span class="handling-pill">${isAr ? 'يُسمح بالمعاينة قبل الاستلام' : 'Inspection Allowed Before Delivery'}</span>
      <span class="handling-pill">${isAr ? 'تتبع الشحنة:' : 'Track Order:'} ${escapeHtml(storeWebsite)}/${locale}/track-order</span>
    </div>

    <!-- Signatures Footer -->
    <div class="wb-footer">
      <div class="sig-box">
        <strong>${isAr ? 'توقيع المستلم (بالاستلام السليم):' : 'Recipient Signature:'}</strong>
        <div class="sig-line"></div>
      </div>
      <div class="sig-box">
        <strong>${isAr ? 'توقيع المندوب وتاريخ التسليم:' : 'Courier Signature & Date:'}</strong>
        <div class="sig-line"></div>
      </div>
    </div>
  </div>
</body>
</html>`;

  // Cleanly close any previously open waybill overlay first
  if (activeOverlayCleanup) {
    activeOverlayCleanup();
    activeOverlayCleanup = null;
  }
  const existing = document.getElementById(OVERLAY_ID);
  if (existing) {
    existing.remove();
  }

  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.dir = isAr ? 'rtl' : 'ltr';
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147483000',
    'background:rgba(9,9,11,0.88)',
    'display:flex',
    'flex-direction:column',
    'width:100%',
    'height:100%',
    'font-family:Alexandria,Tahoma,Arial,sans-serif',
  ].join(';');

  // Top sticky action bar (native DOM -> Close button ALWAYS works in Android/iOS WebViews & Web)
  const toolbar = document.createElement('div');
  toolbar.style.cssText = [
    'flex-shrink:0',
    'background:#09090b',
    'color:#ffffff',
    'border-bottom:1px solid rgba(255,255,255,0.14)',
    'padding:max(12px, env(safe-area-inset-top)) 14px 12px 14px',
    'display:flex',
    'align-items:center',
    'justify-content:space-between',
    'gap:10px',
    'flex-wrap:wrap',
  ].join(';');

  const titleEl = document.createElement('div');
  titleEl.style.cssText = 'font-size:13px;font-weight:800;letter-spacing:0.01em;color:#fff;';
  titleEl.textContent = isAr
    ? `بوليصة شحن #${order.orderNumber}`
    : `Shipping Waybill #${order.orderNumber}`;

  const actionsEl = document.createElement('div');
  actionsEl.style.cssText = 'display:flex;align-items:center;gap:8px;';

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.textContent = isAr ? 'طباعة البوليصة' : 'Print Waybill';
  printBtn.style.cssText = [
    'height:40px',
    'padding:0 16px',
    'border-radius:6px',
    'border:1.5px solid #ffffff',
    'background:#ffffff',
    'color:#000000',
    'font-family:inherit',
    'font-size:13px',
    'font-weight:800',
    'cursor:pointer',
    'touch-action:manipulation',
  ].join(';');

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = isAr ? 'إغلاق ✕' : 'Close ✕';
  closeBtn.style.cssText = [
    'height:40px',
    'padding:0 16px',
    'border-radius:6px',
    'border:1.5px solid rgba(255,255,255,0.35)',
    'background:#dc2626',
    'color:#ffffff',
    'font-family:inherit',
    'font-size:13px',
    'font-weight:800',
    'cursor:pointer',
    'touch-action:manipulation',
  ].join(';');

  actionsEl.appendChild(printBtn);
  actionsEl.appendChild(closeBtn);
  toolbar.appendChild(titleEl);
  toolbar.appendChild(actionsEl);

  // Isolated iframe container
  const frameWrap = document.createElement('div');
  frameWrap.style.cssText = [
    'flex:1',
    'min-height:0',
    'width:100%',
    'background:#f3f3f3',
    'overflow:hidden',
    'position:relative',
  ].join(';');

  const iframe = document.createElement('iframe');
  iframe.title = isAr
    ? `بوليصة شحن #${order.orderNumber}`
    : `Shipping Waybill #${order.orderNumber}`;
  iframe.style.cssText = 'width:100%;height:100%;border:0;display:block;background:#f3f3f3;';
  iframe.srcdoc = html;

  frameWrap.appendChild(iframe);
  overlay.appendChild(toolbar);
  overlay.appendChild(frameWrap);
  document.body.appendChild(overlay);

  let closed = false;
  let pushedHistory = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (activeOverlayCleanup === cleanup) {
      activeOverlayCleanup = null;
    }
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('popstate', onPopState);
    document.body.style.overflow = prevOverflow;
    overlay.remove();
  };
  activeOverlayCleanup = cleanup;

  const closeOverlay = () => {
    if (closed) return;
    const shouldPop = pushedHistory && Boolean(window.history.state?.givoraWaybillOverlay);
    cleanup();
    if (shouldPop) {
      try {
        window.history.back();
      } catch {
        // ignore history error
      }
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeOverlay();
    }
  };

  const onPopState = () => {
    // Hardware/gesture Android Back button closes the waybill cleanly
    cleanup();
  };

  try {
    window.history.pushState({ ...(window.history.state || {}), givoraWaybillOverlay: true }, '');
    pushedHistory = true;
  } catch {
    pushedHistory = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('popstate', onPopState);

  const triggerPrint = () => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
    } catch {
      // fallback below
    }
    try {
      window.print();
    } catch {
      // ignore print unsupported
    }
  };

  closeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeOverlay();
  });

  printBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    triggerPrint();
  });

  // On desktop browsers only, keep instant print convenience; inside mobile/APK WebView let user preview & tap Print/Close freely
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAppOrMobile = /GivoraAdminAndroidApp|GivoraAndroidApp|Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  if (!isAppOrMobile) {
    iframe.addEventListener('load', () => {
      setTimeout(() => {
        if (!closed) triggerPrint();
      }, 350);
    });
  }
}
