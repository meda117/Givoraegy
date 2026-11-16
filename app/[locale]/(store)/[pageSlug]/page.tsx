import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getMainCategories } from '@/lib/firebase/categories';
import { CategoryPageClient } from '@/components/store/category/category-page-client';
import type { Locale } from '@/types';

type Props = { params: Promise<{ locale: string; pageSlug: string }> };

const PAGES_DATA: Record<string, { title: { ar: string; en: string }; content: { ar: string; en: string } }> = {
  'about-us': {
    title: { ar: 'عن جيفورا', en: 'About Givora' },
    content: {
      ar: 'جيفورا هو براند مصري راقي للهدايا والتجارب الرقمية المميزة. بنجمع بين أناقة بوكسات الهدايا المنسقة، والهدايا المودرن اللي بتتصمم بالاسم والصور مخصوص، وتجارب الذكريات الرقمية اللي تفضل عايشة.',
      en: 'Givora is an upscale Egyptian gifting brand and digital experiences platform, combining physical gift boxes, trending personalized gifts, and unforgettable digital memories across Egypt.',
    },
  },
  'contact-us': {
    title: { ar: 'كلمنا', en: 'Contact Us' },
    content: {
      ar: 'يسعدنا جداً تواصلكم معانا في أي وقت. فريق خدمة عملاء جيفورا جاهز يساعدكم في اختيار الهدية وتجهيز المفاجأة عبر الواتساب على 01026027582 أو الإيميل: care@givora.com',
      en: 'We are delighted to assist you anytime. The Givora concierge team is ready to help you curate your gifts and surprises via WhatsApp (+20 102 602 7582) or email: care@givora.com',
    },
  },
  'faq': {
    title: { ar: 'الأسئلة الشائعة', en: 'Frequently Asked Questions' },
    content: {
      ar: 'إزاي أطلب؟ وهل ينفع أخفي السعر عن المستلم؟ أكيد، تقدّر تفعّل خيار إخفاء السعر وتكتب رسالة إهداء شيك على كارت هدايا أنيق في صفحة تأكيد الأوردر.',
      en: 'How do I order? Can I hide prices from the recipient? Absolutely! Simply enable the "Hide Price" toggle at checkout and add your personalized gift message.',
    },
  },
  'privacy-policy': {
    title: { ar: 'سياسة الخصوصية', en: 'Privacy Policy' },
    content: {
      ar: 'نحن في جيفورا نلتزم بحماية خصوصية بياناتكم الشخصية ومعلومات مستلمي الهدايا بأعلى معايير الأمان والتشفير.',
      en: 'At Givora, we are committed to safeguarding your personal data and gift recipient information with the highest security and encryption standards.',
    },
  },
  'terms-and-conditions': {
    title: { ar: 'الشروط والأحكام', en: 'Terms & Conditions' },
    content: {
      ar: 'تخضع جميع الطلبات والخدمات المقدمة عبر منصة جيفورا للشروط والأنظمة المعمول بها للتجارة الإلكترونية في مصر.',
      en: 'All orders and services provided through Givora are subject to standard Egyptian e-commerce laws and regulations.',
    },
  },
  'shipping-policy': {
    title: { ar: 'سياسة الشحن والتوصيل', en: 'Shipping Policy' },
    content: {
      ar: 'نوفر خدمة التوصيل السريع لجميع محافظات جمهورية مصر العربية (القاهرة والجيزة والإسكندرية وجميع محافظات الدلتا والصعيد والقناة). شحن مجاني للطلبات بقيمة 1000 ج.م وأكتر في القاهرة والجيزة. التوصيل الرقمي فوري في ثواني.',
      en: 'We offer express delivery across all Egyptian governorates (Cairo, Giza, Alexandria, Delta, Canal, and Upper Egypt). Enjoy free shipping on orders of 1000 EGP or more in Cairo & Giza. Digital gifts are delivered instantaneously.',
    },
  },
  'returns-policy': {
    title: { ar: 'سياسة الإرجاع والاستبدال', en: 'Returns Policy' },
    content: {
      ar: 'نظراً لطبيعة المنتجات المخصصة والهدايا المصممة خصيصاً بالاسم أو الصور، فإن الإرجاع متاح فقط في حالة وجود عيب مصنعي أو تلف في الشحنة.',
      en: 'Due to the personalized nature of our custom-crafted gifts, returns are accepted exclusively in cases of manufacturing defects or transit damage.',
    },
  },
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, pageSlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  // 1. Static Informational Page
  const staticPage = PAGES_DATA[pageSlug];
  if (staticPage) {
    return {
      title: `${staticPage.title[loc]} | Givora`,
    };
  }

  // 2. Dynamic Category Search
  const mainCategories = await getMainCategories();
  const matchedMain = mainCategories.find(
    (c) => c.slug === pageSlug || c.id === pageSlug
  );
  if (matchedMain) {
    const title = matchedMain.name?.[loc] || matchedMain.name?.ar;
    const desc = matchedMain.description?.[loc] || matchedMain.description?.ar;
    return {
      title: `${title} | Givora`,
      description: desc,
    };
  }

  // 3. Dynamic Subcategory Search
  for (const mainCat of mainCategories) {
    const matchedSub = (mainCat.subcategories || []).find(
      (s) => s.slug === pageSlug || s.id === pageSlug
    );
    if (matchedSub) {
      const title = matchedSub.name?.[loc] || matchedSub.name?.ar;
      return {
        title: `${title} | Givora`,
      };
    }
  }

  return {
    title: 'Givora | جيفورا',
  };
}

export default async function DynamicSlugPage({ params }: Props) {
  const { locale, pageSlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  // 1. Static informational pages (about-us, privacy-policy, etc.)
  const page = PAGES_DATA[pageSlug];
  if (page) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
        <div className="text-center mb-10">
          <h1 className="text-2xl sm:text-3xl font-bold text-neutral-950 dark:text-white mb-3">
            {page.title[loc]}
          </h1>
          <div className="h-0.5 w-12 bg-neutral-900 dark:bg-neutral-100 mx-auto" />
        </div>

        <div className="bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm p-6 sm:p-10 shadow-xs leading-relaxed text-neutral-800 dark:text-neutral-200 text-sm sm:text-base">
          <p>{page.content[loc]}</p>
        </div>
      </div>
    );
  }

  // 2. Fetch categories from Firestore
  const mainCategories = await getMainCategories();

  // 3. Does pageSlug match a Main Category?
  const matchedMain = mainCategories.find(
    (c) => c.slug === pageSlug || c.id === pageSlug
  );
  if (matchedMain) {
    return (
      <CategoryPageClient
        title={matchedMain.name?.[loc] || matchedMain.name?.ar}
        description={matchedMain.description?.[loc] || matchedMain.description?.ar}
        badge={matchedMain.badge?.[loc] || matchedMain.badge?.ar}
        mainCategory={matchedMain.slug || matchedMain.id}
        mainCategoryId={matchedMain.id}
        subcategories={matchedMain.subcategories || []}
        products={[]}
        locale={loc}
      />
    );
  }

  // 4. Does pageSlug match a Subcategory within any Main Category?
  for (const mainCat of mainCategories) {
    const matchedSub = (mainCat.subcategories || []).find(
      (s) => s.slug === pageSlug || s.id === pageSlug
    );
    if (matchedSub) {
      return (
        <CategoryPageClient
          title={mainCat.name?.[loc] || mainCat.name?.ar}
          description={mainCat.description?.[loc] || mainCat.description?.ar}
          badge={mainCat.badge?.[loc] || mainCat.badge?.ar}
          mainCategory={mainCat.slug || mainCat.id}
          mainCategoryId={mainCat.id}
          subcategories={mainCat.subcategories || []}
          products={[]}
          locale={loc}
          initialSubcategory={matchedSub.slug || matchedSub.id}
        />
      );
    }
  }

  // 5. If not found in any static page, main category, or subcategory:
  notFound();
}
