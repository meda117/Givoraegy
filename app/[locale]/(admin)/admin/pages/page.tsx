'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  FileText,
  Check,
  Sparkles,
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
import { db } from '@/lib/firebase/client';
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
    nameAr: 'عن جيفورا وقصة البراند',
    nameEn: 'About Givora & Our Story',
    subtitleAr: 'دار الهدايا الفاخرة وتنسيق المشاعر واللحظات الاستثنائية في مصر',
    subtitleEn: 'The Egyptian house of luxury gifting, curated sentiments, and memorable moments',
    contentAr:
      'جيفورا (Givora) هي دار مصرية راقية متخصصة في صناعة وتقديم تجارب الإهداء المتكاملة. نؤمن بأن الهدية ليست مجرد منتج، بل هي رسالة محبة وتقدير وتخليد للحظات السعيدة.\n\nنقدم تشكيلة استثنائية ومتنوعة تشمل:\n• بوكسات الهدايا المنسقة والفاخرة لمختلف المناسبات.\n• إكسسوارات عصرية وهدايا تريندي جاهزة للشحن الفوري.\n• خيارات التخصيص الراقي ونقش الأسماء والرسائل التذكارية لمن يرغب في لمسة خاصة.\n• تجارب وهدايا رقمية مبتكرة تصنع لحظة لا تُنسى.\n\nنجمع في جيفورا بين أرقى الخامات، والتغليف الملكي الأنيق، والسرعة الفائقة في التوصيل لكافة محافظات مصر.',
    contentEn:
      'Givora is an upscale Egyptian luxury gifting brand dedicated to crafting timeless gifting experiences. We believe a gift is a profound statement of appreciation and affection.\n\nOur diverse collection features:\n• Curated luxury gift boxes for every celebration.\n• Trending gifts and accessories ready for immediate delivery.\n• Bespoke personalized items with custom names and heartfelt inscriptions.\n• Innovative digital memory gifts.\n\nWe unite exquisite craftsmanship, signature royal wrapping, and fast nationwide delivery across Egypt.',
    iconName: 'Heart',
  },
  {
    slug: 'privacy-policy',
    nameAr: 'سياسة الخصوصية وأمان البيانات',
    nameEn: 'Privacy & Data Protection Policy',
    subtitleAr: 'التزام تام بأعلى معايير السرية التامة وحماية بياناتك وصورك التذكارية',
    subtitleEn: 'Committed to complete confidentiality and data protection',
    contentAr:
      'نلتزم في جيفورا بأعلى معايير الأمان وحماية خصوصية عملائنا ومستلمي الهدايا:\n\n1. حماية وتشفير البيانات: كافة المعاملات والبيانات الشخصية مشفرة بتقنيات أمان متطورة.\n2. سرية الصور والرسائل التذكارية: أي صور شخصية أو نصوص خاصة تُرفع للتخصيص أو الطباعة تخضع لسرية تامة، ولا يطلع عليها سوى الفني المختص بتجهيز الطلب، ويتم حذفها نهائياً من خوادمنا فور تأكيد استلام الهدية ورضاكم عنها.\n3. خصوصية الإهداء وإخفاء السعر: نوفر خيار إخفاء تفاصيل السعر والفاتورة عند الرغبة في إرسال الهدية مباشرة للمستلم بكل خصوصية ورقي.',
    contentEn:
      'At Givora, customer and recipient privacy is held to the highest international standards:\n\n1. Data Security & Encryption: All transactions and personal data are strictly encrypted.\n2. Confidentiality of Photos & Keepsakes: Uploaded personal photos and messages for gift customization are kept strictly private and permanently wiped from our systems following verified delivery.\n3. Discreet Gifting: We offer full price-hiding on parcels shipped directly to gift recipients.',
    iconName: 'Lock',
  },
  {
    slug: 'shipping-policy',
    nameAr: 'سياسة الشحن والتوصيل',
    nameEn: 'Shipping & Delivery Policy',
    subtitleAr: 'توصيل موثوق وسريع يغطي جميع محافظات جمهورية مصر العربية الـ 27',
    subtitleEn: 'Reliable express delivery across all 27 Egyptian governorates',
    contentAr:
      'تغطي خدمات الشحن في جيفورا كافة محافظات ومراكز جمهورية مصر العربية الـ 27:\n\n• سرعة التجهيز: يتم شحن الهدايا الجاهزة خلال 24 ساعة، بينما تستغرق الهدايا التي تتطلب تخصيصاً أو تنسيقاً خاصاً من 24 إلى 48 ساعة عمل.\n• مدة التوصيل: من 1 إلى 2 يوم عمل للقاهرة والجيزة والإسكندرية، ومن 2 إلى 4 أيام عمل لباقي المحافظات.\n• التغليف المحمي: تُغلف الهدايا بحماية ثلاثية الطبقات تضمن وصول العلب وكروت الإهداء بحالتها الفاخرة دون أي خدش.\n• الشحن المجاني: يُطبق الشحن المجاني التلقائي وفق العروض الترويجية والحدود المحددة في المتجر.',
    contentEn:
      'Givora delivers across all 27 Egyptian governorates with dedicated care:\n\n• Preparation Time: Ready gifts dispatch within 24 hours; custom-curated or personalized items take 24-48 business hours.\n• Delivery Duration: 1-2 business days for Cairo, Giza, and Alexandria; 2-4 business days for other governorates.\n• Protective Packaging: Triple-layer protective packaging ensures gifts arrive in pristine condition.\n• Free Shipping: Applied automatically in accordance with store promotions and thresholds.',
    iconName: 'Truck',
  },
  {
    slug: 'returns-policy',
    nameAr: 'سياسة الاسترجاع والاستبدال والضمان',
    nameEn: 'Returns, Refunds & Golden Guarantee',
    subtitleAr: 'ضمان جيفورا الذهبي للجودة: حقك مضمون 100% مع استبدال فوري مجاني لأي عيب',
    subtitleEn: 'Givora Golden Guarantee: 100% satisfaction and customer protection',
    contentAr:
      'حقك محفوظ دائماً مع جيفورا وفقاً لقانون حماية المستهلك المصري:\n\n• المنتجات والهدايا الجاهزة: يحق للعميل طلب استرجاعها أو استبدالها خلال 14 يوماً من تاريخ الاستلام، بشرط أن تكون بحالتها الأصلية غير المستخدمة وبتغليفها الكامل.\n• المنتجات المصنعة أو المخصصة بناءً على طلب خاص (كالنقش بالاسم أو طباعة صور خاصة): نظراً لتصنيعها خصيصاً لمشتري محدد، لا تُسترجع إلا في حالة وجود عيب مصنعي أو خطأ في التنفيذ أو تلف أثناء النقل.\n• ضمان جيفورا الذهبي: في حال حدوث أي خطأ من طرفنا أو تلف أثناء الشحن، نتكفل باستبدال فوري مجاني وشامل لمصاريف الشحن، أو استرداد كامل للمبلغ خلال 24 ساعة عبر إنستاباي أو المحافظ الإلكترونية.',
    contentEn:
      'Your rights are fully protected under Egyptian Consumer Protection regulations:\n\n• Standard Ready Gifts: Eligible for return or exchange within 14 days of receipt, provided items are unused in original packaging.\n• Custom & Personalized Items: Since they are crafted specifically for a designated recipient, they are eligible for instant replacement or refund in case of manufacturing flaws, personalization errors, or shipping damage.\n• Givora Golden Guarantee: In the event of any defect or transit issue, we provide a 100% free immediate replacement or full refund within 24 hours via InstaPay or mobile wallets.',
    iconName: 'RotateCcw',
  },
  {
    slug: 'terms-and-conditions',
    nameAr: 'الشروط والأحكام العامة',
    nameEn: 'Terms & Conditions',
    subtitleAr: 'القواعد والسياسات المنظمة لخدمات ومشتريات متجر جيفورا',
    subtitleEn: 'Rules and regulations governing Givora products and services',
    contentAr:
      'الشروط والأحكام المنظمة للتعامل عبر متجر جيفورا الإلكتروني:\n\n• صحة البيانات: يتحمل العميل مسؤولية دقة أرقام الهواتف وعناوين التسليم المكتوبة.\n• تدقيق الطلبات المخصصة: يرجى مراجعة تهجئة الأسماء أو النصوص المطلوب نقشها بعناية، مع إمكانية تعديل أي تفاصيل بالتواصل مع خدمة العملاء خلال ساعتين من تقديم الطلب قبل بدء مرحلة التنفيذ.\n• إلغاء الطلبات: يمكن إلغاء الطلبات الجاهزة قبل شحنها، بينما تبدأ ورش العمل في تجهيز الطلبات الخاصة فور تأكيدها.\n• الملكية الفكرية: جميع التصاميم، الصور، والنصوص المعروضة على المتجر محمية بحقوق الملكية الفكرية لعلامة جيفورا.',
    contentEn:
      'Terms and conditions governing purchases on Givora:\n\n• Accurate Information: Customers are responsible for providing correct contact and delivery address details.\n• Personalized Orders: Please verify text and spelling carefully. Edits are accommodated within 2 hours of placement before production begins.\n• Cancellations: Ready orders may be cancelled prior to dispatch. Custom orders enter active preparation upon confirmation.\n• Intellectual Property: All designs, branding, and imagery are proprietary assets of Givora.',
    iconName: 'ShieldCheck',
  },
  {
    slug: 'faq',
    nameAr: 'الأسئلة الشائعة والأجوبة',
    nameEn: 'Frequently Asked Questions',
    subtitleAr: 'إجابات وافية وشاملة على جميع استفساراتكم حول المنتجات والطلب والتوصيل',
    subtitleEn: 'Comprehensive answers to all your questions about orders, products, and delivery',
    contentAr:
      'إجابات أهم الأسئلة الشائعة لدى عملاء جيفورا:\n\n• ما هي أنواع الهدايا المتوفرة في المتجر؟\nنوفر بوكسات هدايا متكاملة، إكسسوارات راقية، عطور وساعات، ورود، هدايا جاهزة للشحن الفوري، بالإضافة إلى منتجات قابلة للتخصيص بالاسم والصورة وهدايا رقمية مبتكرة.\n\n• هل يمكن إرسال الهدية للمستلم مباشرة بدون معرفة السعر؟\nنعم بكل تأكيد! يمكنك تفعيل خيار "إخفاء السعر عن المستلم" عند الدفع، وسنقوم بتغليف الهدية وإرفاق كارت إهداء خاص دون وضع أي فواتير سعرية.\n\n• كم يستغرق تجهيز وتوصيل الطلبات؟\nالهدايا الجاهزة تُشحن خلال 24 ساعة، والهدايا المخصصة خلال 24-48 ساعة، والتوصيل يستغرق 1-2 يوم للقاهرة والإسكندرية و2-4 أيام لباقي المحافظات.\n\n• ما هي طرق الدفع المتاحة؟\nندعم الدفع عند الاستلام، التحويل الفوري عبر إنستاباي (InstaPay)، وكافة المحافظ الإلكترونية المصرية (فودافون كاش، أورنج، اتصالات، وي باي).',
    contentEn:
      'Frequently Asked Questions at Givora:\n\n• What types of gifts do you offer?\nWe provide curated gift boxes, trending accessories, ready-to-ship gifts, bespoke personalized items, and digital keepsakes.\n\n• Can the gift be sent directly to the recipient without pricing?\nAbsolutely. Select "Hide Price" at checkout and we will package the gift with a custom card without any financial invoices.\n\n• How long does preparation and shipping take?\nReady gifts dispatch within 24 hours, custom items in 24-48 hours. Delivery takes 1-2 days for Cairo/Alexandria, and 2-4 days for other regions.\n\n• What payment methods are supported?\nWe accept Cash on Delivery, InstaPay instant transfers, and all Egyptian mobile wallets.',
    iconName: 'HelpCircle',
  },
  {
    slug: 'contact-us',
    nameAr: 'تواصل معنا وخدمة العملاء',
    nameEn: 'Contact Us & Concierge',
    subtitleAr: 'فريق كونسيرج جيفورا متاح يومياً لمساعدتك في اختيار وتجهيز هديتك المثالية',
    subtitleEn: 'The Givora concierge team is available daily to assist with gift curation',
    contentAr:
      'فريق خدمة عملاء وكونسيرج جيفورا يسعد دائماً بالتواصل معكم وتقديم المساعدة في كل ما يخص هداياكم:\n\n• واتساب مباشر: متاح يومياً على مدار الأسبوع للرد السريع وتنسيق الطلبات الخاصة.\n• اتصال هاتفي: للتواصل المباشر والاستفسارات العاجلة.\n• البريد الإلكتروني: لاستفسارات الهدايا المؤسسية والشركات والمناسبات الكبرى.\n• مواعيد العمل: يومياً من الساعة 10:00 صباحاً حتى 11:00 مساءً بتوقيت القاهرة.',
    contentEn:
      'The Givora customer care and concierge team is dedicated to helping you select and customize the perfect gift:\n\n• Direct WhatsApp: Available daily for quick assistance and bespoke orders.\n• Direct Phone: For instant calls and urgent inquiries.\n• Email Support: For corporate orders and formal inquiries.\n• Working Hours: Daily from 10:00 AM to 11:00 PM (Cairo Time).',
    iconName: 'Phone',
  },
];

export default function AdminPagesManager() {
  const isAr = true;
  const locale: Locale = 'ar';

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
                    placeholder="مثال: عن جيفورا وقصة البراند"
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
                    placeholder="مثال: دار الهدايا الفاخرة وتنسيق المشاعر في مصر"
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
                  placeholder="اكتب تفاصيل وبنود وفقرات الصفحة هنا..."
                  hint="يمكنك كتابة فقرات متتالية ونقاط منظمة (باستخدام علامة •). سيتم تنسيقها وعرضها بشكل فاخر ومرتب داخل الصفحة."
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
                  placeholder="Enter English body content here or leave empty for auto-translation..."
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
