'use client';
import { useState, useEffect } from 'react';
import { Star } from 'lucide-react';
import { collection, getDocs, query, where, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Locale } from '@/types';

interface TestimonialItem {
  id: string;
  name: { ar: string; en: string };
  rating: number;
  body: { ar: string; en: string };
  date: string;
}

export function TestimonialsSection({ locale }: { locale: Locale }) {
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    async function fetchLiveReviews() {
      try {
        const snap = await getDocs(collection(db, 'reviews'));
        if (!mounted) return;

        if (!snap.empty) {
          const live: TestimonialItem[] = [];
          snap.forEach((d) => {
            const data = d.data();
            if (data.status === 'approved' && data.isFeatured) {
              live.push({
                id: d.id,
                name: { ar: data.customerName, en: data.customerName },
                rating: data.rating || 5,
                body: { ar: data.comment, en: data.comment },
                date: data.date || '',
              });
            }
          });
          setTestimonials(live.slice(0, 3));
        }
      } catch (err) {
        console.warn('Failed to load live reviews for testimonials:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    fetchLiveReviews();
    return () => {
      mounted = false;
    };
  }, []);

  if (!isLoading && testimonials.length === 0) {
    return null;
  }


  return (
    <section className="py-20 px-4 sm:px-6 bg-neutral-50 dark:bg-[#111111] border-y border-neutral-200 dark:border-neutral-800">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-12 space-y-2">
          <h2
            className="text-3xl md:text-4xl font-light text-neutral-950 dark:text-white"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
          >
            {locale === 'ar' ? 'فرحة عملائنا بهدايانا' : 'What Our Customers Say'}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {locale === 'ar' ? 'تجارب حقيقية لعملاء شاركونا لحظاتهم السعيدة' : 'Real reviews from verified buyers across Egypt'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {testimonials.map((testimonial) => (
            <div
              key={testimonial.id}
              className="bg-white dark:bg-[#151515] rounded-sm p-6 border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between"
            >
              <div>
                {/* Stars */}
                <div className="flex gap-1 mb-4">
                  {Array.from({ length: testimonial.rating }).map((_, i) => (
                    <Star key={i} className="h-3.5 w-3.5 fill-black text-black dark:fill-white dark:text-white" />
                  ))}
                </div>

                {/* Body */}
                <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed mb-6">
                  &ldquo;{testimonial.body[locale] || testimonial.body.ar}&rdquo;
                </p>
              </div>

              {/* Author */}
              <div className="flex items-center gap-3 pt-4 border-t border-neutral-100 dark:border-neutral-800">
                <div className="w-8 h-8 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center border border-neutral-200 dark:border-neutral-700">
                  <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    {(testimonial.name[locale] || testimonial.name.ar).charAt(0)}
                  </span>
                </div>
                <div>
                  <p className="text-xs font-semibold text-neutral-900 dark:text-white">{testimonial.name[locale] || testimonial.name.ar}</p>
                  <p className="text-[11px] text-neutral-400 dark:text-neutral-500">{locale === 'ar' ? 'طلب مؤكد من مصر' : 'Verified Buyer in Egypt'}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
