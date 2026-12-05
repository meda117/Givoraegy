'use client';
import { useState, useEffect } from 'react';
import { Star, CheckCircle, ShieldCheck, Send, User, MapPin } from 'lucide-react';
import { collection, addDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { t, formatAbbreviatedName, formatAbbreviatedLocation } from '@/lib/utils';
import type { Locale, Product } from '@/types';

interface ProductReviewsProps {
  product: Product;
  locale: Locale;
}

interface ReviewItem {
  id: string;
  productId?: string;
  customerName: string;
  customerCity?: string;
  customerPhone?: string;
  rating: number;
  comment: string;
  date: string;
  status: 'pending' | 'approved' | 'rejected';
  showOnProductPage?: boolean;
}

export function ProductReviews({ product, locale }: ProductReviewsProps) {
  const isAr = locale === 'ar';
  const productName = t(product.name, locale);

  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Form fields
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerCity, setCustomerCity] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  // Prefill if customer is logged in
  useEffect(() => {
    try {
      const savedProfile = localStorage.getItem('givora_customer_profile');
      if (savedProfile) {
        const parsed = JSON.parse(savedProfile);
        if (parsed.fullName) setCustomerName(parsed.fullName);
        if (parsed.city) setCustomerCity(parsed.city);
        if (parsed.phone) setCustomerPhone(parsed.phone);
      }
    } catch (_) {}

    const unsubscribeAuth = auth.onAuthStateChanged((user) => {
      if (user && !customerName) {
        setCustomerName(user.displayName || user.email?.split('@')[0] || '');
      }
    });

    return () => unsubscribeAuth();
  }, []);

  // Real-time listener for approved reviews for THIS PRODUCT ONLY
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'reviews'),
      (snap) => {
        const productApprovedReviews: ReviewItem[] = [];
        snap.forEach((d) => {
          const data = d.data();
          // STRICT RULE: Only reviews for this product that have admin permission for product page
          const isForThisProduct = data.productId === product.id;
          const isAllowedOnProduct =
            data.showOnProductPage === true ||
            (data.status === 'approved' && data.showOnProductPage !== false);

          if (isForThisProduct && isAllowedOnProduct && data.status !== 'rejected') {
            productApprovedReviews.push({
              id: d.id,
              productId: data.productId,
              customerName: data.customerName || (isAr ? 'عميل جيفورا' : 'Givora Customer'),
              customerCity: data.customerCity || data.location || '',
              customerPhone: data.customerPhone || '',
              rating: Number(data.rating) || 5,
              comment: data.comment || data.body || '',
              date: data.date || new Date().toISOString().split('T')[0],
              status: data.status,
              showOnProductPage: data.showOnProductPage,
            });
          }
        });

        // Sort latest first
        productApprovedReviews.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setReviews(productApprovedReviews);
        setIsLoading(false);
      },
      (err) => {
        console.warn('Reviews listener error:', err);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [product.id, isAr]);

  // Handle Review Submission
  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      alert(isAr ? 'يرجى إدخال اسمك الكريم' : 'Please enter your name');
      return;
    }
    if (!comment.trim()) {
      alert(isAr ? 'يرجى كتابة رأيك وتقييمك' : 'Please write your review comment');
      return;
    }

    setIsSubmitting(true);
    try {
      const coverImage = product.images?.find((img) => img.isCover)?.url || product.images?.[0]?.url || '';
      const productSlugStr = t(product.slug, locale) || product.id;

      const newReviewDoc = {
        productId: product.id,
        productName: productName,
        productSlug: productSlugStr,
        productImage: coverImage,
        customerName: customerName.trim(),
        customerCity: customerCity.trim(),
        customerPhone: customerPhone.trim(),
        rating: Number(rating),
        comment: comment.trim(),
        body: comment.trim(),
        date: new Date().toISOString().split('T')[0],
        status: 'pending', // PENDING: Will ONLY appear when admin permits it in /admin/reviews
        showOnProductPage: false,
        showOnHomepage: false,
        createdAt: new Date().toISOString(),
      };

      let submittedViaApi = false;
      try {
        const res = await fetch('/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newReviewDoc),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.success) submittedViaApi = true;
        }
      } catch {}

      if (!submittedViaApi) {
        await addDoc(collection(db, 'reviews'), newReviewDoc);
      }

      setSubmitSuccess(true);
      setComment('');
    } catch (err) {
      console.error('Failed to submit review:', err);
      alert(isAr ? 'حدث خطأ أثناء إرسال التقييم، برجاء المحاولة مرة أخرى' : 'Failed to submit review, please try again');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-16 pt-12 border-t border-[var(--border-color)]">
      {/* Section Title */}
      <div className="mb-8 pb-4 border-b border-[var(--border-color)] flex items-center justify-between">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-main)]">
            {isAr ? 'تقييمات وآراء العملاء' : 'Customer Reviews & Feedback'}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'شاركنا تجربتك الحقيقية مع هذا المنتج'
              : 'Share your genuine experience with this product'}
          </p>
        </div>
        {reviews.length > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-bold text-[var(--text-main)]">
            <Star className="h-3.5 w-3.5 fill-[#FBBC04] text-[#FBBC04]" />
            <span>
              {(reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)} / 5.0
            </span>
            <span className="text-[var(--text-secondary)] font-normal">({reviews.length})</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Customer Review Form (Visible to customers directly) */}
        <div className="lg:col-span-5">
          <div className="bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] p-6 shadow-xs sticky top-24 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
              <Star className="h-4 w-4 text-[var(--text-main)]" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)]">
                {isAr ? 'أضف تقييمك ورأيك في الهدية' : 'Write Your Review'}
              </h3>
            </div>

            {submitSuccess ? (
              <div className="p-4 rounded-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 space-y-2">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                  <span>{isAr ? 'تم إرسال تقييمك بنجاح' : 'Review submitted successfully'}</span>
                </div>
                <p className="leading-relaxed">
                  {isAr
                    ? 'شكراً لمشاركتك! تقييمك وصل لإدارة جيفورا وهيتم مراجعته واعتماده للظهور قريباً.'
                    : 'Thank you for your review! It is being moderated and will be published shortly.'}
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitSuccess(false)}
                  className="text-emerald-900 dark:text-emerald-200 underline font-bold pt-1"
                >
                  {isAr ? 'كتابة تقييم آخر' : 'Write another review'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReview} className="space-y-4">
                {/* Interactive Star Picker */}
                <div>
                  <label className="text-xs font-bold text-[var(--text-main)] block mb-1.5">
                    {isAr ? 'حدد تقييمك بالنجوم' : 'Rate with Stars'}
                    <span className="text-red-500 ms-1">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        className="p-1 hover:scale-110 transition-transform cursor-pointer"
                        aria-label={`${star} stars`}
                      >
                        <Star
                          className={`h-6 w-6 transition-colors ${
                            star <= (hoverRating || rating)
                              ? 'fill-[#FBBC04] text-[#FBBC04]'
                              : 'text-neutral-300 dark:text-neutral-700'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-xs font-bold text-[var(--text-main)] ms-2 font-mono">
                      {hoverRating || rating} / 5
                    </span>
                  </div>
                </div>

                {/* Customer Name */}
                <Input
                  label={isAr ? 'اسمك الكريم' : 'Your Name'}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={isAr ? 'مثال: أحمد محمد' : 'Your Name'}
                  required
                />

                {/* Customer City / Governorate */}
                <Input
                  label={isAr ? 'المدينة أو المحافظة' : 'City / Governorate'}
                  value={customerCity}
                  onChange={(e) => setCustomerCity(e.target.value)}
                  placeholder={isAr ? 'مثال: دمنهور، البحيرة أو القاهرة' : 'e.g. Cairo or Alexandria'}
                />

                {/* Review Text */}
                <Textarea
                  label={isAr ? 'رأيك وتجربتك بالتفصيل' : 'Your Review Comment'}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={isAr ? 'شاركنا انطباعك عن جودة الهدية، التغليف، وسرعة التوصيل...' : 'Share your thoughts on quality, packaging, and delivery...'}
                  rows={4}
                  required
                />

                <Button
                  type="submit"
                  isLoading={isSubmitting}
                  fullWidth
                  size="md"
                  rightIcon={<Send className="h-4 w-4 rtl:rotate-180" />}
                >
                  {isAr ? 'إرسال التقييم للإدارة' : 'Submit Review'}
                </Button>

                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed text-center">
                  {isAr
                    ? 'يتم مراجعة التقييمات وتدقيقها للتأكد من موثوقية التجربة قبل عرضها في صفحة المنتج.'
                    : 'Reviews are moderated to maintain authentic customer experiences.'}
                </p>
              </form>
            )}
          </div>
        </div>

        {/* Approved Reviews List (ONLY reviews permitted by admin) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--text-main)]">
              {isAr ? 'التقييمات المعتمدة' : 'Verified Reviews'}
            </h3>
            <span className="text-xs text-[var(--text-secondary)] font-mono">
              {reviews.length} {isAr ? 'تقييم معتمد' : 'approved'}
            </span>
          </div>

          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2">
              <div className="w-6 h-6 border-2 border-current border-t-transparent animate-spin rounded-full text-[var(--text-main)]" />
              <span className="text-xs text-[var(--text-secondary)]">
                {isAr ? 'جاري تحميل التقييمات المعتمدة...' : 'Loading verified reviews...'}
              </span>
            </div>
          ) : reviews.length === 0 ? (
            <div className="p-8 rounded-sm border border-dashed border-[var(--border-color)] bg-[var(--card-bg)] text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center mx-auto text-[var(--text-secondary)]">
                <ShieldCheck className="h-6 w-6 stroke-1" />
              </div>
              <h4 className="text-sm font-bold text-[var(--text-main)]">
                {isAr ? 'لا توجد تقييمات معتمدة لهذا المنتج حتى الآن' : 'No approved reviews for this product yet'}
              </h4>
              <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
                {isAr
                  ? 'كن أول من يشارك رأيه وتجربته مع هذا المنتج عبر النموذج بجانبك!'
                  : 'Be the first to share your experience with this product using the form!'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviews.map((r) => {
                const abbreviatedName = formatAbbreviatedName(r.customerName);
                const abbreviatedLocation = formatAbbreviatedLocation(r.customerCity);

                return (
                  <div
                    key={r.id}
                    className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs space-y-3 transition-colors"
                  >
                    {/* Top Row: Stars + Date + Verified Badge */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-4 w-4 ${
                              i < r.rating
                                ? 'fill-[#FBBC04] text-[#FBBC04]'
                                : 'text-neutral-300 dark:text-neutral-700'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle className="h-3.5 w-3.5" />
                          <span>{isAr ? 'تجربة شراء موثقة' : 'Verified Buyer'}</span>
                        </span>
                        <span className="text-[var(--text-secondary)] font-mono text-[11px]">{r.date}</span>
                      </div>
                    </div>

                    {/* Review Comment */}
                    <p className="text-sm text-[var(--text-main)] leading-relaxed font-normal">
                      &ldquo;{r.comment}&rdquo;
                    </p>

                    {/* Author Info: Abbreviated Name & Abbreviated Location (NO product snippet inside product page) */}
                    <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[var(--text-main)]">{abbreviatedName}</span>
                        {abbreviatedLocation && (
                          <span className="inline-flex items-center gap-1">
                            <span>•</span>
                            <MapPin className="h-3 w-3 text-neutral-400" />
                            <span>{abbreviatedLocation}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
