'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Phone, Truck, X, Headphones, ChevronLeft } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { trackPixelContact } from '@/lib/marketing/pixels';

interface FloatingConciergeProps {
  initialGlobal?: {
    whatsapp?: string;
    contactPhone?: string;
  } | null;
}

export function FloatingConcierge({ initialGlobal }: FloatingConciergeProps = {}) {
  const pathname = usePathname();
  const locale = pathname.startsWith('/en') ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const [isOpen, setIsOpen] = useState(false);
  const [contact, setContact] = useState({
    whatsapp: initialGlobal?.whatsapp || '01026027582',
    contactPhone: initialGlobal?.contactPhone || initialGlobal?.whatsapp || '01026027582',
  });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setContact({
            whatsapp: data.whatsapp || '01026027582',
            contactPhone: data.contactPhone || data.whatsapp || '01026027582',
          });
        }
      },
      () => {}
    );
    return () => unsub();
  }, []);

  // Close menu on route change, outside click, or Escape key
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const rawWa = contact.whatsapp.trim();
  const cleanDigits = rawWa.replace(/\D/g, '');
  const waFormatted = cleanDigits.startsWith('0')
    ? '2' + cleanDigits
    : cleanDigits.startsWith('2')
    ? cleanDigits
    : '20' + cleanDigits;
  const waGreeting = encodeURIComponent(
    isAr
      ? 'أهلاً فريق جيفورا، محتاج مساعدة بخصوص طلب أو منتج.'
      : 'Hello Givora team, I need help with an order or product.'
  );
  const waHref = rawWa.startsWith('http')
    ? rawWa
    : `https://wa.me/${waFormatted || '201026027582'}?text=${waGreeting}`;

  const isCheckout = pathname.includes('/checkout');

  return (
    <div
      ref={containerRef}
      className={`fixed ${isCheckout ? 'bottom-24 lg:bottom-6' : 'bottom-20 md:bottom-6'} end-3 sm:end-5 z-40 flex flex-col items-end gap-2.5 print:hidden`}
    >
      {/* Expanded Premium Glassmorphic Menu */}
      {isOpen && (
        <div
          role="dialog"
          aria-label={isAr ? 'قائمة المساعدة السريعة' : 'Quick Concierge Menu'}
          className="w-[272px] sm:w-[296px] rounded-xl border border-neutral-200/90 dark:border-neutral-800 bg-white/95 dark:bg-[#141414]/95 backdrop-blur-xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.35)] overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-200"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-neutral-950 text-white dark:bg-neutral-900 border-b border-neutral-800 flex items-center justify-between">
            <div>
              <p className="text-xs font-extrabold tracking-wide">
                {isAr ? 'مساعدة جيفورا السريعة' : 'Givora Concierge'}
              </p>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                {isAr ? 'اختر الطريقة الأنسب ليك دلوقتي' : 'How can we help you today?'}
              </p>
            </div>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" />
          </div>

          {/* 3 Premium Action Rows */}
          <div className="p-2 space-y-1.5">
            {/* 1. Track Order */}
            <Link
              href={`/${locale}/track-order`}
              onClick={() => setIsOpen(false)}
              className="group flex items-center gap-3 p-2.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors"
            >
              <div className="w-10 h-10 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-black flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                <Truck className="h-4 w-4" />
              </div>
              <div className="flex-1 min-w-0 text-start">
                <p className="text-xs sm:text-sm font-extrabold text-neutral-950 dark:text-white">
                  {isAr ? 'تتبع طلبك' : 'Track Your Order'}
                </p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  {isAr ? 'بكود الطلب أو رقم الموبايل' : 'By order code or phone'}
                </p>
              </div>
              <ChevronLeft className="h-4 w-4 text-neutral-400 ltr:rotate-180 shrink-0 group-hover:translate-x-[-2px] transition-transform" />
            </Link>

            {/* 2. WhatsApp */}
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackPixelContact('whatsapp');
                setIsOpen(false);
              }}
              className="group flex items-center gap-3 p-2.5 rounded-lg hover:bg-emerald-500/10 transition-colors"
            >
              <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0 text-start">
                <p className="text-xs sm:text-sm font-extrabold text-neutral-950 dark:text-white">
                  {isAr ? 'تواصل معنا واتساب' : 'Chat on WhatsApp'}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate font-medium">
                  {isAr ? 'رد فوري من فريقنا' : 'Instant support reply'}
                </p>
              </div>
              <ChevronLeft className="h-4 w-4 text-neutral-400 ltr:rotate-180 shrink-0 group-hover:translate-x-[-2px] transition-transform" />
            </a>

            {/* 3. Call Us */}
            <a
              href={`tel:${contact.contactPhone}`}
              onClick={() => {
                trackPixelContact('phone');
                setIsOpen(false);
              }}
              className="group flex items-center gap-3 p-2.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors"
            >
              <div className="w-10 h-10 rounded-full bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Phone className="h-4 w-4" />
              </div>
              <div className="flex-1 min-w-0 text-start">
                <p className="text-xs sm:text-sm font-extrabold text-neutral-950 dark:text-white">
                  {isAr ? 'اتصل بنا' : 'Call Us'}
                </p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono" dir="ltr">
                  {contact.contactPhone}
                </p>
              </div>
              <ChevronLeft className="h-4 w-4 text-neutral-400 ltr:rotate-180 shrink-0 group-hover:translate-x-[-2px] transition-transform" />
            </a>
          </div>
        </div>
      )}

      {/* Compact Icon-Only Floating Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={isAr ? 'تواصل وتتبع طلبك' : 'Support & Track Order'}
        title={isAr ? 'تواصل وتتبع طلبك' : 'Support & Track Order'}
        className="group relative w-12 h-12 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 border border-white/15 dark:border-black/15 shadow-[0_8px_24px_rgba(0,0,0,0.28)] hover:scale-105 active:scale-95 transition-all duration-200 flex items-center justify-center cursor-pointer"
      >
        {isOpen ? (
          <X className="h-5 w-5 transition-transform duration-200" />
        ) : (
          <>
            <Headphones className="h-5 w-5" />
            <span className="absolute top-1.5 end-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-neutral-950 dark:ring-white" />
          </>
        )}
      </button>
    </div>
  );
}
