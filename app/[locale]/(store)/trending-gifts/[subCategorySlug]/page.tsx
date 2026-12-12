import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import { CategoryPageClient } from '@/components/store/category/category-page-client';
import type { Locale } from '@/types';

type Props = { params: Promise<{ locale: string; subCategorySlug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, subCategorySlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;
  const cats = await getMainCategories();
  const trendingCat = cats.find((c) => c.slug === 'trending-gifts') || DEFAULT_MAIN_CATEGORIES[1];
  const sub = (trendingCat.subcategories || []).find(
    (s) => s.slug === subCategorySlug || s.id === subCategorySlug
  );

  const subName = sub ? sub.name?.[loc] || sub.name?.ar || sub.name?.en : '';
  const mainName = trendingCat.name?.[loc] || (loc === 'ar' ? 'منتجات تريندي' : 'Trending Products');
  const title = subName
    ? `${subName} - ${mainName} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`
    : `${mainName} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`;
  const description =
    loc === 'ar'
      ? trendingCat.description?.ar || 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة في جيفورا'
      : trendingCat.description?.en || 'Discover a wide, curated selection of the latest trendy products at Givora';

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

export default async function TrendingGiftsSubcategoryPage({ params }: Props) {
  const { locale, subCategorySlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  const cats = await getMainCategories();
  const trendingCat = cats.find((c) => c.slug === 'trending-gifts') || DEFAULT_MAIN_CATEGORIES[1];
  const sub = (trendingCat.subcategories || []).find(
    (s) => s.slug === subCategorySlug || s.id === subCategorySlug
  );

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
      initialSubcategory={sub ? sub.slug || sub.id : subCategorySlug}
    />
  );
}
