// ============================================================
// GIVORA — SHARED PRIVACY-SAFE ORDER TRACKING HELPERS
// ============================================================

export function normalizePhoneDigits(raw: string): string {
  // Convert Arabic-Indic / Persian digits to Western ASCII digits first
  const ascii = (raw || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0020') && digits.length >= 14) return digits.slice(3);
  if (digits.startsWith('20') && digits.length >= 12) return '0' + digits.slice(2);
  if (digits.startsWith('1') && digits.length === 10) return '0' + digits;
  return digits;
}

export function normalizeOrderCode(raw: string): string {
  return (raw || '').trim().replace(/^#+/, '').toUpperCase();
}

export function buildPublicTrackingDoc(orderId: string, data: any) {
  const shipping = data.shippingAddress || {};
  const rawName = (data.customerName || shipping.fullName || '').trim();
  const firstName = rawName ? rawName.split(/\s+/)[0] : '';
  const orderNumber = normalizeOrderCode(data.orderNumber || `GIV-${orderId.slice(0, 8)}`);
  const phoneDigits = normalizePhoneDigits(
    data.phone || shipping.phone || data.customer?.phone || ''
  );
  const whatsappDigits = normalizePhoneDigits(
    data.whatsappNumber || shipping.whatsappNumber || phoneDigits
  );

  return {
    orderNumber,
    orderId,
    phoneDigits,
    whatsappDigits,
    customerFirstName: firstName,
    status: data.status || 'new',
    paymentMethod: data.paymentMethod || 'cash_on_delivery',
    paymentStatus: data.paymentStatus || 'pending',
    paymentVerificationStatus: data.paymentVerificationStatus || null,
    subtotal: Number(data.subtotal) || Number(data.total) || 0,
    shippingAmount: Number(data.shippingAmount) || Number(data.shippingFee) || 0,
    discountAmount: Number(data.discountAmount) || 0,
    total: Number(data.total) || 0,
    advanceShippingRequired: Boolean(data.advanceShippingRequired),
    advanceShippingAmount: Number(data.advanceShippingAmount) || 0,
    remainingAmountDue:
      Number(data.remainingAmountDue) ||
      Math.max(0, (Number(data.total) || 0) - (Number(data.advanceShippingAmount) || 0)),
    governorateName: shipping.governorateName || data.governorateName || '',
    cityName: shipping.cityName || data.cityName || '',
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || data.createdAt || new Date().toISOString(),
    items: Array.isArray(data.items)
      ? data.items.map((i: any, idx: number) => ({
          id: i.id || `item_${idx}`,
          name:
            typeof i.name === 'object'
              ? i.name
              : typeof i.productName === 'object'
              ? i.productName
              : {
                  ar: i.name || i.productName || 'منتج',
                  en: i.name || i.productName || 'Product',
                },
          quantity: Number(i.quantity) || 1,
          unitPrice: Number(i.unitPrice) || Number(i.price) || 0,
          image:
            i.image ||
            i.productImage ||
            (Array.isArray(i.images) ? i.images[0]?.url || i.images[0] : '') ||
            '',
        }))
      : [],
  };
}
