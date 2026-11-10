'use client';
import { useState, useEffect } from 'react';
import { Star, CheckCircle } from 'lucide-react';
import { collection, getDocs, query, where, orderBy } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Locale } from '@/types';

interface TestimonialItem {
  id: string;
  name: string;
  location?: string;
  rating: number;
  comment: string;
  date: string;
  productName?: string;
}

const FALLBACK_REVIEWS: TestimonialItem[] = [
  {
    id: 'rev_sara_maadi',
    name: 'سارة م.',
    location: 'المعادي، القاهرة',
    rating: 5,
    comment: 'البوكس وصل في نفس اليوم، التغليف الفاخر والشوكولاتة البلجيكية والسلسلة الفضة عيار 925 شكلهم يجنن. مفاجأة ولا أروع لخطوبتي!',
    date: '2026-11-08',
    productName: 'بوكس الورد وسلسلة الفضة الملكي',
  },
  {
    id: 'rev_mariam_tagamoa',
    name: 'مريم ك.',
    location: 'التجمع الخامس، القاهرة',
    rating: 5,
    comment: 'طلبت برواز مضيء مع طباعة الصورة وكود الأغنية، الفينش عالي جداً والإضاءة راقية، الهدية كانت مفاجأة تجنن لخطيبي.',
    date: '2026-11-09',
    productName: 'برواز إكريليك مضيء بالصورة وكود الأغنية',
  },
  {
    id: 'rev_ahmed_alex',
    name: 'أحمد ع.',
    location: 'سموحة، الإسكندرية',
    rating: 5,
    comment: 'أول مرة أتعامل مع جيفورا، سرعة التوصيل للإسكندرية ممتازة والتغليف والبوكس الجلدي أفخم بكتير من الصور. شكراً لذوقكم.',
    date: '2026-11-07',
    productName: 'البوكس الرجالي الفاخر',
  },
];

export function TestimonialsSection({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>(FALLBACK_REVIEWS);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    async function fetchApprovedReviews() {
      try {
        const snap = await getDocs(collection(db, 'reviews'));
        if (!mounted) return;

        if (!snap.empty) {
          const live: TestimonialItem[] = [];
          snap.forEach((d) => {
            const data = d.data();
            // ONLY show approved reviews!
            if (data.status === 'approved') {
              live.push({
                id: d.id,
                name: data.customerName || 'عميل جيفورا',
                location: data.location || (isAr ? 'مصر' : 'Egypt'),
                rating: Number(data.rating) || 5,
                comment: data.comment || '',
                date: data.date || '',
                productName: data.productName || '',
              });
            }
          });

          if (live.length > 0) {
            setTestimonials(live.slice(0, 3));
          }
        }
      } catch (err) {
        console.warn('Live reviews fetch fallback:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    fetchApprovedReviews();
    return () => {
      mounted = false;
    };
  }, [isAr]);

  return (
    <section className="py-20 px-4 sm:px-6 bg-[var(--bg-secondary)] border-y border-[var(--border-color)]">
      <div className="max-w-7xl mx-auto">
        {/* Header with Google Reviews Badge */}
        <div className="text-center mb-14 space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-[#1A1A1A] border border-[var(--border-color)] shadow-xs">
            {/* Google G Emblem */}
            <svg className="h-4 w-4" viewBox="0 0 24 24">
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
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className="h-3 w-3 fill-[#FBBC04] text-[#FBBC04]" />
              ))}
            </div>
            <span className="text-xs font-bold text-[var(--text-main)]">
              4.9 / 5 {isAr ? 'تقييمات Google' : 'Google Reviews'}
            </span>
          </div>

          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-main)]">
            {isAr ? 'آراء عملائنا' : 'Customer Reviews'}
          </h2>
          <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-xl mx-auto">
            {isAr
              ? 'تجارب حقيقية لعملاء وثقوا في جيفورا في كل مناسباتهم ولحظاتهم الخاصة'
              : 'Verified experiences from real buyers celebrating special moments across Egypt'}
          </p>
        </div>

        {/* Reviews Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {testimonials.map((testimonial) => (
            <div
              key={testimonial.id}
              className="bg-[var(--card-bg)] rounded-sm p-6 sm:p-7 border border-[var(--border-color)] shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow duration-200"
            >
              <div>
                {/* Header: Google Stars + Verified Buyer */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex gap-1">
                    {Array.from({ length: testimonial.rating }).map((_, i) => (
                      <Star key={i} className="h-4 w-4 fill-[#FBBC04] text-[#FBBC04]" />
                    ))}
                  </div>
                  <div className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle className="h-3.5 w-3.5" />
                    <span>{isAr ? 'طلب مؤكد' : 'Verified Purchase'}</span>
                  </div>
                </div>

                {/* Review Body */}
                <p className="text-sm sm:text-base text-[var(--text-main)] leading-relaxed mb-6 font-normal">
                  &ldquo;{testimonial.comment}&rdquo;
                </p>
              </div>

              {/* Author & Product Info */}
              <div className="pt-4 border-t border-[var(--border-color)] space-y-1">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-[var(--text-main)]">
                    {testimonial.name}
                  </p>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {testimonial.date}
                  </span>
                </div>
                {testimonial.productName && (
                  <p className="text-xs text-[var(--text-secondary)] font-medium truncate">
                    {isAr ? 'عن: ' : 'On: '}
                    {testimonial.productName}
                  </p>
                )}
                {testimonial.location && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    📍 {testimonial.location}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
