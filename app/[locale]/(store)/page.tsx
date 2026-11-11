import { getTranslations } from 'next-intl/server';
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
    <div className="space-y-6">
      {/* 1. Interactive Multi-Slide Hero Carousel */}
      <HeroBanner locale={locale as 'ar' | 'en'} />

      {/* 2. Main Shopping Category Cards */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <CategoryCards locale={locale as 'ar' | 'en'} />
      </section>

      {/* 3. Bespoke Middle Category Showcases & Banners (Different layout for each section) */}
      <CategoryShowcases locale={locale as 'ar' | 'en'} />

      {/* 4. Customer Reviews & Testimonials (Admin-approved with product snippet) */}
      <TestimonialsSection locale={locale as 'ar' | 'en'} />
    </div>
  );
}
