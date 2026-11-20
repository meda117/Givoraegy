'use client';
import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Truck,
  RotateCcw,
  FileText,
  HelpCircle,
  Phone,
  Mail,
  MessageCircle,
  Sparkles,
  ChevronDown,
  CheckCircle2,
  Lock,
  Search,
  ExternalLink,
  Clock,
  MapPin,
  Heart,
  Gift,
  Package,
  Layers,
  Sparkle,
} from 'lucide-react';
import { formatPrice } from '@/lib/utils';
import type { Locale } from '@/types';

export type InfoPageSlug =
  | 'about-us'
  | 'privacy-policy'
  | 'shipping-policy'
  | 'returns-policy'
  | 'terms-and-conditions'
  | 'faq'
  | 'contact-us';

interface InfoPageClientProps {
  pageKey: InfoPageSlug;
  locale: Locale;
  customTitleAr?: string;
  customTitleEn?: string;
  customSubtitleAr?: string;
  customSubtitleEn?: string;
  customContentAr?: string;
  customContentEn?: string;
  shippingSettings?: {
    freeShippingEnabled: boolean;
    freeShippingThreshold: number;
  };
  storeSettings: {
    whatsapp: string;
    contactPhone: string;
    contactEmail: string;
    facebookUrl?: string;
    instagramUrl?: string;
    tiktokUrl?: string;
    siteNameAr: string;
    siteNameEn: string;
  };
}

export function InfoPageClient({
  pageKey,
  locale,
  customTitleAr,
  customTitleEn,
  customSubtitleAr,
  customSubtitleEn,
  customContentAr,
  customContentEn,
  shippingSettings = { freeShippingEnabled: false, freeShippingThreshold: 1000 },
  storeSettings,
}: InfoPageClientProps) {
  const isAr = locale === 'ar';
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [faqCategory, setFaqCategory] = useState<'all' | 'boxes' | 'shipping' | 'payment' | 'guarantee'>('all');
  const [faqSearch, setFaqSearch] = useState('');

  // Clean WhatsApp phone
  const rawWa = storeSettings.whatsapp.trim();
  const cleanWaDigits = rawWa.replace(/\D/g, '');
  const waFormatted = cleanWaDigits.startsWith('0')
    ? '2' + cleanWaDigits
    : cleanWaDigits.startsWith('2')
    ? cleanWaDigits
    : '20' + cleanWaDigits;
  const waHref = rawWa.startsWith('http') ? rawWa : `https://wa.me/${waFormatted || '201026027582'}`;

  // Social Links List
  const socialList = [
    {
      name: isAr ? 'واتساب' : 'WhatsApp',
      href: waHref,
      handle: storeSettings.whatsapp,
      color: 'hover:text-emerald-400',
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
        </svg>
      ),
    },
    {
      name: isAr ? 'انستجرام' : 'Instagram',
      href: storeSettings.instagramUrl || 'https://instagram.com/givora.eg',
      handle: '@givora.eg',
      color: 'hover:text-rose-400',
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
          <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
        </svg>
      ),
    },
    {
      name: isAr ? 'فيسبوك' : 'Facebook',
      href: storeSettings.facebookUrl || 'https://facebook.com/givora.eg',
      handle: 'Givora Egypt',
      color: 'hover:text-blue-400',
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
        </svg>
      ),
    },
    {
      name: isAr ? 'تيك توك' : 'TikTok',
      href: storeSettings.tiktokUrl || 'https://tiktok.com/@givora.eg',
      handle: '@givora.eg',
      color: 'hover:text-cyan-300',
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
          <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
        </svg>
      ),
    },
  ];

  // Comprehensive FAQ Database covering all store product categories and services
  const FAQ_ITEMS = [
    {
      cat: 'boxes',
      q: {
        ar: 'ما هي أنواع وتشكيلات الهدايا المتاحة في جيفورا؟',
        en: 'What types and collections of gifts are available at Givora?',
      },
      a: {
        ar: 'نقدم في جيفورا تشكيلة شاملة ومتنوعة تلبي كافة الأذواق والمناسبات: بوكسات هدايا متكاملة ومنسقة، هدايا جاهزة للشحن الفوري، إكسسوارات عصرية وتريندي، عطور وساعات، بالإضافة إلى إمكانية التخصيص الراقي ونقش الأسماء والعبارات الخاصة وتجارب الهدايا الرقمية.',
        en: 'At Givora, we offer an expansive luxury selection: curated multi-item gift boxes, ready-to-ship gifts, trending accessories, elegant watches, perfumes, along with bespoke personalization options and digital memory experiences.',
      },
    },
    {
      cat: 'boxes',
      q: {
        ar: 'هل جميع المنتجات جاهزة للشحن الفوري أم تحتاج وقتاً للتجهيز؟',
        en: 'Are all products ready for immediate shipping or do they require preparation?',
      },
      a: {
        ar: 'نوفر مجموعات واسعة من الهدايا والبوكسات والإكسسوارات الجاهزة في المخزون والتي يتم شحنها فوراً خلال 24 ساعة من تأكيد الطلب. أما المنتجات التي تتطلب تخصيصاً خاصاً بالاسم أو تنسيقاً مخصصاً، فيتم تجهيزها بعناية فائقة خلال 24 إلى 48 ساعة فقط.',
        en: 'We maintain a wide collection of ready-to-ship gifts and accessories that dispatch immediately within 24 hours. Custom curated gifts with personalization are handcrafted within 24-48 business hours.',
      },
    },
    {
      cat: 'boxes',
      q: {
        ar: 'هل يمكن إرسال الهدية مباشرة للمستلم بدون معرفة السعر؟',
        en: 'Can I send the gift directly to the recipient without showing prices?',
      },
      a: {
        ar: 'بالتأكيد! نوفر خيار "إخفاء السعر عن المستلم" عند إتمام الطلب. نقوم بتغليف هديتك بأسلوب ملكي فاخر وإرفاق كارت الإهداء الأنيق مع رسالتك الخاصة، دون وضع أي فواتير سعرية أو إشعارات مالية داخل الطرد، ويتواصل المندوب بلباقة مع المستلم لتسليمه المفاجأة.',
        en: 'Absolutely! Enable the "Hide Price" toggle at checkout. We package your gift in luxury presentation, include your handwritten-style gift card, and exclude all financial documentation from the parcel.',
      },
    },
    {
      cat: 'shipping',
      q: {
        ar: 'كم يستغرق شحن وتوصيل الهدايا؟ وهل تغطون جميع محافظات مصر؟',
        en: 'How long does delivery take? Do you cover all Egyptian governorates?',
      },
      a: {
        ar: `نغطي جميع محافظات مصر الـ 27 بلا استثناء. يستغرق التوصيل من 1 إلى 2 يوم عمل للقاهرة والجيزة والإسكندرية، ومن 2 إلى 4 أيام عمل لباقي المحافظات. ${
          shippingSettings.freeShippingEnabled
            ? `كما أن الشحن مجاني تماماً لأي طلب بقيمة ${formatPrice(shippingSettings.freeShippingThreshold, 'EGP', locale)} فأكثر.`
            : 'ونوفر أسعار شحن مخفضة ومحددة بدقة لكل محافظة.'
        }`,
        en: `We deliver to all 27 governorates in Egypt. Delivery takes 1-2 business days for Cairo, Giza, and Alexandria, and 2-4 business days for other governorates. ${
          shippingSettings.freeShippingEnabled
            ? `Free shipping is automatically applied to orders over ${formatPrice(shippingSettings.freeShippingThreshold, 'EGP', locale)}.`
            : 'We offer fixed, competitive shipping rates for all destinations.'
        }`,
      },
    },
    {
      cat: 'payment',
      q: {
        ar: 'ما هي طرق الدفع المتاحة؟ ولماذا يُطلب عربون شحن في الدفع عند الاستلام؟',
        en: 'What payment methods are supported? Why is an advance shipping fee required for COD?',
      },
      a: {
        ar: 'ندعم الدفع عند الاستلام، والتحويل الفوري عبر تطبيق إنستاباي (InstaPay)، وجميع المحافظ الإلكترونية المصرية (Vodafone Cash، Orange Money، Etisalat Cash، WE Pay). في حالة الدفع عند الاستلام، يُطلب سداد رسوم الشحن مسبقاً لجدية تأكيد الحجز، ويتم خصم هذا المبلغ بالكامل من الإجمالي المتبقي للمندوب عند الاستلام.',
        en: 'We accept Cash on Delivery, InstaPay instant transfers, and all Egyptian mobile wallets. For Cash on Delivery, prepayment of the shipping fee is required to confirm reservation seriousness, which is deducted in full from the balance due upon delivery.',
      },
    },
    {
      cat: 'guarantee',
      q: {
        ar: 'ما هو ضمان جيفورا للجودة وسياسة الاسترجاع والاستبدال؟',
        en: 'What is the Givora Quality Guarantee and Returns Policy?',
      },
      a: {
        ar: 'حقك محفوظ بالكامل مع جيفورا: المنتجات الجاهزة تخضع لحق الاسترجاع والاستبدال خلال 14 يوماً وفق قانون حماية المستهلك المصري بشرط بقائها بحالتها الأصلية غير المستخدمة. أما المنتجات المجهزة خصيصاً، ففي حال وجود أي عيب مصنعي أو خطأ تنفيذي أو تلف أثناء الشحن، نقوم باستبدالها فوراً ومجاناً 100% مع تحمل مصاريف الشحن بالكامل أو رد أموالكم خلال 24 ساعة.',
        en: 'Your rights are protected: Standard ready gifts are eligible for return/exchange within 14 days under consumer protection law. For custom items, any manufacturing flaw, execution error, or transit damage is resolved with an immediate 100% free replacement or refund within 24 hours.',
      },
    },
  ];

  // Filtered FAQ list
  const filteredFaqs = useMemo(() => {
    return FAQ_ITEMS.filter((item) => {
      const matchCat = faqCategory === 'all' || item.cat === faqCategory;
      const qText = item.q[locale].toLowerCase();
      const aText = item.a[locale].toLowerCase();
      const matchSearch =
        !faqSearch.trim() || qText.includes(faqSearch.toLowerCase()) || aText.includes(faqSearch.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [faqCategory, faqSearch, locale, shippingSettings]);

  // Page Header Titles & Descriptions
  const pageMeta: Record<
    InfoPageSlug,
    { title: { ar: string; en: string }; subtitle: { ar: string; en: string }; icon: any; badge: { ar: string; en: string } }
  > = {
    'about-us': {
      title: { ar: 'عن جيفورا وقصة البراند', en: 'About Givora & Our Story' },
      subtitle: {
        ar: 'دار الهدايا الفاخرة وتنسيق المشاعر واللحظات الاستثنائية في مصر',
        en: 'The Egyptian house of luxury gifting, curated sentiments, and memorable moments',
      },
      icon: Sparkles,
      badge: { ar: 'قصة البراند', en: 'Brand Story' },
    },
    'privacy-policy': {
      title: { ar: 'سياسة الخصوصية وأمان البيانات', en: 'Privacy & Data Protection Policy' },
      subtitle: {
        ar: 'التزام تام بأعلى معايير السرية التامة وحماية بياناتك وصورك التذكارية',
        en: 'Committed to complete confidentiality and data protection',
      },
      icon: Lock,
      badge: { ar: 'سرية وأمان 100%', en: '100% Confidential' },
    },
    'shipping-policy': {
      title: { ar: 'سياسة الشحن والتوصيل في مصر', en: 'Shipping & Delivery in Egypt' },
      subtitle: {
        ar: 'توصيل موثوق وسريع يغطي جميع محافظات جمهورية مصر العربية الـ 27',
        en: 'Reliable express delivery covering all 27 Egyptian governorates',
      },
      icon: Truck,
      badge: { ar: 'تغطية شاملة', en: 'Nationwide Delivery' },
    },
    'returns-policy': {
      title: { ar: 'سياسة الاسترجاع والاستبدال والضمان', en: 'Returns, Refunds & Golden Guarantee' },
      subtitle: {
        ar: 'ضمان جيفورا الذهبي: حقك مضمون 100% ورضاك هو غايتنا الأولى',
        en: 'Givora Golden Guarantee: 100% peace of mind with instant replacement for any flaw',
      },
      icon: RotateCcw,
      badge: { ar: 'الضمان الذهبي', en: 'Golden Guarantee' },
    },
    'terms-and-conditions': {
      title: { ar: 'الشروط والأحكام العامة', en: 'General Terms & Conditions' },
      subtitle: {
        ar: 'المعايير والبنود المنظمة لتجربة تسوق راقية وعادلة تضمن حقوق العميل والمتجر',
        en: 'Clear and transparent terms ensuring fair, transparent, and luxury e-commerce',
      },
      icon: FileText,
      badge: { ar: 'معايير التعامل', en: 'Terms of Service' },
    },
    'faq': {
      title: { ar: 'الأسئلة الشائعة والأجوبة', en: 'Frequently Asked Questions' },
      subtitle: {
        ar: 'إجابات وافية وشاملة عن كل ما يخص الهدايا، البوكسات، الشحن، الدفع، والضمان',
        en: 'Comprehensive answers to all questions regarding ordering, products, delivery, and warranty',
      },
      icon: HelpCircle,
      badge: { ar: 'دليل العملاء', en: 'Customer Guide' },
    },
    'contact-us': {
      title: { ar: 'تواصل معنا وخدمة العملاء', en: 'Contact Concierge & Customer Care' },
      subtitle: {
        ar: 'فريق كونسيرج جيفورا متاح يومياً لمساعدتك في اختيار وتجهيز هديتك المثالية',
        en: 'Our dedicated team is available daily to assist your gifting inquiries',
      },
      icon: Phone,
      badge: { ar: 'دعم مباشر', en: 'Direct Concierge' },
    },
  };

  const meta = pageMeta[pageKey];
  const IconComponent = meta.icon;

  // Resolve dynamic titles and subtitles configured in CMS
  const activeTitle =
    (isAr ? customTitleAr : customTitleEn) || customTitleAr || meta.title[locale];
  const activeSubtitle =
    (isAr ? customSubtitleAr : customSubtitleEn) || customSubtitleAr || meta.subtitle[locale];
  const activeContent = isAr ? customContentAr : (customContentEn || customContentAr);

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] py-12 px-4 sm:px-6 lg:px-8">
      {/* Container */}
      <div className="max-w-4xl mx-auto space-y-10">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <Link href={`/${locale}`} className="hover:text-[var(--text-main)] transition-colors">
            {isAr ? 'الرئيسية' : 'Home'}
          </Link>
          <span>/</span>
          <span className="font-semibold text-[var(--text-main)]">{activeTitle}</span>
        </nav>

        {/* Hero Banner Header */}
        <div className="relative rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] p-6 sm:p-10 shadow-xs overflow-hidden">
          {/* Subtle Decorative Backdrop */}
          <div className="absolute top-0 end-0 -mt-8 -me-8 w-36 h-36 rounded-full bg-neutral-200/50 dark:bg-neutral-800/40 blur-2xl pointer-events-none" />

          <div className="relative z-10 flex flex-col items-center text-center max-w-2xl mx-auto space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] text-xs font-semibold text-[var(--text-secondary)]">
              <IconComponent className="h-3.5 w-3.5 text-neutral-800 dark:text-neutral-200" />
              <span>{meta.badge[locale]}</span>
            </div>

            <h1
              className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-main)]"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
            >
              {activeTitle}
            </h1>

            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {activeSubtitle}
            </p>

            <div className="pt-2 text-[11px] text-[var(--text-secondary)] flex items-center gap-2">
              <Clock className="h-3 w-3" />
              <span>{isAr ? 'آخر تحديث: نوفمبر 2026' : 'Last Updated: November 2026'}</span>
            </div>
          </div>
        </div>

        {/* Custom Content Section if configured by Admin in CMS */}
        {activeContent && (
          <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-neutral-800 dark:text-neutral-200 uppercase tracking-wider pb-3 border-b border-[var(--border-color)]">
              <Sparkle className="h-4 w-4 text-amber-500" />
              <span>{isAr ? 'بيان ومحتوى الصفحة الرسمي' : 'Official Page Content'}</span>
            </div>
            <div className="text-xs sm:text-sm text-[var(--text-main)] leading-relaxed whitespace-pre-line space-y-2">
              {activeContent}
            </div>
          </div>
        )}

        {/* PAGE 1: ABOUT US */}
        {pageKey === 'about-us' && (
          <div className="space-y-8 text-xs sm:text-sm leading-relaxed">
            {/* Story */}
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-4 shadow-xs">
              <h2 className="text-base sm:text-lg font-bold text-[var(--text-main)] flex items-center gap-2">
                <Heart className="h-5 w-5 text-rose-500" />
                <span>{isAr ? 'فلسفة جيفورا: هدايا تليق بأغلى من في حياتك' : 'The Givora Philosophy'}</span>
              </h2>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {isAr
                  ? 'انطلقت جيفورا (Givora) من رؤية متكاملة لصناعة تجارب الإهداء في مصر. نؤمن بأن الهدية ليست مجرد منتج يُشترى، بل هي ترجمة صادقة لمشاعر التقدير والمحبة ووسيلة لتخليد اللحظات الاستثنائية.'
                  : 'Givora was founded on a vision to elevate gifting experiences in Egypt. We believe a gift is more than a product—it is an authentic statement of affection, gratitude, and lasting memories.'}
              </p>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {isAr
                  ? 'لذلك نوفر تشكيلة فريدة تتنوع بين بوكسات الهدايا المنسقة بعناية فائقة، والهدايا الجاهزة للشحن الفوري، والإكسسوارات الأنيقة، إلى جانب خيارات التخصيص الراقي ونقش الأسماء والعبارات التذكارية، وتجارب الهدايا الرقمية التي تصنع مفاجأة مبهرة.'
                  : 'We curate a rich selection spanning meticulously coordinated gift boxes, ready-to-ship luxury gifts, trending accessories, as well as bespoke personalized engravings and innovative digital gifting experiences.'}
              </p>
            </div>

            {/* 4 Pillars Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2">
                <div className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-[var(--text-main)] mb-2 font-bold">
                  1
                </div>
                <h3 className="font-bold text-sm text-[var(--text-main)]">
                  {isAr ? 'تنوع راقٍ يلبي كافة المناسبات' : 'Curated Diverse Collections'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr
                    ? 'من البوكسات المتكاملة إلى الهدايا الفردية والإكسسوارات الجاهزة والمخصصة، خيارات مصممة لتبهر من تحب.'
                    : 'From comprehensive gift sets to standalone accessories, each piece is designed to delight.'}
                </p>
              </div>

              <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2">
                <div className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-[var(--text-main)] mb-2 font-bold">
                  2
                </div>
                <h3 className="font-bold text-sm text-[var(--text-main)]">
                  {isAr ? 'فن التغليف وتجربة فتح الهدية' : 'Signature Unboxing Experience'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr
                    ? 'اهتمام استثنائي بالتفاصيل: علب مخملية، أشرطة ساتان، وكروت إهداء أنيقة تمنح لحظة الفتح فخامة لا تُنسى.'
                    : 'Exquisite attention to presentation with signature boxes, satin ribbons, and personalized cards.'}
                </p>
              </div>

              <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2">
                <div className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-[var(--text-main)] mb-2 font-bold">
                  3
                </div>
                <h3 className="font-bold text-sm text-[var(--text-main)]">
                  {isAr ? 'السرية التامة وإخفاء الأسعار' : 'Discreet Gifting & Secrecy'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr
                    ? 'إمكانية إرسال الهدية مباشرة لباب المستلم خالية من أي فواتير أو إشارات مالية مع كارت إهداء خاص بك.'
                    : 'Ship directly to recipients with zero financial paperwork, presenting it purely as a surprise.'}
                </p>
              </div>

              <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2">
                <div className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-[var(--text-main)] mb-2 font-bold">
                  4
                </div>
                <h3 className="font-bold text-sm text-[var(--text-main)]">
                  {isAr ? 'سرعة التوصيل لجميع المحافظات' : 'Express Nationwide Shipping'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr
                    ? 'شحن سريع ومحمي يغطي 27 محافظة في مصر مع متابعة خطوة بخطوة حتى وصول الهدية لأيدي من تحب.'
                    : 'Fast and reliable delivery covering all 27 governorates in Egypt with order status updates.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 2: PRIVACY POLICY */}
        {pageKey === 'privacy-policy' && (
          <div className="space-y-6 text-xs sm:text-sm leading-relaxed">
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-6 shadow-xs">
              <div>
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '1. حماية وتشفير البيانات الشخصية' : '1. Data Security & Encryption'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'نطبق بروتوكولات تشفير متقدمة لحماية كافة البيانات المدخلة، بما يشمل أرقام الهواتف، العناوين، وتفاصيل الطلبات. لا يتم بيع أو مشاركة بياناتك مع أي طرف ثالث لأغراض تسويقية.'
                    : 'We enforce high-grade encryption for all customer records, including contact numbers, delivery addresses, and order history. Your data is never sold or shared.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1 flex items-center gap-2">
                  <Lock className="h-4 w-4 text-emerald-600" />
                  <span>{isAr ? '2. سرية الصور التذكارية والرسائل الخاصة' : '2. Keepsake Images & Message Confidentiality'}</span>
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'نولي سرية صور عملائنا ورسائلهم التذكارية قدسية خاصة: أي صور شخصية تُرفع للتخصيص أو الطباعة، أو نصوص تُكتب للإهداء، تخضع لسرية مطلقة ولا يطلع عليها سوى الفني المسؤول عن التجهيز، وتُحذف نهائياً وتلقائياً من خوادمنا فور تأكيد استلام الطلب ورضاكم التام عنه.'
                    : 'Customer keepsake photos and private notes are handled with absolute confidentiality. They are accessible exclusively by the production technician and permanently purged from active systems upon verified delivery.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '3. ميزة إخفاء الأسعار (Discreet Gifting)' : '3. Discreet Gifting Guarantee'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'عند تفعيل خيار إخفاء السعر في سلة الشراء، تضمن جيفورا وصول الهدية للمستلم خالية تماماً من أي فواتير ورقية أو إشعارات مالية، ويتواصل المندوب مع المستلم لتسليم الهدية كـ "مفاجأة خاصة" دون ذكر أي مبالغ.'
                    : 'When the Hide Price option is active, parcels are delivered free of financial paperwork, presented purely as an elegant surprise.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '4. أمان المعاملات المالية والتحويلات' : '4. Payment Security'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'لا نقوم بتخزين أو الاحتفاظ بأي بيانات بطاقات بنكية. تتم كافة المعاملات عبر المنظومات الرسمية المعتمدة من البنك المركزي المصري (InstaPay) والمحافظ الإلكترونية المرخصة لشبكات المحمول المصرية.'
                    : 'We do not store card details. All transactions occur via Central Bank-approved channels (InstaPay) and authorized Egyptian telecom mobile wallets.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 3: SHIPPING & DELIVERY */}
        {pageKey === 'shipping-policy' && (
          <div className="space-y-6 text-xs sm:text-sm leading-relaxed">
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-6 shadow-xs">
              {/* Coverage */}
              <div>
                <h2 className="text-base font-bold text-[var(--text-main)] mb-2 flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-emerald-600" />
                  <span>{isAr ? '1. التغطية الجغرافية في جمهورية مصر العربية' : '1. Delivery Coverage in Egypt'}</span>
                </h2>
                <p className="text-[var(--text-secondary)] mb-3">
                  {isAr
                    ? 'نوفر خدمة الشحن السريع لباب المنزل لجميع محافظات مصر الـ 27:'
                    : 'We deliver directly to doorsteps across all 27 Egyptian governorates:'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <strong className="block text-[var(--text-main)]">{isAr ? 'القاهرة الكبرى' : 'Greater Cairo'}</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">{isAr ? 'القاهرة، الجيزة، القليوبية' : 'Cairo, Giza, Qalyubia'}</span>
                  </div>
                  <div className="p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <strong className="block text-[var(--text-main)]">{isAr ? 'الإسكندرية والساحل' : 'Alex & Coast'}</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">{isAr ? 'الإسكندرية، مطروح' : 'Alexandria, Matrouh'}</span>
                  </div>
                  <div className="p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <strong className="block text-[var(--text-main)]">{isAr ? 'الدلتا والقناة' : 'Delta & Canal'}</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">{isAr ? 'الدقهلية، الغربية، بورسعيد..' : 'Mansoura, Tanta, Suez..'}</span>
                  </div>
                  <div className="p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <strong className="block text-[var(--text-main)]">{isAr ? 'محافظات الصعيد' : 'Upper Egypt'}</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">{isAr ? 'الفيوم، بني سويف، المنيا..' : 'Fayoum, Minya, Asyut..'}</span>
                  </div>
                </div>
              </div>

              {/* Delivery Timing */}
              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-2 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-blue-600" />
                  <span>{isAr ? '2. مواعيد التجهيز والشحن' : '2. Preparation & Shipping Time'}</span>
                </h2>
                <ul className="list-disc list-inside space-y-1.5 text-[var(--text-secondary)] ps-2">
                  <li>
                    {isAr
                      ? 'المنتجات والهدايا الجاهزة: يتم تجهيزها وشحنها خلال 24 ساعة من تأكيد الطلب.'
                      : 'Ready Gifts: Packaged and dispatched within 24 hours of order confirmation.'}
                  </li>
                  <li>
                    {isAr
                      ? 'الهدايا المخصصة أو المنسقة حسب الطلب: تستغرق من 24 إلى 48 ساعة للتجهيز والإتقان.'
                      : 'Custom-curated & Personalized Gifts: Take 24-48 business hours for crafting.'}
                  </li>
                  <li>
                    {isAr
                      ? 'القاهرة والجيزة والإسكندرية: التوصيل خلال 1 إلى 2 يوم عمل بعد انتهاء التجهيز.'
                      : 'Cairo, Giza & Alexandria: Delivered within 1-2 business days.'}
                  </li>
                  <li>
                    {isAr
                      ? 'باقي المحافظات: التوصيل خلال 2 إلى 4 أيام عمل.'
                      : 'Other Governorates: Delivered within 2-4 business days.'}
                  </li>
                </ul>
              </div>

              {/* Free Shipping & Advance Shipping */}
              <div className="pt-4 border-t border-[var(--border-color)] space-y-3">
                {shippingSettings.freeShippingEnabled ? (
                  <div className="p-4 rounded-sm bg-emerald-500/10 border border-emerald-500/30 text-emerald-900 dark:text-emerald-200">
                    <h3 className="font-bold text-xs sm:text-sm mb-1 flex items-center gap-2">
                      <Truck className="h-4 w-4" />
                      <span>
                        {isAr
                          ? `عرض الشحن المجاني للطلبات فوق ${formatPrice(shippingSettings.freeShippingThreshold, 'EGP', locale)}`
                          : `Free Shipping on Orders Over ${formatPrice(shippingSettings.freeShippingThreshold, 'EGP', locale)}`}
                      </span>
                    </h3>
                    <p className="text-xs opacity-90 leading-relaxed">
                      {isAr
                        ? `احصل على توصيل مجاني بالكامل لأي طلب تصل قيمته إلى ${formatPrice(shippingSettings.freeShippingThreshold, 'EGP', locale)} فأكثر لكافة المحافظات.`
                        : `Enjoy complimentary shipping across Egypt on any order totaling ${formatPrice(shippingSettings.freeShippingThreshold, 'EGP', locale)} or more.`}
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-sm bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-main)]">
                    <h3 className="font-bold text-xs sm:text-sm mb-1 flex items-center gap-2">
                      <Truck className="h-4 w-4 text-[var(--text-secondary)]" />
                      <span>{isAr ? 'أسعار شحن تنافسية وثابتة' : 'Competitive Fixed Shipping Rates'}</span>
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {isAr
                        ? 'تُحدد أسعار الشحن بدقة بحسب المحافظة والمدينة لضمان أفضل تكلفة وأسرع وصول، مع عروض ترويجية للشحن المجاني تُعلن دورياً بالمتجر.'
                        : 'Shipping fees are accurately computed per governorate for optimal speed and reliability, with seasonal free shipping promotions announced periodically.'}
                    </p>
                  </div>
                )}

                <div className="p-4 rounded-sm bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200">
                  <h3 className="font-bold text-xs sm:text-sm mb-1">
                    {isAr ? 'عربون الشحن في الدفع عند الاستلام (COD)' : 'Advance Shipping Fee for COD'}
                  </h3>
                  <p className="text-xs opacity-90 leading-relaxed">
                    {isAr
                      ? 'لضمان جدية الطلبات وتفادي المرتجعات المهدرة، يُطلب سداد مصاريف الشحن مسبقاً كعربون تأكيد حجز عبر انستاباي أو المحفظة الإلكترونية، ويتم خصم هذا المبلغ بالكامل من الإجمالي المطلوب سداده للمندوب عند الاستلام.'
                      : 'To confirm reservation seriousness and prevent parcel losses, shipping fee prepayment is required for COD orders and is fully deducted from the final courier balance.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 4: RETURNS & GOLDEN GUARANTEE */}
        {pageKey === 'returns-policy' && (
          <div className="space-y-6 text-xs sm:text-sm leading-relaxed">
            {/* Golden Guarantee Card */}
            <div className="p-6 sm:p-8 rounded-sm border-2 border-amber-500/40 bg-gradient-to-br from-amber-500/5 via-[var(--card-bg)] to-[var(--bg-secondary)] space-y-4 shadow-xs">
              <div className="flex items-center gap-2.5 text-amber-700 dark:text-amber-400 font-bold text-base sm:text-lg">
                <Sparkles className="h-6 w-6" />
                <span>{isAr ? 'ضمان جيفورا الذهبي للجودة (Givora Golden Guarantee)' : 'Givora Golden Quality Guarantee'}</span>
              </div>
              <p className="text-[var(--text-main)] font-medium leading-relaxed">
                {isAr
                  ? 'حقك ورضاك التام هما أولويتنا القصوى. يشمل ضمان جيفورا الذهبي استبدالاً فورياً مجانياً 100% دون أي تكلفة إضافية عليك في الحالات التالية:'
                  : 'Your complete delight is our sole metric. We guarantee instant 100% free replacement or full refund under the following conditions:'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
                <div className="p-3 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] space-y-1">
                  <strong className="text-emerald-600 dark:text-emerald-400 block font-bold">
                    {isAr ? '1. عيب مصنعي' : '1. Manufacturing Defect'}
                  </strong>
                  <span className="text-[var(--text-secondary)]">
                    {isAr ? 'أي عيب في خامة المنتج أو العلبة أو التغليف' : 'Any flaw in product materials, frames, or boxes'}
                  </span>
                </div>
                <div className="p-3 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] space-y-1">
                  <strong className="text-emerald-600 dark:text-emerald-400 block font-bold">
                    {isAr ? '2. خطأ في التنفيذ' : '2. Execution Error'}
                  </strong>
                  <span className="text-[var(--text-secondary)]">
                    {isAr ? 'أي اختلاف في المواصفات أو المحتويات المطلوبة' : 'Any discrepancy from the approved order'}
                  </span>
                </div>
                <div className="p-3 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] space-y-1">
                  <strong className="text-emerald-600 dark:text-emerald-400 block font-bold">
                    {isAr ? '3. تلف أثناء الشحن' : '3. Transit Damage'}
                  </strong>
                  <span className="text-[var(--text-secondary)]">
                    {isAr ? 'أي كسر أو ضرر ناتج عن النقل والتوصيل' : 'Any breakage or damage occurring during transit'}
                  </span>
                </div>
              </div>
            </div>

            {/* Standard vs Custom Policy */}
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-4 shadow-xs">
              <h2 className="text-base font-bold text-[var(--text-main)]">
                {isAr ? 'سياسة الإرجاع والاستبدال طبقاً لقانون حماية المستهلك' : 'Returns & Consumer Protection Guidelines'}
              </h2>
              <div className="space-y-3">
                <div className="p-3.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                  <h3 className="font-bold text-xs text-[var(--text-main)] mb-1">
                    {isAr ? 'أولاً: المنتجات والهدايا العامة والجاهزة' : '1. Standard Ready-to-Ship Gifts'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {isAr
                      ? 'يحق للعميل طلب استرجاعها أو استبدالها خلال 14 يوماً من تاريخ الاستلام، بشرط أن تكون بحالتها الأصلية غير المستخدمة وبتغليفها الكامل غير المفتوح.'
                      : 'Eligible for return or exchange within 14 days of receipt, provided items remain completely unused in original sealed packaging.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                  <h3 className="font-bold text-xs text-[var(--text-main)] mb-1">
                    {isAr ? 'ثانياً: المنتجات المجهزة أو المصنعة خصيصاً بالاسم' : '2. Bespoke & Personalized Gifts'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {isAr
                      ? 'نظراً لأنها تُجهز أو تُنقش خصيصاً لمشتري محدد، لا تخضع للإرجاع لمجرد تغيير الرأي وفقاً للمادة 17 من قانون حماية المستهلك المصري، ويُضمن حق العميل بالاستبدال الفوري المجاني أو الاسترداد في حال وجود أي عيب مصنعي أو خطأ تنفيذي أو تلف شحن.'
                      : 'In accordance with Article 17 of Egyptian Consumer Protection Law, custom bespoke goods prepared to specific instructions cannot be returned for change of mind, but are 100% guaranteed for replacement or refund if defective or damaged.'}
                  </p>
                </div>
              </div>

              {/* 3 Step Process */}
              <div className="pt-4 border-t border-[var(--border-color)]">
                <h3 className="font-bold text-xs uppercase tracking-wider text-[var(--text-main)] mb-3">
                  {isAr ? 'خطوات الاستبدال الفوري (في دقائق):' : '3-Step Immediate Resolution:'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <span className="font-bold block text-[var(--text-main)] mb-1">
                      {isAr ? '1. إرسال صورة المشكلة' : '1. Send Photo'}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {isAr ? `تواصل معنا عبر واتساب ${storeSettings.whatsapp} مع رقم الطلب.` : 'WhatsApp us with order number & details.'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <span className="font-bold block text-[var(--text-main)] mb-1">
                      {isAr ? '2. اعتماد سريع' : '2. Rapid Approval'}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {isAr ? 'يقوم فريق الدعم باعتماد الاستبدال خلال ساعتين عمل.' : 'Support approves resolution within 2 hours.'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <span className="font-bold block text-[var(--text-main)] mb-1">
                      {isAr ? '3. تجهيز وشحن مجاني' : '3. Free Express Delivery'}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {isAr ? 'شحن البديل لباب بيتك مجاناً أو استرداد المبلغ خلال 24 ساعة.' : 'Dispatched to your door or refunded in 24h.'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 5: TERMS & CONDITIONS */}
        {pageKey === 'terms-and-conditions' && (
          <div className="space-y-6 text-xs sm:text-sm leading-relaxed">
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-5 shadow-xs">
              <div>
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '1. نطاق الشروط والأحكام' : '1. Scope of Terms'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'تسري هذه الشروط على جميع عمليات الشراء والخدمات المقدمة عبر متجر جيفورا الإلكتروني داخل جمهورية مصر العربية، وتعد بمثابة عقد قانوني ملزم بين المتجر والمشتري.'
                    : 'These terms apply to all orders and services rendered via Givora within the Arab Republic of Egypt, forming a binding agreement.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '2. دقة بيانات الطلب والتعديلات' : '2. Order Information Accuracy'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'يتحمل العميل مسؤولية التأكد من صحة أرقام الهواتف وعناوين التوصيل، بالإضافة إلى دقة نصوص وأسماء التخصيص. يُسمح بإجراء أي تعديلات خلال ساعتين فقط من إتمام الطلب عبر خدمة العملاء قبل دخول الطلب في مرحلة التجهيز الفعلي.'
                    : 'Customers are responsible for accurate delivery and contact data. Edits or modifications must be submitted within 2 hours of placement before preparation begins.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '3. الأسعار والعروض الترويجية' : '3. Pricing & Promotions'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'جميع الأسعار معلنة بالجنيه المصري (ج.م) وتكون سارية وقت تأكيد الطلب. يحتفظ المتجر بحق تحديث الأسعار أو إطلاق أو إنهاء العروض الترويجية وعروض الشحن المجاني في أي وقت وفقاً لتقدير الإدارة.'
                    : 'All prices are in Egyptian Pounds (EGP). The store reserves the right to introduce or terminate seasonal promotional campaigns and free shipping offers at its discretion.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '4. حقوق الملكية الفكرية' : '4. Intellectual Property'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'جميع تصاميم البوكسات، الصور الفوتوغرافية، والشعارات المعروضة هي ملكية حصرية لعلامة جيفورا (Givora)، ويُحظر نسخها أو استخدامها تجارياً دون تصريح كتابي مسبق.'
                    : 'All box compositions, artwork, brand assets, and photography are proprietary to Givora and protected under copyright laws.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 6: FAQ ACCORDION */}
        {pageKey === 'faq' && (
          <div className="space-y-6">
            {/* Search & Tabs */}
            <div className="bg-[var(--card-bg)] p-4 sm:p-6 rounded-sm border border-[var(--border-color)] space-y-4 shadow-xs">
              <div className="relative">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  value={faqSearch}
                  onChange={(e) => setFaqSearch(e.target.value)}
                  placeholder={isAr ? 'ابحث عن سؤالك هنا (توصيل، دفع، بوكسات، استرجاع...)' : 'Search FAQs...'}
                  className="w-full h-11 ps-9 pe-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)] text-xs sm:text-sm text-[var(--text-main)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-1 focus:ring-black dark:focus:ring-white"
                />
              </div>

              {/* Categories */}
              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { id: 'all', label: { ar: 'الكل', en: 'All' } },
                  { id: 'boxes', label: { ar: 'الهدايا والبوكسات', en: 'Gifts & Boxes' } },
                  { id: 'shipping', label: { ar: 'الشحن والتوصيل', en: 'Shipping' } },
                  { id: 'payment', label: { ar: 'طرق الدفع', en: 'Payment' } },
                  { id: 'guarantee', label: { ar: 'الضمان والاستبدال', en: 'Guarantee' } },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setFaqCategory(cat.id as any)}
                    className={`px-3 py-1.5 rounded-sm transition-colors font-medium ${
                      faqCategory === cat.id
                        ? 'bg-black text-white dark:bg-white dark:text-black font-semibold'
                        : 'border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    {cat.label[locale]}
                  </button>
                ))}
              </div>
            </div>

            {/* Accordion List */}
            <div className="space-y-3">
              {filteredFaqs.length === 0 ? (
                <div className="p-8 text-center border border-[var(--border-color)] rounded-sm bg-[var(--card-bg)] text-xs sm:text-sm text-[var(--text-secondary)]">
                  {isAr ? 'لم يتم العثور على نتائج تطابق بحثك. تواصل معنا مباشرة لمساعدتك.' : 'No matching questions found.'}
                </div>
              ) : (
                filteredFaqs.map((faq, idx) => {
                  const isOpen = openFaqIndex === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] overflow-hidden transition-all shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                        className="w-full p-4 sm:p-5 text-start flex items-center justify-between gap-4 font-bold text-xs sm:text-sm text-[var(--text-main)] hover:bg-[var(--bg-secondary)] transition-colors"
                      >
                        <span>{faq.q[locale]}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 transition-transform duration-200 text-[var(--text-secondary)] ${
                            isOpen ? 'rotate-180 text-[var(--text-main)]' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-4 sm:px-5 pb-5 pt-1 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed border-t border-[var(--border-color)]/60 bg-[var(--bg-main)]/30">
                          {faq.a[locale]}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* PAGE 7: CONTACT US */}
        {pageKey === 'contact-us' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* WhatsApp Card */}
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="p-6 rounded-sm border border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 transition-all flex items-start gap-4 group cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <MessageCircle className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm text-[var(--text-main)]">
                      {isAr ? 'واتساب كونسيرج جيفورا' : 'Givora WhatsApp Concierge'}
                    </h3>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold px-2 py-0.5 rounded-full">
                      {isAr ? 'الأسرع رداً' : 'Fastest'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {isAr
                      ? 'محادثة فورية للمساعدة في اختيار وتنسيق الهدايا ومتابعة الطلبات'
                      : 'Instant chat for gift curation and quick assistance'}
                  </p>
                  <p className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 dir-ltr pt-1">
                    {storeSettings.whatsapp}
                  </p>
                </div>
              </a>

              {/* Direct Phone Card */}
              {storeSettings.contactPhone && (
                <a
                  href={`tel:${storeSettings.contactPhone}`}
                  className="p-6 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] transition-all flex items-start gap-4 group cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 flex items-center justify-center shrink-0 shadow-xs">
                    <Phone className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-bold text-sm text-[var(--text-main)]">
                      {isAr ? 'اتصال هاتفي مباشر' : 'Direct Phone Call'}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {isAr ? 'متاح يومياً للرد على كافة الاستفسارات' : 'Available daily for all inquiries'}
                    </p>
                    <p className="font-mono text-xs font-bold text-[var(--text-main)] dir-ltr pt-1">
                      {storeSettings.contactPhone}
                    </p>
                  </div>
                </a>
              )}

              {/* Email Card */}
              <a
                href={`mailto:${storeSettings.contactEmail}`}
                className="p-6 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] transition-all flex items-start gap-4 group cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)] flex items-center justify-center shrink-0">
                  <Mail className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-sm text-[var(--text-main)]">
                    {isAr ? 'البريد الإلكتروني' : 'Official Support Email'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {isAr ? 'للاقتراحات واستفسارات الأعمال والشركات' : 'For corporate gifting and formal inquiries'}
                  </p>
                  <p className="font-mono text-xs font-bold text-[var(--text-main)] dir-ltr pt-1">
                    {storeSettings.contactEmail}
                  </p>
                </div>
              </a>

              {/* Working Hours Card */}
              <div className="p-6 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)] flex items-center justify-center shrink-0">
                  <Clock className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-sm text-[var(--text-main)]">
                    {isAr ? 'ساعات العمل وخدمة العملاء' : 'Customer Service Hours'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {isAr ? 'يومياً على مدار الأسبوع' : 'Everyday, 7 days a week'}
                  </p>
                  <p className="text-xs font-semibold text-[var(--text-main)] pt-1">
                    {isAr ? '10:00 صباحاً - 11:00 مساءً بتوقيت القاهرة' : '10:00 AM - 11:00 PM (Cairo Time)'}
                  </p>
                </div>
              </div>
            </div>

            {/* Social Media Profiles Section */}
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-4 shadow-xs">
              <h3 className="font-bold text-sm text-[var(--text-main)]">
                {isAr ? 'منصات التواصل الاجتماعي الرسمية' : 'Official Social Media Channels'}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr
                  ? 'تابعونا لمشاهدة أحدث تصاميم بوكسات الهدايا، والمجموعات الحصرية، وأفكار المفاجآت اليومية:'
                  : 'Follow us to explore our latest gift box collections, signature packaging, and inspiration:'}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {socialList.map((platform) => (
                  <a
                    key={platform.name}
                    href={platform.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-2.5 p-3 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-main)] hover:border-neutral-500 transition-all ${platform.color}`}
                  >
                    {platform.icon}
                    <div className="min-w-0">
                      <span className="font-bold text-xs block">{platform.name}</span>
                      <span className="text-[10px] text-[var(--text-secondary)] truncate block">{platform.handle}</span>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Global Bottom Contact Banner on all pages */}
        <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-center sm:text-start space-y-1">
            <h3 className="font-bold text-sm text-[var(--text-main)]">
              {isAr ? 'هل لديك أي استفسار أو ترغب في تنسيق هدية خاصة؟' : 'Have a Question or Need Help with a Gift?'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr ? 'فريق خدمة عملاء جيفورا متواجد لمساعدتك واختيار هديتك المثالية' : 'The Givora concierge is always delighted to assist you'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sm bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors shadow-xs"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{isAr ? 'محادثة واتساب سريعة' : 'Chat on WhatsApp'}</span>
            </a>

            {storeSettings.contactPhone && (
              <a
                href={`tel:${storeSettings.contactPhone}`}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] text-[var(--text-main)] text-xs font-semibold transition-colors"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>{isAr ? 'اتصال مباشر' : 'Call Support'}</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
