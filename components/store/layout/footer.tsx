'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Phone, Mail, MapPin, ShieldCheck, Truck, Award } from 'lucide-react';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import type { MainCategoryConfig } from '@/types';
import { useTranslations } from 'next-intl';

// Warm Egyptian colloquial defaults — used when Firestore hasn't loaded yet
const PAGE_DEFAULTS: Record<string, { ar: string; en: string }> = {
  'about-us':            { ar: 'احنا مين؟ قصة جيفورا',      en: 'About Givora' },
  'privacy-policy':      { ar: 'خصوصيتك وأمان بياناتك',      en: 'Privacy Policy' },
  'shipping-policy':     { ar: 'الشحن والتوصيل',              en: 'Shipping & Delivery' },
  'returns-policy':      { ar: 'الاستبدال والضمان',           en: 'Returns & Guarantee' },
  'terms-and-conditions':{ ar: 'الشروط والأحكام',             en: 'Terms & Conditions' },
  'faq':                 { ar: 'أسئلة كتير بتتسأل',           en: 'FAQ' },
};

interface StoreFooterProps {
  initialGlobal?: {
    whatsapp?: string;
    contactPhone?: string;
    contactEmail?: string;
    facebookUrl?: string;
    instagramUrl?: string;
    tiktokUrl?: string;
  } | null;
  initialCategories?: MainCategoryConfig[];
}

export function StoreFooter({ initialGlobal, initialCategories }: StoreFooterProps = {}) {
  const t = useTranslations();
  const pathname = usePathname();
  const locale = pathname.startsWith('/en') ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const [socialSettings, setSocialSettings] = useState({
    whatsapp: initialGlobal?.whatsapp || '01026027582',
    contactPhone: initialGlobal?.contactPhone || initialGlobal?.whatsapp || '01026027582',
    contactEmail: initialGlobal?.contactEmail || 'care@givora.com',
    facebookUrl: initialGlobal?.facebookUrl || '',
    instagramUrl: initialGlobal?.instagramUrl || '',
    tiktokUrl: initialGlobal?.tiktokUrl || '',
  });

  // Dynamic page names from /admin/pages
  const [pageNames, setPageNames] = useState<Record<string, { ar: string; en: string }>>(PAGE_DEFAULTS);
  // Dynamic main categories from /admin/categories
  const [mainCategories, setMainCategories] = useState<MainCategoryConfig[]>(
    initialCategories && initialCategories.length > 0 ? initialCategories : DEFAULT_MAIN_CATEGORIES
  );

  useEffect(() => {
    if (initialCategories && initialCategories.length > 0) return;
    let cancelled = false;
    getMainCategories().then((cats) => {
      if (!cancelled) {
        const visible = cats.filter((c) => c.isVisible !== false);
        if (visible.length > 0) setMainCategories(visible);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialCategories]);

  useEffect(() => {
    let cancelled = false;
    if (!initialGlobal) {
      getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'))
        .then((snap) => {
          if (cancelled || !snap.exists()) return;
          const data = snap.data();
          setSocialSettings({
            whatsapp: data.whatsapp || '01026027582',
            contactPhone: data.contactPhone || data.whatsapp || '01026027582',
            contactEmail: data.contactEmail || 'care@givora.com',
            facebookUrl: data.facebookUrl || '',
            instagramUrl: data.instagramUrl || '',
            tiktokUrl: data.tiktokUrl || '',
          });
        })
        .catch(() => {});
    }

    // Defer non-critical footer custom page titles until after initial paint settles
    const timer = setTimeout(async () => {
      if (cancelled) return;
      try {
        const pagesSnap = await getDocs(collection(db, COLLECTIONS.WEBSITE_PAGES));
        if (!cancelled && !pagesSnap.empty) {
          const loaded: Record<string, { ar: string; en: string }> = {};
          pagesSnap.forEach((d) => {
            const data = d.data();
            if (data.nameAr || data.nameEn) {
              loaded[d.id] = {
                ar: data.nameAr || PAGE_DEFAULTS[d.id]?.ar || d.id,
                en: data.nameEn || PAGE_DEFAULTS[d.id]?.en || d.id,
              };
            }
          });
          setPageNames((prev) => ({ ...prev, ...loaded }));
        }
      } catch {}
    }, 3000);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [initialGlobal]);

  // Helper: get the display name for a page by its slug
  const pageName = (slug: string) =>
    isAr
      ? (pageNames[slug]?.ar ?? PAGE_DEFAULTS[slug]?.ar ?? slug)
      : (pageNames[slug]?.en ?? PAGE_DEFAULTS[slug]?.en ?? slug);

  // Format WhatsApp Link
  const rawWa = socialSettings.whatsapp.trim();
  const cleanWaDigits = rawWa.replace(/\D/g, '');
  const waFormatted = cleanWaDigits.startsWith('0')
    ? '2' + cleanWaDigits
    : cleanWaDigits.startsWith('2')
    ? cleanWaDigits
    : '20' + cleanWaDigits;
  const waHref = rawWa.startsWith('http') ? rawWa : `https://wa.me/${waFormatted || '201026027582'}`;

  // Social Links List
  const socialPlatforms = [
    {
      name: isAr ? 'واتساب' : 'WhatsApp',
      handle: socialSettings.whatsapp || '01026027582',
      href: waHref,
      colorClass: 'hover:text-emerald-400 hover:border-emerald-500/40',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
        </svg>
      ),
    },
    {
      name: isAr ? 'انستجرام' : 'Instagram',
      handle: socialSettings.instagramUrl ? '@givora.eg' : '@givora.eg',
      href: socialSettings.instagramUrl || 'https://instagram.com/givora.eg',
      colorClass: 'hover:text-rose-400 hover:border-rose-500/40',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
          <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
        </svg>
      ),
    },
    {
      name: isAr ? 'فيسبوك' : 'Facebook',
      handle: socialSettings.facebookUrl ? 'Givora Egypt' : 'Givora Egypt',
      href: socialSettings.facebookUrl || 'https://facebook.com/givora.eg',
      colorClass: 'hover:text-blue-400 hover:border-blue-500/40',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
        </svg>
      ),
    },
    {
      name: isAr ? 'تيك توك' : 'TikTok',
      handle: socialSettings.tiktokUrl ? '@givora.eg' : '@givora.eg',
      href: socialSettings.tiktokUrl || 'https://tiktok.com/@givora.eg',
      colorClass: 'hover:text-cyan-300 hover:border-cyan-400/40',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
          <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
        </svg>
      ),
    },
  ];

  return (
    <footer className="bg-black text-neutral-300 dark:bg-[#080808] dark:text-neutral-400 mt-24 border-t border-neutral-900">
      {/* Top Trust Banner */}
      <div className="border-b border-neutral-900/80 bg-neutral-950/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-center sm:text-start">
            <div className="flex items-center justify-center sm:justify-start gap-3">
              <div className="w-10 h-10 rounded-full bg-neutral-900 flex items-center justify-center text-amber-400 shrink-0 border border-neutral-800">
                <Award className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-white tracking-wide">
                  {isAr ? 'منتجات تريندي وبوكسات شيك' : 'Trendy Finds & Curated Boxes'}
                </p>
                <p className="text-[11px] text-neutral-500">
                  {isAr ? 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي وبوكسات الهدايا' : 'Wide, curated selection of trendy products & gift boxes'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-center sm:justify-start gap-3">
              <div className="w-10 h-10 rounded-full bg-neutral-900 flex items-center justify-center text-blue-400 shrink-0 border border-neutral-800">
                <Truck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-white tracking-wide">
                  {isAr ? 'بنوصل لكل محافظات مصر' : 'Express Delivery in Egypt'}
                </p>
                <p className="text-[11px] text-neutral-500">
                  {isAr ? 'توصيل سريع وآمن للقاهرة والجيزة وإسكندرية وكل المحافظات' : 'Fast and reliable delivery across Egypt'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-center sm:justify-start gap-3">
              <div className="w-10 h-10 rounded-full bg-neutral-900 flex items-center justify-center text-emerald-400 shrink-0 border border-neutral-800">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-white tracking-wide">
                  {isAr ? 'خصوصية كاملة وضمان حقك' : 'Discreet Gifting & Guarantee'}
                </p>
                <p className="text-[11px] text-neutral-500">
                  {isAr ? 'تقدر تخفي السعر لو هتبعتها هدية، وضمان استبدال فوري لأي مشكلة' : 'Hide prices toggle & 100% defect guarantee'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Links */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Col 1: Brand & Identity */}
          <div className="lg:col-span-1 space-y-4">
            <div>
              <span
                style={{
                  fontFamily: "'Cormorant Garamond', Georgia, serif",
                  fontWeight: 600,
                  letterSpacing: '0.22em',
                  fontSize: '1.45em',
                  lineHeight: 1,
                }}
                className="text-white tracking-widest uppercase"
              >
                GIVORA
              </span>
              <p className="text-[11px] text-neutral-500 tracking-wider mt-0.5 uppercase">
                {isAr ? 'متجر المنتجات التريندي وبوكسات الهدايا' : 'Trendy Lifestyle & Gift Boxes Store'}
              </p>
            </div>

            <p className="text-xs text-neutral-400 leading-relaxed">
              {isAr
                ? 'جيفورا متجر مصري عصري يجمعلك تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة، بالإضافة لقسم خاص ببوكسات الهدايا المتنسقة، بتغليف شيك وتوصيل سريع لكل مصر.'
                : 'Givora is a modern Egyptian online store offering a wide, ever-evolving collection of trendy products—plus a signature gift boxes section—delivered fast across Egypt.'}
            </p>

            <div className="text-[11px] text-neutral-500 space-y-1.5 pt-2 border-t border-neutral-900">
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-neutral-600 shrink-0" />
                <span>{isAr ? 'القاهرة، جمهورية مصر العربية' : 'Cairo, Egypt'}</span>
              </div>
            </div>
          </div>

          {/* Col 2: Dynamic Shop & Store Categories */}
          <div>
            <h4 className="text-xs font-bold text-white mb-4 tracking-wider uppercase flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-600" />
              <span>{isAr ? 'أقسام المتجر' : 'Shop Categories'}</span>
            </h4>
            <ul className="space-y-3 text-xs">
              {mainCategories.map((cat) => (
                <li key={cat.id}>
                  <Link href={`/${locale}/${cat.slug || cat.id}`} className="hover:text-white transition-colors block">
                    {cat.name?.[locale as 'ar' | 'en'] || cat.name?.ar || cat.name?.en}
                  </Link>
                </li>
              ))}
              <li>
                <Link href={`/${locale}/search`} className="hover:text-white transition-colors block">
                  {isAr ? 'ابحث في كل المنتجات' : 'Search All Products'}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/cart`} className="hover:text-white transition-colors block">
                  {isAr ? 'سلة المشتريات' : 'Shopping Cart'}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/account`} className="hover:text-white transition-colors block">
                  {isAr ? 'حسابي ومتابعة الطلبات' : 'My Account & Orders'}
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Legal & Customer Service Policies — names come from /admin/pages */}
          <div>
            <h4 className="text-xs font-bold text-white mb-4 tracking-wider uppercase flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-600" />
              <span>{isAr ? 'سياسات وخدمات العملاء' : 'Customer Care & Policies'}</span>
            </h4>
            <ul className="space-y-3 text-xs">
              <li>
                <Link
                  href={`/${locale}/track-order`}
                  className="text-white font-bold hover:text-amber-300 transition-colors inline-flex items-center gap-1.5"
                >
                  <Truck className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span>{isAr ? 'تتبع طلبك' : 'Track Your Order'}</span>
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/about-us`} className="hover:text-white transition-colors block">
                  {pageName('about-us')}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/privacy-policy`} className="hover:text-white transition-colors block">
                  {pageName('privacy-policy')}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/shipping-policy`} className="hover:text-white transition-colors block">
                  {pageName('shipping-policy')}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/returns-policy`} className="hover:text-white transition-colors block">
                  {pageName('returns-policy')}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/terms-and-conditions`} className="hover:text-white transition-colors block">
                  {pageName('terms-and-conditions')}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/faq`} className="hover:text-white transition-colors block">
                  {pageName('faq')}
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Contact & Social Media Description (كما طلب العميل كوصف قسم مش مجرد زر) */}
          <div>
            <h4 className="text-xs font-bold text-white mb-3 tracking-wider uppercase flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-600" />
              <span>{isAr ? 'تواصل معنا' : 'Contact Us'}</span>
            </h4>

            {/* Description Paragraph as requested */}
            <p className="text-xs text-neutral-400 leading-relaxed mb-4">
              {isAr
                ? 'فريق خدمة عملاء جيفورا متاح يومياً لتجهيز مفاجآتكم الخاصة، متابعة خط سير شحناتكم، والرد على أي استفسار بكل حب واهتمام.'
                : 'The Givora concierge is at your service daily to craft your gift surprises, track your shipments, and answer your inquiries.'}
            </p>

            {/* Direct Contact Numbers */}
            <div className="space-y-2 mb-5 text-xs">
              {socialSettings.contactPhone && (
                <a
                  href={`tel:${socialSettings.contactPhone}`}
                  className="flex items-center gap-2 text-neutral-300 hover:text-white transition-colors group"
                >
                  <Phone className="h-3.5 w-3.5 text-neutral-500 group-hover:text-white shrink-0" />
                  <span className="font-mono text-[11px] dir-ltr">{socialSettings.contactPhone}</span>
                </a>
              )}
              {socialSettings.contactEmail && (
                <a
                  href={`mailto:${socialSettings.contactEmail}`}
                  className="flex items-center gap-2 text-neutral-300 hover:text-white transition-colors group"
                >
                  <Mail className="h-3.5 w-3.5 text-neutral-500 group-hover:text-white shrink-0" />
                  <span className="text-[11px] dir-ltr">{socialSettings.contactEmail}</span>
                </a>
              )}
            </div>

            {/* Social Media Platforms List with Authentic Icons */}
            <div className="space-y-1.5 border-t border-neutral-900 pt-3">
              <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block mb-2">
                {isAr ? 'تابعونا وتواصلوا معنا عبر:' : 'Connect on Social Media:'}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {socialPlatforms.map((platform) => (
                  <a
                    key={platform.name}
                    href={platform.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-2 p-2 rounded-xs border border-neutral-900 bg-neutral-950/80 text-neutral-400 text-xs transition-all ${platform.colorClass}`}
                    title={platform.name}
                  >
                    {platform.icon}
                    <span className="font-medium text-[11px]">{platform.name}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Rights & Authentic Payment Methods */}
        <div className="border-t border-neutral-900 mt-12 pt-8 pb-20 md:pb-0 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <p>
              &copy; {new Date().getFullYear()} Givora. {isAr ? 'جميع الحقوق محفوظة' : 'All rights reserved'}.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-bold">
              <span className="px-2 py-0.5 rounded-xs border border-neutral-800 bg-neutral-950 text-neutral-300">
                InstaPay
              </span>
              <span className="px-2 py-0.5 rounded-xs border border-neutral-800 bg-neutral-950 text-neutral-300">
                {isAr ? 'المحافظ الإلكترونية' : 'E-Wallets'}
              </span>
              <span className="px-2 py-0.5 rounded-xs border border-neutral-800 bg-neutral-950 text-neutral-300">
                {isAr ? 'الدفع عند الاستلام' : 'Cash on Delivery'}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-neutral-500">
            <span>{isAr ? 'صُنع بكل حب في مصر 🇪🇬' : 'Crafted with love in Egypt'}</span>
            <span>•</span>
            <Link href={`/${locale}/privacy-policy`} className="hover:text-neutral-300">
              {isAr ? 'الخصوصية' : 'Privacy'}
            </Link>
            <span>•</span>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new Event('givora-open-consent'));
                }
              }}
              className="hover:text-neutral-300 cursor-pointer"
            >
              {isAr ? 'إعدادات الكوكيز' : 'Cookie Preferences'}
            </button>
            <span>•</span>
            <Link href={`/${locale}/terms-and-conditions`} className="hover:text-neutral-300">
              {isAr ? 'الشروط' : 'Terms'}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
