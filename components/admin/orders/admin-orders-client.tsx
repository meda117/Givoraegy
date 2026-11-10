'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Search,
  Printer,
  MessageCircle,
  Phone,
  MapPin,
  Eye,
  Type,
  ExternalLink,
  RefreshCw,
  ShoppingBag,
  FileImage,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Download,
  Check,
} from 'lucide-react';
import { collection, getDocs, updateDoc, doc, query, orderBy } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/components/ui/modal';
import { formatPrice } from '@/lib/utils';
import { getCachedData, setCachedData } from '@/lib/cache/admin-cache';
import type { Locale, OrderStatus, ProductType, OrderCustomizationSnapshot } from '@/types';

export type PaymentVerificationStatus =
  | 'awaiting_receipt'
  | 'receipt_submitted'
  | 'under_review'
  | 'verified'
  | 'rejected';

export interface RealAdminOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  whatsappNumber: string;
  email?: string;
  governorateName: string;
  cityName: string;
  districtName?: string;
  street: string;
  buildingNumber: string;
  apartmentNumber?: string;
  floor?: string;
  landmark?: string;
  recipientName?: string;
  giftMessage?: string;
  orderNotes?: string;
  subtotal: number;
  shippingAmount: number;
  discountAmount: number;
  total: number;
  status: OrderStatus;
  paymentMethod: string;
  paymentStatus: 'pending' | 'paid' | 'advance_paid';
  paymentVerificationStatus?: PaymentVerificationStatus;
  advanceShippingRequired?: boolean;
  advanceShippingAmount?: number;
  remainingAmountDue?: number;
  paymentReceipt?: {
    url: string;
    fileId?: string;
    fileName?: string;
    size?: number;
    uploadedAt?: string;
    transferMethod?: string;
    walletProvider?: string;
    rejectionReason?: string;
  } | null;
  createdAt: string;
  items: {
    id: string;
    productName: { ar: string; en: string };
    productType?: ProductType;
    unitPrice: number;
    customizationPrice?: number;
    quantity: number;
    productImage?: string;
    customizationSnapshot?: OrderCustomizationSnapshot;
  }[];
}

const STATUS_CONFIG: Record<OrderStatus, { labelAr: string; labelEn: string; classes: string }> = {
  new: { labelAr: 'طلب جديد', labelEn: 'New', classes: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20' },
  confirmed: { labelAr: 'مؤكد', labelEn: 'Confirmed', classes: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20' },
  preparing: { labelAr: 'جاري التجهيز', labelEn: 'Preparing', classes: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20' },
  ready_for_shipping: { labelAr: 'جاهز للشحن', labelEn: 'Ready for Courier', classes: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20' },
  shipped: { labelAr: 'تم الشحن مع المندوب', labelEn: 'Shipped', classes: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20' },
  delivered: { labelAr: 'تم التسليم بنجاح', labelEn: 'Delivered', classes: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' },
  cancelled: { labelAr: 'ملغي', labelEn: 'Cancelled', classes: 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20' },
  returned: { labelAr: 'مرتجع', labelEn: 'Returned', classes: 'bg-gray-500/10 text-gray-600 dark:text-gray-400 border border-gray-500/20' },
};

const VERIFICATION_CONFIG: Record<PaymentVerificationStatus, { labelAr: string; classes: string }> = {
  awaiting_receipt: { labelAr: 'في انتظار الإيصال', classes: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300' },
  receipt_submitted: { labelAr: 'إيصال بانتظار المراجعة', classes: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700' },
  under_review: { labelAr: 'قيد التدقيق', classes: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' },
  verified: { labelAr: 'تم التحقق من الدفع', classes: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700' },
  rejected: { labelAr: 'إيصال مرفوض', classes: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 border border-red-300 dark:border-red-700' },
};

interface AdminOrdersClientProps {
  locale: Locale;
  defaultTab?: 'all' | 'receipts' | 'new';
}

export function AdminOrdersClient({ locale, defaultTab = 'all' }: AdminOrdersClientProps) {
  const isAr = locale === 'ar';
  const CACHE_KEY = 'admin_orders_list';
  const cached = getCachedData<RealAdminOrder[]>(CACHE_KEY);

  const [orders, setOrders] = useState<RealAdminOrder[]>(cached || []);
  const [isLoading, setIsLoading] = useState(!cached);
  const [activeTab, setActiveTab] = useState<'all' | 'receipts' | 'new'>(defaultTab);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<RealAdminOrder | null>(null);

  // Rejection modal state
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('المبلغ المحول لا يطابق المطلوب');
  const [isUpdatingPayment, setIsUpdatingPayment] = useState(false);

  // Full-size image modal
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState<string | null>(null);

  const fetchOrders = async (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    try {
      const q = query(collection(db, COLLECTIONS.ORDERS), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      const list: RealAdminOrder[] = snap.docs.map((d) => {
        const data = d.data();
        const shippingAddr = data.shippingAddress || {};
        const customer = data.customer || {};

        return {
          id: d.id,
          orderNumber: data.orderNumber || `GIV-${d.id.slice(0, 8)}`,
          customerName: customer.name || data.customerName || shippingAddr.fullName || (isAr ? 'عميل جيفورا' : 'Givora Customer'),
          phone: customer.phone || data.phone || shippingAddr.phone || '',
          whatsappNumber: customer.whatsappNumber || data.whatsappNumber || shippingAddr.whatsappNumber || customer.phone || shippingAddr.phone || '',
          email: customer.email || data.email || shippingAddr.email || '',
          governorateName: shippingAddr.governorateName || data.governorateName || shippingAddr.governorateId || (isAr ? 'القاهرة' : 'Cairo'),
          cityName: shippingAddr.cityName || data.cityName || shippingAddr.cityId || '',
          districtName: shippingAddr.districtName || data.districtName || '',
          street: shippingAddr.street || data.street || shippingAddr.address || '',
          buildingNumber: shippingAddr.buildingNumber || data.buildingNumber || '',
          apartmentNumber: shippingAddr.apartmentNumber || data.apartmentNumber || '',
          floor: shippingAddr.floor || data.floor || '',
          landmark: shippingAddr.landmark || data.landmark || '',
          recipientName: data.recipientName || shippingAddr.recipientName || '',
          giftMessage: data.giftMessage || '',
          orderNotes: data.orderNotes || data.notes || '',
          subtotal: Number(data.subtotal) || Number(data.total) || 0,
          shippingAmount: Number(data.shippingAmount) || Number(data.shippingFee) || 0,
          discountAmount: Number(data.discountAmount) || 0,
          total: Number(data.total) || 0,
          status: (data.status as OrderStatus) || 'new',
          paymentMethod: data.paymentMethod || 'cash_on_delivery',
          paymentStatus: data.paymentStatus || 'pending',
          paymentVerificationStatus: data.paymentVerificationStatus || (data.paymentReceipt?.url ? 'receipt_submitted' : undefined),
          advanceShippingRequired: Boolean(data.advanceShippingRequired),
          advanceShippingAmount: Number(data.advanceShippingAmount) || 0,
          remainingAmountDue: Number(data.remainingAmountDue) || (Number(data.total) - (Number(data.advanceShippingAmount) || 0)),
          paymentReceipt: data.paymentReceipt || null,
          createdAt: data.createdAt || new Date().toISOString(),
          items: Array.isArray(data.items)
            ? data.items.map((i: any, idx: number) => ({
                id: i.id || `item_${idx}`,
                productName: typeof i.name === 'object' ? i.name : typeof i.productName === 'object' ? i.productName : { ar: i.name || i.productName || '', en: i.name || i.productName || '' },
                productType: i.productType,
                unitPrice: Number(i.unitPrice) || Number(i.price) || 0,
                customizationPrice: Number(i.customizationPrice) || 0,
                quantity: Number(i.quantity) || 1,
                productImage: i.image || i.productImage || (Array.isArray(i.images) ? i.images[0]?.url || i.images[0] : ''),
                customizationSnapshot: i.customizationSnapshot || i.customizationData,
              }))
            : [],
        };
      });
      setOrders(list);
      setCachedData(CACHE_KEY, list);
    } catch (err) {
      console.error('Failed to fetch orders from Firestore:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders(!!cached);
  }, []);

  const pendingReceiptsCount = orders.filter(
    (o) => o.paymentVerificationStatus === 'receipt_submitted' || (o.paymentReceipt?.url && o.paymentVerificationStatus !== 'verified' && o.paymentVerificationStatus !== 'rejected')
  ).length;

  const filteredOrders = orders.filter((o) => {
    // Tab filter
    if (activeTab === 'receipts') {
      const hasReceipt = Boolean(o.paymentReceipt?.url || o.paymentVerificationStatus === 'receipt_submitted');
      if (!hasReceipt) return false;
    } else if (activeTab === 'new') {
      if (o.status !== 'new') return false;
    }

    const matchSearch =
      o.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
      o.customerName.toLowerCase().includes(search.toLowerCase()) ||
      o.phone.includes(search) ||
      o.governorateName.toLowerCase().includes(search.toLowerCase());
    const matchStatus = !statusFilter || o.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const handleUpdateStatus = async (orderId: string, newStatus: OrderStatus) => {
    try {
      await updateDoc(doc(db, COLLECTIONS.ORDERS, orderId), {
        status: newStatus,
        updatedAt: new Date().toISOString(),
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
      }
    } catch (err) {
      console.error('Failed to update order status:', err);
    }
  };

  // Payment Verification: Verify Receipt
  const handleVerifyPayment = async (order: RealAdminOrder) => {
    setIsUpdatingPayment(true);
    try {
      const updateData = {
        paymentVerificationStatus: 'verified',
        paymentStatus: 'paid',
        status: 'confirmed',
        'paymentReceipt.verifiedAt': new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await updateDoc(doc(db, COLLECTIONS.ORDERS, order.id), updateData);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, paymentVerificationStatus: 'verified', paymentStatus: 'paid', status: 'confirmed' }
            : o
        )
      );
      if (selectedOrder?.id === order.id) {
        setSelectedOrder((prev) =>
          prev ? { ...prev, paymentVerificationStatus: 'verified', paymentStatus: 'paid', status: 'confirmed' } : null
        );
      }
    } catch (err) {
      console.error('Failed to verify payment:', err);
    } finally {
      setIsUpdatingPayment(false);
    }
  };

  // Payment Verification: Reject Receipt
  const handleRejectPayment = async (order: RealAdminOrder) => {
    setIsUpdatingPayment(true);
    try {
      const updateData = {
        paymentVerificationStatus: 'rejected',
        'paymentReceipt.rejectionReason': rejectionReason,
        updatedAt: new Date().toISOString(),
      };
      await updateDoc(doc(db, COLLECTIONS.ORDERS, order.id), updateData);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id ? { ...o, paymentVerificationStatus: 'rejected' } : o
        )
      );
      if (selectedOrder?.id === order.id) {
        setSelectedOrder((prev) =>
          prev ? { ...prev, paymentVerificationStatus: 'rejected' } : null
        );
      }
      setShowRejectModal(false);
    } catch (err) {
      console.error('Failed to reject payment:', err);
    } finally {
      setIsUpdatingPayment(false);
    }
  };

  const getWhatsAppLink = (order: RealAdminOrder, customMsg?: string) => {
    const clean = (order.whatsappNumber || order.phone || '').replace(/\D/g, '');
    const formatted = clean.startsWith('0') ? '2' + clean : clean.startsWith('2') ? clean : '20' + clean;

    let defaultMsg = isAr
      ? `أهلاً يا ${order.customerName}، معاك فريق جيفورا بخصوص طلبك رقم #${order.orderNumber}.`
      : `Hello ${order.customerName}, this is Givora regarding your order #${order.orderNumber}.`;

    if (order.paymentVerificationStatus === 'verified') {
      defaultMsg += isAr
        ? ` تم التحقق من إيصال التحويل بنجاح، وبدأنا في تجهيز هديتك وخروجها للتوصيل إلى ${order.governorateName}!`
        : ` Your payment transfer has been verified and your gift is being prepared for dispatch to ${order.governorateName}!`;
    } else if (order.paymentVerificationStatus === 'rejected') {
      defaultMsg += isAr
        ? ` نعتذر لك، لم نتمكن من التحقق من إيصال التحويل المرفق (${rejectionReason}). يرجى مراجعة التحويل ومشاركتنا الإيصال الصحيح لنتمكن من اعتماد الطلب.`
        : ` We could not verify the attached payment transfer (${rejectionReason}). Please provide the updated receipt so we can confirm your order.`;
    }

    const msg = encodeURIComponent(customMsg || defaultMsg);
    return `https://wa.me/${formatted}?text=${msg}`;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {isAr ? 'إدارة الطلبات والتحصيل' : 'Orders & Payment Verification'}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {isAr
              ? `إجمالي ${orders.length} طلب • ${pendingReceiptsCount} إيصالات بانتظار المراجعة والتحقق`
              : `Total ${orders.length} orders • ${pendingReceiptsCount} receipts awaiting verification`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchOrders(false)}
            isLoading={isLoading}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4 me-1.5" />
            <span>{isAr ? 'طباعة' : 'Print'}</span>
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2 rounded-xs text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'all'
              ? 'bg-black text-white dark:bg-white dark:text-black'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          {isAr ? 'جميع الطلبات' : 'All Orders'} ({orders.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('receipts')}
          className={`px-4 py-2 rounded-xs text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'receipts'
              ? 'bg-black text-white dark:bg-white dark:text-black'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          <FileImage className="h-3.5 w-3.5" />
          <span>{isAr ? 'مراجعة إيصالات الدفع' : 'Verify Receipts'}</span>
          {pendingReceiptsCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-black">
              {pendingReceiptsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('new')}
          className={`px-4 py-2 rounded-xs text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'new'
              ? 'bg-black text-white dark:bg-white dark:text-black'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          {isAr ? 'طلبات جديدة' : 'New Orders'} ({orders.filter((o) => o.status === 'new').length})
        </button>
      </div>

      {/* Search & Status Filter */}
      <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-4 flex flex-wrap gap-3">
        <div className="flex-1 min-w-[240px]">
          <Input
            placeholder={isAr ? 'بحث برقم الطلب، اسم العميل، رقم الموبايل أو المحافظة...' : 'Search orders...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftElement={<Search className="h-4 w-4" />}
          />
        </div>

        <div className="w-48">
          <Select
            options={[
              { value: '', label: isAr ? 'جميع الحالات' : 'All Statuses' },
              ...Object.entries(STATUS_CONFIG).map(([val, conf]) => ({
                value: val,
                label: isAr ? conf.labelAr : conf.labelEn,
              })),
            ]}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          />
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-12 text-center text-neutral-500">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-neutral-900 dark:text-white" />
          <p className="text-xs font-medium">{isAr ? 'جاري جلب الطلبات...' : 'Loading orders...'}</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-12 text-center">
          <ShoppingBag className="h-8 w-8 mx-auto mb-3 text-neutral-400" />
          <p className="text-sm font-bold text-neutral-900 dark:text-white">
            {isAr ? 'لا توجد طلبات في هذا القسم حالياً' : 'No orders found in this view'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{isAr ? 'رقم الطلب' : 'Order #'}</th>
                  <th>{isAr ? 'العميل' : 'Customer'}</th>
                  <th>{isAr ? 'المحافظة' : 'Location'}</th>
                  <th>{isAr ? 'إجمالي الطلب' : 'Total'}</th>
                  <th>{isAr ? 'طريقة الدفع' : 'Payment Method'}</th>
                  <th>{isAr ? 'حالة الإيصال' : 'Receipt Status'}</th>
                  <th>{isAr ? 'حالة الطلب' : 'Order Status'}</th>
                  <th className="text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => {
                  const statusConf = STATUS_CONFIG[order.status] || STATUS_CONFIG.new;
                  const verifConf = order.paymentVerificationStatus
                    ? VERIFICATION_CONFIG[order.paymentVerificationStatus]
                    : null;

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60 transition-colors cursor-pointer"
                      onClick={() => setSelectedOrder(order)}
                    >
                      <td className="font-mono font-bold text-sm text-neutral-900 dark:text-white">
                        #{order.orderNumber}
                      </td>

                      <td>
                        <div className="font-bold text-sm text-neutral-900 dark:text-white">
                          {order.customerName}
                        </div>
                        <div className="text-xs text-neutral-500 font-mono mt-0.5">{order.phone}</div>
                      </td>

                      <td className="text-neutral-600 dark:text-neutral-400 text-xs">
                        <strong className="text-neutral-900 dark:text-white block">{order.governorateName}</strong>
                        <span>{order.cityName}</span>
                      </td>

                      <td className="font-bold text-sm text-neutral-900 dark:text-white">
                        {formatPrice(order.total, 'EGP', locale)}
                        {order.advanceShippingRequired && (
                          <span className="block text-[11px] font-normal text-amber-700 dark:text-amber-400 mt-0.5">
                            مقدم شحن: {formatPrice(order.shippingAmount, 'EGP', locale)}
                          </span>
                        )}
                      </td>

                      <td className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        {order.paymentMethod === 'cash_on_delivery'
                          ? (isAr ? 'كاش مع مقدم شحن' : 'COD (Advance Shipping)')
                          : order.paymentMethod === 'instapay'
                          ? (isAr ? 'إنستاباي' : 'InstaPay')
                          : order.paymentMethod === 'wallets'
                          ? (isAr ? 'محفظة إلكترونية' : 'Mobile Wallet')
                          : order.paymentMethod}
                      </td>

                      <td>
                        {order.paymentReceipt?.url ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewingReceiptUrl(order.paymentReceipt!.url);
                              }}
                              className="w-8 h-8 rounded-xs border border-neutral-200 dark:border-neutral-700 overflow-hidden relative flex-shrink-0 hover:scale-105 transition-transform"
                            >
                              <Image
                                src={order.paymentReceipt.url}
                                alt="Receipt"
                                fill
                                className="object-cover"
                              />
                            </button>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-xs ${
                                verifConf?.classes || 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {verifConf?.labelAr || (isAr ? 'مرفوع' : 'Uploaded')}
                            </span>
                          </div>
                        ) : order.advanceShippingRequired ? (
                          <span className="text-[11px] text-neutral-400 dark:text-neutral-500 font-medium">
                            {isAr ? 'لم يرفع إيصال' : 'No receipt'}
                          </span>
                        ) : (
                          <span className="text-[11px] text-neutral-400">---</span>
                        )}
                      </td>

                      <td onClick={(e) => e.stopPropagation()}>
                        <select
                          value={order.status}
                          onChange={(e) => handleUpdateStatus(order.id, e.target.value as OrderStatus)}
                          className={`text-xs font-bold px-2.5 py-1 rounded-xs cursor-pointer ${statusConf.classes}`}
                        >
                          {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                            <option key={k} value={k}>
                              {isAr ? v.labelAr : v.labelEn}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="text-end" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          <a
                            href={getWhatsAppLink(order)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                            title={isAr ? 'مراسلة العميل على واتساب' : 'Chat on WhatsApp'}
                          >
                            <MessageCircle className="h-4 w-4" />
                          </a>

                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-black dark:hover:text-white hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                            title={isAr ? 'معاينة التفاصيل' : 'View details'}
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Comprehensive Order & Receipt Verification Modal */}
      {selectedOrder && (
        <Modal
          isOpen={!!selectedOrder}
          onClose={() => setSelectedOrder(null)}
          title={isAr ? `طلب #${selectedOrder.orderNumber}` : `Order #${selectedOrder.orderNumber}`}
          size="xl"
        >
          <div className="space-y-6 text-xs text-neutral-900 dark:text-white">
            {/* Top Bar with Status and WhatsApp */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-sm bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div>
                <span className="text-[11px] text-neutral-500 block">
                  {isAr ? 'حالة الطلب الحالية:' : 'Current Status:'}
                </span>
                <span
                  className={`inline-block mt-1 px-2.5 py-1 rounded-xs text-xs font-semibold ${
                    STATUS_CONFIG[selectedOrder.status]?.classes || STATUS_CONFIG.new.classes
                  }`}
                >
                  {isAr
                    ? STATUS_CONFIG[selectedOrder.status]?.labelAr
                    : STATUS_CONFIG[selectedOrder.status]?.labelEn}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={getWhatsAppLink(selectedOrder)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>{isAr ? 'تواصل مع العميل عبر واتساب' : 'WhatsApp Contact'}</span>
                </a>

                <select
                  value={selectedOrder.status}
                  onChange={(e) => handleUpdateStatus(selectedOrder.id, e.target.value as OrderStatus)}
                  className="h-9 px-3 text-xs rounded-xs border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white font-medium"
                >
                  {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                    <option key={k} value={k}>
                      {isAr ? v.labelAr : v.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* PAYMENT VERIFICATION DEDICATED PANEL */}
            {selectedOrder.paymentReceipt?.url ? (
              <div className="p-4 rounded-sm border-2 border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 space-y-4">
                <div className="flex items-center justify-between border-b border-amber-200 dark:border-amber-900 pb-2.5">
                  <div className="flex items-center gap-2">
                    <FileImage className="h-4 w-4 text-amber-800 dark:text-amber-300" />
                    <h3 className="font-bold text-sm text-amber-900 dark:text-amber-200">
                      {isAr ? 'إيصال التحويل المرفوع للمراجعة' : 'Uploaded Payment Receipt'}
                    </h3>
                  </div>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-xs ${
                      VERIFICATION_CONFIG[selectedOrder.paymentVerificationStatus || 'receipt_submitted']?.classes
                    }`}
                  >
                    {VERIFICATION_CONFIG[selectedOrder.paymentVerificationStatus || 'receipt_submitted']?.labelAr}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  {/* Receipt Image Preview */}
                  <div className="md:col-span-5 relative aspect-[3/4] rounded-xs border border-neutral-300 dark:border-neutral-700 overflow-hidden bg-white group">
                    <Image
                      src={selectedOrder.paymentReceipt.url}
                      alt="Transfer Receipt"
                      fill
                      className="object-contain"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingReceiptUrl(selectedOrder.paymentReceipt!.url)}
                        className="px-3 py-1.5 rounded-xs bg-white text-black font-bold text-xs flex items-center gap-1 shadow-md"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>تكبير</span>
                      </button>
                      <a
                        href={selectedOrder.paymentReceipt.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xs bg-black text-white font-bold text-xs flex items-center gap-1 shadow-md"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>تحميل</span>
                      </a>
                    </div>
                  </div>

                  {/* Financial Breakdown & Verification Buttons */}
                  <div className="md:col-span-7 space-y-3">
                    <div className="p-3 rounded-xs bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-neutral-500">إجمالي الطلب:</span>
                        <strong className="font-bold">{formatPrice(selectedOrder.total, 'EGP', locale)}</strong>
                      </div>
                      <div className="flex justify-between text-amber-800 dark:text-amber-300">
                        <span>مقدم الشحن المحول:</span>
                        <strong>{formatPrice(selectedOrder.shippingAmount, 'EGP', locale)}</strong>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-neutral-100 dark:border-neutral-800 font-bold">
                        <span>المتبقي كاش عند الاستلام:</span>
                        <strong>{formatPrice(selectedOrder.remainingAmountDue || (selectedOrder.total - selectedOrder.shippingAmount), 'EGP', locale)}</strong>
                      </div>
                    </div>

                    {selectedOrder.paymentReceipt.rejectionReason && (
                      <div className="p-2.5 rounded-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                        <span className="font-bold block mb-0.5">سبب الرفض المسجل:</span>
                        <span>{selectedOrder.paymentReceipt.rejectionReason}</span>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="pt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        isLoading={isUpdatingPayment}
                        onClick={() => handleVerifyPayment(selectedOrder)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <Check className="h-3.5 w-3.5 me-1" />
                        <span>تأكيد الدفع واعتماد الطلب</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={() => setShowRejectModal(true)}
                      >
                        <XCircle className="h-3.5 w-3.5 me-1" />
                        <span>رفض الإيصال</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Customer & Address Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] space-y-1.5">
                <h4 className="font-bold text-sm pb-1.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" />
                  <span>بيانات العميل</span>
                </h4>
                <p><span className="text-neutral-500">الاسم:</span> <strong>{selectedOrder.customerName}</strong></p>
                <p><span className="text-neutral-500">الموبايل:</span> <span className="font-mono">{selectedOrder.phone}</span></p>
                <p><span className="text-neutral-500">الواتساب:</span> <span className="font-mono">{selectedOrder.whatsappNumber || selectedOrder.phone}</span></p>
              </div>

              <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] space-y-1.5">
                <h4 className="font-bold text-sm pb-1.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>عنوان التوصيل</span>
                </h4>
                <p><span className="text-neutral-500">المحافظة:</span> <strong>{selectedOrder.governorateName}</strong> - {selectedOrder.cityName}</p>
                <p><span className="text-neutral-500">الشارع والعمارة:</span> {selectedOrder.street} - {selectedOrder.buildingNumber}</p>
                {selectedOrder.landmark && <p><span className="text-neutral-500">علامة مميزة:</span> {selectedOrder.landmark}</p>}
              </div>
            </div>

            {/* Items */}
            <div className="space-y-2">
              <h4 className="font-bold text-xs uppercase tracking-wider text-neutral-500">
                المنتجات المطلوبة ({selectedOrder.items.length})
              </h4>
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-sm bg-white dark:bg-[#1A1A1A]">
                {selectedOrder.items.map((item, idx) => (
                  <div key={item.id || idx} className="p-3 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-neutral-900 dark:text-white block">
                        {item.productName[locale] || item.productName.ar}
                      </span>
                      <span className="text-neutral-500 font-mono">الكمية: {item.quantity}</span>
                    </div>
                    <span className="font-bold">
                      {formatPrice((item.unitPrice + (item.customizationPrice || 0)) * item.quantity, 'EGP', locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Receipt Reason Modal */}
      {showRejectModal && selectedOrder && (
        <Modal
          isOpen={showRejectModal}
          onClose={() => setShowRejectModal(false)}
          title="سبب رفض إيصال التحويل"
          size="sm"
        >
          <div className="space-y-4 text-xs">
            <p className="text-neutral-600 dark:text-neutral-400">
              حدد سبب رفض الإيصال ليتم إرساله للعميل وتحديث حالة الطلب:
            </p>

            <div className="space-y-2">
              {[
                'المبلغ المحول لا يطابق مصاريف الشحن المطلوبة',
                'صورة الإيصال غير واضحة أو غير مكتملة البيانات',
                'رقم العملية مكرر أو غير موجود على سيستم المحفظة',
                'تم التحويل لحساب أو رقم خاطئ',
              ].map((reason) => (
                <label key={reason} className="flex items-center gap-2 p-2 rounded-xs border border-neutral-200 dark:border-neutral-800 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-900">
                  <input
                    type="radio"
                    name="rejectReason"
                    checked={rejectionReason === reason}
                    onChange={() => setRejectionReason(reason)}
                    className="accent-red-600"
                  />
                  <span>{reason}</span>
                </label>
              ))}
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                variant="danger"
                size="sm"
                isLoading={isUpdatingPayment}
                onClick={() => handleRejectPayment(selectedOrder)}
              >
                تأكيد رفض الإيصال
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowRejectModal(false)}
              >
                إلغاء
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Full Resolution Receipt Image Viewer Modal */}
      {viewingReceiptUrl && (
        <Modal
          isOpen={!!viewingReceiptUrl}
          onClose={() => setViewingReceiptUrl(null)}
          title="معاينة إيصال التحويل بالحجم الكامل"
          size="lg"
        >
          <div className="relative aspect-[3/4] max-h-[80vh] w-full bg-neutral-900 rounded-sm overflow-hidden">
            <Image
              src={viewingReceiptUrl}
              alt="Receipt full size"
              fill
              className="object-contain"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
