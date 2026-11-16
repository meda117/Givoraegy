import type { Metadata } from 'next';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import { CategoryPageClient } from '@/components/store/category/category-page-client';
import type { Locale } from '@/types';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;
  const cats = await getMainCategories();
  const trendingCat = cats.find((c) => c.slug === 'trending-gifts') || DEFAULT_MAIN_CATEGORIES[1];

  return {
    title: `${trendingCat.name?.[loc] || trendingCat.name?.ar} | Givora`,
    description:
      trendingCat.description?.[loc] ||
      trendingCat.description?.ar ||
      (loc === 'ar' ? 'أجدد أفكار الهدايا الإبداعية اللي طالعة تريند' : 'The latest creative and personalized gift trends'),
  };
}

export default async function TrendingGiftsPage({ params }: Props) {
  const { locale } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  const cats = await getMainCategories();
  const trendingCat = cats.find((c) => c.slug === 'trending-gifts') || DEFAULT_MAIN_CATEGORIES[1];

  return (
    <CategoryPageClient
      title={trendingCat.name?.[loc] || trendingCat.name?.ar}
      description={
        trendingCat.description?.[loc] ||
        trendingCat.description?.ar ||
        (loc === 'ar'
          ? 'أجدد أفكار الهدايا الإبداعية اللي طالعة تريند، تقدّر تخصصها بالاسم والصور عشان تفرح اللي بتحبهم'
          : 'Discover the latest creative, personalized gift ideas that express your sentiments with modern flair')
      }
      badge={trendingCat.badge?.[loc] || trendingCat.badge?.ar}
      mainCategory="trending-gifts"
      mainCategoryId={trendingCat.id}
      subcategories={trendingCat.subcategories || []}
      products={[]}
      locale={loc}
    />
  );
}
