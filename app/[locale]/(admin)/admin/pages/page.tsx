'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import Link from 'next/link';
import {
  FileText,
  Check,
  ExternalLink,
  Languages,
  RotateCcw,
  ShieldCheck,
  Truck,
  Heart,
  HelpCircle,
  Phone,
  Lock,
} from 'lucide-react';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Locale } from '@/types';

export interface AdminPageEntry {
  slug: string;
  nameAr: string;
  nameEn: string;
  subtitleAr: string;
  subtitleEn: string;
  contentAr: string;
  contentEn: string;
  iconName?: string;
}

export const DEFAULT_ADMIN_PAGES: AdminPageEntry[] = [
  {
    slug: 'about-us',
    nameAr: 'احنا مين؟ قصة جيفورا',
    nameEn: 'About Givora & Our Story',
    subtitleAr: 'متجر مصري متنوع للمنتجات التريندي وبوكسات الهدايا',
    subtitleEn: 'A modern Egyptian online store for trendy products & curated gift boxes',
    contentAr:
      'جيفورا (Givora) متجر مصري عصري هدفه يجمعلك تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي في مكان واحد — سواء بتشتري لنفسك أو بتختار هدية لحد غالي عليك.\n\nعندنا تشكيلة متنوعة ومتجددة باستمرار:\n• منتجات تريندي ومميزة جاهزة للشحن الفوري تناسب كل الأذواق.\n• قسم خاص ببوكسات الهدايا المتنسقة بذوق عالي لكل المناسبات.\n• منتجات تقدر تخصصها بالاسم أو الصورة لو حابب تضيف لمستك الخاصة.\n\nبنجمعلك بين الخامات الممتازة، والتغليف الشيك، والتوصيل السريع لكل محافظات مصر.',
    contentEn:
      'Givora is a modern Egyptian online store bringing together a wide selection of the latest trendy products—whether you are shopping for yourself or picking out a thoughtful gift.\n\nOur curated selection features:\n• Diverse trendy products ready for fast nationwide shipping.\n• A dedicated department for curated gift boxes for every occasion.\n• Optional custom & personalized products crafted to your taste.\n\nWe unite great quality, stylish packaging, and fast nationwide delivery across Egypt.',
    iconName: 'Heart',
  },
  {
    slug: 'privacy-policy',
    nameAr: 'خصوصيتك وأمان بياناتك',
    nameEn: 'Privacy & Data Protection Policy',
    subtitleAr: 'بياناتك وصورك في أمان تام وبأعلى درجات الخصوصية والسرية',
    subtitleEn: 'Committed to complete confidentiality and data protection',
    contentAr:
      'في جيفورا، راحتك وخصوصيتك عندنا رقم واحد:\n\n1. أمان بياناتك: كل بيانات طلبك وعنوانك محمية ومشفرة ومحدش بيشوفها غير فريق التجهيز والشحن عشان طلبك يوصلك مظبوط.\n2. سرية الصور والرسائل: أي صور شخصية أو كلام خاص بترفعه للطباعة أو التخصيص بيكون في سرية تامة، ومحدش بيطلع عليه غير المختص بتجهيز هديتك، وبيتمسح نهائياً بعد ما تستلم طلبك وتطمن عليه.\n3. خصوصية الإهداء (إخفاء السعر): لو بتبعت الهدية مباشرة للشخص اللي بتحبه، تقدر تفعل خيار إخفاء السعر وقت الطلب وهنغلفها بشكل شيك جداً من غير أي فاتورة أو أسعار.',
    contentEn:
      'At Givora, customer and recipient privacy is held to the highest international standards:\n\n1. Data Security & Encryption: All transactions and personal data are strictly encrypted.\n2. Confidentiality of Photos & Keepsakes: Uploaded personal photos and messages for gift customization are kept strictly private and permanently wiped from our systems following verified delivery.\n3. Discreet Gifting: We offer full price-hiding on parcels shipped directly to gift recipients.',
    iconName: 'Lock',
  },
  {
    slug: 'shipping-policy',
    nameAr: 'الشحن والتوصيل',
    nameEn: 'Shipping & Delivery Policy',
    subtitleAr: 'بنوصّلك هديتك لحد باب البيت في كل محافظات مصر بأمان وسرعة',
    subtitleEn: 'Reliable express delivery across all 27 Egyptian governorates',
    contentAr:
      'خدمة الشحن في جيفورا بتغطي كل محافظات ومراكز مصر:\n\n• سرعة التجهيز: الهدايا الجاهزة بتتشحن خلال 24 ساعة، والهدايا اللي فيها تخصيص أو تجهيز خاص بتاخد من 24 لـ 48 ساعة عمل.\n• مدة التوصيل: من 1 لـ 2 يوم عمل للقاهرة والجيزة والإسكندرية، ومن 2 لـ 4 أيام عمل لباقي المحافظات.\n• تغليف آمن وشيك: بنغلف كل هدية بحماية ممتازة عشان العلب وكروت الإهداء توصلك زي الفل من غير أي خدش.\n• عروض الشحن المجاني: بتتطبق أوتوماتيك في السلة لما يكون في عرض شحن مجاني شغال على المتجر.',
    contentEn:
      'Givora delivers across all 27 Egyptian governorates with dedicated care:\n\n• Preparation Time: Ready gifts dispatch within 24 hours; custom-curated or personalized items take 24-48 business hours.\n• Delivery Duration: 1-2 business days for Cairo, Giza, and Alexandria; 2-4 business days for other governorates.\n• Protective Packaging: Triple-layer protective packaging ensures gifts arrive in pristine condition.\n• Free Shipping: Applied automatically in accordance with store promotions and thresholds.',
    iconName: 'Truck',
  },
  {
    slug: 'returns-policy',
    nameAr: 'الاستبدال والضمان',
    nameEn: 'Returns, Refunds & Golden Guarantee',
    subtitleAr: 'ضمان جيفورا: حقك مضمون 100% واستبدال فوري مجاني لأي مشكلة',
    subtitleEn: 'Givora Golden Guarantee: 100% satisfaction and customer protection',
    contentAr:
      'مع جيفورا اطمن خالص، حقك محفوظ دايماً:\n\n• الهدايا والمنتجات الجاهزة: تقدر تستبدلها أو ترجعها خلال 14 يوم من الاستلام طالما لسه بحالتها الأصلية وبتغليفها.\n• الهدايا المخصصة بالاسم أو الصورة: لأنها بتتعمل مخصوص ليك، مش بتترجع إلا لو فيها أي عيب صناعة أو غلطة في التنفيذ أو تلف حصل في الشحن — وساعتها بنستبدلها فوراً على حسابنا.\n• ضمان جيفورا الذهبي: لو حصل أي خطأ من ناحيتنا أو حاجة وصلت مش مظبوطة، بنبعتلك بديل جديد فوراً ومجاناً، أو بنرجّعلك فلوسك كاملة خلال 24 ساعة على إنستاباي أو المحفظة.',
    contentEn:
      'Your rights are fully protected under Egyptian Consumer Protection regulations:\n\n• Standard Ready Gifts: Eligible for return or exchange within 14 days of receipt, provided items are unused in original packaging.\n• Custom & Personalized Items: Since they are crafted specifically for a designated recipient, they are eligible for instant replacement or refund in case of manufacturing flaws, personalization errors, or shipping damage.\n• Givora Golden Guarantee: In the event of any defect or transit issue, we provide a 100% free immediate replacement or full refund within 24 hours via InstaPay or mobile wallets.',
    iconName: 'RotateCcw',
  },
  {
    slug: 'terms-and-conditions',
    nameAr: 'الشروط والأحكام',
    nameEn: 'Terms & Conditions',
    subtitleAr: 'قواعد واضحة وبسيطة تضمن حقك وحقنا وتخليك مرتاح وانت بتطلب',
    subtitleEn: 'Rules and regulations governing Givora products and services',
    contentAr:
      'عشان تجربتك معانا تكون سلسة ومريحة:\n\n• بيانات التوصيل: ياريت تتأكد من رقم الموبايل والعنوان صح وقت الطلب عشان المندوب يوصلك بسهولة من غير تأخير.\n• مراجعة التخصيص: لو بتطلب حفر اسم أو عبارة، راجع الحروف كويس، ولو حبيت تعدل أي حاجة كلمنا خلال ساعتين من الطلب قبل ما نبدأ التجهيز.\n• إلغاء الطلب: تقدر تلغي أي طلب جاهز قبل ما يخرج للشحن، والطلبات المخصصة بنبدأ تنفيذها فور التأكيد.\n• حقوق التصميم: كل الصور والتصاميم المعروضة على المتجر خاصة بعلامة جيفورا.',
    contentEn:
      'Terms and conditions governing purchases on Givora:\n\n• Accurate Information: Customers are responsible for providing correct contact and delivery address details.\n• Personalized Orders: Please verify text and spelling carefully. Edits are accommodated within 2 hours of placement before production begins.\n• Cancellations: Ready orders may be cancelled prior to dispatch. Custom orders enter active preparation upon confirmation.\n• Intellectual Property: All designs, branding, and imagery are proprietary assets of Givora.',
    iconName: 'ShieldCheck',
  },
  {
    slug: 'faq',
    nameAr: 'أسئلة كتير بتتسأل',
    nameEn: 'Frequently Asked Questions',
    subtitleAr: 'إجابات سريعة وواضحة على كل الأسئلة اللي ممكن تيجي في بالك',
    subtitleEn: 'Comprehensive answers to all your questions about orders, products, and delivery',
    contentAr:
      'إجابات أكتر الأسئلة اللي عملاء جيفورا بيسألوها:\n\n• إيه أنواع المنتجات الموجودة في المتجر؟\nجيفورا متجر متنوع فيه تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي الجاهزة للشحن الفوري، ومنتجات قابلة للتخصيص، وكمان قسم خاص ببوكسات الهدايا.\n\n• ينفع أبعت الطلب كهدية للشخص مباشرة من غير ما يعرف السعر؟\nأكيد طبعاً! فعّل خيار "إخفاء السعر" وقت إتمام الطلب وهنغلفه بشكل شيك مع كارت إهداء برسالتك ومن غير أي أسعار.\n\n• الطلب بياخد وقت قد إيه عشان يوصل؟\nالمنتجات الجاهزة بتتشحن خلال 24 ساعة، والمنتجات المخصصة خلال 24-48 ساعة، والتوصيل بياخد 1-2 يوم للقاهرة والجيزة وإسكندرية و2-4 أيام لباقي المحافظات.\n\n• إيه طرق الدفع المتاحة؟\nمتاح الدفع عند الاستلام، والتحويل الفوري على إنستاباي (InstaPay)، وكل المحافظ الإلكترونية (فودافون كاش، أورنج، اتصالات، وي باي).',
    contentEn:
      'Frequently Asked Questions at Givora:\n\n• What types of products do you offer?\nGivora offers a wide, curated selection of ready-to-ship trendy products, optional custom items, plus a curated gift boxes department.\n\n• Can an order be sent directly as a gift without pricing?\nAbsolutely. Select "Hide Price" at checkout and we will package it cleanly with a custom card and no price invoice.\n\n• How long does preparation and shipping take?\nReady items dispatch within 24 hours, custom items in 24-48 hours. Delivery takes 1-2 days for Cairo/Alexandria, and 2-4 days for other regions.\n\n• What payment methods are supported?\nWe accept Cash on Delivery, InstaPay instant transfers, and all Egyptian mobile wallets.',
    iconName: 'HelpCircle',
  },
  {
    slug: 'contact-us',
    nameAr: 'تواصل معنا',
    nameEn: 'Contact Us & Concierge',
    subtitleAr: 'فريق جيفورا معاك كل يوم عشان نساعدك تختار وتجهز أحلى هدية',
    subtitleEn: 'The Givora concierge team is available daily to assist with gift curation',
    contentAr:
      'فريق خدمة عملاء وكونسيرج جيفورا يسعد دائماً بالتواصل معكم وتقديم المساعدة في كل ما يخص هداياكم:\n\n• واتساب مباشر: متاح يومياً على مدار الأسبوع للرد السريع وتنسيق الطلبات الخاصة.\n• اتصال هاتفي: للتواصل المباشر والاستفسارات العاجلة.\n• البريد الإلكتروني: لاستفسارات الهدايا المؤسسية والشركات والمناسبات الكبرى.\n• مواعيد العمل: يومياً من الساعة 10:00 صباحاً حتى 11:00 مساءً بتوقيت القاهرة.',
    contentEn:
      'The Givora customer care and concierge team is dedicated to helping you select and customize the perfect gift:\n\n• Direct WhatsApp: Available daily for quick assistance and bespoke orders.\n• Direct Phone: For instant calls and urgent inquiries.\n• Email Support: For corporate orders and formal inquiries.\n• Working Hours: Daily from 10:00 AM to 11:00 PM (Cairo Time).',
    iconName: 'Phone',
  },
];

export default function AdminPagesManager() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';

  const [pages, setPages] = useState<AdminPageEntry[]>(DEFAULT_ADMIN_PAGES);
  const [selectedSlug, setSelectedSlug] = useState<string>('about-us');

  // Form Fields for Current Selected Page
  const [nameAr, setNameAr] = useState(DEFAULT_ADMIN_PAGES[0].nameAr);
  const [nameEn, setNameEn] = useState(DEFAULT_ADMIN_PAGES[0].nameEn);
  const [subtitleAr, setSubtitleAr] = useState(DEFAULT_ADMIN_PAGES[0].subtitleAr);
  const [subtitleEn, setSubtitleEn] = useState(DEFAULT_ADMIN_PAGES[0].subtitleEn);
  const [contentAr, setContentAr] = useState(DEFAULT_ADMIN_PAGES[0].contentAr);
  const [contentEn, setContentEn] = useState(DEFAULT_ADMIN_PAGES[0].contentEn);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Load all pages from Firestore website_pages
  useEffect(() => {
    async function loadPages() {
      setIsLoading(true);
      try {
        const snap = await getDocs(collection(db, COLLECTIONS.WEBSITE_PAGES));
        if (!snap.empty) {
          const map: Record<string, Partial<AdminPageEntry>> = {};
          snap.forEach((d) => {
            map[d.id] = d.data() as Partial<AdminPageEntry>;
          });

          const merged = DEFAULT_ADMIN_PAGES.map((p) => ({
            ...p,
            nameAr: map[p.slug]?.nameAr || p.nameAr,
            nameEn: map[p.slug]?.nameEn || p.nameEn,
            subtitleAr: map[p.slug]?.subtitleAr || p.subtitleAr,
            subtitleEn: map[p.slug]?.subtitleEn || p.subtitleEn,
            contentAr: map[p.slug]?.contentAr || p.contentAr,
            contentEn: map[p.slug]?.contentEn || p.contentEn,
          }));

          setPages(merged);
          const first = merged[0];
          setNameAr(first.nameAr);
          setNameEn(first.nameEn);
          setSubtitleAr(first.subtitleAr);
          setSubtitleEn(first.subtitleEn);
          setContentAr(first.contentAr);
          setContentEn(first.contentEn);
        }
      } catch (err) {
        console.warn('Error loading website pages from Firestore:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadPages();
  }, []);

  const handleSelect = (p: AdminPageEntry) => {
    setSelectedSlug(p.slug);
    setNameAr(p.nameAr);
    setNameEn(p.nameEn);
    setSubtitleAr(p.subtitleAr);
    setSubtitleEn(p.subtitleEn);
    setContentAr(p.contentAr);
    setContentEn(p.contentEn);
  };

  // Helper to auto-translate empty English fields from Arabic
  const handleAutoTranslate = async () => {
    setIsTranslating(true);
    try {
      // 1. Translate Title if needed
      let translatedName = nameEn;
      if (nameAr.trim()) {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: nameAr.trim(), from: 'ar', to: 'en' }),
        });
        if (res.ok) {
          const d = await res.json();
          if (d.translatedText) translatedName = d.translatedText;
        }
      }

      // 2. Translate Subtitle if needed
      let translatedSubtitle = subtitleEn;
      if (subtitleAr.trim()) {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: subtitleAr.trim(), from: 'ar', to: 'en' }),
        });
        if (res.ok) {
          const d = await res.json();
          if (d.translatedText) translatedSubtitle = d.translatedText;
        }
      }

      // 3. Translate Content if needed
      let translatedContent = contentEn;
      if (contentAr.trim()) {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: contentAr.trim(), from: 'ar', to: 'en' }),
        });
        if (res.ok) {
          const d = await res.json();
          if (d.translatedText) translatedContent = d.translatedText;
        }
      }

      setNameEn(translatedName);
      setSubtitleEn(translatedSubtitle);
      setContentEn(translatedContent);
    } catch (err) {
      console.warn('Translation error:', err);
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      let finalNameEn = nameEn;
      let finalSubtitleEn = subtitleEn;
      let finalContentEn = contentEn;

      // Auto-translate if English values were left completely blank
      if (!finalNameEn && nameAr) {
        try {
          const res = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: nameAr.trim(), from: 'ar', to: 'en' }),
          });
          if (res.ok) {
            const d = await res.json();
            if (d.translatedText) finalNameEn = d.translatedText;
          }
        } catch (_) {}
      }

      if (!finalContentEn && contentAr) {
        try {
          const res = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: contentAr.trim(), from: 'ar', to: 'en' }),
          });
          if (res.ok) {
            const d = await res.json();
            if (d.translatedText) finalContentEn = d.translatedText;
          }
        } catch (_) {}
      }

      const updatedPageData: AdminPageEntry = {
        slug: selectedSlug,
        nameAr: nameAr.trim(),
        nameEn: finalNameEn.trim(),
        subtitleAr: subtitleAr.trim(),
        subtitleEn: finalSubtitleEn.trim(),
        contentAr: contentAr.trim(),
        contentEn: finalContentEn.trim(),
      };

      await setDoc(doc(db, COLLECTIONS.WEBSITE_PAGES, selectedSlug), {
        ...updatedPageData,
        updatedAt: new Date().toISOString(),
      });

      setNameEn(finalNameEn);
      setContentEn(finalContentEn);

      setPages((prev) =>
        prev.map((p) => (p.slug === selectedSlug ? { ...p, ...updatedPageData } : p))
      );

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      console.error('Failed to save page to Firestore:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const currentPage = pages.find((p) => p.slug === selectedSlug) || pages[0];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1
            className="text-2xl font-light text-[var(--text-main)]"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
          >
            {isAr ? 'إدارة صفحات ومحتوى الموقع (CMS)' : 'Website Pages & Content Manager'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'التحكم الكامل في أسماء وعناوين ومحتوى جميع صفحات الموقع الثابتة (من نحن، السياسات، الأسئلة الشائعة، الشحن، الاسترجاع، تواصل معنا).'
              : 'Full control over titles, subtitles, and detailed content for all store informational and policy pages.'}
          </p>
        </div>

        {savedSuccess && (
          <span className="text-xs text-emerald-600 bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-1.5 rounded font-medium flex items-center gap-1.5 animate-in fade-in">
            <Check className="h-4 w-4" />
            <span>{isAr ? 'تم حفظ وتحديث الصفحة بنجاح في الموقع' : 'Page updated successfully!'}</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Column: Pages List */}
        <div className="bg-[var(--card-bg)] p-3 rounded-sm border border-[var(--border-color)] space-y-1.5 h-fit shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] px-3 py-2">
            {isAr ? 'قائمة الصفحات الرسمية (7)' : 'Official Pages (7)'}
          </p>

          {pages.map((p) => {
            const active = selectedSlug === p.slug;
            return (
              <button
                key={p.slug}
                type="button"
                onClick={() => handleSelect(p)}
                className={`w-full text-start px-3 py-3 rounded-sm text-xs font-medium transition-all flex items-center justify-between ${
                  active
                    ? 'bg-black text-white dark:bg-white dark:text-black font-semibold shadow-xs'
                    : 'text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className={`h-4 w-4 shrink-0 ${active ? 'opacity-100' : 'opacity-50'}`} />
                  <span className="truncate">{isAr ? p.nameAr : p.nameEn}</span>
                </div>
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${active ? 'bg-white/20 text-white dark:bg-black/20 dark:text-black' : 'text-[var(--text-secondary)]'}`}>
                  /{p.slug}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right Column: Full Editor Form */}
        <div className="lg:col-span-3 bg-[var(--card-bg)] p-6 sm:p-8 rounded-sm border border-[var(--border-color)] shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 mb-6 border-b border-[var(--border-color)] gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-[var(--text-main)]">
                  {isAr ? currentPage.nameAr : currentPage.nameEn}
                </h2>
                <span className="text-xs font-mono text-[var(--text-secondary)] bg-[var(--bg-secondary)] px-2 py-0.5 rounded border border-[var(--border-color)]">
                  /{selectedSlug}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {isAr ? 'قم بتعديل اسم الصفحة ووصفها ومحتواها بالتفصيل أدناه' : 'Edit page name, subtitle and content below'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href={`/${locale}/${selectedSlug}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--card-bg)] text-xs font-semibold text-[var(--text-main)] transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{isAr ? 'معاينة في الموقع' : 'Preview Live'}</span>
              </Link>
            </div>
          </div>

          {isLoading ? (
            <div className="py-24 flex flex-col justify-center items-center gap-3">
              <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
              <span className="text-xs text-[var(--text-secondary)]">{isAr ? 'جاري تحميل محتوى الصفحة...' : 'Loading content...'}</span>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-6">
              {/* Row 1: Page Titles */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[var(--text-main)] block mb-1.5">
                    {isAr ? 'اسم / عنوان الصفحة الرئيسي (بالعربية)' : 'Page Title (Arabic)'} *
                  </label>
                  <Input
                    value={nameAr}
                    onChange={(e) => setNameAr(e.target.value)}
                    required
                    placeholder={isAr ? 'مثال: عن جيفورا وقصة البراند' : 'e.g. About Givora & Our Story'}
                  />
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                    {isAr ? 'يظهر كعنوان رئيسي في أعلى الصفحة وفي قائمة روابط الفوتر' : 'Displayed in hero header and footer'}
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-[var(--text-main)] block mb-1.5">
                    {isAr ? 'اسم / عنوان الصفحة الرئيسي (بالإنجليزية)' : 'Page Title (English)'}
                  </label>
                  <Input
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    placeholder="e.g. About Givora & Our Story"
                    dir="ltr"
                  />
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                    {isAr ? 'إذا تركته فارغاً سيتم ترجمته تلقائياً من الاسم العربي' : 'Auto-translated if left empty'}
                  </p>
                </div>
              </div>

              {/* Row 2: Page Subtitles */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[var(--text-main)] block mb-1.5">
                    {isAr ? 'العنوان الفرعي أو الوصف المختصر (بالعربية)' : 'Page Subtitle (Arabic)'}
                  </label>
                  <Input
                    value={subtitleAr}
                    onChange={(e) => setSubtitleAr(e.target.value)}
                    placeholder={isAr ? 'مثال: دار الهدايا الفاخرة وتنسيق المشاعر في مصر' : 'e.g. Modern store for trendy products & gift boxes'}
                  />
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                    {isAr ? 'يظهر تحت العنوان الرئيسي في البانر العلوي للصفحة' : 'Appears under the main hero title'}
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-[var(--text-main)] block mb-1.5">
                    {isAr ? 'العنوان الفرعي أو الوصف المختصر (بالإنجليزية)' : 'Page Subtitle (English)'}
                  </label>
                  <Input
                    value={subtitleEn}
                    onChange={(e) => setSubtitleEn(e.target.value)}
                    placeholder="e.g. The Egyptian house of luxury gifting"
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Row 3: Page Body Content (Arabic) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[var(--text-main)]">
                    {isAr ? 'محتوى الصفحة بالتفصيل (بالعربية)' : 'Full Page Body Content (Arabic)'} *
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={handleAutoTranslate}
                    isLoading={isTranslating}
                    leftIcon={<Languages className="h-3.5 w-3.5" />}
                  >
                    {isAr ? 'ترجمة الحقول للإنجليزية' : 'Auto-Translate to English'}
                  </Button>
                </div>
                <Textarea
                  value={contentAr}
                  onChange={(e) => setContentAr(e.target.value)}
                  rows={10}
                  required
                  placeholder={
                    isAr
                      ? 'اكتب تفاصيل وبنود وفقرات الصفحة هنا...'
                      : 'Write page details, sections, and paragraphs here...'
                  }
                  hint={
                    isAr
                      ? 'يمكنك كتابة فقرات متتالية ونقاط منظمة (باستخدام علامة •). سيتم تنسيقها وعرضها بشكل فاخر ومرتب داخل الصفحة.'
                      : 'You can write paragraphs and bullet points (using •). They will be formatted cleanly on the page.'
                  }
                />
              </div>

              {/* Row 4: Page Body Content (English) */}
              <div>
                <label className="text-xs font-bold text-[var(--text-main)] block mb-1.5">
                  {isAr ? 'محتوى الصفحة بالتفصيل (بالإنجليزية) - اختياري' : 'Full Page Body Content (English)'}
                </label>
                <Textarea
                  value={contentEn}
                  onChange={(e) => setContentEn(e.target.value)}
                  rows={8}
                  dir="ltr"
                  placeholder={
                    isAr
                      ? 'أدخل المحتوى الإنجليزي هنا أو اتركه فارغاً للترجمة التلقائية...'
                      : 'Enter English body content here or leave empty for auto-translation...'
                  }
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-[var(--border-color)] flex items-center justify-between">
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr ? 'يتم تطبيق التعديلات فور الحفظ في قاعدة البيانات المركزية.' : 'Changes apply immediately upon saving.'}
                </p>

                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    isLoading={isSaving}
                    leftIcon={<Check className="h-4 w-4" />}
                  >
                    {isAr ? 'حفظ وتطبيق التعديلات' : 'Save & Publish Changes'}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
