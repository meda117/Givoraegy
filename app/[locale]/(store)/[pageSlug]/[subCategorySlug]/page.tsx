import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getMainCategories } from '@/lib/firebase/categories';
import { CategoryPageClient } from '@/components/store/category/category-page-client';
import type { Locale } from '@/types';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string; pageSlug: string; subCategorySlug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, pageSlug, subCategorySlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  const mainCategories = await getMainCategories();
  const matchedMain = mainCategories.find(
    (c) => c.slug === pageSlug || c.id === pageSlug
  );
  if (!matchedMain) {
    return { title: loc === 'ar' ? 'جيفورا | Givora' : 'Givora' };
  }

  const matchedSub = (matchedMain.subcategories || []).find(
    (s) => s.slug === subCategorySlug || s.id === subCategorySlug
  );

  const mainName = matchedMain.name?.[loc] || matchedMain.name?.ar || '';
  const subName = matchedSub?.name?.[loc] || matchedSub?.name?.ar || '';
  const title = subName ? `${subName} - ${mainName} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}` : `${mainName} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`;
  const description =
    matchedMain.description?.[loc] ||
    matchedMain.description?.ar ||
    (loc === 'ar'
      ? `تسوق أجدد منتجات ${subName || mainName} في جيفورا بأعلى جودة وتوصيل سريع لكل محافظات مصر.`
      : `Shop the latest ${subName || mainName} at Givora with fast delivery across Egypt.`);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: loc === 'ar' ? 'جيفورا | Givora' : 'Givora',
      type: 'website',
    },
  };
}

export default async function DynamicSubCategoryPage({ params }: Props) {
  const { locale, pageSlug, subCategorySlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  const mainCategories = await getMainCategories();
  const matchedMain = mainCategories.find(
    (c) => c.slug === pageSlug || c.id === pageSlug
  );

  if (!matchedMain) {
    notFound();
  }

  const matchedSub = (matchedMain.subcategories || []).find(
    (s) => s.slug === subCategorySlug || s.id === subCategorySlug
  );

  return (
    <CategoryPageClient
      title={matchedMain.name?.[loc] || matchedMain.name?.ar}
      description={
        matchedMain.description?.[loc] ||
        matchedMain.description?.ar ||
        (loc === 'ar'
          ? 'تشكيلة متنوعة من أجدد المنتجات المختارة بذوق عالي وجودة مضمونة'
          : 'Explore our curated collection of trendy, high-quality products')
      }
      badge={matchedMain.badge?.[loc] || matchedMain.badge?.ar}
      mainCategory={matchedMain.slug || matchedMain.id}
      mainCategoryId={matchedMain.id}
      subcategories={matchedMain.subcategories || []}
      products={[]}
      locale={loc}
      initialSubcategory={matchedSub ? matchedSub.slug || matchedSub.id : subCategorySlug}
    />
  );
}
