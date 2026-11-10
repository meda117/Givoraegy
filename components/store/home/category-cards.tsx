'use client';
import Link from 'next/link';
import { ArrowRight, Gift, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Locale } from '@/types';

export function CategoryCards({ locale }: { locale: Locale }) {
  const t = useTranslations('home');

  const categories = [
    {
      id: 'gift-boxes',
      icon: Gift,
      title: t('categoryGiftBoxes'),
      desc: t('categoryGiftBoxesDesc'),
      href: `/${locale}/gift-boxes`,
      badge: locale === 'ar' ? 'الأكثر طلباً' : 'Curated',
    },
    {
      id: 'trending-gifts',
      icon: Sparkles,
      title: t('categoryTrending'),
      desc: t('categoryTrendingDesc'),
      href: `/${locale}/trending-gifts`,
      badge: locale === 'ar' ? 'تخصيص بالاسم' : 'Personalized',
    },
  ];

  return (
    <div>
      <div className="text-center max-w-xl mx-auto mb-10">
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-950 dark:text-white mb-2">
          {locale === 'ar' ? 'أقسام الهدايا' : 'Gift Collections'}
        </h2>
        <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400">
          {locale === 'ar' ? 'اختار الفئة المناسبة لهديتك وخلي الباقي علينا' : 'Explore our signature physical gift collections'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {categories.map((cat) => {
          const Icon = cat.icon;
          return (
            <Link
              key={cat.id}
              href={cat.href}
              className="group relative overflow-hidden rounded-sm p-7 sm:p-9 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#151515] hover:border-black dark:hover:border-white transition-all duration-200 flex flex-col justify-between min-h-[240px]"
            >
              <div className="flex items-start justify-between">
                <div className="w-12 h-12 rounded-sm bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-neutral-900 dark:text-white group-hover:bg-black group-hover:text-white dark:group-hover:bg-white dark:group-hover:text-black transition-colors">
                  <Icon className="h-6 w-6" />
                </div>
                <span className="text-xs font-bold tracking-wider uppercase text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-800 px-3 py-1 rounded-xs bg-white dark:bg-[#1A1A1A]">
                  {cat.badge}
                </span>
              </div>

              <div className="mt-6 space-y-2">
                <h3 className="text-xl sm:text-2xl font-bold text-neutral-950 dark:text-white group-hover:translate-x-0.5 transition-transform">
                  {cat.title}
                </h3>
                <p className="text-sm text-neutral-600 dark:text-neutral-300 max-w-md leading-relaxed">
                  {cat.desc}
                </p>
                <div className="pt-3 inline-flex items-center gap-2 text-sm font-bold text-neutral-950 dark:text-white">
                  <span>{locale === 'ar' ? 'اتسوق دلوقتي' : 'Shop Now'}</span>
                  <ArrowRight className="h-4 w-4 group-hover:translate-x-1 rtl:rotate-180 transition-transform" />
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
