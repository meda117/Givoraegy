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

  const subName = sub ? sub.name?.[loc] || sub.name?.ar : '';
  const mainName = trendingCat.name?.[loc] || trendingCat.name?.ar;

  return {
    title: subName ? `${subName} - ${mainName} | Givora` : `${mainName} | Givora`,
    description: trendingCat.description?.[loc] || trendingCat.description?.ar,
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
      title={trendingCat.name?.[loc] || trendingCat.name?.ar}
      description={
        trendingCat.description?.[loc] ||
        trendingCat.description?.ar ||
        (loc === 'ar'
          ? 'أجدد أفكار الهدايا الإبداعية اللي طالعة تريند، تقدّر تخصصها بالاسم والصور عشان تفرح اللي بتحبهم'
          : 'Discover the latest creative, personalized gift ideas')
      }
      badge={trendingCat.badge?.[loc] || trendingCat.badge?.ar}
      mainCategory="trending-gifts"
      mainCategoryId={trendingCat.id}
      subcategories={trendingCat.subcategories || []}
      products={[]}
      locale={loc}
      initialSubcategory={sub ? sub.slug || sub.id : subCategorySlug}
    />
  );
}
