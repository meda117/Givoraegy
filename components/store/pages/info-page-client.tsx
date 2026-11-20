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
  customContentAr?: string;
  customContentEn?: string;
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
  customContentAr,
  customContentEn,
  storeSettings,
}: InfoPageClientProps) {
  const isAr = locale === 'ar';
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [faqCategory, setFaqCategory] = useState<'all' | 'custom' | 'shipping' | 'payment' | 'guarantee'>('all');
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

  // FAQ Items Database
  const FAQ_ITEMS = [
    {
      cat: 'custom',
      q: {
        ar: 'كيف أطلب هدية مخصصة بالاسم أو بالحفر بالليزر؟',
        en: 'How do I order a personalized or laser-engraved gift?',
      },
      a: {
        ar: 'بكل بساطة، عند اختيار أي منتج يدعم التخصيص أو الحفر، ستظهر لك خانات مخصصة لكتابة الاسم المطلوب أو العبارة التذكارية واختيار الخط والتاريخ. نقوم بمراجعة الحروف بدقة بالغة وحفرها بالليزر بدقة ميكرونية فائقة لضمان أعلى درجات الإتقان.',
        en: 'Simply select any customizable product, enter the desired name or message in the dedicated field, and choose your preferred date or font. We meticulously review spelling and laser-engrave with sub-millimeter precision.',
      },
    },
    {
      cat: 'custom',
      q: {
        ar: 'هل الصور المرفوعة للطباعة على الهدايا تكون في سرية تامة؟',
        en: 'Are uploaded photos for printing kept confidential and secure?',
      },
      a: {
        ar: 'نعم، سرية صور عملائنا مقدسة لدينا بنسبة 100%. نستخدم خوادم سحابية مشفرة بتشفير كامل (256-bit SSL). لا يطّلع على صوركم إلا الفني المختص بتجهيز الطلب، ويتم حذف كافة الصور التذكارية والشخصية تلقائياً من خوادم التشغيل بعد تأكيد تسليم الهدية ورضاكم التام عنها، ولا تُنشر في أي وسيلة إعلانية نهائياً.',
        en: 'Yes, client privacy is 100% sacred. Uploaded images are stored on secure encrypted servers accessible exclusively by the production specialist, and are automatically permanently wiped following verified delivery.',
      },
    },
    {
      cat: 'shipping',
      q: {
        ar: 'هل يمكن إرسال الهدية مباشرة للمستلم بدون معرفة السعر؟',
        en: 'Can I send the gift directly to the recipient without showing prices?',
      },
      a: {
        ar: 'بالتأكيد! نوفر خيار "إخفاء السعر عن المستلم" عند إتمام الطلب. في هذه الحالة، نقوم بتغليف هديتك بأسلوب فاخر وإرفاق كارت الإهداء الأنيق مع رسالتك الخاصة، دون وضع أي فواتير سعرية أو بيانات مالية داخل الطرد، ونقوم بالتواصل مع المستلم بكل لباقة لتسليمه المفاجأة.',
        en: 'Absolutely! Enable the "Hide Price" toggle at checkout. We will luxury-wrap your gift, include your heartfelt card, and exclude all financial details from the parcel.',
      },
    },
    {
      cat: 'shipping',
      q: {
        ar: 'كم يستغرق شحن وتوصيل الهدايا؟ وهل تغطون جميع محافظات مصر؟',
        en: 'How long does delivery take? Do you cover all Egyptian governorates?',
      },
      a: {
        ar: 'نحن نغطي جميع محافظات مصر الـ 27 بلا استثناء. يستغرق تجهيز وحفر الهدايا المخصصة من 24 إلى 48 ساعة كحد أقصى، والتوصيل من 1 إلى 2 يوم عمل للقاهرة والجيزة والإسكندرية، ومن 2 إلى 4 أيام عمل لباقي المحافظات. كما أن الشحن مجاني تماماً لأي طلب بقيمة 1000 ج.م فأكثر.',
        en: 'We deliver to all 27 governorates in Egypt. Custom crafting takes 24-48 hours, followed by express transit of 1-2 days in Cairo & Alexandria, and 2-4 days for other regions. Free shipping is granted for orders over 1000 EGP.',
      },
    },
    {
      cat: 'payment',
      q: {
        ar: 'ما هي طرق الدفع المتاحة؟ ولماذا يُطلب عربون شحن في الدفع عند الاستلام؟',
        en: 'What payment methods are supported? Why is an advance shipping fee required for COD?',
      },
      a: {
        ar: 'ندعم الدفع عبر تطبيق انستاباي (InstaPay)، وجميع المحافظ الإلكترونية لكافة شبكات المحمول المصرية (Vodafone Cash، Orange Money، Etisalat Cash، WE Pay)، بالإضافة إلى الدفع عند الاستلام. في حالة الدفع عند الاستلام، نظراً لأن الهدايا تُصنع وتُحفر خصيصاً بالاسم ولا يمكن إعادة بيعها، نطلب فقط سداد رسوم الشحن كعربون تأكيد جدية، ويتم خصمه بالكامل من المبلغ المتبقي للمندوب عند الاستلام.',
        en: 'We accept InstaPay, mobile wallets (Vodafone, Orange, Etisalat, WE), and Cash on Delivery. For COD, since personalized items are custom engraved and non-resellable, we require prepayment of the shipping fee, which is deducted in full from the courier delivery total.',
      },
    },
    {
      cat: 'guarantee',
      q: {
        ar: 'ماذا لو حدث خطأ في الحفر أو تلف في الهدية أثناء الشحن؟',
        en: 'What happens if there is an engraving error or shipping damage?',
      },
      a: {
        ar: 'مع "ضمان جيفورا الذهبي للجودة"، حقك محفوظ بالكامل وبلا أي نقاش! إذا وُجد أي عيب مصنعي، أو خطأ في الاسم المحفور، أو كسر أثناء النقل، نقوم بتجهيز وشحن بديل جديد فوراً على نفقة المتجر بالكامل دون أن تدفع جنيهاً واحداً إضافياً، أو نقوم برد أموالك كاملة خلال 24 ساعة عبر انستاباي.',
        en: 'Under our Golden Quality Guarantee, you are fully protected. If there is a manufacturing defect, engraving error, or transit damage, we immediately craft and dispatch a brand new replacement free of charge, or issue a 100% refund within 24 hours.',
      },
    },
    {
      cat: 'custom',
      q: {
        ar: 'هل يمكنني تصميم بوكس هدية مخصص بمحتويات من اختياري؟',
        en: 'Can I design a custom gift box with items of my choice?',
      },
      a: {
        ar: 'نعم بالتأكيد! يمكنك اختيار تشكيلة من المنتجات المتاحة في المتجر وإضافتها للسلة، وكتابة ملاحظة خاصة بتنسيقها معاً داخل بوكس هدية فاخر. كما يمكنك التواصل المباشر مع فريق التنسيق عبر واتساب لنجهز لك البوكس بالثيم والألوان والمحتويات التي تختارها خطوة بخطوة.',
        en: 'Yes! Select your items, add special packaging instructions at checkout, or contact our concierge via WhatsApp to tailor the exact box color, contents, and ribbons.',
      },
    },
  ];

  // Filtered FAQ list
  const filteredFaqs = useMemo(() => {
    return FAQ_ITEMS.filter((item) => {
      const matchCat = faqCategory === 'all' || item.cat === faqCategory;
      const qText = item.q[locale].toLowerCase();
      const aText = item.a[locale].toLowerCase();
      const matchSearch = !faqSearch.trim() || qText.includes(faqSearch.toLowerCase()) || aText.includes(faqSearch.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [faqCategory, faqSearch, locale]);

  // Page Header Titles & Descriptions
  const pageMeta: Record<
    InfoPageSlug,
    { title: { ar: string; en: string }; subtitle: { ar: string; en: string }; icon: any; badge: { ar: string; en: string } }
  > = {
    'about-us': {
      title: { ar: 'عن جيفورا وقصة البراند', en: 'About Givora & Our Story' },
      subtitle: {
        ar: 'مش مجرد متجر هدايا.. دي دار صياغة المشاعر واللحظات الاستثنائية في مصر',
        en: 'More than a gift shop — an Egyptian house of sentiment, craft, and timeless moments.',
      },
      icon: Sparkles,
      badge: { ar: 'قصة البراند', en: 'Brand Story' },
    },
    'privacy-policy': {
      title: { ar: 'سياسة الخصوصية وأمان البيانات', en: 'Privacy & Data Protection Policy' },
      subtitle: {
        ar: 'نلتزم التزاماً صارماً بأعلى معايير السرية وحماية بياناتك وصورك التذكارية',
        en: 'Committed to the highest standards of data confidentiality and personal keepsake privacy.',
      },
      icon: Lock,
      badge: { ar: 'سرية وأمان 100%', en: '100% Confidential' },
    },
    'shipping-policy': {
      title: { ar: 'سياسة الشحن والتوصيل في مصر', en: 'Shipping & Delivery in Egypt' },
      subtitle: {
        ar: 'توصيل فاخر وسريع يغطي جميع محافظات جمهورية مصر العربية الـ 27',
        en: 'Express delivery covering all 27 Egyptian governorates with utmost care.',
      },
      icon: Truck,
      badge: { ar: 'تغطية شاملة', en: 'Nationwide Delivery' },
    },
    'returns-policy': {
      title: { ar: 'سياسة الاسترجاع والاستبدال والضمان', en: 'Returns, Refunds & Golden Guarantee' },
      subtitle: {
        ar: 'ضمان جيفورا الذهبي: حقك مضمون 100% مع استبدال فوري مجاني لأي عيب',
        en: 'Givora Golden Guarantee: 100% peace of mind with instant replacement for any flaw.',
      },
      icon: RotateCcw,
      badge: { ar: 'الضمان الذهبي', en: 'Golden Guarantee' },
    },
    'terms-and-conditions': {
      title: { ar: 'الشروط والأحكام العامة', en: 'General Terms & Conditions' },
      subtitle: {
        ar: 'المعايير والبنود المنظمة لتجربة تسوق راقية وعادلة تضمن حقوق العميل والمتجر',
        en: 'Clear and transparent terms ensuring fair, transparent, and luxury e-commerce.',
      },
      icon: FileText,
      badge: { ar: 'معايير التعامل', en: 'Terms of Service' },
    },
    'faq': {
      title: { ar: 'الأسئلة الأكثر شيوعاً', en: 'Frequently Asked Questions' },
      subtitle: {
        ar: 'إجابات واضحة ومفصلة عن كل ما يخص التخصيص، الشحن، الدفع، والضمان',
        en: 'Comprehensive answers to all questions regarding ordering, engraving, delivery, and warranty.',
      },
      icon: HelpCircle,
      badge: { ar: 'دليل العملاء', en: 'Customer Guide' },
    },
    'contact-us': {
      title: { ar: 'تواصل معنا وخدمة العملاء', en: 'Contact Concierge & Customer Care' },
      subtitle: {
        ar: 'فريق جيفورا متاح يومياً لتجهيز مفاجآتكم الخاصة ومتابعة خط سير هداياكم',
        en: 'Our dedicated team is available daily to curate surprises and assist your gifting inquiries.',
      },
      icon: Phone,
      badge: { ar: 'دعم مباشر', en: 'Direct Concierge' },
    },
  };

  const meta = pageMeta[pageKey];
  const IconComponent = meta.icon;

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
          <span className="font-semibold text-[var(--text-main)]">{meta.title[locale]}</span>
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
              {meta.title[locale]}
            </h1>

            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {meta.subtitle[locale]}
            </p>

            <div className="pt-2 text-[11px] text-[var(--text-secondary)] flex items-center gap-2">
              <Clock className="h-3 w-3" />
              <span>{isAr ? 'آخر تحديث: نوفمبر 2026' : 'Last Updated: November 2026'}</span>
            </div>
          </div>
        </div>

        {/* Custom Content Banner if added by admin in website_pages */}
        {(customContentAr || customContentEn) && (
          <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-xs sm:text-sm text-[var(--text-main)] leading-relaxed space-y-2">
            <span className="text-xs font-bold text-neutral-500 block uppercase tracking-wider">
              {isAr ? 'تنويه وتحديث من إدارة جيفورا:' : 'Official Admin Notice:'}
            </span>
            <p className="whitespace-pre-line">
              {isAr ? customContentAr : customContentEn || customContentAr}
            </p>
          </div>
        )}

        {/* PAGE 1: ABOUT US */}
        {pageKey === 'about-us' && (
          <div className="space-y-8 text-xs sm:text-sm leading-relaxed">
            {/* Story */}
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-4">
              <h2 className="text-base sm:text-lg font-bold text-[var(--text-main)] flex items-center gap-2">
                <Heart className="h-5 w-5 text-rose-500" />
                <span>{isAr ? 'فلسفة جيفورا: هدايا تليق بأغلى من في حياتك' : 'The Givora Philosophy'}</span>
              </h2>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {isAr
                  ? 'انطلقت جيفورا (Givora) من فكرة أصيلة: أن الهدية ليست مجرد منتج يُشترى ويُهدى، بل هي رسالة محبة، وتخليد للحظة فارقة، وترجمة بصرية لمشاعر لا تصفها الكلمات. لذلك أعدنا ابتكار تجربة الإهداء في مصر بالكامل لنجمع بين الفخامة العالمية والروح المصرية الدافئة.'
                  : 'Givora was founded on a singular conviction: a gift is not a transaction, but an emotional statement and a timeless memory. We redefined luxury gifting in Egypt by harmonizing world-class design with heartfelt Egyptian warmth.'}
              </p>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {isAr
                  ? 'من خلال ورش تصنيع مجهزة بأحدث ماكينات الحفر بالليزر والطباعة الفوتوغرافية الأرشيفية، نحول كل اسم وصورة وعبارة إلى قطعة فنية باقية مدى الحياة داخل بوكسات تذكارية منسقة بأعلى درجات الذوق والإتقان.'
                  : 'Equipped with micro-precision laser engraving and archival photographic printing, we turn names, portraits, and heartfelt notes into heirloom pieces presented in bespoke keepsake boxes.'}
              </p>
            </div>

            {/* 4 Pillars Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2">
                <div className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-[var(--text-main)] mb-2 font-bold">
                  1
                </div>
                <h3 className="font-bold text-sm text-[var(--text-main)]">
                  {isAr ? 'حرفية فائقة ودقة ميكرونية' : 'Uncompromising Craftsmanship'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr
                    ? 'نستخدم خامات أصلية من الجلود الطبيعية، أخشاب الزان والأرو، والمعادن المقاومة للصدأ، مع حفر ليزر بدقة لا تتأثر بالزمن.'
                    : 'Crafted from genuine woods, treated leathers, and tarnish-resistant metals engraved with eternal precision.'}
                </p>
              </div>

              <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2">
                <div className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-[var(--text-main)] mb-2 font-bold">
                  2
                </div>
                <h3 className="font-bold text-sm text-[var(--text-main)]">
                  {isAr ? 'فن التغليف وفتح الهدية (Unboxing)' : 'Curated Unboxing Experience'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr
                    ? 'نهتم بأدق التفاصيل: العلب المخملية، الشرائط الساتان الفاخرة، كروت الإهداء الشمعية، لتكون لحظة فتح الهدية مفاجأة لا تُنسى.'
                    : 'Signature velvet boxes, silk ribbons, and custom wax-sealed cards ensure a breathtaking reveal.'}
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
                    ? 'نوفر خيار إرسال الهدية مباشرة للمستلم بدون أي فواتير أو أسعار، مع تأمين كامل وحذف دوري للصور الشخصية التذكارية.'
                    : 'Direct delivery to recipients without pricing, with absolute confidentiality for private portraits and messages.'}
                </p>
              </div>

              <div className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2">
                <div className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-[var(--text-main)] mb-2 font-bold">
                  4
                </div>
                <h3 className="font-bold text-sm text-[var(--text-main)]">
                  {isAr ? 'تغطية وضمان شامل في مصر' : 'Egyptian Pride & Warranty'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr
                    ? 'توصيل سريع لكافة المحافظات الـ 27 مع ضمان جيفورا الذهبي للاستبدال الفوري المجاني في حالة وجود أي عيب مصنعي.'
                    : 'Express transit across all 27 governorates, backed by our Golden Guarantee for instant zero-hassle replacement.'}
                </p>
              </div>
            </div>

            {/* Quick CTA */}
            <div className="p-6 rounded-sm bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-center space-y-3">
              <h3 className="text-base font-bold">
                {isAr ? 'مستعد لصنع ذكرى لا تُنسى اليوم؟' : 'Ready to Create an Unforgettable Memory?'}
              </h3>
              <p className="text-xs opacity-80 max-w-md mx-auto">
                {isAr
                  ? 'تصفح مجموعات بوكسات الهدايا والهدايا التريندي واختر ما يناسب مناسبتك'
                  : 'Explore curated gift boxes and trending customizable pieces today'}
              </p>
              <div className="flex flex-wrap gap-3 justify-center pt-2">
                <Link
                  href={`/${locale}/gift-boxes`}
                  className="px-5 py-2.5 rounded-sm bg-white text-neutral-900 dark:bg-neutral-900 dark:text-white text-xs font-bold hover:opacity-90 transition-opacity"
                >
                  {isAr ? 'بوكسات الهدايا' : 'Gift Boxes'}
                </Link>
                <Link
                  href={`/${locale}/trending-gifts`}
                  className="px-5 py-2.5 rounded-sm border border-white/30 text-white dark:border-neutral-900/30 dark:text-neutral-900 text-xs font-bold hover:bg-white/10 dark:hover:bg-neutral-900/10 transition-colors"
                >
                  {isAr ? 'الهدايا التريندي' : 'Trending Gifts'}
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 2: PRIVACY POLICY */}
        {pageKey === 'privacy-policy' && (
          <div className="space-y-6 text-xs sm:text-sm leading-relaxed">
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-5">
              <div>
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '1. التزامنا بحماية الخصوصية' : '1. Our Privacy Commitment'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'في جيفورا، نعتبر خصوصية العميل ومستلم الهدية أولوية قصوى لا تقبل المساومة. تلتزم منصتنا بحماية كافة المعلومات والبيانات الشخصية ومعالجتها وفق أعلى المعايير الأمنية وقوانين حماية البيانات والتجارة الإلكترونية المعمول بها في جمهورية مصر العربية.'
                    : 'At Givora, safeguarding client and recipient privacy is an uncompromised commitment, adhering to top-tier encryption standards.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '2. سرية الصور التذكارية المرفوعة للطباعة' : '2. Confidentiality of Uploaded Images'}
                </h2>
                <p className="text-[var(--text-secondary)] mb-2">
                  {isAr
                    ? 'تخضع الصور الشخصية والتذكارية التي يرفعها العميل لسياسة أمان بالغة الصرامة:'
                    : 'Personal images uploaded for custom printing follow rigorous security protocols:'}
                </p>
                <ul className="list-disc list-inside space-y-1.5 text-[var(--text-secondary)] ps-2">
                  <li>
                    {isAr
                      ? 'تُحفظ الصور على خوادم مشفرة بنظام 256-bit SSL آمن لا يمكن الوصول إليه من أي طرف خارجي.'
                      : 'Images reside on encrypted 256-bit SSL cloud storage inaccessible to unauthorized third parties.'}
                  </li>
                  <li>
                    {isAr
                      ? 'تقتصر صلاحية فحص الصور حصرياً على فني الإنتاج المعني بضبط الأبعاد والطباعة.'
                      : 'Access is strictly limited to the production specialist handling print layout.'}
                  </li>
                  <li>
                    {isAr
                      ? 'الحذف التلقائي: يتم حذف الصور الشخصية نهائياً من خوادم التشغيل بمجرد اكتمال تسليم الطلب والتأكد من رضا العميل.'
                      : 'Automatic Deletion: Images are purged permanently following verified delivery and customer satisfaction.'}
                  </li>
                  <li>
                    {isAr
                      ? 'لا نقوم بمشاركة أو نشر أي صورة شخصية في وسائل التواصل أو الإعلانات إلا بموافقة كتابية مسبقة من العميل.'
                      : 'Never will personal photos be featured in promotional material without explicit written consent.'}
                  </li>
                </ul>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '3. ميزة إخفاء الأسعار (Discreet Gifting)' : '3. Discreet Gifting Guarantee'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'عند تفعيل خيار إخفاء السعر في سلة الشراء، تضمن جيفورا وصول الهدية للمستلم خالية تماماً من أي فواتير ورقية أو إشعارات مالية، ويتواصل المندوب مع المستلم لتسليم الهدية كـ "مفاجأة خاصة" دون ذكر أي مبالغ.'
                    : 'When the Hide Price option is active, parcels are delivered free of financial paperwork, presented purely as a surprise.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '4. أمان المعاملات المالية والتحويلات' : '4. Payment Security'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'لا نقوم بتخزين أو الاحتفاظ بأي بيانات بطاقات ائتمانية. تتم جميع المعاملات عبر المنظومات الرسمية المعتمدة من البنك المركزي المصري (InstaPay) والمحافظ الإلكترونية المرخصة، مما يضمن أماناً مالياً تاماً.'
                    : 'All transfers occur directly via Central Bank approved networks (InstaPay and telecom mobile wallets).'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '5. حقوق العميل وطلب حذف البيانات' : '5. Data Rights & Removal'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? `يحق لك في أي وقت مراجعة أو تعديل أو طلب حذف كافة بياناتك المحفوظة عبر مراسلتنا على ${storeSettings.contactEmail} وسيقوم الفريق بمعالجة طلبك خلال 24 ساعة.`
                    : `You retain full rights to update or delete your profile data by reaching out to ${storeSettings.contactEmail}.`}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 3: SHIPPING & DELIVERY */}
        {pageKey === 'shipping-policy' && (
          <div className="space-y-6 text-xs sm:text-sm leading-relaxed">
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-6">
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
                    <strong className="block text-[var(--text-main)]">{isAr ? 'الإسكندرية والساحل' : 'Alex & North Coast'}</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">{isAr ? 'الإسكندرية، مطروح' : 'Alexandria, Matrouh'}</span>
                  </div>
                  <div className="p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <strong className="block text-[var(--text-main)]">{isAr ? 'محافظات الدلتا والقناة' : 'Delta & Canal'}</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">{isAr ? 'الدقهلية، الغربية، الشرقية، بورسعيد..' : 'Mansoura, Tanta, Ismailia..'}</span>
                  </div>
                  <div className="p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <strong className="block text-[var(--text-main)]">{isAr ? 'محافظات الصعيد' : 'Upper Egypt'}</strong>
                    <span className="text-[11px] text-[var(--text-secondary)]">{isAr ? 'الفيوم، بني سويف، المنيا، أسيوط..' : 'Fayoum, Minya, Asyut, Luxor..'}</span>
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
                      ? 'مدة التصنيع والتجهيز: 24 إلى 48 ساعة فقط للهدايا المخصصة بالاسم والحفر والطباعة.'
                      : 'Crafting Time: 24 to 48 hours for personalized laser engraved and photo-printed gifts.'}
                  </li>
                  <li>
                    {isAr
                      ? 'القاهرة والجيزة والإسكندرية: التوصيل خلال 1 إلى 2 يوم عمل بعد انتهاء التجهيز.'
                      : 'Cairo, Giza & Alexandria: Delivered within 1-2 business days.'}
                  </li>
                  <li>
                    {isAr
                      ? 'باقي المحافظات: التوصيل خلال 2 إلى 4 أيام عمل.'
                      : 'Delta, Canal & Upper Egypt: Delivered within 2-4 business days.'}
                  </li>
                  <li>
                    {isAr
                      ? 'الهدايا الرقمية: تسليم فوري إلكتروني عبر رابط خلال ثوانٍ معدودة.'
                      : 'Digital Gifts: Delivered instantaneously via private link.'}
                  </li>
                </ul>
              </div>

              {/* Free Shipping & Advance Shipping */}
              <div className="pt-4 border-t border-[var(--border-color)] space-y-3">
                <div className="p-4 rounded-sm bg-emerald-500/10 border border-emerald-500/30 text-emerald-900 dark:text-emerald-200">
                  <h3 className="font-bold text-xs sm:text-sm mb-1">
                    {isAr ? 'شحن مجاني للطلبات فوق 1000 ج.م' : 'Free Shipping Over 1000 EGP'}
                  </h3>
                  <p className="text-xs opacity-90">
                    {isAr
                      ? 'احصل على شحن وتوصيل مجاني بالكامل لأي طلب تتجاوز قيمته 1000 جنيه مصري في القاهرة والجيزة.'
                      : 'Enjoy complimentary express shipping on all orders totaling 1000 EGP or more in Cairo & Giza.'}
                  </p>
                </div>

                <div className="p-4 rounded-sm bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200">
                  <h3 className="font-bold text-xs sm:text-sm mb-1">
                    {isAr ? 'عربون الشحن في الدفع عند الاستلام (COD)' : 'Advance Shipping Fee for COD'}
                  </h3>
                  <p className="text-xs opacity-90 leading-relaxed">
                    {isAr
                      ? 'نظراً لأن هدايانا تُصنع وتُنقش خصيصاً بالاسم ولا يمكن إعادة بيعها لشخص آخر، يتم سداد مصاريف الشحن مسبقاً كعربون تأكيد جدية عبر انستاباي أو المحفظة الإلكترونية، ويتم خصم هذا المبلغ بالكامل من الإجمالي المطلوب سداده للمندوب عند الاستلام.'
                      : 'Because customized gifts are engraved with unique names and non-resellable, shipping fee prepayment is required for COD orders and is fully deducted from the courier delivery balance.'}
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
            <div className="p-6 sm:p-8 rounded-sm border-2 border-amber-500/40 bg-gradient-to-br from-amber-500/5 via-[var(--card-bg)] to-[var(--bg-secondary)] space-y-4">
              <div className="flex items-center gap-2.5 text-amber-700 dark:text-amber-400 font-bold text-base sm:text-lg">
                <Sparkles className="h-6 w-6" />
                <span>{isAr ? 'ضمان جيفورا الذهبي للجودة (Givora Golden Guarantee)' : 'Givora Golden Quality Guarantee'}</span>
              </div>
              <p className="text-[var(--text-main)] font-medium leading-relaxed">
                {isAr
                  ? 'راحتك ورضاك التام هما مقياس نجاحنا. في حال وجود أي من الحالات التالية، نلتزم باستبدال هديتك فوراً وبشكل مجاني 100% دون أي تكلفة إضافية عليك، أو استرداد كامل أموالك:'
                  : 'Your complete delight is our sole metric. We guarantee instant 100% free replacement or full refund under the following conditions:'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
                <div className="p-3 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] space-y-1">
                  <strong className="text-emerald-600 dark:text-emerald-400 block font-bold">
                    {isAr ? '1. عيب مصنعي' : '1. Manufacturing Defect'}
                  </strong>
                  <span className="text-[var(--text-secondary)]">
                    {isAr ? 'أي عيب في خامة المنتج، الإطار، أو علبة الهدية' : 'Any flaw in materials, frames, or box finishes'}
                  </span>
                </div>
                <div className="p-3 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] space-y-1">
                  <strong className="text-emerald-600 dark:text-emerald-400 block font-bold">
                    {isAr ? '2. خطأ في التنفيذ' : '2. Execution Error'}
                  </strong>
                  <span className="text-[var(--text-secondary)]">
                    {isAr ? 'أي خطأ إملائي أو حفر مختلف عما حدده العميل' : 'Spelling or design mismatch from order details'}
                  </span>
                </div>
                <div className="p-3 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] space-y-1">
                  <strong className="text-emerald-600 dark:text-emerald-400 block font-bold">
                    {isAr ? '3. تلف أثناء الشحن' : '3. Transit Damage'}
                  </strong>
                  <span className="text-[var(--text-secondary)]">
                    {isAr ? 'أي كسر أو تلف ناتج عن نقل الشحنة وتوصيلها' : 'Any breakage or damage occurred during transit'}
                  </span>
                </div>
              </div>
            </div>

            {/* Custom Goods Clarification */}
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-4">
              <h2 className="text-base font-bold text-[var(--text-main)]">
                {isAr ? 'طبيعة المنتجات المخصصة وفقاً لقانون حماية المستهلك' : 'Personalized Items & Consumer Protection'}
              </h2>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {isAr
                  ? 'بموجب قانون حماية المستهلك المصري، فإن السلع المصنوعة خصيصاً بناءً على مواصفات حددها العميل (كالنقش بالاسم، الصور الشخصية، والتواريخ الخاصة) لا تخضع للإرجاع لمجرد تغيير الرأي بعد بدء التصنيع الفعلي، إلا في حالة وجود عيب أو خطأ تنفيذي، حيث نتحمل في هذه الحالة تكلفة الاستبدال وإعادة الشحن بالكامل.'
                  : 'In compliance with Egyptian e-commerce regulations, personalized bespoke goods crafted to custom specifications cannot be returned solely for change of mind, unless a flaw or manufacturing defect is present.'}
              </p>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {isAr
                  ? 'أما المنتجات القياسية غير المخصصة، فيمكن إرجاعها خلال 14 يوماً من الاستلام بشرط أن تكون بحالتها الأصلية غير المفتوحة داخل التغليف الأصلي.'
                  : 'Standard non-personalized goods may be returned within 14 days if unused and sealed in original packaging.'}
              </p>

              {/* 3 Step Process */}
              <div className="pt-4 border-t border-[var(--border-color)]">
                <h3 className="font-bold text-xs uppercase tracking-wider text-[var(--text-main)] mb-3">
                  {isAr ? 'خطوات تقديم طلب الاستبدال (في دقائق):' : '3-Step Replacement Process:'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <span className="font-bold block text-[var(--text-main)] mb-1">
                      {isAr ? '1. إرسال صورة المشكلة' : '1. Send Photo'}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {isAr ? `تواصل معنا واتساب على ${storeSettings.whatsapp} مع رقم الطلب وصورة المشكلة.` : 'WhatsApp us with your order number and photo.'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <span className="font-bold block text-[var(--text-main)] mb-1">
                      {isAr ? '2. اعتماد فوري' : '2. Instant Approval'}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {isAr ? 'يقوم فريق الجودة باعتماد الاستبدال خلال ساعتين عمل دون أي تعقيد.' : 'Our quality team approves replacement within 2 hours.'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    <span className="font-bold block text-[var(--text-main)] mb-1">
                      {isAr ? '3. شحن البديل مجاناً' : '3. Free Express Delivery'}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {isAr ? 'يتم تصنيع وشحن القطعة الجديدة لباب بيتك مجاناً بالكامل.' : 'Brand new piece dispatched directly to your doorstep.'}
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
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-5">
              <div>
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '1. أحكام عامة وأهلية الاستخدام' : '1. General Provisions & Eligibility'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'تحكم هذه الشروط والأحكام كافة المعاملات والطلبات المقدمة عبر موقع وتطبيقات جيفورا داخل جمهورية مصر العربية. يُعد استخدامك للموقع وإتمام أي طلب موافقة صريحة وكاملة على هذه الشروط.'
                    : 'These terms govern all transactions on Givora within Egypt. Placing an order constitutes full agreement to these terms.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '2. دقة بيانات التخصيص والمسؤولية' : '2. Accuracy of Customization Details'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'يتحمل العميل كامل المسؤولية عن صحة الحروف والأسماء والتواريخ المدخلة في خانات التخصيص. نحن نقوم بالحفر والطباعة طبقاً لما تم إدخاله في النظام، ويُرجى مراجعة التهجئة بدقة قبل تأكيد الطلب.'
                    : 'Clients are responsible for spelling accuracy and character details entered in customization fields.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '3. تعديل وإلغاء الطلبات' : '3. Order Modifications & Cancellations'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'يمكن طلب تعديل تفاصيل الحفر أو إلغاء الطلب خلال ساعتين فقط من إرساله، أو طالما أن حالة الطلب لا تزال "جديد" ولم يدخل مرحلة التجهيز والحفر الفعلي في الورش.'
                    : 'Modifications or cancellations are permitted within 2 hours of order placement, prior to physical workshop production.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '4. الملكية الفكرية والعلامة التجارية' : '4. Intellectual Property'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'العلامة التجارية جيفورا (GIVORA)، وشعارها، وكافة الصور وتصاميم البوكسات والمحتوى المعروض هي ملكية حصرية ومحمية بموجب قوانين حماية الملكية الفكرية المصرية والدولية، ويحظر نسخها أو استخدامها تجارياً دون إذن مسبق.'
                    : 'All trademarks, logos, photography, and bespoke box designs are proprietary assets protected under intellectual property laws.'}
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-base font-bold text-[var(--text-main)] mb-1">
                  {isAr ? '5. القانون الواجب التطبيق وفض النزاعات' : '5. Governing Law & Jurisdiction'}
                </h2>
                <p className="text-[var(--text-secondary)]">
                  {isAr
                    ? 'تخضع هذه الاتفاقية وتفسر وفقاً للقوانين واللوائح السارية في جمهورية مصر العربية، وتختص المحاكم المصرية المختصة بالقاهرة بأي نزاع لا يمكن حله ودياً.'
                    : 'These terms are governed by the laws of the Arab Republic of Egypt, with Cairo courts holding exclusive jurisdiction.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 6: FAQ */}
        {pageKey === 'faq' && (
          <div className="space-y-6">
            {/* Search and Category Filters */}
            <div className="p-4 sm:p-6 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-4">
              <div className="relative">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  placeholder={isAr ? 'ابحث عن إجابة لسؤالك (مثلاً: الشحن، التخصيص، عربون، الصور)...' : 'Search questions (e.g. shipping, engraving, payment)...'}
                  value={faqSearch}
                  onChange={(e) => setFaqSearch(e.target.value)}
                  className="w-full h-11 ps-9 pe-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)] text-xs sm:text-sm text-[var(--text-main)] focus:outline-none focus:ring-1 focus:ring-neutral-900 dark:focus:ring-white transition-all"
                />
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { id: 'all', label: isAr ? 'الكل' : 'All' },
                  { id: 'custom', label: isAr ? 'التخصيص والحفر' : 'Customization' },
                  { id: 'shipping', label: isAr ? 'الشحن والتوصيل' : 'Shipping' },
                  { id: 'payment', label: isAr ? 'طرق الدفع' : 'Payment' },
                  { id: 'guarantee', label: isAr ? 'الضمان والاستبدال' : 'Guarantee' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setFaqCategory(cat.id as any)}
                    className={`px-3 py-1.5 rounded-xs transition-colors cursor-pointer ${
                      faqCategory === cat.id
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold'
                        : 'border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Accordion List */}
            <div className="space-y-3">
              {filteredFaqs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--text-secondary)] border border-[var(--border-color)] rounded-sm bg-[var(--card-bg)]">
                  {isAr ? 'لم نعثر على نتائج مطابقة لبحثك. تواصل معنا مباشرة عبر واتساب!' : 'No matching questions found. Chat with our concierge!'}
                </div>
              ) : (
                filteredFaqs.map((item, idx) => {
                  const isOpen = openFaqIndex === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] overflow-hidden transition-all shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                        className="w-full flex items-center justify-between p-4 sm:p-5 text-start cursor-pointer hover:bg-[var(--bg-secondary)]/50 transition-colors"
                      >
                        <span className="font-bold text-xs sm:text-sm text-[var(--text-main)] flex items-center gap-2.5">
                          <HelpCircle className="h-4 w-4 text-neutral-400 shrink-0" />
                          <span>{item.q[locale]}</span>
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-[var(--text-secondary)] transition-transform duration-200 shrink-0 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {isOpen && (
                        <div className="px-5 pb-5 pt-1 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/30">
                          <p>{item.a[locale]}</p>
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
          <div className="space-y-6 text-xs sm:text-sm leading-relaxed">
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
                  <h3 className="font-bold text-sm text-[var(--text-main)] group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                    {isAr ? 'محادثة مباشرة عبر واتساب' : 'Live WhatsApp Concierge'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {isAr ? 'أسرع طريقة للتواصل ومتابعة الهدايا والتفاصيل' : 'Instant response for customization and order tracking'}
                  </p>
                  <p className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 dir-ltr pt-1">
                    {storeSettings.whatsapp}
                  </p>
                </div>
              </a>

              {/* Phone Card */}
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
            <div className="p-6 sm:p-8 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-4">
              <h3 className="font-bold text-sm text-[var(--text-main)]">
                {isAr ? 'منصات التواصل الاجتماعي الرسمية' : 'Official Social Media Channels'}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr
                  ? 'تابعونا لمشاهدة أحدث تصاميم بوكسات الهدايا، مقاطع حفر الليزر، وأفكار المفاجآت اليومية:'
                  : 'Follow us to explore our latest box designs, laser workshops, and surprise inspiration:'}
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
              {isAr ? 'هل لديك أي استفسار عن هديتك أو ترغب في تعديل تفاصيل؟' : 'Have a Question or Need Help with a Gift?'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr ? 'فريق خدمة عملاء جيفورا متواجد لخدمتك ومساعدتك في أي لحظة' : 'The Givora concierge is always delighted to assist you'}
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
