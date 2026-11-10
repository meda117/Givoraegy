import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getProductBySlugRest, getRelatedProductsRest } from '@/lib/firebase/rest';
import { ProductDetailClient } from '@/components/store/product/product-detail-client';
import { t } from '@/lib/utils';
import type { Locale, Product } from '@/types';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await getProductBySlugRest(slug);

  if (!product) {
    return {
      title: locale === 'ar' ? 'الهدية غير موجودة | Givora' : 'Product Not Found | Givora',
    };
  }

  const productName = t(product.name, locale as Locale);
  const productDesc = t(product.shortDescription || product.description, locale as Locale);
  const coverImage = product.images?.find((img) => img.isCover)?.url || product.images?.[0]?.url;

  return {
    title: `${productName} | Givora`,
    description: productDesc,
    openGraph: {
      title: `${productName} | Givora`,
      description: productDesc,
      images: coverImage ? [coverImage] : [],
    },
  };
}

export default async function ProductDetailPage({ params }: Props) {
  const { locale, slug } = await params;
  const product = await getProductBySlugRest(slug);
  const relatedProducts = product ? await getRelatedProductsRest(product, 4) : [];

  return (
    <ProductDetailClient
      product={product}
      slug={slug}
      locale={locale as Locale}
      relatedProducts={relatedProducts}
    />
  );
}
