import { getTranslations } from 'next-intl/server';
import { HeroBanner } from '@/components/store/home/hero-banner';
import { CategoryCards } from '@/components/store/home/category-cards';
import { ProductSection } from '@/components/store/home/product-section';
import { PromotionalBanner } from '@/components/store/home/promotional-banner';
import { TestimonialsSection } from '@/components/store/home/testimonials';

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'home' });

  return (
    <div className="space-y-4">
      {/* 1. Hero Banner */}
      <HeroBanner locale={locale as 'ar' | 'en'} />

      {/* 2. Main Shopping Categories */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <CategoryCards locale={locale as 'ar' | 'en'} />
      </section>

      {/* 3. Trending & Featured Gifts */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12">
        <ProductSection
          title={t('trendingTitle')}
          source="trending"
          locale={locale as 'ar' | 'en'}
          mainCategory="trending-gifts"
        />
      </section>

      {/* 4. Promotional Banner 1 — Signature Gift Boxes */}
      <PromotionalBanner
        locale={locale as 'ar' | 'en'}
        badge={locale === 'ar' ? 'تشكيلة حصرية' : 'Exclusive Collection'}
        title={locale === 'ar' ? 'بوكسات الهدايا الفاخرة.. مصممة لتصنع الفارق' : 'Luxury Gift Boxes — Crafted to Make a Statement'}
        description={locale === 'ar' ? 'اختر البوكس المثالي مع تغليف استثنائي وكارت إهداء بكلماتك الخاصة.' : 'Choose the signature box with high-end packaging and personalized message card.'}
        ctaText={locale === 'ar' ? 'استكشف البوكسات' : 'Explore Gift Boxes'}
        ctaLink="/gift-boxes"
      />

      {/* 5. Best Sellers Section */}
      <section className="bg-neutral-50 dark:bg-[#151515] py-16 border-y border-neutral-200 dark:border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <ProductSection
            title={t('bestSellersTitle')}
            source="best_sellers"
            locale={locale as 'ar' | 'en'}
            mainCategory="gift-boxes"
          />
        </div>
      </section>

      {/* 6. New Arrivals Discovery Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <ProductSection
          title={locale === 'ar' ? 'وصل حديثاً' : 'New Arrivals'}
          source="new_arrivals"
          locale={locale as 'ar' | 'en'}
        />
      </section>

      {/* 7. Promotional Banner 2 — Custom Engraving & Personalization */}
      <PromotionalBanner
        locale={locale as 'ar' | 'en'}
        badge={locale === 'ar' ? 'تخصيص بالاسم' : 'Personalization'}
        title={locale === 'ar' ? 'كل قطعة لها قصة.. خصص هديتك باسم من تحب' : 'Every piece has a story — customize with their name'}
        description={locale === 'ar' ? 'حفر بالليزر وطباعة بأعلى دقة على السلاسل، الميداليات، والمنتجات الفاخرة.' : 'Precision laser engraving and high-definition customization on curated pieces.'}
        ctaText={locale === 'ar' ? 'تسوق الهدايا المخصصة' : 'Shop Personalized'}
        ctaLink="/trending-gifts"
      />

      {/* 8. Customer Testimonials */}
      <TestimonialsSection locale={locale as 'ar' | 'en'} />
    </div>
  );
}
