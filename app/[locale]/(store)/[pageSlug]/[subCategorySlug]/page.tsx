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

  const mainName = matchedMain.name?.[loc] || matchedMain.name?.ar || matchedMain.name?.en || '';
  const subName = matchedSub?.name?.[loc] || matchedSub?.name?.ar || matchedSub?.name?.en || '';
  const title = subName ? `${subName} - ${mainName} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}` : `${mainName} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`;
  const description =
    loc === 'ar'
      ? matchedMain.description?.ar ||
        `تسوق أجدد منتجات ${subName || mainName} في جيفورا بأعلى جودة وتوصيل سريع لكل محافظات مصر.`
      : matchedMain.description?.en ||
        `Shop the latest ${subName || mainName} at Givora with fast delivery across Egypt.`;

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
      title={matchedMain.name?.[loc] || matchedMain.name?.ar || matchedMain.name?.en}
      description={
        loc === 'ar'
          ? matchedMain.description?.ar || 'تشكيلة متنوعة من أجدد المنتجات المختارة بذوق عالي وجودة مضمونة'
          : matchedMain.description?.en || 'Explore our curated collection of trendy, high-quality products'
      }
      badge={loc === 'ar' ? matchedMain.badge?.ar : matchedMain.badge?.en}
      mainCategory={matchedMain.slug || matchedMain.id}
      mainCategoryId={matchedMain.id}
      subcategories={matchedMain.subcategories || []}
      products={[]}
      locale={loc}
      initialSubcategory={matchedSub ? matchedSub.slug || matchedSub.id : subCategorySlug}
    />
  );
}
