'use client';
import { useState, useEffect } from 'react';
import { Star, Check, X, Sparkles, Trash2, Plus } from 'lucide-react';
import { collection, getDocs, doc, updateDoc, deleteDoc, addDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import type { Locale, ReviewStatus } from '@/types';

interface ReviewItem {
  id: string;
  productName: string;
  customerName: string;
  rating: number;
  comment: string;
  date: string;
  status: ReviewStatus;
  isFeatured: boolean;
}

export default function AdminReviewsPage() {
  const isAr = true;
  const locale: Locale = 'ar';
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // New review form
  const [customerName, setCustomerName] = useState('');
  const [productName, setProductName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const loadReviews = async () => {
    setIsLoading(true);
    try {
      const snap = await getDocs(collection(db, 'reviews'));
      const loaded: ReviewItem[] = [];
      snap.forEach((d) => {
        loaded.push({ id: d.id, ...(d.data() as any) });
      });
      setReviews(loaded);
    } catch (err) {
      console.error('Failed to load reviews from Firestore:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, []);

  const updateStatus = async (id: string, status: ReviewStatus) => {
    try {
      await updateDoc(doc(db, 'reviews', id), { status });
      setReviews((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    } catch (err) {
      console.error('Failed to update review status:', err);
    }
  };

  const toggleFeatured = async (id: string, current: boolean) => {
    try {
      await updateDoc(doc(db, 'reviews', id), { isFeatured: !current });
      setReviews((prev) => prev.map((r) => (r.id === id ? { ...r, isFeatured: !current } : r)));
    } catch (err) {
      console.error('Failed to toggle featured status:', err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(isAr ? 'هل أنت متأكد من حذف هذا التقييم؟' : 'Are you sure you want to delete this review?')) return;
    try {
      await deleteDoc(doc(db, 'reviews', id));
      setReviews((prev) => prev.filter((r) => r.id !== id));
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
        productName: productName || (isAr ? 'متجر جيفورا' : 'Givora Store'),
        rating,
        comment,
        date: new Date().toISOString().split('T')[0],
        status: 'approved' as ReviewStatus,
        isFeatured: true,
        createdAt: new Date().toISOString(),
      };
      const docRef = await addDoc(collection(db, 'reviews'), newReview);
      setReviews([{ id: docRef.id, ...newReview }, ...reviews]);
      setCustomerName('');
      setProductName('');
      setComment('');
      setShowAddModal(false);
    } catch (err) {
      console.error('Failed to add review:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl font-light text-[var(--text-main)]" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
            {isAr ? 'إدارة التقييمات والآراء' : 'Reviews & Testimonials Management'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? 'مراجعة آراء العملاء واعتمادها في قاعدة البيانات المركزية مع تمييزها بالصفحة الرئيسية' : 'Moderate customer reviews stored in central database'}
          </p>
        </div>
        <Button onClick={() => setShowAddModal(true)} leftIcon={<Plus className="h-4 w-4" />}>
          {isAr ? 'إضافة تقييم موثق' : 'Add Testimonial'}
        </Button>
      </div>

      {showAddModal && (
        <div className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] shadow-md max-w-xl space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-main)] border-b border-[var(--border-color)] pb-3">
            {isAr ? 'إضافة تقييم عميل جديد' : 'Add New Customer Review'}
          </h2>
          <form onSubmit={handleAddReview} className="space-y-4">
            <Input
              label={isAr ? 'اسم العميل' : 'Customer Name'}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="مثال: سارة محمد"
              required
            />
            <Input
              label={isAr ? 'اسم المنتج أو الهدية' : 'Product Name'}
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="مثال: بوكس الملكة الفاخر"
            />
            <div>
              <label className="text-xs font-semibold text-[var(--text-main)] block mb-1.5">
                {isAr ? 'التقييم (النجوم)' : 'Rating'}
              </label>
              <div className="flex gap-2 items-center">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1 text-neutral-400 hover:text-black dark:hover:text-white"
                  >
                    <Star className={`h-5 w-5 ${star <= rating ? 'fill-[var(--text-main)] text-[var(--text-main)]' : ''}`} />
                  </button>
                ))}
                <span className="text-xs font-bold ms-2">{rating} / 5</span>
              </div>
            </div>
            <Textarea
              label={isAr ? 'نص التقييم / الرأي' : 'Review Comment'}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="اكتب تجربة العميل ورأيه في جودة الهدية والتغليف..."
              required
            />
            <div className="flex gap-2 pt-2">
              <Button type="submit" isLoading={isSubmitting}>{isAr ? 'حفظ التقييم' : 'Save Review'}</Button>
              <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
            </div>
          </form>
        </div>
      )}

      {isLoading ? (
        <div className="py-20 flex justify-center items-center">
          <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
        </div>
      ) : reviews.length > 0 ? (
        <div className="space-y-4">
          {reviews.map((review) => (
            <div
              key={review.id}
              className="bg-[var(--card-bg)] p-5 rounded-sm border border-[var(--border-color)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-[var(--text-main)]">{review.customerName}</span>
                  <span className="text-xs text-[var(--text-secondary)]">على: {review.productName}</span>
                  <Badge variant={review.status === 'approved' ? 'success' : review.status === 'rejected' ? 'danger' : 'warning'}>
                    {review.status === 'approved' ? (isAr ? 'معتمد' : 'Approved') : review.status === 'rejected' ? (isAr ? 'مرفوض' : 'Rejected') : (isAr ? 'بانتظار المراجعة' : 'Pending')}
                  </Badge>
                  {review.isFeatured && (
                    <span className="text-[10px] font-semibold tracking-wider uppercase px-2 py-0.5 border border-black dark:border-white text-[var(--text-main)] rounded-xs">
                      {isAr ? 'معروض بالرئيسية' : 'Featured'}
                    </span>
                  )}
                </div>
                <div className="flex gap-0.5 my-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`h-3.5 w-3.5 ${s <= review.rating ? 'fill-[var(--text-main)] text-[var(--text-main)]' : 'text-[var(--border-color)]'}`}
                    />
                  ))}
                </div>
                <p className="text-sm text-[var(--text-main)] leading-relaxed">&ldquo;{review.comment}&rdquo;</p>
                <p className="text-[11px] text-[var(--text-secondary)]">{review.date}</p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  size="sm"
                  variant={review.isFeatured ? 'primary' : 'outline'}
                  onClick={() => toggleFeatured(review.id, review.isFeatured)}
                  leftIcon={<Sparkles className="h-3 w-3" />}
                >
                  {review.isFeatured ? (isAr ? 'إلغاء التمييز' : 'Unfeature') : (isAr ? 'تمييز بالرئيسية' : 'Feature')}
                </Button>
                {review.status !== 'approved' && (
                  <Button size="sm" onClick={() => updateStatus(review.id, 'approved')}>
                    {isAr ? 'اعتماد' : 'Approve'}
                  </Button>
                )}
                {review.status !== 'rejected' && (
                  <Button size="sm" variant="outline" onClick={() => updateStatus(review.id, 'rejected')}>
                    {isAr ? 'رفض' : 'Reject'}
                  </Button>
                )}
                <button
                  onClick={() => handleDelete(review.id)}
                  className="p-2 text-[var(--text-secondary)] hover:text-red-500 rounded transition-colors"
                  aria-label="Delete"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Star className="h-8 w-8 text-[var(--text-secondary)]" />}
          title={isAr ? 'لا توجد تقييمات مسجلة بعد' : 'No customer reviews yet'}
          description={
            isAr
              ? 'يمكنك إضافة آراء وتقييمات العملاء الموثقة لعرضها في المتجر والصفحة الرئيسية'
              : 'Add verified customer reviews to showcase social proof in your store.'
          }
          action={
            <Button onClick={() => setShowAddModal(true)} leftIcon={<Plus className="h-4 w-4" />}>
              {isAr ? 'إضافة أول تقييم' : 'Add First Review'}
            </Button>
          }
        />
      )}
    </div>
  );
}
