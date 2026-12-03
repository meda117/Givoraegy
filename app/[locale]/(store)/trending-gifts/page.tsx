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
      (loc === 'ar' ? 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة في جيفورا' : 'A wide, curated collection of the latest trendy products at Givora'),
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
          ? 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة اللي تكمّل ذوقك كل يوم'
          : 'Discover a wide, curated selection of the latest trendy products for everyday life')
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
