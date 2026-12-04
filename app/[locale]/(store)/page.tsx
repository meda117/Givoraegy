import { HeroBanner } from '@/components/store/home/hero-banner';
import { CategoryCards } from '@/components/store/home/category-cards';
import { CategoryShowcases } from '@/components/store/home/category-showcases';
import { TestimonialsSection } from '@/components/store/home/testimonials';

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function HomePage({ params }: Props) {
  const { locale } = await params;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* 1. Full-Width Auto-Advancing Premium Hero Banner Carousel */}
      <HeroBanner locale={locale as 'ar' | 'en'} />

      {/* 2. Chic Main Categories Shortcut Grid */}
      <section
        id="main-categories"
        className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-6 sm:py-12"
      >
        <CategoryCards locale={locale as 'ar' | 'en'} />
      </section>

      {/* 3. Category Showcases */}
      <CategoryShowcases locale={locale as 'ar' | 'en'} />

      {/* 4. Customer Reviews & Testimonials */}
      <TestimonialsSection locale={locale as 'ar' | 'en'} />
    </div>
  );
}
