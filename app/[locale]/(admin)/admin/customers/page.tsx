'use client';
import { useState, useEffect, useMemo, Suspense } from 'react';
import { useLocale } from 'next-intl';
import Image from 'next/image';
import {
  Search,
  Users,
  Phone,
  MessageCircle,
  Mail,
  RefreshCw,
  ShoppingBag,
  Eye,
  Tag,
  Calendar,
  Clock,
  MapPin,
  CheckCircle,
  Copy,
  Check,
  Plus,
  Trash2,
  Package,
  TrendingUp,
  UserCheck,
  AlertCircle,
  ExternalLink,
  Smartphone,
  Globe,
  Bell,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { collection, getDocs, doc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { normalizeOrderCode, normalizePhoneDigits } from '@/lib/firebase/order-tracking';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { formatPrice } from '@/lib/utils';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/cache/admin-cache';
import type { Locale, DiscountType, OrderStatus } from '@/types';

export interface CustomerOrderSummary {
  id: string;
  orderNumber: string;
  createdAt: string;
  total: number;
  status: OrderStatus;
  itemsCount: number;
  items: Array<{
    name: string;
    quantity: number;
    price: number;
    image?: string;
  }>;
  shippingAddressText?: string;
}

export interface CustomerViewedProduct {
  productId: string;
  productName: string;
  productImage?: string;
  price?: number;
  viewedAt: string;
}

export interface CustomerCustomDiscount {
  id: string;
  code: string;
  discountType: DiscountType;
  discountValue: number;
  minOrder?: number;
  isActive: boolean;
  notes?: string;
  createdAt: string;
}

export interface CompleteCustomerProfile {
  id: string;
  uid?: string;
  name: string;
  username?: string;
  email?: string;
  phone: string;
  whatsappNumber?: string;
  governorate: string;
  city: string;
  address?: string;
  isGoogleAccount?: boolean;
  authProvider?: 'google' | 'password';
  registeredFromApp?: boolean;
  hasPushEnabled?: boolean;
  registeredAt?: string;
  lastOrderDate?: string;
  lastActiveAt?: string;
  ordersCount: number;
  totalSpent: number;
  orders: CustomerOrderSummary[];
  viewedProducts: CustomerViewedProduct[];
  customDiscounts: CustomerCustomDiscount[];
}

const CACHE_KEY = 'admin_customers_directory_v2';

const ORDER_STATUS_LABELS: Record<string, { ar: string; en: string }> = {
  new: { ar: 'جديد', en: 'New' },
  pending: { ar: 'قيد الانتظار', en: 'Pending' },
  pending_payment: { ar: 'بانتظار الدفع', en: 'Pending Payment' },
  awaiting_review: { ar: 'قيد المراجعة', en: 'Under Review' },
  confirmed: { ar: 'مؤكد', en: 'Confirmed' },
  processing: { ar: 'قيد التجهيز', en: 'Processing' },
  shipped: { ar: 'تم الشحن', en: 'Shipped' },
  delivered: { ar: 'تم التسليم', en: 'Delivered' },
  cancelled: { ar: 'ملغي', en: 'Cancelled' },
  returned: { ar: 'مرتجع', en: 'Returned' },
};

function AdminCustomersContent() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const cached = getCachedData<CompleteCustomerProfile[]>(CACHE_KEY);

  const searchParams = useSearchParams();
  const initialSegment = (searchParams.get('segment') === 'app'
    ? 'app'
    : searchParams.get('segment') === 'web'
    ? 'web'
    : 'all') as 'all' | 'app' | 'web';

  const [customers, setCustomers] = useState<CompleteCustomerProfile[]>(cached || []);
  const [isLoading, setIsLoading] = useState(!cached);
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<'all' | 'app' | 'web'>(initialSegment);
  const [selectedCustomer, setSelectedCustomer] = useState<CompleteCustomerProfile | null>(null);

  useEffect(() => {
    const paramSeg = searchParams.get('segment');
    if (paramSeg === 'app' || paramSeg === 'web') setSegment(paramSeg);
    else setSegment('all');
  }, [searchParams]);
  const [activeModalTab, setActiveModalTab] = useState<'orders' | 'views' | 'discounts' | 'info'>('orders');

  // Copy & delete state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deletingCustomerId, setDeletingCustomerId] = useState<string | null>(null);
  const [deleteFeedback, setDeleteFeedback] = useState<string | null>(null);

  // New Custom Discount Form State
  const [discountValue, setDiscountValue] = useState('15');
  const [discountType, setDiscountType] = useState<DiscountType>('percentage');
  const [customCouponCode, setCustomCouponCode] = useState('');
  const [discountNotes, setDiscountNotes] = useState(
    isAr ? 'خصم حصري خاص بالعميل' : 'Exclusive customer discount'
  );
  const [minOrderValue, setMinOrderValue] = useState('200');
  const [isSavingDiscount, setIsSavingDiscount] = useState(false);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const handleDeleteCustomer = async (customer: CompleteCustomerProfile) => {
    const ordersNotice =
      customer.orders.length > 0
        ? isAr
          ? `\nسيتم أيضاً حذف (${customer.orders.length}) طلبات مرتبطة بهذا العميل نهائياً.`
          : `\nThis will also permanently delete (${customer.orders.length}) associated orders.`
        : '';

    const confirmed = window.confirm(
      isAr
        ? `هل أنت متأكد من الحذف النهائي للعميل «${customer.name}»؟${ordersNotice}\nلا يمكن التراجع عن هذا الإجراء.`
        : `Are you sure you want to permanently delete customer "${customer.name}"?${ordersNotice}\nThis action cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingCustomerId(customer.id);
    try {
      const orderSummaries = customer.orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
      }));

      let apiDeleted = false;
      try {
        const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/admin/customers', {
          method: 'DELETE',
          headers,
          body: JSON.stringify({
            uid: customer.uid || '',
            phone: customer.phone || '',
            email: customer.email || '',
            orders: orderSummaries,
            deleteOrders: true,
          }),
        });
        if (res.ok) apiDeleted = true;
      } catch {}

      if (!apiDeleted) {
        const cleanPhone = normalizePhoneDigits(customer.phone || '');
        const emailKey = customer.email ? customer.email.replace(/[@.]/g, '_') : '';
        const candidateIds = Array.from(
          new Set([customer.uid, customer.phone, cleanPhone, emailKey].filter(Boolean) as string[])
        );

        for (const cid of candidateIds) {
          await deleteDoc(doc(db, COLLECTIONS.CUSTOMERS, cid)).catch(() => {});
        }
        if (customer.uid) {
          await deleteDoc(doc(db, COLLECTIONS.USERS, customer.uid)).catch(() => {});
        }
        for (const o of orderSummaries) {
          if (o.id) {
            await deleteDoc(doc(db, COLLECTIONS.ORDERS, o.id)).catch(() => {});
          }
          if (o.orderNumber) {
            await deleteDoc(
              doc(db, COLLECTIONS.ORDER_TRACKING, normalizeOrderCode(o.orderNumber))
            ).catch(() => {});
          }
        }
      }

      setCustomers((prev) => {
        const next = prev.filter((c) => c.id !== customer.id);
        setCachedData(CACHE_KEY, next);
        return next;
      });
      if (selectedCustomer?.id === customer.id) {
        setSelectedCustomer(null);
      }
      invalidateCache(CACHE_KEY);
      invalidateCache('admin_orders_list');
      invalidateCache('admin_overview_metrics');

      setDeleteFeedback(
        isAr
          ? `تم حذف العميل «${customer.name}» نهائياً`
          : `Customer "${customer.name}" permanently deleted`
      );
      setTimeout(() => setDeleteFeedback(null), 3500);
    } catch (err) {
      console.error('Failed to permanently delete customer:', err);
      alert(
        isAr
          ? 'تعذر حذف العميل حالياً، يرجى المحاولة مرة أخرى'
          : 'Failed to delete customer right now. Please try again.'
      );
    } finally {
      setDeletingCustomerId(null);
    }
  };

  const fetchCustomers = async (isBackground = false) => {
    if (!isBackground && !cached) setIsLoading(true);
    try {
      const authHeaders = await getAdminAuthHeaders();

      // 1. Fetch Orders via authenticated /api/orders first (fallback to adminClientDb)
      let rawOrders: Array<{ id: string; data: any }> = [];
      try {
        const res = await fetch('/api/orders', { cache: 'no-store', headers: authHeaders });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.orders) && !json.fallbackToClient) {
            rawOrders = json.orders.map((o: any) => ({ id: o.id, data: o }));
          }
        }
      } catch {}
      if (rawOrders.length === 0) {
        try {
          const ordersSnap = await getDocs(collection(db, COLLECTIONS.ORDERS));
          rawOrders = ordersSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
        } catch {}
      }

      // 2. Fetch Customers via authenticated API first (with client Firestore + push_subscriptions fallback)
      let customersDocs: Array<{ id: string; data: () => any }> = [];
      try {
        const custRes = await fetch('/api/admin/customers', { cache: 'no-store', headers: authHeaders });
        if (custRes.ok) {
          const custJson = await custRes.json();
          if (Array.isArray(custJson.customers) && !custJson.fallbackToClient) {
            customersDocs = custJson.customers.map((c: any) => ({
              id: c.id || c.uid,
              data: () => c,
            }));
          }
        }
      } catch {}
      if (customersDocs.length === 0) {
        try {
          const [customersSnap, pushSnap] = await Promise.all([
            getDocs(collection(db, COLLECTIONS.CUSTOMERS)),
            getDocs(collection(db, COLLECTIONS.PUSH_SUBSCRIPTIONS)).catch(() => null),
          ]);
          const pushByUid = new Map<string, { hasPush: boolean; isStandalone: boolean }>();
          const pushByPhone = new Map<string, { hasPush: boolean; isStandalone: boolean }>();
          const pushByEmail = new Map<string, { hasPush: boolean; isStandalone: boolean }>();
          if (pushSnap) {
            pushSnap.forEach((pDoc) => {
              const pd = pDoc.data();
              if (pd?.role === 'admin') return;
              const info = { hasPush: true, isStandalone: Boolean(pd?.isStandalone) };
              if (pd?.customerId) {
                const prev = pushByUid.get(pd.customerId);
                pushByUid.set(pd.customerId, {
                  hasPush: true,
                  isStandalone: Boolean(prev?.isStandalone || info.isStandalone),
                });
              }
              if (pd?.phoneDigits) {
                const prev = pushByPhone.get(pd.phoneDigits);
                pushByPhone.set(pd.phoneDigits, {
                  hasPush: true,
                  isStandalone: Boolean(prev?.isStandalone || info.isStandalone),
                });
              }
              if (pd?.customerEmail) {
                const em = String(pd.customerEmail).trim().toLowerCase();
                const prev = pushByEmail.get(em);
                pushByEmail.set(em, {
                  hasPush: true,
                  isStandalone: Boolean(prev?.isStandalone || info.isStandalone),
                });
              }
            });
          }

          customersDocs = customersSnap.docs.map((d) => {
            const data = d.data();
            const phoneDigits = normalizePhoneDigits(data.phone || data.whatsappNumber || '');
            const emailLower = (data.email || '').trim().toLowerCase();
            const pInfo =
              pushByUid.get(d.id) ||
              (phoneDigits ? pushByPhone.get(phoneDigits) : undefined) ||
              (emailLower ? pushByEmail.get(emailLower) : undefined);
            return {
              id: d.id,
              data: () => ({
                ...data,
                hasPushEnabled: Boolean(data.hasPushEnabled || pInfo?.hasPush),
                registeredFromApp: Boolean(data.registeredFromApp || data.usedApp || pInfo?.isStandalone),
              }),
            };
          });
        } catch {}
      }
      let couponsDocs: any[] = [];
      try {
        const couponsSnap = await getDocs(collection(db, COLLECTIONS.COUPONS));
        couponsDocs = couponsSnap.docs;
      } catch {}

      const customerMap = new Map<string, CompleteCustomerProfile>();

      // A) Process Registered Accounts first
      customersDocs.forEach((d) => {
        const data = d.data();
        const id = d.id;
        const phone = data.phone || '';
        const email = data.email || '';
        const name =
          data.name ||
          data.displayName ||
          `${data.firstName || ''} ${data.lastName || ''}`.trim() ||
          (isAr ? 'عميل مسجل' : 'Registered Customer');
        const key = phone || email || id;

        const profile: CompleteCustomerProfile = {
          id: key,
          uid: id,
          name,
          username: data.username || undefined,
          email: email || undefined,
          phone,
          whatsappNumber: data.whatsappNumber || phone,
          governorate: data.governorate || (isAr ? 'القاهرة' : 'Cairo'),
          city: data.city || '',
          address: data.address || '',
          isGoogleAccount: data.authProvider === 'google' || Boolean(data.photoURL),
          authProvider: data.authProvider || (data.photoURL ? 'google' : 'password'),
          registeredFromApp: Boolean(data.registeredFromApp || data.usedApp),
          hasPushEnabled: Boolean(data.hasPushEnabled),
          registeredAt: data.createdAt || data.lastLoginAt || new Date().toISOString(),
          lastOrderDate: data.lastOrderDate,
          lastActiveAt: data.lastActiveAt || data.lastLoginAt,
          ordersCount: 0,
          totalSpent: 0,
          orders: [],
          viewedProducts: Array.isArray(data.viewedProducts) ? data.viewedProducts : [],
          customDiscounts: Array.isArray(data.customDiscounts) ? data.customDiscounts : [],
        };

        customerMap.set(key, profile);
      });

      // B) Aggregate Orders into profiles
      rawOrders.forEach(({ id: orderDocId, data }) => {
        const d = { id: orderDocId };
        const shipping = data.shippingAddress || {};
        const customer = data.customer || {};

        const phone = customer.phone || data.phone || shipping.phone || '';
        const email = customer.email || data.email || data.customerEmail || shipping.email || '';
        const name =
          customer.name ||
          data.customerName ||
          shipping.fullName ||
          (phone
            ? isAr
              ? `عميل ${phone}`
              : `Customer ${phone}`
            : isAr
            ? 'عميل جيفورا'
            : 'Givora Customer');
        const governorate =
          shipping.governorateName ||
          data.governorateName ||
          shipping.governorateId ||
          (isAr ? 'القاهرة' : 'Cairo');
        const city = shipping.cityName || data.cityName || shipping.cityId || '';
        const address = `${shipping.street || ''} ${
          shipping.buildingNumber
            ? (isAr ? 'عمارة ' : 'Bldg ') + shipping.buildingNumber
            : ''
        }`.trim();
        const orderTotal = Number(data.total) || 0;
        const orderDate = data.createdAt || new Date().toISOString();

        const key = phone || email || d.id;

        const orderSummary: CustomerOrderSummary = {
          id: d.id,
          orderNumber: data.orderNumber || `GIV-${d.id.slice(0, 8)}`,
          createdAt: orderDate,
          total: orderTotal,
          status: (data.status as OrderStatus) || 'new',
          itemsCount: Array.isArray(data.items) ? data.items.length : 1,
          items: Array.isArray(data.items)
            ? data.items.map((i: any) => ({
                name:
                  typeof i.name === 'object'
                    ? i.name[locale] || i.name.ar || i.name.en
                    : i.productName?.[locale] || i.productName?.ar || i.name || (isAr ? 'منتج' : 'Product'),
                quantity: Number(i.quantity) || 1,
                price: Number(i.unitPrice) || Number(i.price) || 0,
                image: i.productImage || i.image || '',
              }))
            : [],
          shippingAddressText: `${governorate} - ${city} ${address ? '• ' + address : ''}`,
        };

        if (customerMap.has(key)) {
          const existing = customerMap.get(key)!;
          existing.ordersCount += 1;
          existing.totalSpent += orderTotal;
          existing.orders.push(orderSummary);
          if (data.orderedFromApp) existing.registeredFromApp = true;

          // Update latest address/location if more complete
          if (governorate && (existing.governorate === 'القاهرة' || existing.governorate === 'Cairo'))
            existing.governorate = governorate;
          if (city && !existing.city) existing.city = city;
          if (address && !existing.address) existing.address = address;
          if (email && !existing.email) existing.email = email;
          if (name && (existing.name === 'عميل مسجل' || existing.name === 'Registered Customer'))
            existing.name = name;

          if (!existing.lastOrderDate || new Date(orderDate) > new Date(existing.lastOrderDate)) {
            existing.lastOrderDate = orderDate;
          }

          // If order had viewedProducts attached, merge them
          if (Array.isArray(data.viewedProducts) && data.viewedProducts.length > 0) {
            const existingIds = new Set(existing.viewedProducts.map((v) => v.productId));
            data.viewedProducts.forEach((vp: any) => {
              if (!existingIds.has(vp.productId)) {
                existing.viewedProducts.push(vp);
                existingIds.add(vp.productId);
              }
            });
          }
        } else {
          customerMap.set(key, {
            id: key,
            uid: data.customerId || undefined,
            name,
            email: email || undefined,
            phone,
            whatsappNumber: customer.whatsappNumber || data.whatsappNumber || shipping.whatsappNumber || phone,
            governorate,
            city,
            address,
            isGoogleAccount: false,
            registeredAt: orderDate,
            lastOrderDate: orderDate,
            lastActiveAt: orderDate,
            ordersCount: 1,
            totalSpent: orderTotal,
            orders: [orderSummary],
            viewedProducts: Array.isArray(data.viewedProducts) ? data.viewedProducts : [],
            customDiscounts: [],
          });
        }
      });

      // C) Correlate custom coupons assigned to customer phones/emails
      couponsDocs.forEach((cd) => {
        const cdata = cd.data();
        const targetPhone = cdata.customerPhone || '';
        const targetEmail = cdata.customerEmail || '';
        const targetId = cdata.customerId || '';

        const matchedCustomer = customerMap.get(targetPhone) ||
          customerMap.get(targetEmail) ||
          customerMap.get(targetId);

        if (matchedCustomer) {
          const discountItem: CustomerCustomDiscount = {
            id: cd.id,
            code: cdata.code,
            discountType: cdata.discountType || 'percentage',
            discountValue: Number(cdata.discountValue) || 0,
            minOrder: Number(cdata.minOrder) || 0,
            isActive: cdata.isActive !== false,
            notes: cdata.notes || '',
            createdAt: cdata.createdAt || new Date().toISOString(),
          };

          if (!matchedCustomer.customDiscounts.some((d) => d.code === cdata.code)) {
            matchedCustomer.customDiscounts.push(discountItem);
          }
        }
      });

      // Sort orders descending per customer
      customerMap.forEach((cust) => {
        cust.orders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        // Sort viewed products descending
        cust.viewedProducts.sort((a, b) => new Date(b.viewedAt).getTime() - new Date(a.viewedAt).getTime());
      });

      const list = Array.from(customerMap.values()).sort(
        (a, b) => (b.totalSpent || 0) - (a.totalSpent || 0)
      );

      setCustomers(list);
      setCachedData(CACHE_KEY, list);
    } catch (err) {
      console.error('Failed to aggregate comprehensive customer profiles:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers(!!cached);
  }, []);

  const appCustomersCount = useMemo(
    () => customers.filter((c) => c.registeredFromApp).length,
    [customers]
  );
  const webCustomersCount = useMemo(
    () => customers.filter((c) => !c.registeredFromApp).length,
    [customers]
  );

  const filtered = useMemo(() => {
    const bySegment =
      segment === 'app'
        ? customers.filter((c) => c.registeredFromApp)
        : segment === 'web'
        ? customers.filter((c) => !c.registeredFromApp)
        : customers;

    if (!search.trim()) return bySegment;
    const s = search.toLowerCase();
    return bySegment.filter(
      (c) =>
        c.name.toLowerCase().includes(s) ||
        (c.username && c.username.toLowerCase().includes(s)) ||
        (c.email && c.email.toLowerCase().includes(s)) ||
        c.phone.includes(s) ||
        (c.whatsappNumber && c.whatsappNumber.includes(s)) ||
        c.governorate.toLowerCase().includes(s) ||
        c.city.toLowerCase().includes(s)
    );
  }, [customers, search, segment]);

  const getWhatsAppLink = (c: CompleteCustomerProfile, customMsg?: string) => {
    const raw = (c.whatsappNumber || c.phone || '').replace(/\D/g, '');
    const formatted = raw.startsWith('0') ? '2' + raw : raw.startsWith('2') ? raw : '20' + raw;
    const defaultMsg = isAr
      ? `أهلاً يا ${c.name}، معاك فريق خدمة عملاء متجر جيفورا. نتمنى لك يوماً سعيداً ويسعدنا تواصلك دائماً!`
      : `Hello ${c.name}, this is the Givora customer care team. Wishing you a wonderful day—we are always happy to assist you!`;
    const msg = encodeURIComponent(customMsg || defaultMsg);
    return `https://wa.me/${formatted}?text=${msg}`;
  };

  // Helper to generate a unique personalized coupon code
  const handleGenerateCouponCode = (customer: CompleteCustomerProfile) => {
    const cleanName = customer.name.split(' ')[0].replace(/[^\u0621-\u064A\w]/g, '').slice(0, 6) || 'VIP';
    const cleanPhone = customer.phone.slice(-4) || '2026';
    setCustomCouponCode(`VIP-${cleanPhone}-${discountValue}`);
  };

  // Action: Create and activate a custom discount for the selected customer
  const handleActivateDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const codeToUse = (customCouponCode.trim() || `VIP-${selectedCustomer.phone.slice(-4) || 'GIFT'}-${discountValue}`).toUpperCase();

    setIsSavingDiscount(true);
    try {
      const couponId = `cpn_${Date.now()}`;
      const newCoupon = {
        id: couponId,
        code: codeToUse,
        discountType,
        discountValue: parseFloat(discountValue) || 10,
        usageCount: 0,
        usageLimit: 5,
        minOrder: parseFloat(minOrderValue) || 0,
        isActive: true,
        expiresAt: '2026-12-31',
        customerPhone: selectedCustomer.phone,
        customerEmail: selectedCustomer.email || '',
        customerId: selectedCustomer.uid || selectedCustomer.id,
        notes: discountNotes,
        createdAt: new Date().toISOString(),
      };

      // 1. Save to COUPONS collection so it works during checkout
      await setDoc(doc(db, COLLECTIONS.COUPONS, couponId), newCoupon);

      // 2. Save into customer record
      const discountItem: CustomerCustomDiscount = {
        id: couponId,
        code: codeToUse,
        discountType,
        discountValue: parseFloat(discountValue) || 10,
        minOrder: parseFloat(minOrderValue) || 0,
        isActive: true,
        notes: discountNotes,
        createdAt: new Date().toISOString(),
      };

      if (selectedCustomer.uid) {
        try {
          const custDocRef = doc(db, COLLECTIONS.CUSTOMERS, selectedCustomer.uid);
          await updateDoc(custDocRef, {
            customDiscounts: [...(selectedCustomer.customDiscounts || []), discountItem],
          });
        } catch (_) {}
      }

      // 3. Update local state
      const updatedCustomer = {
        ...selectedCustomer,
        customDiscounts: [discountItem, ...selectedCustomer.customDiscounts],
      };
      setSelectedCustomer(updatedCustomer);
      setCustomers((prev) => prev.map((c) => (c.id === selectedCustomer.id ? updatedCustomer : c)));
      invalidateCache(CACHE_KEY);

      alert(
        isAr
          ? `تم تفعيل الكوبون (${codeToUse}) بنجاح لهذا العميل بقيمة ${discountValue}${discountType === 'percentage' ? '%' : ' ج.م'}`
          : `Coupon (${codeToUse}) activated for this customer (${discountValue}${discountType === 'percentage' ? '%' : ' EGP'})`
      );
      setCustomCouponCode('');
    } catch (err) {
      console.error('Failed to activate discount for customer:', err);
      alert(isAr ? 'حدث خطأ أثناء تفعيل الخصم' : 'An error occurred while activating the discount');
    } finally {
      setIsSavingDiscount(false);
    }
  };

  // Action: Toggle Coupon status
  const handleToggleCoupon = async (discount: CustomerCustomDiscount) => {
    try {
      await updateDoc(doc(db, COLLECTIONS.COUPONS, discount.id), {
        isActive: !discount.isActive,
      });

      if (selectedCustomer) {
        const updatedDiscounts = selectedCustomer.customDiscounts.map((d) =>
          d.id === discount.id ? { ...d, isActive: !d.isActive } : d
        );
        const updatedCustomer = { ...selectedCustomer, customDiscounts: updatedDiscounts };
        setSelectedCustomer(updatedCustomer);
        setCustomers((prev) => prev.map((c) => (c.id === selectedCustomer.id ? updatedCustomer : c)));
      }
    } catch (err) {
      console.error('Failed to toggle coupon:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {isAr ? 'قاعدة بيانات وملفات العملاء' : 'Customers Directory & Profiles'}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {isAr
              ? `ملفات متكاملة تشمل سجل الطلبات، تصفح المنتجات بتواريخها، وخصومات العملاء المخصصة • ${customers.length} عميل مسجل`
              : `Complete profiles including order history, viewed products timeline, and personalized discounts • ${customers.length} registered customers`}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchCustomers(false)}
          isLoading={isLoading}
          leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
        >
          {isAr ? 'تحديث البيانات' : 'Refresh Data'}
        </Button>
      </div>

      {/* Delete feedback banner */}
      {deleteFeedback && (
        <div className="p-3 rounded-sm bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{deleteFeedback}</span>
        </div>
      )}

      {/* Segment Switcher Cards: All / App Customers / Website Customers */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setSegment('all')}
          className={`p-4 rounded-md border text-start transition-all cursor-pointer flex items-center justify-between ${
            segment === 'all'
              ? 'border-neutral-950 dark:border-white bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-xs'
              : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] text-neutral-900 dark:text-white hover:border-neutral-400'
          }`}
        >
          <div>
            <span className="text-xs font-bold opacity-80 block">
              {isAr ? 'كل العملاء' : 'All Customers'}
            </span>
            <span className="text-2xl font-black block mt-1">{customers.length}</span>
          </div>
          <Users className="h-6 w-6 opacity-80" />
        </button>

        <button
          type="button"
          onClick={() => setSegment('app')}
          className={`p-4 rounded-md border text-start transition-all cursor-pointer flex items-center justify-between ${
            segment === 'app'
              ? 'border-[#D4AF37] bg-[#09090B] text-white shadow-xs'
              : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] text-neutral-900 dark:text-white hover:border-[#D4AF37]'
          }`}
        >
          <div>
            <span className={`text-xs font-bold block ${segment === 'app' ? 'text-[#E8C868]' : 'text-amber-700 dark:text-amber-400'}`}>
              {isAr ? 'عملاء التطبيق (GIVORA App)' : 'App Customers (GIVORA App)'}
            </span>
            <span className="text-2xl font-black block mt-1">{appCustomersCount}</span>
          </div>
          <Smartphone className={`h-6 w-6 ${segment === 'app' ? 'text-[#D4AF37]' : 'text-amber-600 dark:text-amber-400'}`} />
        </button>

        <button
          type="button"
          onClick={() => setSegment('web')}
          className={`p-4 rounded-md border text-start transition-all cursor-pointer flex items-center justify-between ${
            segment === 'web'
              ? 'border-neutral-950 dark:border-white bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-xs'
              : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] text-neutral-900 dark:text-white hover:border-neutral-400'
          }`}
        >
          <div>
            <span className="text-xs font-bold opacity-80 block">
              {isAr ? 'عملاء الموقع (Web)' : 'Website Customers (Web)'}
            </span>
            <span className="text-2xl font-black block mt-1">{webCustomersCount}</span>
          </div>
          <Globe className="h-6 w-6 opacity-80" />
        </button>
      </div>

      {/* Search */}
      <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-4 max-w-lg">
        <Input
          placeholder={
            isAr
              ? 'بحث باسم العميل، الموبايل، البريد الإلكتروني أو المحافظة...'
              : 'Search by customer name, phone, email, or governorate...'
          }
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftElement={<Search className="h-4 w-4" />}
        />
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-12 text-center text-neutral-500">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-neutral-900 dark:text-white" />
          <p className="text-xs font-medium">
            {isAr ? 'جاري تجهيز وتجميع ملفات العملاء...' : 'Loading and aggregating customer profiles...'}
          </p>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && customers.length === 0 && (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-12 text-center">
          <div className="w-16 h-16 rounded-sm bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center mx-auto mb-4 text-neutral-900 dark:text-white">
            <Users className="h-8 w-8 stroke-[1.2]" />
          </div>
          <h3 className="text-base font-bold text-neutral-900 dark:text-white mb-1">
            {isAr ? 'لا توجد سجلات عملاء حتى الآن' : 'No Customer Records Yet'}
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto leading-relaxed">
            {isAr
              ? 'يتم تجميع وتحديث ملفات العملاء تلقائياً عند قيام أي زائر بالتسجيل بحساب جوجل أو إتمام طلب من المتجر.'
              : 'Customer profiles are automatically created and updated whenever a visitor signs in or completes an order.'}
          </p>
        </div>
      )}

      {/* Customers Table */}
      {!isLoading && customers.length > 0 && (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{isAr ? 'العميل' : 'Customer'}</th>
                  <th>{isAr ? 'رقم الموبايل والواتساب' : 'Phone & WhatsApp'}</th>
                  <th>{isAr ? 'المحافظة والمدينة' : 'Governorate & City'}</th>
                  <th>{isAr ? 'عدد الطلبات' : 'Orders'}</th>
                  <th>{isAr ? 'إجمالي المشتريات' : 'Total Spent'}</th>
                  <th>{isAr ? 'سجل التصفح' : 'Browsing History'}</th>
                  <th>{isAr ? 'آخر نشاط' : 'Last Activity'}</th>
                  <th className="text-end">{isAr ? 'الإجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((customer) => (
                  <tr
                    key={customer.id}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60 transition-colors cursor-pointer"
                    onClick={() => {
                      setSelectedCustomer(customer);
                      handleGenerateCouponCode(customer);
                    }}
                  >
                    <td>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-bold text-xs text-neutral-900 dark:text-white">{customer.name}</p>
                          {customer.isGoogleAccount ? (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-bold border border-blue-200 dark:border-blue-800">
                              {isAr ? 'جوجل' : 'Google'}
                            </span>
                          ) : customer.username ? (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200 font-mono font-bold border border-neutral-200 dark:border-neutral-700">
                              @{customer.username}
                            </span>
                          ) : null}
                          {customer.registeredFromApp && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 font-bold border border-amber-200 dark:border-amber-800">
                              {isAr ? 'التطبيق' : 'App'}
                            </span>
                          )}
                        </div>
                        {customer.email && (
                          <div className="text-[11px] text-neutral-400 font-mono mt-0.5 truncate max-w-[190px]">
                            {customer.email}
                          </div>
                        )}
                      </div>
                    </td>

                    <td>
                      <div className="font-mono text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                        {customer.phone || '—'}
                      </div>
                      {customer.whatsappNumber && customer.whatsappNumber !== customer.phone && (
                        <div className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                          WA: {customer.whatsappNumber}
                        </div>
                      )}
                    </td>

                    <td>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
                        {customer.governorate} {customer.city ? `• ${customer.city}` : ''}
                      </span>
                    </td>

                    <td className="font-mono font-bold text-xs text-neutral-900 dark:text-white">
                      {customer.ordersCount} {isAr ? 'طلب' : customer.ordersCount === 1 ? 'order' : 'orders'}
                    </td>

                    <td className="font-bold text-xs text-neutral-900 dark:text-white font-mono">
                      {formatPrice(customer.totalSpent, 'EGP', locale)}
                    </td>

                    <td>
                      <span className="text-[11px] text-neutral-600 dark:text-neutral-400 font-mono">
                        {customer.viewedProducts.length} {isAr ? 'منتج متصفح' : 'viewed'}
                      </span>
                    </td>

                    <td className="text-xs text-neutral-500 font-mono">
                      {customer.lastOrderDate
                        ? new Date(customer.lastOrderDate).toLocaleDateString(isAr ? 'ar-EG' : 'en-EG')
                        : customer.lastActiveAt
                        ? new Date(customer.lastActiveAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-EG')
                        : '—'}
                    </td>

                    <td className="text-end" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        {customer.phone && (
                          <a
                            href={getWhatsAppLink(customer)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                            title={isAr ? 'مراسلة على واتساب' : 'Message on WhatsApp'}
                          >
                            <MessageCircle className="h-4 w-4" />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustomer(customer);
                            handleGenerateCouponCode(customer);
                          }}
                          className="px-2.5 py-1 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-white font-bold text-xs hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
                        >
                          {isAr ? 'عرض الملف' : 'View Profile'}
                        </button>

                        <button
                          type="button"
                          disabled={deletingCustomerId === customer.id}
                          onClick={() => handleDeleteCustomer(customer)}
                          className="p-1.5 rounded-xs border border-red-200 dark:border-red-900/60 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                          title={isAr ? 'حذف العميل نهائياً' : 'Delete customer permanently'}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMPREHENSIVE CUSTOMER PROFILE MODAL */}
      {selectedCustomer && (
        <Modal
          isOpen={!!selectedCustomer}
          onClose={() => setSelectedCustomer(null)}
          title={isAr ? `ملف العميل: ${selectedCustomer.name}` : `Customer Profile: ${selectedCustomer.name}`}
          size="xl"
        >
          <div className="space-y-6 text-xs text-neutral-900 dark:text-white">
            {/* Customer Summary & Quick Contact Header */}
            <div className="p-4 rounded-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-neutral-900 dark:text-white">{selectedCustomer.name}</h3>
                    {selectedCustomer.isGoogleAccount && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 font-bold">
                        {isAr ? 'مسجل بحساب جوجل' : 'Google Account'}
                      </span>
                    )}
                  </div>
                  <p className="text-neutral-500 text-[11px] mt-0.5">
                    {isAr ? 'تاريخ التسجيل:' : 'Registered:'}{' '}
                    {new Date(selectedCustomer.registeredAt || new Date()).toLocaleDateString(isAr ? 'ar-EG' : 'en-EG')}
                  </p>
                </div>

                {/* Direct Contact & Delete Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {selectedCustomer.phone && (
                    <a
                      href={getWhatsAppLink(selectedCustomer)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>{isAr ? 'واتساب' : 'WhatsApp'}</span>
                    </a>
                  )}

                  {selectedCustomer.phone && (
                    <a
                      href={`tel:${selectedCustomer.phone}`}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-white font-bold text-xs hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>{isAr ? 'اتصال' : 'Call'}</span>
                    </a>
                  )}

                  {selectedCustomer.email && (
                    <a
                      href={`mailto:${selectedCustomer.email}`}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-white font-bold text-xs hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>{isAr ? 'إيميل' : 'Email'}</span>
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={deletingCustomerId === selectedCustomer.id}
                    onClick={() => handleDeleteCustomer(selectedCustomer)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xs border border-red-300 dark:border-red-900 bg-red-500/10 hover:bg-red-600 text-red-600 dark:text-red-400 hover:text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{isAr ? 'حذف نهائي' : 'Delete Permanently'}</span>
                  </button>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-2.5 rounded-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800">
                  <span className="text-[11px] text-neutral-500 block">
                    {isAr ? 'إجمالي المشتريات' : 'Total Spent'}
                  </span>
                  <strong className="text-sm font-bold font-mono">{formatPrice(selectedCustomer.totalSpent, 'EGP', locale)}</strong>
                </div>

                <div className="p-2.5 rounded-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800">
                  <span className="text-[11px] text-neutral-500 block">
                    {isAr ? 'عدد الطلبات' : 'Total Orders'}
                  </span>
                  <strong className="text-sm font-bold font-mono">
                    {selectedCustomer.ordersCount} {isAr ? 'طلب' : selectedCustomer.ordersCount === 1 ? 'order' : 'orders'}
                  </strong>
                </div>

                <div className="p-2.5 rounded-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800">
                  <span className="text-[11px] text-neutral-500 block">
                    {isAr ? 'منتجات تصفحها' : 'Viewed Products'}
                  </span>
                  <strong className="text-sm font-bold font-mono">
                    {selectedCustomer.viewedProducts.length} {isAr ? 'منتج' : 'items'}
                  </strong>
                </div>

                <div className="p-2.5 rounded-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800">
                  <span className="text-[11px] text-neutral-500 block">
                    {isAr ? 'خصومات مفعلة له' : 'Custom Discounts'}
                  </span>
                  <strong className="text-sm font-bold font-mono">
                    {selectedCustomer.customDiscounts.length} {isAr ? 'خصم' : 'coupons'}
                  </strong>
                </div>
              </div>
            </div>

            {/* Profile Navigation Tabs */}
            <div className="flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-2">
              <button
                type="button"
                onClick={() => setActiveModalTab('orders')}
                className={`px-3 py-1.5 rounded-xs text-xs font-bold transition-all cursor-pointer ${
                  activeModalTab === 'orders'
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                }`}
              >
                {isAr ? `سجل الطلبات (${selectedCustomer.orders.length})` : `Order History (${selectedCustomer.orders.length})`}
              </button>

              <button
                type="button"
                onClick={() => setActiveModalTab('views')}
                className={`px-3 py-1.5 rounded-xs text-xs font-bold transition-all cursor-pointer ${
                  activeModalTab === 'views'
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                }`}
              >
                {isAr
                  ? `المنتجات المتصفحة ومواعيدها (${selectedCustomer.viewedProducts.length})`
                  : `Viewed Products (${selectedCustomer.viewedProducts.length})`}
              </button>

              <button
                type="button"
                onClick={() => setActiveModalTab('discounts')}
                className={`px-3 py-1.5 rounded-xs text-xs font-bold transition-all cursor-pointer ${
                  activeModalTab === 'discounts'
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                }`}
              >
                {isAr
                  ? `تفعيل عروض وخصومات (${selectedCustomer.customDiscounts.length})`
                  : `Custom Discounts (${selectedCustomer.customDiscounts.length})`}
              </button>

              <button
                type="button"
                onClick={() => setActiveModalTab('info')}
                className={`px-3 py-1.5 rounded-xs text-xs font-bold transition-all cursor-pointer ${
                  activeModalTab === 'info'
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
                }`}
              >
                {isAr ? 'البيانات والعناوين' : 'Info & Addresses'}
              </button>
            </div>

            {/* TAB 1: ORDERS HISTORY */}
            {activeModalTab === 'orders' && (
              <div className="space-y-3">
                {selectedCustomer.orders.length === 0 ? (
                  <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-900 rounded-sm border border-neutral-200 dark:border-neutral-800">
                    <ShoppingBag className="h-6 w-6 mx-auto mb-2 text-neutral-400" />
                    <p className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                      {isAr
                        ? 'لم يقم هذا العميل بطلب منتجات بعد (عميل تصفح مسجل).'
                        : 'This customer has not placed any orders yet (registered visitor).'}
                    </p>
                  </div>
                ) : (
                  selectedCustomer.orders.map((order) => (
                    <div
                      key={order.id}
                      className="p-3.5 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] space-y-2.5"
                    >
                      <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-neutral-800">
                        <div>
                          <span className="font-mono font-bold text-sm text-neutral-900 dark:text-white block">
                            #{order.orderNumber}
                          </span>
                          <span className="text-[11px] text-neutral-400 font-mono">
                            {new Date(order.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-EG')}
                          </span>
                        </div>
                        <div className="text-end">
                          <span className="font-bold text-sm text-neutral-900 dark:text-white font-mono block">
                            {formatPrice(order.total, 'EGP', locale)}
                          </span>
                          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                            {ORDER_STATUS_LABELS[order.status]?.[locale] || order.status}
                          </span>
                        </div>
                      </div>

                      {/* Items */}
                      <div className="space-y-1.5">
                        {order.items.map((it, idx) => (
                          <div key={idx} className="flex items-center justify-between text-xs text-neutral-700 dark:text-neutral-300">
                            <span>{it.name} (×{it.quantity})</span>
                            <span className="font-mono">{formatPrice(it.price * it.quantity, 'EGP', locale)}</span>
                          </div>
                        ))}
                      </div>

                      {order.shippingAddressText && (
                        <p className="text-[11px] text-neutral-500 pt-1.5 border-t border-neutral-100 dark:border-neutral-800">
                          {isAr ? 'عنوان التوصيل:' : 'Delivery Address:'} {order.shippingAddressText}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 2: VIEWED PRODUCTS WITH TIMESTAMPS */}
            {activeModalTab === 'views' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-neutral-500 pb-1">
                  <span>
                    {isAr
                      ? 'سجل المنتجات التي زارها العميل أثناء تصفحه للموقع:'
                      : 'Products viewed by this customer while browsing the store:'}
                  </span>
                  <span className="font-mono font-bold">
                    {selectedCustomer.viewedProducts.length} {isAr ? 'زيارة مسجلة' : 'recorded views'}
                  </span>
                </div>

                {selectedCustomer.viewedProducts.length === 0 ? (
                  <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-900 rounded-sm border border-neutral-200 dark:border-neutral-800">
                    <Eye className="h-6 w-6 mx-auto mb-2 text-neutral-400" />
                    <p className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                      {isAr
                        ? 'لا يوجد سجل تصفح مسجل لهذا العميل حالياً.'
                        : 'No browsing history recorded for this customer yet.'}
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-1">
                      {isAr
                        ? 'يتم تسجيل الزيارات تلقائياً بمجرد فتح العميل لأي صفحة منتج.'
                        : 'Product views are automatically logged whenever a customer opens a product page.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedCustomer.viewedProducts.map((vp, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xs border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] flex items-center gap-3"
                      >
                        {vp.productImage ? (
                          <div className="relative w-12 h-12 rounded-xs overflow-hidden border border-neutral-200 dark:border-neutral-800 flex-shrink-0 bg-neutral-100">
                            <Image src={vp.productImage} alt="" fill className="object-cover" />
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0">
                            <Package className="h-5 w-5 text-neutral-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-xs text-neutral-900 dark:text-white truncate">
                            {vp.productName}
                          </p>
                          {vp.price && (
                            <p className="text-xs text-neutral-500 font-mono mt-0.5">
                              {formatPrice(vp.price, 'EGP', locale)}
                            </p>
                          )}
                          <p className="text-[10px] text-neutral-400 mt-0.5 flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            <span>
                              {new Date(vp.viewedAt).toLocaleString(isAr ? 'ar-EG' : 'en-EG', {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: CUSTOM OFFERS & DISCOUNTS */}
            {activeModalTab === 'discounts' && (
              <div className="space-y-6">
                {/* Create Custom Coupon Form */}
                <form
                  onSubmit={handleActivateDiscount}
                  className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 space-y-4"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center gap-2">
                      <Tag className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <h4 className="font-bold text-xs text-neutral-900 dark:text-white">
                        {isAr
                          ? `تفعيل كوبون خصم حصري لـ ${selectedCustomer.name}`
                          : `Activate Exclusive Coupon for ${selectedCustomer.name}`}
                      </h4>
                    </div>
                    <span className="text-[11px] text-neutral-500">
                      {isAr
                        ? 'يتم تفعيل الكود فوراً في السيستم ليعمل مع هذا العميل عند الدفع'
                        : 'Activated immediately in the system for checkout use'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    {/* Discount Value */}
                    <div className="sm:col-span-3">
                      <Input
                        label={isAr ? 'قيمة الخصم' : 'Discount Value'}
                        type="number"
                        min="1"
                        value={discountValue}
                        onChange={(e) => setDiscountValue(e.target.value)}
                        required
                      />
                    </div>

                    {/* Discount Type */}
                    <div className="sm:col-span-3">
                      <label className="text-sm font-medium text-charcoal mb-1.5 block">
                        {isAr ? 'نوع الخصم' : 'Discount Type'}
                      </label>
                      <select
                        value={discountType}
                        onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                        className="w-full h-11 rounded-sm border bg-white dark:bg-neutral-900 text-charcoal dark:text-white text-sm px-3 border-gray-200"
                      >
                        <option value="percentage">{isAr ? 'نسبة مئوية (%)' : 'Percentage (%)'}</option>
                        <option value="fixed">{isAr ? 'مبلغ ثابت (ج.م)' : 'Fixed Amount (EGP)'}</option>
                      </select>
                    </div>

                    {/* Coupon Code */}
                    <div className="sm:col-span-6">
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <Input
                            label={isAr ? 'كود الكوبون' : 'Coupon Code'}
                            placeholder="VIP-2026-15"
                            value={customCouponCode}
                            onChange={(e) => setCustomCouponCode(e.target.value.toUpperCase())}
                            required
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="md"
                          onClick={() => handleGenerateCouponCode(selectedCustomer)}
                          className="whitespace-nowrap"
                        >
                          {isAr ? 'توليد كود' : 'Generate'}
                        </Button>
                      </div>
                    </div>

                    {/* Min Order */}
                    <div className="sm:col-span-4">
                      <Input
                        label={isAr ? 'الحد الأدنى للطلب (ج.م)' : 'Min Order (EGP)'}
                        type="number"
                        value={minOrderValue}
                        onChange={(e) => setMinOrderValue(e.target.value)}
                      />
                    </div>

                    {/* Reason / Notes */}
                    <div className="sm:col-span-8">
                      <Input
                        label={isAr ? 'ملاحظات العرض / المناسبة' : 'Offer Notes / Occasion'}
                        value={discountNotes}
                        onChange={(e) => setDiscountNotes(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button
                      type="submit"
                      isLoading={isSavingDiscount}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                    >
                      {isAr ? 'تفعيل الكوبون للعميل الآن' : 'Activate Coupon Now'}
                    </Button>
                  </div>
                </form>

                {/* Assigned Coupons List */}
                <div className="space-y-3">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-neutral-500">
                    {isAr
                      ? `الكوبونات والخصومات المفعلة لهذا العميل (${selectedCustomer.customDiscounts.length})`
                      : `Active Coupons for This Customer (${selectedCustomer.customDiscounts.length})`}
                  </h4>

                  {selectedCustomer.customDiscounts.length === 0 ? (
                    <p className="text-xs text-neutral-500 py-3 text-center bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800">
                      {isAr
                        ? 'لا توجد عروض أو خصومات مفعلة لهذا العميل حالياً.'
                        : 'No custom discounts are currently assigned to this customer.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedCustomer.customDiscounts.map((disc) => (
                        <div
                          key={disc.id || disc.code}
                          className="p-3 rounded-xs border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <div className="p-2 rounded-xs bg-emerald-500/10 text-emerald-600">
                              <Tag className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-sm text-neutral-900 dark:text-white">
                                  {disc.code}
                                </span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  disc.isActive
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                                }`}>
                                  {disc.isActive ? (isAr ? 'مفعل وشغال' : 'Active') : (isAr ? 'معطل' : 'Disabled')}
                                </span>
                              </div>
                              <p className="text-[11px] text-neutral-500 mt-0.5">
                                {isAr ? 'خصم:' : 'Discount:'}{' '}
                                <strong>
                                  {disc.discountValue}
                                  {disc.discountType === 'percentage' ? '%' : isAr ? ' ج.م' : ' EGP'}
                                </strong>
                                {disc.minOrder
                                  ? isAr
                                    ? ` • حد أدنى ${disc.minOrder} ج.م`
                                    : ` • Min order ${disc.minOrder} EGP`
                                  : ''}
                                {disc.notes ? ` • ${disc.notes}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => copyToClipboard(disc.code, `cpn_${disc.code}`)}
                              className="px-2.5 py-1 rounded-xs border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-bold flex items-center gap-1"
                            >
                              {copiedKey === `cpn_${disc.code}` ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                              <span>
                                {copiedKey === `cpn_${disc.code}`
                                  ? isAr
                                    ? 'تم النسخ'
                                    : 'Copied'
                                  : isAr
                                  ? 'نسخ الكود'
                                  : 'Copy Code'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleCoupon(disc)}
                              className="px-2.5 py-1 rounded-xs border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-50 dark:hover:bg-neutral-800"
                            >
                              {disc.isActive ? (isAr ? 'تعطيل' : 'Disable') : (isAr ? 'تفعيل' : 'Enable')}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: COMPLETE INFO & ADDRESSES */}
            {activeModalTab === 'info' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] space-y-2">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-neutral-500 pb-1 border-b border-neutral-100 dark:border-neutral-800">
                      {isAr ? 'بيانات الحساب والتواصل' : 'Account & Contact Information'}
                    </h4>
                    <p>
                      <span className="text-neutral-500">{isAr ? 'الاسم الكامل:' : 'Full Name:'}</span>{' '}
                      <strong>{selectedCustomer.name}</strong>
                    </p>
                    {selectedCustomer.username && (
                      <p>
                        <span className="text-neutral-500">{isAr ? 'اسم المستخدم:' : 'Username:'}</span>{' '}
                        <strong className="font-mono">@{selectedCustomer.username}</strong>
                      </p>
                    )}
                    <p>
                      <span className="text-neutral-500">{isAr ? 'رقم الموبايل:' : 'Phone:'}</span>{' '}
                      <span className="font-mono">{selectedCustomer.phone || (isAr ? 'غير مسجل' : 'Not provided')}</span>
                    </p>
                    <p>
                      <span className="text-neutral-500">{isAr ? 'رقم الواتساب:' : 'WhatsApp:'}</span>{' '}
                      <span className="font-mono">
                        {selectedCustomer.whatsappNumber || selectedCustomer.phone || (isAr ? 'غير مسجل' : 'Not provided')}
                      </span>
                    </p>
                    <p>
                      <span className="text-neutral-500">{isAr ? 'البريد الإلكتروني:' : 'Email:'}</span>{' '}
                      <span className="font-mono">{selectedCustomer.email || (isAr ? 'غير مسجل' : 'Not provided')}</span>
                    </p>
                    <p className="flex items-center gap-2 flex-wrap pt-1">
                      <span className="text-neutral-500">{isAr ? 'القناة:' : 'Channel:'}</span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${selectedCustomer.registeredFromApp ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'}`}>
                        {selectedCustomer.registeredFromApp
                          ? isAr
                            ? 'عميل تطبيق GIVORA'
                            : 'GIVORA App Customer'
                          : isAr
                          ? 'عميل الموقع'
                          : 'Website Customer'}
                      </span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${selectedCustomer.hasPushEnabled ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500'}`}>
                        {selectedCustomer.hasPushEnabled
                          ? isAr
                            ? 'إشعارات الموبايل مفعّلة ✓'
                            : 'Push Notifications Enabled ✓'
                          : isAr
                          ? 'الإشعارات غير مفعّلة'
                          : 'Notifications Disabled'}
                      </span>
                    </p>
                  </div>

                  <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] space-y-2">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-neutral-500 pb-1 border-b border-neutral-100 dark:border-neutral-800">
                      {isAr ? 'العناوين والموقع الجغرافي' : 'Addresses & Location'}
                    </h4>
                    <p>
                      <span className="text-neutral-500">{isAr ? 'المحافظة:' : 'Governorate:'}</span>{' '}
                      <strong>{selectedCustomer.governorate}</strong>
                    </p>
                    <p>
                      <span className="text-neutral-500">{isAr ? 'المدينة / المركز:' : 'City / Area:'}</span>{' '}
                      <strong>{selectedCustomer.city || '—'}</strong>
                    </p>
                    <p>
                      <span className="text-neutral-500">{isAr ? 'العنوان التفصيلي:' : 'Detailed Address:'}</span>{' '}
                      <span>{selectedCustomer.address || '—'}</span>
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

export default function AdminCustomersPage() {
  const isAr = useLocale() !== 'en';
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-xs text-neutral-500">
          {isAr ? 'جاري تحميل قاعدة بيانات العملاء...' : 'Loading customer database...'}
        </div>
      }
    >
      <AdminCustomersContent />
    </Suspense>
  );
}
