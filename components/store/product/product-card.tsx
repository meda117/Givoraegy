'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Heart, ShoppingBag, Eye, Gift, Sparkles, ArrowRight } from 'lucide-react';
import { cn, formatPrice, calculateDiscount, t } from '@/lib/utils';
import { imagekitPresets } from '@/lib/imagekit/service';
import type { Locale, Product } from '@/types';

interface ProductCardProps {
  product: Product;
  locale: Locale;
}

export function ProductCard({ product, locale }: ProductCardProps) {
  const [isWishlisted, setIsWishlisted] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const name = t(product.name, locale);
  const shortDesc = t(product.shortDescription, locale);
  const rawSlug = typeof product.slug === 'object'
    ? (product.slug?.[locale] || product.slug?.ar || product.slug?.en)
    : product.slug;
  const slug = rawSlug || product.id;
  const coverImage = product.images?.find((img) => img.isCover) || product.images?.[0];
  const hoverImage = product.images?.[1];

  const hasDiscount = product.discountedPrice && product.discountedPrice < product.basePrice;
  const discountPercent = hasDiscount
    ? calculateDiscount(product.basePrice, product.discountedPrice!)
    : 0;

  return (
    <article
      className="group relative flex flex-col justify-between bg-[var(--card-bg)] rounded-md border border-[var(--border-color)] p-3 sm:p-4.5 shadow-xs hover:shadow-xl hover:border-black/30 dark:hover:border-white/30 transition-all duration-300"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div>
        {/* Image Container */}
        <div className="relative block aspect-square overflow-hidden rounded-sm bg-neutral-100 dark:bg-neutral-900 border border-[var(--border-color)] mb-3.5">
          {/* Main Image Link */}
          <Link
            href={`/${locale}/products/${slug}`}
            prefetch={true}
            className="absolute inset-0 z-0 block"
            aria-label={name}
          >
            {coverImage ? (
              <Image
                src={
                  isHovered && hoverImage
                    ? imagekitPresets.productThumbnail(hoverImage.url)
                    : imagekitPresets.productThumbnail(coverImage.url)
                }
                alt={t(coverImage.alt, locale) || name}
                fill
                className="object-cover transition-transform duration-500 group-hover:scale-105"
                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-neutral-400 dark:text-neutral-600 gap-2">
                {product.type === 'gift_box' || product.type === 'gift-box' ? (
                  <Gift className="h-10 w-10 stroke-[1.25]" />
                ) : (
                  <Sparkles className="h-10 w-10 stroke-[1.25]" />
                )}
                <span className="text-xs font-bold tracking-wider uppercase text-neutral-400">
                  {product.type === 'gift_box' || product.type === 'gift-box'
                    ? locale === 'ar'
                      ? 'بوكس هدية فاخر'
                      : 'Luxury Gift Box'
                    : locale === 'ar'
                    ? 'هدية سبيشال'
                    : 'Special Gift'}
                </span>
              </div>
            )}
          </Link>

          {/* Luxury High-Contrast Badges */}
          <div className="absolute top-2.5 start-2.5 flex flex-col gap-1.5 z-10 pointer-events-none">
            {hasDiscount && (
              <span className="bg-red-600 text-white text-xs font-black px-2.5 py-0.5 rounded-xs tracking-wider shadow-xs">
                {discountPercent}% {locale === 'ar' ? 'خصم' : 'OFF'}
              </span>
            )}
            {product.isNewArrival && (
              <span className="bg-neutral-900 text-white dark:bg-white dark:text-black text-xs font-extrabold px-2.5 py-0.5 rounded-xs shadow-xs uppercase">
                {locale === 'ar' ? 'جديد' : 'New'}
              </span>
            )}
            {product.isBestSeller && (
              <span className="bg-[#FBBC04] text-neutral-950 text-xs font-black px-2.5 py-0.5 rounded-xs shadow-xs uppercase">
                {locale === 'ar' ? 'الأكتر طلباً' : 'Best Seller'}
              </span>
            )}
          </div>

          {/* Quick actions (Wishlist & View) */}
          <div
            className={cn(
              'absolute top-2.5 end-2.5 flex flex-col gap-1.5 transition-all duration-200 z-10',
              isHovered ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1 pointer-events-none sm:group-hover:opacity-100 sm:group-hover:translate-y-0 sm:group-hover:pointer-events-auto'
            )}
          >
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsWishlisted(!isWishlisted);
              }}
              className={cn(
                'w-9 h-9 rounded-sm flex items-center justify-center border transition-all shadow-xs cursor-pointer',
                isWishlisted
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:text-red-500'
              )}
              aria-label="Wishlist"
            >
              <Heart className="h-4 w-4" fill={isWishlisted ? 'currentColor' : 'none'} />
            </button>
            <Link
              href={`/${locale}/products/${slug}`}
              className="w-9 h-9 rounded-sm bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 hover:text-black dark:hover:text-white flex items-center justify-center shadow-xs transition-colors"
              aria-label="View Product"
            >
              <Eye className="h-4 w-4" />
            </Link>
          </div>

          {/* Desktop Hover Action Banner */}
          <Link
            href={`/${locale}/products/${slug}`}
            prefetch={true}
            className={cn(
              'hidden sm:flex absolute bottom-0 inset-x-0 py-3 text-sm font-extrabold text-center',
              'bg-black text-white dark:bg-white dark:text-black',
              'items-center justify-center gap-2 transition-all duration-200 z-10',
              isHovered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
            )}
          >
            <ShoppingBag className="h-4 w-4" />
            <span>{locale === 'ar' ? 'تخصيص وطلب الهدية' : 'Customize & Order'}</span>
          </Link>
        </div>

        {/* Product Details - Prominent & Eye-Catching */}
        <div className="flex flex-col gap-1.5">
          <Link href={`/${locale}/products/${slug}`} prefetch={true}>
            <h3 className="text-base sm:text-lg font-extrabold text-[var(--text-main)] hover:opacity-75 transition-opacity line-clamp-2 leading-snug tracking-tight">
              {name}
            </h3>
          </Link>
          {shortDesc && (
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium line-clamp-1">
              {shortDesc}
            </p>
          )}
        </div>
      </div>

      {/* Pricing & Mobile Action CTA */}
      <div className="pt-3 mt-2 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
        <div className="flex flex-col">
          {hasDiscount ? (
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-lg sm:text-xl font-black text-[var(--text-main)]">
                {formatPrice(product.discountedPrice!, 'EGP', locale)}
              </span>
              <span className="text-xs text-[var(--text-secondary)] line-through font-semibold">
                {formatPrice(product.basePrice, 'EGP', locale)}
              </span>
            </div>
          ) : (
            <span className="text-lg sm:text-xl font-black text-[var(--text-main)]">
              {formatPrice(product.basePrice, 'EGP', locale)}
            </span>
          )}
        </div>

        {/* Quick View / Order Link */}
        <Link
          href={`/${locale}/products/${slug}`}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-sm bg-[var(--text-main)] text-[var(--bg-main)] text-xs font-bold hover:opacity-90 transition-opacity flex-shrink-0"
        >
          <span>{locale === 'ar' ? 'طلب' : 'Order'}</span>
          <ArrowRight className="h-3 w-3 rtl:rotate-180" />
        </Link>
      </div>
    </article>
  );
}
