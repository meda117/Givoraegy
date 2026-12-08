import { HeroBanner, type HeroSlide } from '@/components/store/home/hero-banner';
import { CategoryCards } from '@/components/store/home/category-cards';
import { CategoryShowcases } from '@/components/store/home/category-showcases';
import { TestimonialsSection } from '@/components/store/home/testimonials';
import { getWebsiteSettingRest, getAllProductsRest } from '@/lib/firebase/rest';
import type { MainCategoryConfig } from '@/types';

export const revalidate = 30;

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function HomePage({ params }: Props) {
  const { locale } = await params;

  const [heroDoc, mainCatsDoc, initialProducts] = await Promise.all([
    getWebsiteSettingRest<{ slides?: HeroSlide[] }>('hero_carousel'),
    getWebsiteSettingRest<{ items?: MainCategoryConfig[] }>('main_categories'),
    getAllProductsRest(),
  ]);

  const initialSlides =
    Array.isArray(heroDoc?.slides) && heroDoc.slides.length > 0 ? heroDoc.slides : undefined;
  const initialCategories =
    Array.isArray(mainCatsDoc?.items) && mainCatsDoc.items.length > 0
      ? mainCatsDoc.items
          .filter((c) => c.isVisible !== false)
          .sort((a, b) => (a.order || 0) - (b.order || 0))
      : undefined;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* 1. Full-Width Auto-Advancing Premium Hero Banner Carousel */}
      <HeroBanner locale={locale as 'ar' | 'en'} initialSlides={initialSlides} />

      {/* 2. Chic Main Categories Shortcut Grid */}
      <section
        id="main-categories"
        className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-6 sm:py-12"
      >
        <CategoryCards
          locale={locale as 'ar' | 'en'}
          initialCategories={initialCategories}
          initialProducts={initialProducts}
        />
      </section>

      {/* 3. Dynamic Per-Category Editorial Showcases & Promotional Campaigns */}
      <CategoryShowcases
        locale={locale as 'ar' | 'en'}
        initialProducts={initialProducts}
        initialCategories={initialCategories}
      />

      {/* 4. Customer Reviews & Testimonials */}
      <TestimonialsSection locale={locale as 'ar' | 'en'} initialProducts={initialProducts} />
    </div>
  );
}
