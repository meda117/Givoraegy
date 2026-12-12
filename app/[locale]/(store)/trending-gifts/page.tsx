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
  const title = `${trendingCat.name?.[loc] || (loc === 'ar' ? 'منتجات تريندي' : 'Trending Products')} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`;
  const description =
    loc === 'ar'
      ? trendingCat.description?.ar || 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة في جيفورا'
      : trendingCat.description?.en || 'A wide, curated collection of the latest trendy products at Givora';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: loc === 'ar' ? 'جيفورا | Givora' : 'Givora',
      locale: loc === 'ar' ? 'ar_EG' : 'en_US',
      type: 'website',
    },
  };
}

export default async function TrendingGiftsPage({ params }: Props) {
  const { locale } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  const cats = await getMainCategories();
  const trendingCat = cats.find((c) => c.slug === 'trending-gifts') || DEFAULT_MAIN_CATEGORIES[1];

  return (
    <CategoryPageClient
      title={trendingCat.name?.[loc] || (loc === 'ar' ? 'منتجات تريندي' : 'Trending Products')}
      description={
        loc === 'ar'
          ? trendingCat.description?.ar || 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة اللي تكمّل ذوقك كل يوم'
          : trendingCat.description?.en || 'Discover a wide, curated selection of the latest trendy products for everyday life'
      }
      badge={loc === 'ar' ? trendingCat.badge?.ar : trendingCat.badge?.en}
      mainCategory="trending-gifts"
      mainCategoryId={trendingCat.id}
      subcategories={trendingCat.subcategories || []}
      products={[]}
      locale={loc}
    />
  );
}
