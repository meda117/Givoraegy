import type { Metadata } from 'next';
import { getProductBySlugRest, getRelatedProductsRest } from '@/lib/firebase/rest';
import { ProductDetailClient } from '@/components/store/product/product-detail-client';
import { getPreferredProductSlug } from '@/lib/utils/short-slug';
import { t } from '@/lib/utils';
import type { Locale, Product } from '@/types';

export const revalidate = 30;

type Props = { params: Promise<{ locale: string; slug: string }> };

function resolveLocalized(val: any, locale: Locale, strict = false): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (strict) return val[locale] || '';
  return val[locale] || val.ar || val.en || '';
}

function getBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL;
  if (raw && !raw.includes('localhost')) return raw.replace(/\/$/, '');
  return 'https://www.givoraegy.com';
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;
  const product = await getProductBySlugRest(slug);

  if (!product) {
    return {
      title: loc === 'ar' ? 'المنتج غير موجود | جيفورا' : 'Product Not Found | Givora',
      robots: { index: false, follow: false },
    };
  }

  const productName = t(product.name, loc);
  const fallbackDesc = t(product.shortDescription || product.description, loc);
  const seoTitle = resolveLocalized(product.seo?.title, loc, true) || `${productName} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`;
  const seoDesc = (resolveLocalized(product.seo?.description, loc, true) || fallbackDesc || productName).slice(0, 160);
  const coverImage =
    product.seo?.ogImage ||
    product.images?.find((img) => img.isCover)?.url ||
    product.images?.[0]?.url;

  const keywords = Array.isArray(product.seo?.keywords) && product.seo.keywords.length > 0
    ? product.seo.keywords
    : [productName, loc === 'ar' ? 'جيفورا' : 'Givora', loc === 'ar' ? 'منتجات تريندي مصر' : 'Trendy Products Egypt', loc === 'ar' ? 'تسوق أونلاين مصر' : 'Egypt Online Store'];

  const canonicalSlug = getPreferredProductSlug(product);
  const canonicalUrl = `${getBaseUrl()}/${loc}/products/${encodeURIComponent(canonicalSlug)}`;

  return {
    title: seoTitle,
    description: seoDesc,
    keywords,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        ar: `${getBaseUrl()}/ar/products/${encodeURIComponent(canonicalSlug)}`,
        en: `${getBaseUrl()}/en/products/${encodeURIComponent(canonicalSlug)}`,
      },
    },
    robots: {
      index: !product.seo?.noIndex,
      follow: !product.seo?.noIndex,
    },
    openGraph: {
      title: seoTitle,
      description: seoDesc,
      url: canonicalUrl,
      siteName: loc === 'ar' ? 'جيفورا | Givora' : 'Givora',
      locale: loc === 'ar' ? 'ar_EG' : 'en_US',
      type: 'website',
      images: coverImage
        ? [
            {
              url: coverImage,
              width: 1200,
              height: 630,
              alt: productName,
            },
          ]
        : [],
    },
    twitter: {
      card: 'summary_large_image',
      title: seoTitle,
      description: seoDesc,
      images: coverImage ? [coverImage] : [],
    },
  };
}

function buildProductJsonLd(product: Product, locale: Locale, slug: string) {
  const name = t(product.name, locale);
  const description =
    resolveLocalized(product.seo?.description, locale) ||
    t(product.shortDescription || product.description, locale) ||
    name;
  const images = (product.images || [])
    .map((img: any) => (typeof img === 'string' ? img : img?.url))
    .filter(Boolean);
  const hasDiscount = !!product.discountedPrice && product.discountedPrice < product.basePrice;
  const finalPrice = hasDiscount ? product.discountedPrice! : product.basePrice;
  const canonicalSlug = getPreferredProductSlug(product);
  const url = `${getBaseUrl()}/${locale}/products/${encodeURIComponent(canonicalSlug)}`;

  const schema: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    description,
    image: images,
    sku: product.sku || product.id,
    brand: {
      '@type': 'Brand',
      name: 'Givora',
    },
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'EGP',
      price: finalPrice,
      availability:
        product.inventory !== undefined && product.inventory <= 0
          ? 'https://schema.org/OutOfStock'
          : 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  };

  if (product.ratings?.count && product.ratings.count > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: product.ratings.average,
      reviewCount: product.ratings.count,
    };
  }

  return schema;
}

function buildBreadcrumbJsonLd(product: Product, locale: Locale) {
  const baseUrl = getBaseUrl();
  const name = t(product.name, locale);
  const canonicalSlug = getPreferredProductSlug(product);
  const mainCatSlug =
    product.mainCategory ||
    (product.type === 'gift_box' || product.type === 'gift-box' ? 'gift-boxes' : 'trending-gifts');
  const mainCatLabel =
    mainCatSlug === 'gift-boxes'
      ? locale === 'ar' ? 'بوكسات الهدايا' : 'Gift Boxes'
      : locale === 'ar' ? 'منتجات تريندي' : 'Trending Products';

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: locale === 'ar' ? 'الرئيسية' : 'Home',
        item: `${baseUrl}/${locale}`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: mainCatLabel,
        item: `${baseUrl}/${locale}/${encodeURIComponent(mainCatSlug)}`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name,
        item: `${baseUrl}/${locale}/products/${encodeURIComponent(canonicalSlug)}`,
      },
    ],
  };
}

export default async function ProductDetailPage({ params }: Props) {
  const { locale, slug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;
  const product = await getProductBySlugRest(slug);
  const relatedProducts = product ? await getRelatedProductsRest(product, 4) : [];
  const jsonLd = product ? buildProductJsonLd(product, loc, slug) : null;
  const breadcrumbJsonLd = product ? buildBreadcrumbJsonLd(product, loc) : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      {breadcrumbJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
        />
      )}
      <ProductDetailClient
        product={product}
        slug={slug}
        locale={loc}
        relatedProducts={relatedProducts}
      />
    </>
  );
}
