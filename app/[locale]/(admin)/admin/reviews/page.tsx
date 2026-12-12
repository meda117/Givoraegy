'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import Link from 'next/link';
import {
  Star,
  Check,
  X,
  Trash2,
  Plus,
  UserCheck,
  User,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Phone,
  MapPin,
  Package,
  Eye,
  EyeOff,
  Home,
} from 'lucide-react';
import { collection, getDocs, doc, updateDoc, deleteDoc, addDoc } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/cache/admin-cache';
import type { Locale, ReviewStatus, Product } from '@/types';

interface ReviewItem {
  id: string;
  productId?: string;
  productName: string;
  productSlug?: string;
  productImage?: string;
  customerName: string;
  customerCity?: string;
  customerPhone?: string;
  isGuest?: boolean;
  rating: number;
  comment: string;
  date: string;
  status: ReviewStatus;
  showOnProductPage?: boolean;
  showOnHomepage?: boolean;
  isFeatured?: boolean;
  createdAt?: string;
}

export default function AdminReviewsPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';

  const CACHE_KEY = 'admin_reviews_list';
  const cached = getCachedData<ReviewItem[]>(CACHE_KEY);

  const [reviews, setReviews] = useState<ReviewItem[]>(cached || []);
  const [isLoading, setIsLoading] = useState(!cached);
  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [availableProducts, setAvailableProducts] = useState<{ id: string; name: string; slug: string; image: string }[]>([]);

  // New review form states
  const [customerName, setCustomerName] = useState('');
  const [customerCity, setCustomerCity] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [allowProductPage, setAllowProductPage] = useState(true);
  const [allowHomepage, setAllowHomepage] = useState(true);

  // Load products list for dropdown
  useEffect(() => {
    async function loadProductsList() {
      try {
        const snap = await getDocs(collection(db, 'products'));
        const list: { id: string; name: string; slug: string; image: string }[] = [];
        snap.forEach((d) => {
          const data = d.data();
          const localizedName =
            typeof data.name === 'object'
              ? data.name?.[locale] || data.name?.ar || data.name?.en
              : data.name;
          const localizedSlug =
            typeof data.slug === 'object'
              ? data.slug?.[locale] || data.slug?.ar || data.slug?.en
              : data.slug;
          const coverImg = data.images?.find((img: any) => img.isCover)?.url || data.images?.[0]?.url || '';
          list.push({
            id: d.id,
            name: localizedName || d.id,
            slug: localizedSlug || d.id,
            image: coverImg,
          });
        });
        setAvailableProducts(list);
        if (list.length > 0 && !selectedProductId) {
          setSelectedProductId(list[0].id);
        }
      } catch (err) {
        console.warn('Failed to load products list for reviews:', err);
      }
    }
    loadProductsList();
  }, []);

  // Load reviews from Firestore
  const loadReviews = async (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    try {
      const snap = await getDocs(collection(db, 'reviews'));
      const loaded: ReviewItem[] = [];
      snap.forEach((d) => {
        const data = d.data();
        loaded.push({
          id: d.id,
          productId: data.productId || '',
          productName: data.productName || (isAr ? 'متجر جيفورا' : 'Givora Store'),
          productSlug: data.productSlug || '',
          productImage: data.productImage || '',
          customerName: data.customerName || (isAr ? 'عميل' : 'Customer'),
          customerCity: data.customerCity || data.location || '',
          customerPhone: data.customerPhone || '',
          isGuest: data.isGuest ?? false,
          rating: Number(data.rating) || 5,
          comment: data.comment || data.body || '',
          date: data.date || '',
          status: (data.status as ReviewStatus) || 'pending',
          showOnProductPage: data.showOnProductPage !== false && data.status === 'approved',
          showOnHomepage: data.showOnHomepage === true || data.isFeatured === true,
          createdAt: data.createdAt,
        });
      });

      // Sort pending first, then by date desc
      loaded.sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (b.status === 'pending' && a.status !== 'pending') return 1;
        return (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '');
      });

      setReviews(loaded);
      setCachedData(CACHE_KEY, loaded);
    } catch (err) {
      console.error('Failed to load reviews from Firestore:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReviews(!!cached);
  }, []);

  const updateStatus = async (id: string, status: ReviewStatus) => {
    try {
      const updates: any = { status };
      if (status === 'approved') {
        updates.showOnProductPage = true;
      }
      await updateDoc(doc(db, 'reviews', id), updates);
      const updated = reviews.map((r) =>
        r.id === id ? { ...r, status, showOnProductPage: status === 'approved' ? true : r.showOnProductPage } : r
      );
      setReviews(updated);
      setCachedData(CACHE_KEY, updated);
      invalidateCache();
    } catch (err) {
      console.error('Failed to update review status:', err);
    }
  };

  const toggleProductPagePermission = async (id: string, current: boolean) => {
    try {
      const nextVal = !current;
      await updateDoc(doc(db, 'reviews', id), { showOnProductPage: nextVal });
      const updated = reviews.map((r) => (r.id === id ? { ...r, showOnProductPage: nextVal } : r));
      setReviews(updated);
      setCachedData(CACHE_KEY, updated);
      invalidateCache();
    } catch (err) {
      console.error('Failed to toggle product page permission:', err);
    }
  };

  const toggleHomepagePermission = async (id: string, current: boolean) => {
    try {
      const nextVal = !current;
      await updateDoc(doc(db, 'reviews', id), {
        showOnHomepage: nextVal,
        isFeatured: nextVal,
      });
      const updated = reviews.map((r) =>
        r.id === id ? { ...r, showOnHomepage: nextVal, isFeatured: nextVal } : r
      );
      setReviews(updated);
      setCachedData(CACHE_KEY, updated);
      invalidateCache();
    } catch (err) {
      console.error('Failed to toggle homepage permission:', err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(isAr ? 'هل أنت متأكد من حذف هذا التقييم نهائياً؟' : 'Are you sure you want to permanently delete this review?')) return;
    try {
      await deleteDoc(doc(db, 'reviews', id));
      const filtered = reviews.filter((r) => r.id !== id);
      setReviews(filtered);
      setCachedData(CACHE_KEY, filtered);
      invalidateCache();
    } catch (err) {
      console.error('Failed to delete review:', err);
    }
  };

  const handleAddReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName || !comment) return;
    setIsSubmitting(true);
    try {
      const selectedProd = availableProducts.find((p) => p.id === selectedProductId);

      const newReview = {
        customerName: customerName.trim(),
        customerCity: customerCity.trim() || (isAr ? 'القاهرة' : 'Cairo'),
        customerPhone: customerPhone.trim(),
        isGuest: false,
        productId: selectedProductId || '',
        productName: selectedProd?.name || (isAr ? 'متجر جيفورا' : 'Givora Store'),
        productSlug: selectedProd?.slug || '',
        productImage: selectedProd?.image || '',
        rating: Number(rating),
        comment: comment.trim(),
        body: comment.trim(),
        date: new Date().toISOString().split('T')[0],
        status: 'approved' as ReviewStatus,
        showOnProductPage: allowProductPage,
        showOnHomepage: allowHomepage,
        isFeatured: allowHomepage,
        createdAt: new Date().toISOString(),
      };

      const docRef = await addDoc(collection(db, 'reviews'), newReview);
      const updated = [{ id: docRef.id, ...newReview }, ...reviews];
      setReviews(updated);
      setCachedData(CACHE_KEY, updated);
      invalidateCache();

      setCustomerName('');
      setCustomerCity('');
      setCustomerPhone('');
      setComment('');
      setShowAddModal(false);
    } catch (err) {
      console.error('Failed to add review:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Counts
  const pendingCount = reviews.filter((r) => r.status === 'pending').length;
  const approvedCount = reviews.filter((r) => r.status === 'approved').length;
  const rejectedCount = reviews.filter((r) => r.status === 'rejected').length;

  const filteredReviews = reviews.filter((r) => {
    if (activeTab === 'pending') return r.status === 'pending';
    if (activeTab === 'approved') return r.status === 'approved';
    if (activeTab === 'rejected') return r.status === 'rejected';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-main)]">
            {isAr ? 'إدارة تقييمات وآراء العملاء' : 'Customer Reviews Management'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'تحكم دقيق في كل تقييم: إذن الظهور في صفحة المنتج، وإذن الظهور في آراء عملائنا بالرئيسية'
              : 'Granular permissions: Approve for Product Details Page and Homepage Testimonials'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadReviews(false)}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>
          <Button
            size="sm"
            onClick={() => setShowAddModal(true)}
            leftIcon={<Plus className="h-4 w-4" />}
            className="font-semibold"
          >
            {isAr ? 'إضافة تقييم موثق يدوي' : 'Add Testimonial'}
          </Button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[var(--border-color)]">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2 text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'all'
              ? 'border-black text-black dark:border-white dark:text-white'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
          }`}
        >
          <span>{isAr ? 'جميع التقييمات' : 'All Reviews'}</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] font-mono">
            {reviews.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`px-4 py-2 text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'pending'
              ? 'border-amber-500 text-amber-600 dark:text-amber-400'
              : 'border-transparent text-[var(--text-secondary)] hover:text-amber-600'
          }`}
        >
          <Clock className="h-4 w-4" />
          <span>{isAr ? 'بانتظار الموافقة' : 'Pending Approval'}</span>
          {pendingCount > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500 text-white font-mono font-bold animate-pulse">
              {pendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('approved')}
          className={`px-4 py-2 text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'approved'
              ? 'border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400'
              : 'border-transparent text-[var(--text-secondary)] hover:text-emerald-600'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>{isAr ? 'المعتمدة' : 'Approved'}</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono">
            {approvedCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('rejected')}
          className={`px-4 py-2 text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'rejected'
              ? 'border-red-600 text-red-600 dark:border-red-400 dark:text-red-400'
              : 'border-transparent text-[var(--text-secondary)] hover:text-red-600'
          }`}
        >
          <XCircle className="h-4 w-4" />
          <span>{isAr ? 'المرفوضة' : 'Rejected'}</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] font-mono">
            {rejectedCount}
          </span>
        </button>
      </div>

      {/* Manual Add Modal */}
      {showAddModal && (
        <div className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] shadow-md max-w-xl space-y-4 animate-in fade-in">
          <h2 className="text-base font-bold text-[var(--text-main)] border-b border-[var(--border-color)] pb-3">
            {isAr ? 'إضافة تقييم عميل موثق يدوي' : 'Add Verified Customer Review'}
          </h2>
          <form onSubmit={handleAddReview} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={isAr ? 'اسم العميل' : 'Customer Name'}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={isAr ? 'مثال: سارة محمد' : 'Customer Name'}
                required
              />
              <Input
                label={isAr ? 'المحافظة أو المدينة' : 'City / Governorate'}
                value={customerCity}
                onChange={(e) => setCustomerCity(e.target.value)}
                placeholder={isAr ? 'مثال: دمنهور، البحيرة أو القاهرة' : 'e.g. Cairo'}
              />
              <Input
                label={isAr ? 'رقم الهاتف (اختياري)' : 'Phone (Optional)'}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="010XXXXXXXX"
              />

              {/* Product Selector */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--text-main)] block">
                  {isAr ? 'المنتج المقيم' : 'Associated Product'}
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full text-xs p-2 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-main)]"
                >
                  {availableProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-[var(--text-main)] block mb-1">
                  {isAr ? 'التقييم بالنجوم' : 'Rating'}
                </label>
                <div className="flex gap-1 items-center">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setRating(s)}
                      className="p-1"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          s <= rating ? 'fill-[#FBBC04] text-[#FBBC04]' : 'text-neutral-300 dark:text-neutral-700'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="text-xs font-bold ms-2">{rating}/5</span>
                </div>
              </div>
            </div>

            <Textarea
              label={isAr ? 'نص رأي وتقييم العميل' : 'Review Comment'}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={isAr ? 'اكتب رأي العميل هنا...' : 'Write comment...'}
              rows={3}
              required
            />

            {/* Permissions Toggles in Modal */}
            <div className="p-3 bg-[var(--bg-secondary)] rounded-xs border border-[var(--border-color)] space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-[var(--text-main)]">
                <input
                  type="checkbox"
                  checked={allowProductPage}
                  onChange={(e) => setAllowProductPage(e.target.checked)}
                  className="accent-black dark:accent-white"
                />
                <span>{isAr ? 'إذن الظهور في صفحة هذا المنتج' : 'Show on Product Details Page'}</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer font-semibold text-[var(--text-main)]">
                <input
                  type="checkbox"
                  checked={allowHomepage}
                  onChange={(e) => setAllowHomepage(e.target.checked)}
                  className="accent-black dark:accent-white"
                />
                <span>{isAr ? 'إذن الظهور في الصفحة الرئيسية (قسم آراء عملائنا)' : 'Show in Homepage Testimonials'}</span>
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <Button type="submit" isLoading={isSubmitting} className="font-semibold">
                {isAr ? 'حفظ التقييم ونشره' : 'Save & Publish Review'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Reviews List */}
      {isLoading ? (
        <div className="py-20 flex justify-center items-center">
          <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
        </div>
      ) : filteredReviews.length > 0 ? (
        <div className="space-y-4">
          {filteredReviews.map((review) => (
            <div
              key={review.id}
              className={`bg-[var(--card-bg)] p-5 sm:p-6 rounded-sm border transition-all ${
                review.status === 'pending'
                  ? 'border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-950/10'
                  : 'border-[var(--border-color)]'
              }`}
            >
              <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                {/* Review Details */}
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Customer Status: Registered vs Guest */}
                    {review.isGuest ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-secondary)]">
                        <User className="h-3 w-3" />
                        {isAr ? 'زائر' : 'Guest'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        <UserCheck className="h-3 w-3" />
                        {isAr ? 'عميل مسجل' : 'Registered'}
                      </span>
                    )}

                    <span className="font-bold text-base text-[var(--text-main)]">
                      {review.customerName}
                    </span>

                    {review.customerCity && (
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                        <MapPin className="h-3 w-3 text-neutral-400" />
                        <span>{review.customerCity}</span>
                      </span>
                    )}

                    {review.customerPhone && (
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] font-mono">
                        <Phone className="h-3 w-3" />
                        {review.customerPhone}
                      </span>
                    )}

                    <span className="text-xs text-[var(--text-secondary)]">
                      {isAr ? 'على: ' : 'On: '}
                      <strong className="text-[var(--text-main)]">{review.productName}</strong>
                    </span>

                    {/* Status Badge */}
                    <Badge
                      variant={
                        review.status === 'approved'
                          ? 'success'
                          : review.status === 'rejected'
                          ? 'danger'
                          : 'warning'
                      }
                    >
                      {review.status === 'approved'
                        ? isAr ? 'معتمد' : 'Approved'
                        : review.status === 'rejected'
                        ? isAr ? 'مرفوض' : 'Rejected'
                        : isAr ? 'بانتظار الموافقة' : 'Pending'}
                    </Badge>
                  </div>

                  {/* Stars */}
                  <div className="flex items-center gap-2">
                    <div className="flex gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-4 w-4 ${
                            s <= review.rating ? 'fill-[#FBBC04] text-[#FBBC04]' : 'text-[var(--border-color)]'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs font-bold text-[var(--text-main)]">{review.rating} / 5</span>
                    <span className="text-xs text-[var(--text-secondary)] ms-2">{review.date}</span>
                  </div>

                  {/* Review Text */}
                  <p className="text-sm sm:text-base text-[var(--text-main)] leading-relaxed font-normal pt-1">
                    &ldquo;{review.comment}&rdquo;
                  </p>

                  {/* Granular Permissions Controls */}
                  <div className="pt-2 flex flex-wrap items-center gap-3 text-xs">
                    {/* Toggle 1: Product Page Permission */}
                    <button
                      type="button"
                      onClick={() => toggleProductPagePermission(review.id, !!review.showOnProductPage)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border transition-all cursor-pointer ${
                        review.showOnProductPage
                          ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold border-black dark:border-white'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-color)] opacity-70 hover:opacity-100'
                      }`}
                    >
                      {review.showOnProductPage ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      <span>
                        {review.showOnProductPage
                          ? isAr ? 'ظاهر في صفحة المنتج' : 'Live on Product Page'
                          : isAr ? 'مخفي من صفحة المنتج' : 'Hidden from Product Page'}
                      </span>
                    </button>

                    {/* Toggle 2: Homepage Permission */}
                    <button
                      type="button"
                      onClick={() => toggleHomepagePermission(review.id, !!review.showOnHomepage)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border transition-all cursor-pointer ${
                        review.showOnHomepage
                          ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold border-black dark:border-white'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-color)] opacity-70 hover:opacity-100'
                      }`}
                    >
                      <Home className="h-3 w-3" />
                      <span>
                        {review.showOnHomepage
                          ? isAr ? 'ظاهر في الرئيسية (آراء عملائنا)' : 'Live on Homepage'
                          : isAr ? 'مخفي من الرئيسية' : 'Hidden from Homepage'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Status Actions */}
                <div className="flex items-center gap-2 flex-wrap pt-2 lg:pt-0">
                  {/* Approve */}
                  {review.status !== 'approved' && (
                    <Button
                      size="sm"
                      onClick={() => updateStatus(review.id, 'approved')}
                      leftIcon={<Check className="h-4 w-4" />}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                    >
                      {isAr ? 'اعتماد التقييم' : 'Approve'}
                    </Button>
                  )}

                  {/* Reject */}
                  {review.status !== 'rejected' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => updateStatus(review.id, 'rejected')}
                      leftIcon={<X className="h-4 w-4" />}
                      className="text-xs"
                    >
                      {isAr ? 'رفض' : 'Reject'}
                    </Button>
                  )}

                  {/* Delete */}
                  <button
                    onClick={() => handleDelete(review.id)}
                    className="p-2 text-[var(--text-secondary)] hover:text-red-500 rounded transition-colors"
                    aria-label={isAr ? 'حذف التقييم' : 'Delete review'}
                    title={isAr ? 'حذف التقييم نهائياً' : 'Delete review'}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Star className="h-8 w-8 text-[var(--text-secondary)]" />}
          title={
            activeTab === 'pending'
              ? isAr ? 'لا توجد تقييمات جديدة بانتظار الموافقة' : 'No pending reviews'
              : isAr ? 'لا توجد تقييمات في هذا القسم' : 'No reviews in this tab'
          }
          description={
            isAr
              ? 'التقييمات الجديدة التي يكتبها العملاء في صفحات المنتجات ستظهر هنا مع خياري إذن الظهور بصفحة المنتج أو بالرئيسية'
              : 'New customer reviews will appear here where you can grant product page or homepage display permissions.'
          }
          action={
            <Button onClick={() => setShowAddModal(true)} leftIcon={<Plus className="h-4 w-4" />}>
              {isAr ? 'إضافة تقييم موثق يدوي' : 'Add Review'}
            </Button>
          }
        />
      )}
    </div>
  );
}
