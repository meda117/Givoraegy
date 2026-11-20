import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getMainCategories } from '@/lib/firebase/categories';
import { CategoryPageClient } from '@/components/store/category/category-page-client';
import { InfoPageClient, type InfoPageSlug } from '@/components/store/pages/info-page-client';
import type { Locale } from '@/types';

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

  // 1. Static Informational Page (with aliases support)
  const normalizedKey = normalizePageSlug(pageSlug);
  if (normalizedKey && STATIC_TITLES[normalizedKey]) {
    return {
      title: `${STATIC_TITLES[normalizedKey][loc]} | Givora`,
    };
  }

  // 2. Dynamic Main Category Search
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

  // 1. Static informational pages (about-us, privacy-policy, shipping, returns, terms, faq, contact)
  const normalizedKey = normalizePageSlug(pageSlug);
  if (normalizedKey) {
    let customContentAr = '';
    let customContentEn = '';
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
      // Check if admin customized page content in Firestore
      const pageSnap = await getDoc(doc(db, 'website_pages', normalizedKey));
      if (pageSnap.exists()) {
        const pageData = pageSnap.data();
        customContentAr = pageData.contentAr || '';
        customContentEn = pageData.contentEn || '';
      }

      // Load store settings for phone, WhatsApp & social media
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
        customContentAr={customContentAr}
        customContentEn={customContentEn}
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
