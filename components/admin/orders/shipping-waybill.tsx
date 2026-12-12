// ============================================================
// GIVORA — PREMIUM PRINTABLE SHIPPING WAYBILL (بوليصة شحن احترافية)
// Prints crisply on A4, A5, and 10x15cm thermal shipping label printers
// ============================================================
import type { RealAdminOrder } from './admin-orders-client';
import type { Locale } from '@/types';

export interface WaybillStoreInfo {
  siteNameAr?: string;
  siteNameEn?: string;
  whatsapp?: string;
  contactPhone?: string;
  website?: string;
}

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
  if (typeof window === 'undefined') return;

  const isAr = locale === 'ar';
  const cur = isAr ? 'ج.م' : 'EGP';
  const storeNameAr = storeInfo.siteNameAr || 'جيفورا';
  const storeNameEn = storeInfo.siteNameEn || 'GIVORA';
  const storePhone = storeInfo.contactPhone || storeInfo.whatsapp || '01026027582';
  const storeWebsite = storeInfo.website || 'www.givoraegy.com';

  const hidePrices =
    (order.orderNotes || '').includes('إخفاء الأسعار') ||
    (order.orderNotes || '').toLowerCase().includes('hide price');
  const isPaidFull = order.paymentStatus === 'paid';
  const paidDeposit = isPaidFull
    ? Number(order.total) || 0
    : order.advanceShippingRequired || order.paymentStatus === 'advance_paid'
    ? Number(order.advanceShippingAmount) || Number(order.shippingAmount) || 0
    : 0;

  const cashToCollect = isPaidFull
    ? 0
    : paidDeposit > 0
    ? Math.max(
        0,
        order.remainingAmountDue !== undefined && order.remainingAmountDue !== null
          ? Number(order.remainingAmountDue)
          : order.total - paidDeposit
      )
    : order.total;

  const totalPieces = order.items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);

  const paymentMethodLabel = isPaidFull
    ? isAr
      ? 'مدفوع بالكامل مسبقاً'
      : 'Fully Prepaid'
    : order.paymentMethod === 'cash_on_delivery'
    ? paidDeposit > 0
      ? paidDeposit > (Number(order.shippingAmount) || 0)
        ? isAr
          ? 'الدفع عند الاستلام (ديبوزت محوّل مسبقاً)'
          : 'Cash on Delivery (Deposit Prepaid)'
        : isAr
        ? 'الدفع عند الاستلام (مقدم شحن محوّل)'
        : 'Cash on Delivery (Advance Shipping Paid)'
      : isAr
      ? 'الدفع كاش عند الاستلام'
      : 'Cash on Delivery (COD)'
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
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .toolbar {
      max-width: 148mm;
      margin: 14px auto 10px;
      display: flex;
      gap: 10px;
      justify-content: center;
    }
    .toolbar button {
      font-family: inherit;
      padding: 10px 22px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 800;
      cursor: pointer;
      border: 1.5px solid #000;
    }
    .btn-print { background: #000; color: #fff; }
    .btn-close { background: #fff; color: #000; }
    .waybill {
      width: 100%;
      max-width: 148mm;
      margin: 0 auto 20px;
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
    .cod-banner {
      padding: 12px 18px;
      border-bottom: 2px solid #000;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: ${cashToCollect > 0 ? '#fff' : '#f4f4f4'};
    }
    .cod-left {
      font-size: 11.5px;
      font-weight: 700;
      line-height: 1.5;
    }
    .cod-amount-box {
      border: 2.5px solid #000;
      background: #000;
      color: #fff;
      padding: 8px 16px;
      border-radius: 4px;
      text-align: center;
      min-width: 150px;
    }
    .cod-amount-label {
      font-size: 9.5px;
      font-weight: 700;
      color: #ddd;
      display: block;
    }
    .cod-amount-num {
      font-size: 20px;
      font-weight: 900;
      font-family: 'Courier New', monospace;
      display: block;
      margin-top: 2px;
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
    @media print {
      body { background: #fff; }
      .toolbar { display: none !important; }
      .waybill { margin: 0; border-width: 2px; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn-print" onclick="window.print()">${isAr ? 'طباعة بوليصة الشحن الآن' : 'Print Shipping Waybill'}</button>
    <button class="btn-close" onclick="window.close()">${isAr ? 'إغلاق' : 'Close'}</button>
  </div>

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

    <!-- COD Collection Box -->
    <div class="cod-banner">
      <div class="cod-left">
        ${
          cashToCollect === 0
            ? `<div style="font-size:13px;font-weight:900;">${isAr ? 'الشحنة مدفوعة بالكامل مسبقاً' : 'Shipment Fully Prepaid'}</div>
               <div style="color:#444;">${isAr ? 'لا يتم تحصيل أي مبالغ نقدية من العميل عند التسليم.' : 'Do not collect any cash from the customer upon delivery.'}</div>`
            : paidDeposit > 0
            ? `<div style="font-size:12.5px;font-weight:900;">${isAr ? 'تحصيل كاش عند الاستلام (COD)' : 'Cash on Delivery (COD)'}</div>
               <div style="color:#333;">${
                 isAr
                   ? `الإجمالي: ${order.total.toLocaleString('en-US')} ج.م${order.discountAmount > 0 ? ` (بعد خصم ${order.discountAmount.toLocaleString('en-US')} ج.م)` : ''} — تم تحويل ${paidDeposit > (Number(order.shippingAmount) || 0) ? 'ديبوزت / مقدم' : 'مقدم الشحن'} (${paidDeposit.toLocaleString('en-US')} ج.م) مسبقاً`
                   : `Total: ${order.total.toLocaleString('en-US')} EGP${order.discountAmount > 0 ? ` (after ${order.discountAmount.toLocaleString('en-US')} EGP discount)` : ''} — ${paidDeposit > (Number(order.shippingAmount) || 0) ? 'Deposit' : 'Advance shipping'} (${paidDeposit.toLocaleString('en-US')} EGP) prepaid`
               }</div>`
            : `<div style="font-size:12.5px;font-weight:900;">${isAr ? 'تحصيل كاش عند الاستلام (COD)' : 'Cash on Delivery (COD)'}</div>
               <div style="color:#333;">${
                 isAr
                   ? `يشمل قيمة المنتجات (${order.subtotal.toLocaleString('en-US')} ج.م) + الشحن (${order.shippingAmount.toLocaleString('en-US')} ج.م)${order.discountAmount > 0 ? ` - خصم (${order.discountAmount.toLocaleString('en-US')} ج.م)` : ''}`
                   : `Includes items (${order.subtotal.toLocaleString('en-US')} EGP) + shipping (${order.shippingAmount.toLocaleString('en-US')} EGP)${order.discountAmount > 0 ? ` - discount (${order.discountAmount.toLocaleString('en-US')} EGP)` : ''}`
               }</div>`
        }
      </div>
      <div class="cod-amount-box">
        <span class="cod-amount-label">${isAr ? 'المطلوب تحصيله من العميل' : 'AMOUNT TO COLLECT'}</span>
        <span class="cod-amount-num">${cashToCollect.toLocaleString('en-US')} EGP</span>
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

  <script>
    window.addEventListener('load', function() {
      setTimeout(function() { window.print(); }, 350);
    });
  </script>
</body>
</html>`;

  const printWin = window.open('', '_blank', 'width=860,height=960');
  if (!printWin) {
    alert(
      isAr
        ? 'المتصفح منع فتح نافذة الطباعة (Pop-up). اسمح بالنوافذ المنبثقة لهذا الموقع وجرب تاني.'
        : 'Browser blocked the print pop-up window. Please allow pop-ups for this site and try again.'
    );
    return;
  }
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
}
