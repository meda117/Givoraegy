import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import type { Locale } from '@/types';

export interface PromotionalBannerProps {
  locale: Locale;
  badge?: string;
  title?: string;
  description?: string;
  ctaText?: string;
  ctaLink?: string;
  desktopImageUrl?: string;
  mobileImageUrl?: string;
  layout?: 'full_width' | 'split';
}

export function PromotionalBanner({
  locale,
  badge,
  title,
  description,
  ctaText,
  ctaLink = '/gift-boxes',
  desktopImageUrl,
  mobileImageUrl,
  layout = 'full_width',
}: PromotionalBannerProps) {
  const isAr = locale === 'ar';

  const defaultBadge = isAr ? 'إحساس مختلف' : 'Exclusive Experience';
  const defaultTitle = isAr
    ? 'مش مجرد هدية.. دي لحظة هتفضل فاكرها'
    : 'More than a gift — an unforgettable memory';
  const defaultDesc = isAr
    ? 'بوكسات هدايا متكاملة منسقة بعناية بأعلى معايير الأناقة مع كارت إهداء بكلماتك لكل مناسبة.'
    : 'Curated luxury gift boxes crafted with high-end packaging and personalized message cards.';
  const defaultCta = isAr ? 'استكشف بوكسات الهدايا' : 'Explore Gift Boxes';

  const finalBadge = badge || defaultBadge;
  const finalTitle = title || defaultTitle;
  const finalDesc = description || defaultDesc;
  const finalCta = ctaText || defaultCta;
  const targetHref = ctaLink.startsWith('/') ? `/${locale}${ctaLink}` : ctaLink;

  if (layout === 'split' && desktopImageUrl) {
    return (
      <section className="bg-neutral-950 text-white dark:bg-[#0A0A0A] py-12 px-4 sm:px-6 relative border-y border-neutral-900 overflow-hidden">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div className="relative aspect-[16/10] sm:aspect-[4/3] w-full rounded-sm overflow-hidden bg-neutral-900 border border-neutral-800">
            <Image
              src={desktopImageUrl}
              alt={finalTitle}
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 50vw"
            />
          </div>
          <div className="space-y-5 text-start">
            <span className="text-[11px] font-semibold tracking-widest uppercase text-neutral-400">
              {finalBadge}
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white leading-snug tracking-tight">
              {finalTitle}
            </h2>
            <p className="text-neutral-400 text-sm sm:text-base leading-relaxed">
              {finalDesc}
            </p>
            <div className="pt-2">
              <Link
                href={targetHref}
                className="inline-flex items-center gap-2 px-8 py-3.5 bg-white text-black hover:bg-neutral-200 transition-colors text-xs font-semibold tracking-widest uppercase rounded-xs"
              >
                <span>{finalCta}</span>
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-black text-white dark:bg-[#0A0A0A] py-20 px-4 sm:px-6 relative border-y border-neutral-900 overflow-hidden">
      {desktopImageUrl && (
        <div className="absolute inset-0 z-0 opacity-25">
          <Image
            src={desktopImageUrl}
            alt={finalTitle}
            fill
            className="object-cover hidden sm:block"
            priority={false}
          />
          {mobileImageUrl && (
            <Image
              src={mobileImageUrl}
              alt={finalTitle}
              fill
              className="object-cover sm:hidden"
              priority={false}
            />
          )}
          <div className="absolute inset-0 bg-black/75" />
        </div>
      )}

      <div className="relative z-10 max-w-4xl mx-auto text-center space-y-6">
        <span className="text-[11px] font-semibold tracking-widest uppercase text-neutral-400">
          {finalBadge}
        </span>
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-white leading-snug tracking-tight">
          {finalTitle}
        </h2>
        <p className="text-neutral-400 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
          {finalDesc}
        </p>
        <div className="pt-2">
          <Link
            href={targetHref}
            className="inline-flex items-center gap-2 px-8 py-3.5 bg-white text-black hover:bg-neutral-200 transition-colors text-xs font-semibold tracking-widest uppercase rounded-xs"
          >
            <span>{finalCta}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </Link>
        </div>
      </div>
    </section>
  );
}
