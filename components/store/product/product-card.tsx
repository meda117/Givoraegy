'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Heart, ShoppingBag, Eye, Gift, Package, ArrowRight } from 'lucide-react';
import { cn, formatPrice, calculateDiscount, t } from '@/lib/utils';
import { getPreferredProductSlug } from '@/lib/utils/short-slug';
import { imagekitPresets } from '@/lib/imagekit/service';
import { trackPixelSelectItem } from '@/lib/marketing/pixels';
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
  const slug = getPreferredProductSlug(product);
  const coverImage = product.images?.find((img) => img.isCover) || product.images?.[0];
  const hoverImage = product.images?.[1];

  const hasDiscount = product.discountedPrice && product.discountedPrice < product.basePrice;
  const discountPercent = hasDiscount
    ? calculateDiscount(product.basePrice, product.discountedPrice!)
    : 0;

  return (
    <article
      className="group relative flex flex-col justify-between bg-[var(--card-bg)] rounded-xl border border-[var(--border-color)] p-2 sm:p-3.5 shadow-xs hover:shadow-xl hover:border-[#D4AF37]/50 transition-all duration-300"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div>
        {/* Image Container */}
        <div className="relative block aspect-square overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-[var(--border-color)]/70 mb-2.5 sm:mb-3">
          {/* Main Image Link */}
          <Link
            href={`/${locale}/products/${slug}`}
            prefetch={false}
            onClick={() =>
              trackPixelSelectItem(product.mainCategory || 'Catalog', {
                id: product.id,
                name,
                price: hasDiscount ? product.discountedPrice! : product.basePrice,
                category: product.mainCategory || '',
              })
            }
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
                quality={75}
                loading="lazy"
                className="object-cover transition-transform duration-500 group-hover:scale-105"
                sizes="(max-width: 640px) 46vw, (max-width: 1024px) 32vw, 24vw"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-neutral-400 dark:text-neutral-600 gap-2">
                {product.type === 'gift_box' || product.type === 'gift-box' ? (
                  <Gift className="h-10 w-10 stroke-[1.25]" />
                ) : (
                  <Package className="h-10 w-10 stroke-[1.25]" />
                )}
                <span className="text-xs font-bold tracking-wider uppercase text-neutral-400">
                  {product.type === 'gift_box' || product.type === 'gift-box'
                    ? locale === 'ar'
                      ? 'بوكس هدايا'
                      : 'Gift Box'
                    : locale === 'ar'
                    ? 'منتج مميز'
                    : 'Featured Item'}
                </span>
              </div>
            )}
          </Link>

          {/* Single Ultra-Compact Corner Discount Pill (keeps 100% of product photo unobstructed!) */}
          {hasDiscount && (
            <div className="absolute top-1.5 start-1.5 z-10 pointer-events-none">
              <span className="inline-block w-fit bg-red-600/95 backdrop-blur-xs text-white text-[10px] sm:text-[11px] font-black px-1.5 sm:px-2 py-0.5 rounded-sm tracking-tight shadow-sm">
                -{discountPercent}%
              </span>
            </div>
          )}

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
            prefetch={false}
            className={cn(
              'hidden sm:flex absolute bottom-0 inset-x-0 py-3 text-sm font-extrabold text-center',
              'bg-black text-white dark:bg-white dark:text-black',
              'items-center justify-center gap-2 transition-all duration-200 z-10',
              isHovered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
            )}
          >
            <ShoppingBag className="h-4 w-4" />
            <span>{locale === 'ar' ? 'شوف التفاصيل واطلب' : 'View & Order'}</span>
          </Link>
        </div>

        {/* Product Details - Clean Tags Below Photo + Prominent Title */}
        <div className="flex flex-col gap-1">
          {(product.isBestSeller || product.isNewArrival) && (
            <div className="flex flex-wrap items-center gap-1 mb-0.5">
              {product.isBestSeller && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-xs bg-amber-100 text-[#6B4F08] border border-amber-400/60 dark:bg-[#D4AF37]/18 dark:text-[#F0D272] dark:border-[#D4AF37]/40 text-[9px] sm:text-[10px] font-extrabold leading-none">
                  {locale === 'ar' ? 'الأكثر طلباً' : 'Best Seller'}
                </span>
              )}
              {product.isNewArrival && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-xs bg-neutral-900/10 text-neutral-800 dark:bg-white/15 dark:text-white text-[9px] sm:text-[10px] font-extrabold leading-none">
                  {locale === 'ar' ? 'جديد' : 'New'}
                </span>
              )}
            </div>
          )}
          <Link href={`/${locale}/products/${slug}`} prefetch={false}>
            <h3 className="text-[13px] sm:text-base font-extrabold text-[var(--text-main)] hover:opacity-75 transition-opacity line-clamp-2 leading-snug tracking-tight">
              {name}
            </h3>
          </Link>
          {shortDesc && (
            <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] font-medium line-clamp-1">
              {shortDesc}
            </p>
          )}
        </div>
      </div>

      {/* Pricing & Mobile Action CTA */}
      <div className="pt-2.5 mt-2 border-t border-[var(--border-color)] flex items-center justify-between gap-1.5">
        <div className="flex flex-col min-w-0">
          {hasDiscount ? (
            <div className="flex items-baseline gap-1 flex-wrap">
              <span className="text-sm sm:text-lg font-black text-[var(--text-main)] whitespace-nowrap">
                {formatPrice(product.discountedPrice!, 'EGP', locale)}
              </span>
              <span className="text-[10px] sm:text-xs text-[var(--text-secondary)] line-through font-semibold whitespace-nowrap">
                {formatPrice(product.basePrice, 'EGP', locale)}
              </span>
            </div>
          ) : (
            <span className="text-sm sm:text-lg font-black text-[var(--text-main)] whitespace-nowrap">
              {formatPrice(product.basePrice, 'EGP', locale)}
            </span>
          )}
        </div>

        {/* Quick View / Order Link */}
        <Link
          href={`/${locale}/products/${slug}`}
          prefetch={false}
          className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-[11px] sm:text-xs font-extrabold hover:opacity-90 active:scale-[0.97] transition-all flex-shrink-0"
        >
          <span>{locale === 'ar' ? 'طلب' : 'Order'}</span>
          <ArrowRight className="h-3 w-3 rtl:rotate-180" />
        </Link>
      </div>
    </article>
  );
}
