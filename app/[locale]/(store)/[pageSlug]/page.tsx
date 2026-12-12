import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getMainCategories } from '@/lib/firebase/categories';
import { CategoryPageClient } from '@/components/store/category/category-page-client';
import { InfoPageClient, type InfoPageSlug } from '@/components/store/pages/info-page-client';
import type { Locale } from '@/types';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string; pageSlug: string }> };

function normalizePageSlug(slug: string): InfoPageSlug | null {
  const s = slug.toLowerCase().trim();
  if (['about', 'about-us', 'about-givora'].includes(s)) return 'about-us';
  if (['privacy', 'privacy-policy', 'data-protection'].includes(s)) return 'privacy-policy';
  if (['shipping', 'shipping-policy', 'shipping-and-delivery', 'delivery', 'delivery-policy'].includes(s)) return 'shipping-policy';
  if (['returns', 'returns-policy', 'refund-policy', 'refunds', 'return-policy', 'exchange-policy'].includes(s)) return 'returns-policy';
  if (['terms', 'terms-and-conditions', 'terms-of-service', 'tos'].includes(s)) return 'terms-and-conditions';
  if (['faq', 'faqs', 'frequently-asked-questions'].includes(s)) return 'faq';
  if (['contact', 'contact-us'].includes(s)) return 'contact-us';
  return null;
}

const STATIC_TITLES: Record<InfoPageSlug, { ar: string; en: string }> = {
  'about-us': { ar: 'عن جيفورا وقصة البراند', en: 'About Givora' },
  'privacy-policy': { ar: 'سياسة الخصوصية وأمان البيانات', en: 'Privacy Policy' },
  'shipping-policy': { ar: 'سياسة الشحن والتوصيل في مصر', en: 'Shipping Policy' },
  'returns-policy': { ar: 'سياسة الاسترجاع والاستبدال والضمان', en: 'Returns & Guarantee' },
  'terms-and-conditions': { ar: 'الشروط والأحكام العامة', en: 'Terms & Conditions' },
  'faq': { ar: 'الأسئلة الشائعة والأجوبة', en: 'Frequently Asked Questions' },
  'contact-us': { ar: 'تواصل معنا وخدمة العملاء', en: 'Contact Us' },
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, pageSlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  // 1. Static Informational Page (with aliases and CMS custom titles support)
  const normalizedKey = normalizePageSlug(pageSlug);
  if (normalizedKey && STATIC_TITLES[normalizedKey]) {
    try {
      const pageSnap = await getDoc(doc(db, COLLECTIONS.WEBSITE_PAGES, normalizedKey));
      if (pageSnap.exists()) {
        const pData = pageSnap.data();
        const customTitle = loc === 'ar' ? (pData.nameAr || STATIC_TITLES[normalizedKey].ar) : (pData.nameEn || STATIC_TITLES[normalizedKey].en);
        const customDesc = loc === 'ar' ? pData.subtitleAr : pData.subtitleEn;
        return {
          title: `${customTitle} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`,
          description: customDesc || undefined,
          openGraph: {
            title: `${customTitle} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`,
            description: customDesc || undefined,
            siteName: loc === 'ar' ? 'جيفورا | Givora' : 'Givora',
            locale: loc === 'ar' ? 'ar_EG' : 'en_US',
            type: 'website',
          },
        };
      }
    } catch (_) {}

    return {
      title: `${STATIC_TITLES[normalizedKey][loc]} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`,
    };
  }

  // 2. Dynamic Main Category Search
  const mainCategories = await getMainCategories();
  const matchedMain = mainCategories.find(
    (c) => c.slug === pageSlug || c.id === pageSlug
  );
  if (matchedMain) {
    const title = matchedMain.name?.[loc] || matchedMain.name?.ar || matchedMain.name?.en;
    const desc =
      loc === 'ar'
        ? matchedMain.description?.ar || `تسوق أجدد منتجات ${title} من جيفورا بأفضل جودة وتوصيل سريع لكل محافظات مصر.`
        : matchedMain.description?.en || `Shop ${title} at Givora with fast delivery across Egypt.`;
    return {
      title: `${title} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`,
      description: desc,
      openGraph: {
        title: `${title} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`,
        description: desc,
        siteName: loc === 'ar' ? 'جيفورا | Givora' : 'Givora',
        locale: loc === 'ar' ? 'ar_EG' : 'en_US',
        type: 'website',
      },
    };
  }

  // 3. Dynamic Subcategory Search
  for (const mainCat of mainCategories) {
    const matchedSub = (mainCat.subcategories || []).find(
      (s) => s.slug === pageSlug || s.id === pageSlug
    );
    if (matchedSub) {
      const title = matchedSub.name?.[loc] || matchedSub.name?.ar || matchedSub.name?.en;
      return {
        title: `${title} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`,
      };
    }
  }

  return {
    title: loc === 'ar' ? 'Givora | جيفورا' : 'Givora',
  };
}

export default async function DynamicSlugPage({ params }: Props) {
  const { locale, pageSlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  // 1. Static informational pages (about-us, privacy-policy, shipping, returns, terms, faq, contact)
  const normalizedKey = normalizePageSlug(pageSlug);
  if (normalizedKey) {
    let customTitleAr = '';
    let customTitleEn = '';
    let customSubtitleAr = '';
    let customSubtitleEn = '';
    let customContentAr = '';
    let customContentEn = '';

    let shippingSettings = {
      freeShippingEnabled: false,
      freeShippingThreshold: 1000,
    };

    let storeSettings = {
      whatsapp: '01026027582',
      contactPhone: '01026027582',
      contactEmail: 'care@givora.com',
      facebookUrl: '',
      instagramUrl: '',
      tiktokUrl: '',
      siteNameAr: 'جيفورا',
      siteNameEn: 'Givora',
    };

    try {
      // 1. Check if admin customized page in Firestore website_pages
      const pageSnap = await getDoc(doc(db, COLLECTIONS.WEBSITE_PAGES, normalizedKey));
      if (pageSnap.exists()) {
        const pageData = pageSnap.data();
        customTitleAr = pageData.nameAr || '';
        customTitleEn = pageData.nameEn || '';
        customSubtitleAr = pageData.subtitleAr || '';
        customSubtitleEn = pageData.subtitleEn || '';
        customContentAr = pageData.contentAr || '';
        customContentEn = pageData.contentEn || '';
      }

      // 2. Load dynamic free shipping configuration
      const shippingSnap = await getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'shipping'));
      if (shippingSnap.exists()) {
        const shipData = shippingSnap.data();
        shippingSettings = {
          freeShippingEnabled: shipData.freeShippingEnabled === true,
          freeShippingThreshold:
            typeof shipData.globalThreshold === 'number'
              ? shipData.globalThreshold
              : parseFloat(shipData.globalThreshold) || 1000,
        };
      }

      // 3. Load store settings for phone, WhatsApp & social media
      const settingsSnap = await getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'));
      if (settingsSnap.exists()) {
        const sData = settingsSnap.data();
        storeSettings = {
          whatsapp: sData.whatsapp || '01026027582',
          contactPhone: sData.contactPhone || sData.whatsapp || '01026027582',
          contactEmail: sData.contactEmail || 'care@givora.com',
          facebookUrl: sData.facebookUrl || '',
          instagramUrl: sData.instagramUrl || '',
          tiktokUrl: sData.tiktokUrl || '',
          siteNameAr: sData.siteNameAr || 'جيفورا',
          siteNameEn: sData.siteNameEn || 'Givora',
        };
      }
    } catch (err) {
      console.warn('Error fetching Firestore data for info page:', err);
    }

    return (
      <InfoPageClient
        pageKey={normalizedKey}
        locale={loc}
        customTitleAr={customTitleAr}
        customTitleEn={customTitleEn}
        customSubtitleAr={customSubtitleAr}
        customSubtitleEn={customSubtitleEn}
        customContentAr={customContentAr}
        customContentEn={customContentEn}
        shippingSettings={shippingSettings}
        storeSettings={storeSettings}
      />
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
        title={matchedMain.name?.[loc] || matchedMain.name?.ar || matchedMain.name?.en}
        description={
          loc === 'ar'
            ? matchedMain.description?.ar || 'تشكيلة متنوعة من أجدد المنتجات المختارة بذوق عالي وجودة مضمونة'
            : matchedMain.description?.en || 'Explore our curated collection of trendy, high-quality products'
        }
        badge={loc === 'ar' ? matchedMain.badge?.ar : matchedMain.badge?.en}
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
          title={mainCat.name?.[loc] || mainCat.name?.ar || mainCat.name?.en}
          description={
            loc === 'ar'
              ? mainCat.description?.ar || 'تشكيلة متنوعة من أجدد المنتجات المختارة بذوق عالي وجودة مضمونة'
              : mainCat.description?.en || 'Explore our curated collection of trendy, high-quality products'
          }
          badge={loc === 'ar' ? mainCat.badge?.ar : mainCat.badge?.en}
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

  // 5. If completely unmapped, 404
  notFound();
}
