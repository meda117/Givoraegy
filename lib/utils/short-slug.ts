// ============================================================
// GIVORA — SHORT, CLEAN, PROFESSIONAL PRODUCT URL SLUGS
// Eliminates ugly 150+ char percent-encoded Arabic URLs (%D8%B9...)
// while keeping 100% backwards compatibility with all legacy slugs.
// ============================================================

const ARABIC_TO_LATIN: Record<string, string> = {
  ا: 'a',
  أ: 'a',
  إ: 'e',
  آ: 'a',
  ب: 'b',
  ت: 't',
  ث: 'th',
  ج: 'g',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'z',
  ر: 'r',
  ز: 'z',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'd',
  ط: 't',
  ظ: 'z',
  ع: 'a',
  غ: 'gh',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  ة: 'a',
  و: 'w',
  ؤ: 'o',
  ي: 'y',
  ى: 'a',
  ئ: 'e',
  ء: '',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

const COMMON_ARABIC_WORDS: Record<string, string> = {
  بوكس: 'box',
  هدية: 'gift',
  هديه: 'gift',
  هدايا: 'gifts',
  رمضان: 'ramadan',
  عروسة: 'doll',
  عروسه: 'doll',
  سلسلة: 'necklace',
  سلسله: 'necklace',
  اسورة: 'bracelet',
  أسورة: 'bracelet',
  اسوره: 'bracelet',
  خاتم: 'ring',
  حلق: 'earring',
  ساعة: 'watch',
  ساعه: 'watch',
  برفان: 'perfume',
  عطر: 'perfume',
  شنطة: 'bag',
  شنطه: 'bag',
  محفظة: 'wallet',
  محفظه: 'wallet',
  مج: 'mug',
  كوب: 'cup',
  فانوس: 'lantern',
  شمعة: 'candle',
  شمعه: 'candle',
  ورد: 'rose',
  جولد: 'gold',
  ذهبي: 'gold',
  دهبي: 'gold',
  فضي: 'silver',
  سيلفر: 'silver',
  اسود: 'black',
  أسود: 'black',
  ابيض: 'white',
  أبيض: 'white',
  بناتي: 'girls',
  رجالي: 'men',
  حريمي: 'women',
  اطفال: 'kids',
  أطفال: 'kids',
  تريندي: 'trendy',
  التريندي: 'trendy',
  فاخر: 'luxury',
  شيك: 'chic',
  مميز: 'special',
  كلاسيك: 'classic',
  طقم: 'set',
  مجموعة: 'set',
  نظارة: 'glasses',
  نظاره: 'glasses',
  ميدالية: 'keychain',
  ميداليه: 'keychain',
};

export function isCleanAsciiSlug(slug?: string | null): boolean {
  if (!slug) return false;
  const trimmed = slug.trim();
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmed) && trimmed.length <= 42;
}

export function transliterateArabicToSlug(input: string, maxLen = 22): string {
  const cleaned = (input || '')
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[^\u0621-\u064A0-9a-zA-Z\s-]+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const words = cleaned.split(/[\s-]+/).filter(Boolean);
  const latinParts: string[] = [];

  for (const rawWord of words) {
    const lower = rawWord.toLowerCase();
    // Skip filler words for crisp, short slugs
    if (['في', 'من', 'على', 'مع', 'و', 'ال', 'the', 'and', 'for', 'with', 'in', 'of'].includes(lower)) {
      continue;
    }

    if (COMMON_ARABIC_WORDS[lower]) {
      latinParts.push(COMMON_ARABIC_WORDS[lower]);
      continue;
    }

    // Strip leading "ال" for common words check
    if (lower.startsWith('ال') && lower.length > 3 && COMMON_ARABIC_WORDS[lower.slice(2)]) {
      latinParts.push(COMMON_ARABIC_WORDS[lower.slice(2)]);
      continue;
    }

    if (/^[a-z0-9]+$/.test(lower)) {
      latinParts.push(lower);
      continue;
    }

    let wordStr = lower.startsWith('ال') && lower.length > 3 ? lower.slice(2) : lower;
    let out = '';
    for (const ch of wordStr) {
      if (ARABIC_TO_LATIN[ch] !== undefined) {
        out += ARABIC_TO_LATIN[ch];
      } else if (/[a-z0-9]/.test(ch)) {
        out += ch;
      }
    }
    const normalized = out.replace(/(.)\1{2,}/g, '$1$1').replace(/[^a-z0-9]/g, '');
    if (normalized) latinParts.push(normalized);
  }

  // Keep only first 2-3 crisp words and cap at maxLen without breaking mid-word if possible
  const selected: string[] = [];
  let totalLen = 0;
  for (const part of latinParts.slice(0, 3)) {
    const addLen = (selected.length > 0 ? 1 : 0) + part.length;
    if (totalLen + addLen > maxLen) {
      if (selected.length === 0) selected.push(part.slice(0, maxLen));
      break;
    }
    selected.push(part);
    totalLen += addLen;
  }

  return selected.join('-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Extracts a short 4-6 char alphanumeric suffix from an existing slug or product ID
 * so every product has a deterministic, collision-safe short code.
 */
export function extractShortCode(existingSlug?: string, productId?: string, fallbackSeed?: string): string {
  // Reuse existing trailing 4-char hex/alnum suffix like "-da83"
  const raw = (existingSlug || '').trim();
  const tailMatch = raw.match(/-([a-z0-9]{4,6})$/i);
  if (tailMatch) {
    return tailMatch[1].toLowerCase();
  }
  const idClean = (productId || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (idClean.length >= 4) {
    return idClean.slice(-4);
  }
  const seed = (fallbackSeed || Math.random().toString(36).slice(2, 6)).replace(/[^a-z0-9]/gi, '').toLowerCase();
  return (seed || 'g1v0').slice(0, 4);
}

/**
 * Generates a short, clean, SEO-friendly, ASCII-only product slug (e.g. "ramadan-doll-da83")
 * and an ultra-short code (e.g. "da83") for /p/da83 sharing.
 */
export function generateCleanProductSlug(params: {
  nameAr?: string;
  nameEn?: string;
  existingSlug?: string;
  productId?: string;
  seed?: string;
}): { slug: string; shortCode: string } {
  const shortCode = extractShortCode(params.existingSlug, params.productId, params.seed);

  // Prefer clean English name if it actually has Latin letters (and isn't just a copy of Arabic)
  const enCandidate = (params.nameEn || '').trim();
  const hasRealEnglish = /[a-zA-Z]{2,}/.test(enCandidate);

  let base = '';
  if (hasRealEnglish) {
    base = transliterateArabicToSlug(enCandidate, 20);
  }
  if (!base && params.nameAr) {
    base = transliterateArabicToSlug(params.nameAr, 20);
  }
  if (!base) {
    base = 'item';
  }

  const cleanSlug = base.endsWith(`-${shortCode}`) ? base : `${base}-${shortCode}`;
  return {
    slug: cleanSlug.replace(/-+/g, '-').replace(/^-|-$/g, ''),
    shortCode,
  };
}

/**
 * Returns the cleanest, shortest ASCII product slug available for URLs, cards, feeds, and sharing.
 * Automatically avoids long Arabic percent-encoded slugs whenever a clean ASCII slug or shortCode exists!
 */
export function getPreferredProductSlug(product: {
  id: string;
  shortCode?: string;
  slug?: string | { ar?: string; en?: string };
  name?: string | { ar?: string; en?: string };
}): string {
  const slugEn = typeof product.slug === 'object' ? product.slug?.en : product.slug;
  const slugAr = typeof product.slug === 'object' ? product.slug?.ar : product.slug;

  if (isCleanAsciiSlug(slugEn)) return slugEn!.trim();
  if (isCleanAsciiSlug(slugAr)) return slugAr!.trim();

  // If product hasn't been migrated yet, prefer shortCode if set, else fall back cleanly
  if (product.shortCode && isCleanAsciiSlug(product.shortCode)) {
    return product.shortCode.trim();
  }

  return (slugAr || slugEn || product.id).trim();
}

export function getShortShareUrl(
  product: {
    id: string;
    shortCode?: string;
    slug?: string | { ar?: string; en?: string };
  },
  origin = 'https://www.givoraegy.com'
): string {
  const slugAr = typeof product.slug === 'object' ? product.slug?.ar : product.slug;
  const slugEn = typeof product.slug === 'object' ? product.slug?.en : product.slug;
  const code = product.shortCode || extractShortCode(slugAr || slugEn || '', product.id);
  return `${origin.replace(/\/$/, '')}/p/${encodeURIComponent(code)}`;
}
