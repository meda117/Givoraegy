'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useCartStore } from '@/lib/store/cart';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';

export const ABANDONED_CART_STORAGE_KEY = 'givora_abandoned_cart_id';

export function getOrCreateAbandonedCartId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let existing = localStorage.getItem(ABANDONED_CART_STORAGE_KEY)?.trim() || '';
    if (!existing || existing.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(existing)) {
      const randPart =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
          : `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 8)}`;
      existing = `abcart_${Date.now().toString(36)}_${randPart}`;
      localStorage.setItem(ABANDONED_CART_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return `abcart_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }
}

/**
 * Global Abandoned Cart Tracker
 * Automatically captures non-empty carts for signed-in customers across the entire store
 * (even before they reach /checkout). When the user visits /checkout, CheckoutClient takes
 * over using the exact same session ID in localStorage so there are zero duplicates.
 */
export function AbandonedCartTracker() {
  const pathname = usePathname() || '';
  const items = useCartStore((s) => s.items);
  const giftMessage = useCartStore((s) => s.giftMessage);
  const hidePrice = useCartStore((s) => s.hidePrice);
  const couponCode = useCartStore((s) => s.couponCode);
  const discountAmount = useCartStore((s) => s.discountAmount);
  const { customer } = useCustomerAuth();

  const lastSentHashRef = useRef('');
  const latestSerializedRef = useRef('');

  useEffect(() => {
    // Let CheckoutClient handle full form-level capture when inside /checkout
    if (pathname.includes('/checkout')) return;
    if (!items || items.length === 0) {
      latestSerializedRef.current = '';
      return;
    }

    const cleanName = (customer?.displayName || `${customer?.firstName || ''} ${customer?.lastName || ''}`).trim();
    const cleanPhone = (customer?.phone || customer?.savedAddresses?.[0]?.phone || '').trim();
    const cleanWa = (customer?.whatsappNumber || cleanPhone).trim();
    const cleanEmail = (customer?.email || '').trim();

    // Only auto-capture outside /checkout when we have identifiable customer contact info
    const hasContact =
      Boolean(customer?.uid) ||
      cleanPhone.replace(/\D/g, '').length >= 6 ||
      cleanWa.replace(/\D/g, '').length >= 6 ||
      cleanEmail.includes('@');

    if (!hasContact) return;

    const cartId = getOrCreateAbandonedCartId();
    if (!cartId || cartId.length < 16) return;

    const subtotal = items.reduce(
      (sum, it) => sum + ((Number(it.unitPrice) || 0) + (Number(it.customizationPrice) || 0)) * (Number(it.quantity) || 1),
      0
    );
    const total = Math.max(0, subtotal - (Number(discountAmount) || 0));
    const defaultAddr = customer?.savedAddresses?.find((a) => a.isDefault) || customer?.savedAddresses?.[0];

    const payload = {
      id: cartId,
      status: 'abandoned',
      customerId: customer?.uid || '',
      customerName: cleanName || defaultAddr?.fullName || '',
      phone: cleanPhone,
      whatsapp: cleanWa,
      useSameWhatsApp: !customer?.whatsappNumber || customer.whatsappNumber === cleanPhone,
      email: cleanEmail,
      governorateName: customer?.governorate || defaultAddr?.governorate || '',
      cityName: customer?.city || defaultAddr?.city || '',
      street: defaultAddr?.streetAddress || '',
      giftMessage: giftMessage || '',
      hidePrice: Boolean(hidePrice),
      couponCode: couponCode || '',
      discountAmount: Number(discountAmount) || 0,
      items,
      subtotal,
      shippingFee: 0,
      total,
      locale: pathname.startsWith('/en') ? 'en' : 'ar',
      currentStep: 0,
    };

    const serialized = JSON.stringify(payload);
    latestSerializedRef.current = serialized;
    if (serialized === lastSentHashRef.current) return;

    const timer = setTimeout(() => {
      fetch('/api/abandoned-carts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: serialized,
        keepalive: true,
      })
        .then((res) => {
          if (res.ok) {
            lastSentHashRef.current = serialized;
          }
        })
        .catch(() => {});
    }, 1500);

    return () => clearTimeout(timer);
  }, [pathname, items, giftMessage, hidePrice, couponCode, discountAmount, customer]);

  useEffect(() => {
    const flush = () => {
      if (pathname.includes('/checkout')) return;
      const serialized = latestSerializedRef.current;
      if (!serialized || serialized === lastSentHashRef.current) return;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const ok = navigator.sendBeacon(
            '/api/abandoned-carts',
            new Blob([serialized], { type: 'application/json' })
          );
          if (ok) lastSentHashRef.current = serialized;
        }
      } catch {}
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };

    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pathname]);

  return null;
}
