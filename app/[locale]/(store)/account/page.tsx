'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { User, Package, MapPin, ShoppingBag, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatPrice } from '@/lib/utils';
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Locale, Order } from '@/types';

export default function AccountPage() {
  const locale: Locale = 'ar';
  const isAr = locale === 'ar';
  const [activeTab, setActiveTab] = useState<'profile' | 'orders' | 'addresses'>('profile');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    // Load customer profile from local storage if saved
    try {
      const savedProfile = localStorage.getItem('givora_customer_profile');
      if (savedProfile) {
        const p = JSON.parse(savedProfile);
        if (p.fullName) setFullName(p.fullName);
        if (p.phone) setPhone(p.phone);
        if (p.email) setEmail(p.email);
      }
    } catch (_) {}
  }, []);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      localStorage.setItem('givora_customer_profile', JSON.stringify({ fullName, phone, email }));
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (_) {}
  };

  useEffect(() => {
    if (activeTab === 'orders') {
      setIsLoadingOrders(true);
      const fetchOrders = async () => {
        try {
          const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(10));
          const snap = await getDocs(q);
          const list: Order[] = snap.docs.map(d => ({ id: d.id, ...d.data() } as Order));
          setOrders(list);
        } catch (err) {
          console.warn('Orders fetch:', err);
          setOrders([]);
        } finally {
          setIsLoadingOrders(false);
        }
      };
      fetchOrders();
    }
  }, [activeTab]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
      <h1
        className="text-3xl font-light text-neutral-900 dark:text-white mb-8"
        style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
      >
        {isAr ? 'حسابي' : 'My Account'}
      </h1>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
        {/* Navigation Sidebar */}
        <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-4 space-y-1 h-fit">
          <button
            onClick={() => setActiveTab('profile')}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-sm text-xs font-medium transition-colors ${
              activeTab === 'profile'
                ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 font-bold'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <User className="h-4 w-4" />
            <span>{isAr ? 'الملف الشخصي' : 'Profile'}</span>
          </button>
          <button
            onClick={() => setActiveTab('orders')}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-sm text-xs font-medium transition-colors ${
              activeTab === 'orders'
                ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 font-bold'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Package className="h-4 w-4" />
            <span>{isAr ? 'سجل طلباتي' : 'My Orders'}</span>
          </button>
          <button
            onClick={() => setActiveTab('addresses')}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-sm text-xs font-medium transition-colors ${
              activeTab === 'addresses'
                ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 font-bold'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <MapPin className="h-4 w-4" />
            <span>{isAr ? 'عناوين التوصيل' : 'Saved Addresses'}</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="md:col-span-3 bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-6">
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-6 max-w-lg">
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'البيانات الشخصية' : 'Personal Information'}
                </h2>
                <p className="text-xs text-neutral-500 mt-1">
                  {isAr ? 'بياناتك المسجلة لتسهيل وسرعة تأكيد واستلام هداياك' : 'Your details for faster checkout'}
                </p>
              </div>

              {savedSuccess && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xs text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                  {isAr ? 'تم حفظ التعديلات بنجاح' : 'Profile saved successfully'}
                </div>
              )}

              <div className="space-y-4">
                <Input
                  label={isAr ? 'الاسم بالكامل' : 'Full Name'}
                  placeholder={isAr ? 'اسمك الكريم' : 'Your name'}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
                <Input
                  label={isAr ? 'رقم الموبايل المصري' : 'Egyptian Mobile Number'}
                  placeholder="010XXXXXXXX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  dir="ltr"
                />
                <Input
                  label={isAr ? 'البريد الإلكتروني' : 'Email Address'}
                  placeholder="name@example.com"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  dir="ltr"
                />
                <Button type="submit">
                  {isAr ? 'حفظ البيانات' : 'Save Changes'}
                </Button>
              </div>
            </form>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-neutral-900 dark:text-white mb-4">
                {isAr ? 'سجل الطلبات السابقة' : 'Order History'}
              </h2>

              {isLoadingOrders ? (
                <div className="py-12 text-center text-xs text-neutral-500">
                  {isAr ? 'جاري تحميل سجل الطلبات...' : 'Loading orders...'}
                </div>
              ) : orders.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 mx-auto flex items-center justify-center text-neutral-400">
                    <ShoppingBag className="h-6 w-6" />
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                    {isAr ? 'لا توجد طلبات سابقة حتى الآن' : 'No previous orders found'}
                  </h3>
                  <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                    {isAr
                      ? 'اختر هديتك المفضلة من بوكسات وتصاميم جيفورا وسجل أول أوردر ليك بكل سهولة.'
                      : 'Explore Givora gift collections and make your first memory.'}
                  </p>
                  <Link href={`/${locale}/gift-boxes`} className="inline-block pt-2">
                    <Button size="sm">
                      {isAr ? 'اكتشف الهدايا دلوقتي' : 'Browse Gifts'}
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((order) => (
                    <div
                      key={order.id}
                      className="border border-neutral-200 dark:border-neutral-800 rounded-sm p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                    >
                      <div>
                        <p className="font-mono text-xs font-bold text-neutral-900 dark:text-white">
                          {order.orderNumber || order.id}
                        </p>
                        <p className="text-xs text-neutral-500 mt-1">
                          {order.createdAt ? new Date(order.createdAt).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : ''}
                        </p>
                      </div>
                      <div className="text-start sm:text-end">
                        <p className="text-sm font-bold text-neutral-900 dark:text-white">
                          {formatPrice(order.total, 'EGP', locale)}
                        </p>
                        <span className="inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium">
                          {order.status || 'pending'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'addresses' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                    {isAr ? 'العناوين المحفوظة' : 'Saved Addresses'}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {isAr ? 'عناوين التوصيل الخاصة بك في محافظات مصر' : 'Delivery destinations across Egypt'}
                  </p>
                </div>
              </div>

              <div className="py-12 text-center space-y-3 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-sm">
                <div className="w-10 h-10 rounded-full bg-neutral-100 dark:bg-neutral-800 mx-auto flex items-center justify-center text-neutral-400">
                  <MapPin className="h-5 w-5" />
                </div>
                <h3 className="text-xs font-semibold text-neutral-900 dark:text-white">
                  {isAr ? 'لم يتم حفظ عناوين بعد' : 'No addresses saved yet'}
                </h3>
                <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                  {isAr
                    ? 'يتم حفظ عنوان التوصيل تلقائياً عند إتمام أول عملية شراء لتسهيل طلباتك القادمة.'
                    : 'Your address is automatically saved when completing your first order.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
