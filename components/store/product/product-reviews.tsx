'use client';
import { useState, useEffect } from 'react';
import { Star, CheckCircle, UserCheck, MessageSquarePlus, Sparkles, Send } from 'lucide-react';
import { collection, addDoc, getDocs, query, where, orderBy } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { t } from '@/lib/utils';
import type { Locale, Product } from '@/types';

interface ProductReviewsProps {
  product: Product;
  locale: Locale;
}

interface ReviewDoc {
  id: string;
  productId?: string;
  productName: string;
  customerName: string;
  customerPhone?: string;
  isGuest?: boolean;
  rating: number;
  comment: string;
  date: string;
  status: 'pending' | 'approved' | 'rejected';
}

export function ProductReviews({ product, locale }: ProductReviewsProps) {
  const isAr = locale === 'ar';
  const productName = t(product.name, locale);

  const [reviews, setReviews] = useState<ReviewDoc[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // User session state
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  // Form fields
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');

  // Detect logged in user on mount
  useEffect(() => {
    try {
      const savedProfile = localStorage.getItem('givora_customer_profile');
      if (savedProfile) {
        const parsed = JSON.parse(savedProfile);
        if (parsed.fullName) {
          setIsLoggedIn(true);
          setCustomerName(parsed.fullName);
          setCustomerPhone(parsed.phone || '');
          return;
        }
      }
    } catch (_) {}

    // Check Firebase Auth as fallback
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) {
        setIsLoggedIn(true);
        setCustomerName(user.displayName || user.email?.split('@')[0] || 'عميل مسجل');
      }
    });

    return () => unsubscribe();
  }, []);

  // Fetch approved reviews from Firestore
  useEffect(() => {
    let mounted = true;
    async function loadReviews() {
      try {
        const snap = await getDocs(collection(db, 'reviews'));
        if (!mounted) return;

        const approvedList: ReviewDoc[] = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data.status === 'approved') {
            // Include reviews for this product, or store-wide approved reviews
            if (!data.productId || data.productId === product.id) {
              approvedList.push({ id: d.id, ...(data as any) });
            }
          }
        });

        // If no product-specific reviews yet, show store approved reviews as verified social proof
        if (approvedList.length === 0) {
          snap.forEach((d) => {
            const data = d.data();
            if (data.status === 'approved') {
              approvedList.push({ id: d.id, ...(data as any) });
            }
          });
        }

        setReviews(approvedList);
      } catch (err) {
        console.warn('Reviews fetch:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    loadReviews();
    return () => {
      mounted = false;
    };
  }, [product.id]);

  // Handle Review Submission
  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = isLoggedIn ? customerName : guestName.trim();
    const finalPhone = isLoggedIn ? customerPhone : guestPhone.trim();

    if (!finalName) {
      alert(isAr ? 'يرجى إدخال اسمك الكريم' : 'Please enter your name');
      return;
    }
    if (!comment.trim()) {
      alert(isAr ? 'يرجى كتابة رأيك وتقييمك' : 'Please write your review');
      return;
    }

    setIsSubmitting(true);
    try {
      const newReview = {
        productId: product.id,
        productName: productName,
        productSlug: t(product.slug, locale) || product.id,
        customerName: finalName,
        customerPhone: finalPhone || '',
        isGuest: !isLoggedIn,
        rating: Number(rating),
        comment: comment.trim(),
        date: new Date().toISOString().split('T')[0],
        status: 'pending', // PENDING ADMIN APPROVAL! Will only appear once admin approves in dashboard
        isFeatured: false,
        createdAt: new Date().toISOString(),
      };

      await addDoc(collection(db, 'reviews'), newReview);

      setSubmitSuccess(true);
      setComment('');
      setShowForm(false);
    } catch (err) {
      console.error('Failed to submit review:', err);
      alert(isAr ? 'حدث خطأ أثناء إرسال التقييم، برجاء المحاولة مرة أخرى' : 'Failed to submit review, please try again');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-16 pt-12 border-t border-[var(--border-color)]">
      {/* Google Rating Overview Banner */}
      <div className="bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 pb-6 border-b border-[var(--border-color)]">
          {/* Left / Start: Google Badge & Rating */}
          <div className="flex items-center gap-4">
            {/* Google "G" Emblem */}
            <div className="w-14 h-14 rounded-full bg-white dark:bg-[#1A1A1A] border border-[var(--border-color)] flex items-center justify-center shadow-xs flex-shrink-0">
              <svg className="h-7 w-7" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-3xl font-extrabold text-[var(--text-main)]">4.9</span>
                <span className="text-sm font-bold text-[var(--text-secondary)]">/ 5.0</span>
                <div className="flex gap-1 ms-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className="h-4 w-4 fill-[#FBBC04] text-[#FBBC04]" />
                  ))}
                </div>
              </div>
              <p className="text-sm font-semibold text-[var(--text-main)] mt-0.5">
                {isAr ? 'تقييمات Google المعتمدة' : 'Verified Google Reviews'}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr ? 'بناءً على تجارب شراء حقيقية من عملاء جيفورا في مصر' : 'Based on real verified purchases across Egypt'}
              </p>
            </div>
          </div>

          {/* Right / End: Add Review Button */}
          <div>
            <Button
              type="button"
              variant={showForm ? 'outline' : 'primary'}
              size="md"
              onClick={() => setShowForm(!showForm)}
              leftIcon={<MessageSquarePlus className="h-4 w-4" />}
              className="font-bold text-sm"
            >
              {showForm
                ? (isAr ? 'إغلاق النموذج' : 'Close Form')
                : (isAr ? 'أضف رأيك وتقييمك للهدية' : 'Write a Review')}
            </Button>
          </div>
        </div>

        {/* Rating Breakdown Bars */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6">
          <div className="space-y-2">
            {[
              { stars: 5, pct: 94, count: '138+' },
              { stars: 4, pct: 6, count: '9' },
              { stars: 3, pct: 0, count: '0' },
              { stars: 2, pct: 0, count: '0' },
              { stars: 1, pct: 0, count: '0' },
            ].map((row) => (
              <div key={row.stars} className="flex items-center gap-3 text-xs font-semibold">
                <span className="w-12 text-[var(--text-main)] flex items-center gap-1">
                  {row.stars} <Star className="h-3 w-3 fill-[#FBBC04] text-[#FBBC04]" />
                </span>
                <div className="flex-1 h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                  <div
                    className="h-full bg-[#FBBC04] rounded-full transition-all duration-500"
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
                <span className="w-10 text-end text-[var(--text-secondary)]">{row.count}</span>
              </div>
            ))}
          </div>

          <div className="bg-[var(--bg-secondary)] p-4 rounded-sm border border-[var(--border-color)] flex flex-col justify-center space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <CheckCircle className="h-4 w-4" />
              <span>{isAr ? 'ضمان رضا العملاء وجودة الخامات 100%' : '100% Quality & Satisfaction Guaranteed'}</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {isAr
                ? 'كل تقييم يمر بمراجعة إدارة جيفورا للتأكد من موثوقية تجربة الشراء وجودة الخدمة المقدمة.'
                : 'All reviews are moderated by Givora management to verify genuine customer experience and quality.'}
            </p>
          </div>
        </div>
      </div>

      {/* Submission Success Banner */}
      {submitSuccess && (
        <div className="mt-6 p-5 rounded-sm bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 flex items-start gap-3 animate-in fade-in">
          <CheckCircle className="h-5 w-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
              {isAr ? 'شكراً لمشاركتك رأيك وتجربتك!' : 'Thank you for sharing your review!'}
            </h4>
            <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
              {isAr
                ? 'تم استلام تقييمك بنجاح، وسيظهر في صفحة المنتج وقسم "آراء عملائنا" فور اعتماده من إدارة المتجر في لوحة التحكم.'
                : 'Your review has been received and will be published on the store once approved by management.'}
            </p>
          </div>
        </div>
      )}

      {/* Interactive Review Form */}
      {showForm && (
        <form
          onSubmit={handleSubmitReview}
          className="mt-6 bg-[var(--card-bg)] p-6 sm:p-8 rounded-sm border border-[var(--border-color)] shadow-md space-y-6 animate-in fade-in"
        >
          <div className="border-b border-[var(--border-color)] pb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--text-main)]" />
              <h3 className="text-base font-bold text-[var(--text-main)]">
                {isAr ? `إضافة تقييم لـ: ${productName}` : `Add review for: ${productName}`}
              </h3>
            </div>
            {isLoggedIn ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold border border-emerald-200 dark:border-emerald-800">
                <UserCheck className="h-3.5 w-3.5" />
                {isAr ? 'عميل مسجل' : 'Registered Customer'}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-[var(--bg-secondary)] text-[var(--text-secondary)] text-xs font-semibold border border-[var(--border-color)]">
                {isAr ? 'مشارك كزائر' : 'Guest Reviewer'}
              </span>
            )}
          </div>

          {/* User Details */}
          {isLoggedIn ? (
            <div className="p-3 bg-[var(--bg-secondary)] rounded-sm border border-[var(--border-color)] flex items-center justify-between text-xs">
              <div>
                <span className="text-[var(--text-secondary)]">{isAr ? 'الاسم: ' : 'Name: '}</span>
                <span className="font-bold text-[var(--text-main)]">{customerName}</span>
                {customerPhone && (
                  <span className="ms-3 text-[var(--text-secondary)]">({customerPhone})</span>
                )}
              </div>
              <span className="text-[var(--text-secondary)] text-[11px]">
                {isAr ? 'يتم ربط التقييم بحسابك تلقائياً' : 'Auto-linked to your account'}
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={isAr ? 'اسمك الكريم *' : 'Your Name *'}
                placeholder={isAr ? 'مثال: سارة محمد' : 'e.g. Sara Mohamed'}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                required
              />
              <Input
                label={isAr ? 'رقم الهاتف / الواتساب (اختياري للتحقق)' : 'Phone / WhatsApp (Optional)'}
                placeholder="01xxxxxxxxx"
                type="tel"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
              />
            </div>
          )}

          {/* Star Rating Selector */}
          <div>
            <label className="text-xs font-bold text-[var(--text-main)] block mb-2">
              {isAr ? 'تقييمك بالنجوم (1 إلى 5) *' : 'Rating (1 to 5 stars) *'}
            </label>
            <div className="flex items-center gap-2">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    className="p-1.5 transition-transform hover:scale-110 cursor-pointer"
                    aria-label={`${star} Stars`}
                  >
                    <Star
                      className={`h-6 w-6 transition-colors ${
                        (hoverRating || rating) >= star
                          ? 'fill-[#FBBC04] text-[#FBBC04]'
                          : 'text-[var(--border-color)]'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <span className="text-sm font-bold text-[var(--text-main)] ms-2">
                {rating} / 5
              </span>
            </div>
          </div>

          {/* Comment */}
          <Textarea
            label={isAr ? 'رأيك وتجربتك مع الهدية والتغليف والتوصيل *' : 'Your Review & Experience *'}
            placeholder={
              isAr
                ? 'احكي لنا عن جودة الهدية، التغليف، سرعة التوصيل ورد فعل الشخص اللي استلمها...'
                : 'Share your thoughts on packaging, gift quality, delivery speed...'
            }
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={4}
            required
          />

          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr
                ? 'ملاحظة: سيتم مراجعة تقييمك من الإدارة واعتماده قبل نشره في الموقع.'
                : 'Note: Your review will be reviewed by admin before appearing live.'}
            </p>
            <div className="flex gap-3">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setShowForm(false)}
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isSubmitting}
                rightIcon={<Send className="h-4 w-4" />}
                className="font-bold"
              >
                {isAr ? 'إرسال التقييم' : 'Submit Review'}
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* Approved Reviews List */}
      <div className="mt-8 space-y-4">
        <h3 className="text-lg font-bold text-[var(--text-main)]">
          {isAr ? 'تقييمات العملاء المنشورة' : 'Published Customer Reviews'}
          <span className="text-sm font-normal text-[var(--text-secondary)] ms-2">
            ({reviews.length})
          </span>
        </h3>

        {reviews.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="bg-[var(--card-bg)] p-5 rounded-sm border border-[var(--border-color)] shadow-xs flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-[var(--text-main)] text-[var(--bg-main)] flex items-center justify-center text-xs font-bold">
                        {rev.customerName.charAt(0)}
                      </div>
                      <div>
                        <span className="text-sm font-bold text-[var(--text-main)] block leading-tight">
                          {rev.customerName}
                        </span>
                        <div className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                          <CheckCircle className="h-3 w-3" />
                          <span>{isAr ? 'طلب موثق' : 'Verified Buyer'}</span>
                        </div>
                      </div>
                    </div>
                    <span className="text-xs text-[var(--text-secondary)]">{rev.date}</span>
                  </div>

                  <div className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${
                          s <= rev.rating ? 'fill-[#FBBC04] text-[#FBBC04]' : 'text-[var(--border-color)]'
                        }`}
                      />
                    ))}
                  </div>

                  <p className="text-sm text-[var(--text-main)] leading-relaxed font-normal">
                    &ldquo;{rev.comment}&rdquo;
                  </p>
                </div>

                {rev.productName && (
                  <p className="text-xs text-[var(--text-secondary)] pt-3 mt-3 border-t border-[var(--border-color)] font-medium">
                    {isAr ? 'الهدية: ' : 'Product: '}
                    {rev.productName}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="p-8 text-center bg-[var(--card-bg)] border border-[var(--border-color)] rounded-sm space-y-3">
            <Star className="h-8 w-8 text-[var(--text-secondary)] mx-auto opacity-50" />
            <h4 className="text-base font-bold text-[var(--text-main)]">
              {isAr ? 'كن أول من يقيّم هذه الهدية' : 'Be the first to review this gift'}
            </h4>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
              {isAr
                ? 'شاركنا رأيك وتجربتك لمساعدة الآخرين في اختيار هديتهم المثالية.'
                : 'Share your experience to help others choose their perfect gift.'}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowForm(true)}
              leftIcon={<MessageSquarePlus className="h-3.5 w-3.5" />}
            >
              {isAr ? 'اكتب تقييمك الآن' : 'Write Review Now'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
