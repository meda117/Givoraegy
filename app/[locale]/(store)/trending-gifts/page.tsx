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
      (loc === 'ar' ? 'أجدد المنتجات التريندي والإكسسوارات والمجّات والطرح في جيفورا' : 'The latest trendy lifestyle products, accessories, mugs & scarves at Givora'),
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
          ? 'أجدد المنتجات التريندي والإكسسوارات والمجّات والطرح اللي تكمّل ذوقك كل يوم'
          : 'Discover the latest trendy accessories, mugs, scarves, and stylish everyday essentials')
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
