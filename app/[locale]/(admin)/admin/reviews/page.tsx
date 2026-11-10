'use client';
import { useState, useEffect } from 'react';
import {
  Star,
  Check,
  X,
  Sparkles,
  Trash2,
  Plus,
  UserCheck,
  User,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Phone,
} from 'lucide-react';
import { collection, getDocs, doc, updateDoc, deleteDoc, addDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/cache/admin-cache';
import type { Locale, ReviewStatus } from '@/types';

interface ReviewItem {
  id: string;
  productId?: string;
  productName: string;
  customerName: string;
  customerPhone?: string;
  isGuest?: boolean;
  rating: number;
  comment: string;
  date: string;
  status: ReviewStatus;
  isFeatured?: boolean;
  createdAt?: string;
}

export default function AdminReviewsPage() {
  const isAr = true;
  const locale: Locale = 'ar';

  const CACHE_KEY = 'admin_reviews_list';
  const cached = getCachedData<ReviewItem[]>(CACHE_KEY);

  const [reviews, setReviews] = useState<ReviewItem[]>(cached || []);
  const [isLoading, setIsLoading] = useState(!cached);
  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // New review form states
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [productName, setProductName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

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
          productName: data.productName || (isAr ? 'متجر جيفورا' : 'Givora Store'),
          customerName: data.customerName || (isAr ? 'عميل' : 'Customer'),
          customerPhone: data.customerPhone || '',
          isGuest: data.isGuest ?? false,
          rating: Number(data.rating) || 5,
          comment: data.comment || '',
          date: data.date || '',
          status: (data.status as ReviewStatus) || 'pending',
          isFeatured: !!data.isFeatured,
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
    // If cached, load in background; otherwise load with spinner
    loadReviews(!!cached);
  }, []);

  const updateStatus = async (id: string, status: ReviewStatus) => {
    try {
      await updateDoc(doc(db, 'reviews', id), { status });
      const updated = reviews.map((r) => (r.id === id ? { ...r, status } : r));
      setReviews(updated);
      setCachedData(CACHE_KEY, updated);
      invalidateCache();
    } catch (err) {
      console.error('Failed to update review status:', err);
    }
  };

  const toggleFeatured = async (id: string, current: boolean) => {
    try {
      await updateDoc(doc(db, 'reviews', id), { isFeatured: !current });
      const updated = reviews.map((r) => (r.id === id ? { ...r, isFeatured: !current } : r));
      setReviews(updated);
      setCachedData(CACHE_KEY, updated);
      invalidateCache();
    } catch (err) {
      console.error('Failed to toggle featured status:', err);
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
      const newReview = {
        customerName,
        customerPhone,
        isGuest: false,
        productName: productName || (isAr ? 'متجر جيفورا' : 'Givora Store'),
        rating,
        comment,
        date: new Date().toISOString().split('T')[0],
        status: 'approved' as ReviewStatus,
        isFeatured: true,
        createdAt: new Date().toISOString(),
      };
      const docRef = await addDoc(collection(db, 'reviews'), newReview);
      const updated = [{ id: docRef.id, ...newReview }, ...reviews];
      setReviews(updated);
      setCachedData(CACHE_KEY, updated);
      invalidateCache();

      setCustomerName('');
      setCustomerPhone('');
      setProductName('');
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
              ? 'مراجعة تقييمات العملاء الواردة من صفحات المنتجات واعتماد ظهورها بالموقع'
              : 'Moderate incoming customer reviews and control what appears live on Givora'}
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
            {isAr ? 'إضافة تقييم موثق' : 'Add Testimonial'}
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
          <span>{isAr ? 'المعتمدة والمنشورة' : 'Approved (Live)'}</span>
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
            {isAr ? 'إضافة تقييم عميل يدوي' : 'Add Verified Customer Review'}
          </h2>
          <form onSubmit={handleAddReview} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={isAr ? 'اسم العميل *' : 'Customer Name *'}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="مثال: ياسمين أحمد"
                required
              />
              <Input
                label={isAr ? 'رقم الهاتف (اختياري)' : 'Phone (Optional)'}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="010xxxxxxxx"
              />
            </div>
            <Input
              label={isAr ? 'اسم المنتج أو الهدية' : 'Product Name'}
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="مثال: بوكس الورد وسلسلة الفضة"
            />
            <div>
              <label className="text-xs font-bold text-[var(--text-main)] block mb-1.5">
                {isAr ? 'التقييم بالنجوم' : 'Rating'}
              </label>
              <div className="flex gap-2 items-center">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1 cursor-pointer"
                  >
                    <Star
                      className={`h-5 w-5 ${
                        star <= rating ? 'fill-[#FBBC04] text-[#FBBC04]' : 'text-[var(--border-color)]'
                      }`}
                    />
                  </button>
                ))}
                <span className="text-sm font-bold ms-2">{rating} / 5</span>
              </div>
            </div>
            <Textarea
              label={isAr ? 'نص التقييم / الرأي *' : 'Review Comment *'}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="اكتب تجربة العميل ورأيه في جودة الهدية والتغليف..."
              required
            />
            <div className="flex gap-2 pt-2">
              <Button type="submit" isLoading={isSubmitting} className="font-semibold">
                {isAr ? 'حفظ التقييم' : 'Save Review'}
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
                        {isAr ? 'عميل مسجل' : 'Registered Customer'}
                      </span>
                    )}

                    <span className="font-bold text-base text-[var(--text-main)]">
                      {review.customerName}
                    </span>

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
                        ? isAr ? 'معتمد ومنشور بالموقع' : 'Approved (Live)'
                        : review.status === 'rejected'
                        ? isAr ? 'مرفوض' : 'Rejected'
                        : isAr ? 'بانتظار الموافقة' : 'Pending Approval'}
                    </Badge>

                    {review.isFeatured && (
                      <span className="text-xs font-bold px-2 py-0.5 bg-black text-white dark:bg-white dark:text-black rounded-xs">
                        {isAr ? 'معروض في "آراء عملائنا"' : 'Featured in Homepage'}
                      </span>
                    )}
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
                    <span className="text-xs text-[var(--text-secondary)] ms-2">📅 {review.date}</span>
                  </div>

                  {/* Review Text */}
                  <p className="text-sm sm:text-base text-[var(--text-main)] leading-relaxed font-normal pt-1">
                    &ldquo;{review.comment}&rdquo;
                  </p>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 flex-wrap pt-2 lg:pt-0">
                  {/* Toggle Homepage Feature */}
                  <Button
                    size="sm"
                    variant={review.isFeatured ? 'primary' : 'outline'}
                    onClick={() => toggleFeatured(review.id, review.isFeatured || false)}
                    leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                    className="text-xs font-semibold"
                  >
                    {review.isFeatured
                      ? isAr ? 'إلغاء من الرئيسية' : 'Unfeature'
                      : isAr ? 'عرض في الرئيسية' : 'Feature in Homepage'}
                  </Button>

                  {/* Approve */}
                  {review.status !== 'approved' && (
                    <Button
                      size="sm"
                      onClick={() => updateStatus(review.id, 'approved')}
                      leftIcon={<Check className="h-4 w-4" />}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                    >
                      {isAr ? 'اعتماد ونشر بالموقع' : 'Approve & Publish'}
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
                    aria-label="Delete review"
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
              ? 'التقييمات الجديدة التي يكتبها العملاء في صفحات المنتجات ستظهر هنا لاعتمادها ونشرها'
              : 'New customer reviews submitted on product pages will appear here for your moderation.'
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
