'use client';
import { useState, useEffect } from 'react';
import { Star, CheckCircle, MapPin } from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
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

export function TestimonialsSection({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Real-time listener for reviews: any status change in admin updates immediately
    const unsubscribe = onSnapshot(
      collection(db, 'reviews'),
      (snap) => {
        const live: TestimonialItem[] = [];
        snap.forEach((d) => {
          const data = d.data();
          // STRICT RULE: ONLY reviews with status === 'approved' and not hidden
          if (data.status === 'approved' && data.isFeatured !== false) {
            live.push({
              id: d.id,
              name: data.customerName || (isAr ? 'عميل جيفورا' : 'Givora Customer'),
              location: data.location || (isAr ? 'مصر' : 'Egypt'),
              rating: Number(data.rating) || 5,
              comment: data.comment || '',
              date: data.date || '',
              productName: data.productName || '',
            });
          }
        });

        setTestimonials(live.slice(0, 6));
        setIsLoading(false);
      },
      (err) => {
        console.warn('Real-time reviews listener error:', err);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [isAr]);

  // If loading or no approved reviews exist, hide the section completely
  if (isLoading || testimonials.length === 0) {
    return null;
  }

  return (
    <section className="py-20 px-4 sm:px-6 bg-[var(--bg-secondary)] border-y border-[var(--border-color)]">
      <div className="max-w-7xl mx-auto">
        {/* Header with Brand Rating Badge (NO Google branding) */}
        <div className="text-center mb-14 space-y-3">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white dark:bg-[#1A1A1A] border border-[var(--border-color)] shadow-xs">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className="h-3.5 w-3.5 fill-[#FBBC04] text-[#FBBC04]" />
              ))}
            </div>
            <span className="text-xs font-bold text-[var(--text-main)]">
              4.9 / 5.0 — {isAr ? 'تقييمات موثقة من عملائنا' : 'Verified Customer Ratings'}
            </span>
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-main)]">
            {isAr ? 'آراء عملائنا' : 'Customer Reviews'}
          </h2>
          <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-xl mx-auto font-medium">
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
                {/* Header: Stars + Verified Purchase */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex gap-1">
                    {Array.from({ length: testimonial.rating }).map((_, i) => (
                      <Star key={i} className="h-4 w-4 fill-[#FBBC04] text-[#FBBC04]" />
                    ))}
                  </div>
                  <div className="flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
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
                  <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1">
                    <MapPin className="h-3 w-3 inline text-neutral-400" />
                    <span>{testimonial.location}</span>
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
