// ============================================================
// GIVORA — TRAFFIC SOURCE ATTRIBUTION & DATE HELPERS
// Accurately classifies visitors from TikTok, Facebook, Instagram,
// Google, WhatsApp, GIVORA Mobile App, Direct, and Other sources.
// ============================================================

export type TrafficSourceKey =
  | 'tiktok'
  | 'facebook'
  | 'instagram'
  | 'google'
  | 'whatsapp'
  | 'app'
  | 'direct'
  | 'other';

export type DeviceCategory = 'app' | 'mobile' | 'desktop';

export const TRAFFIC_SOURCE_KEYS: TrafficSourceKey[] = [
  'tiktok',
  'facebook',
  'instagram',
  'google',
  'whatsapp',
  'app',
  'direct',
  'other',
];

export interface TrafficSourceMeta {
  key: TrafficSourceKey;
  labelAr: string;
  labelEn: string;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export const TRAFFIC_SOURCE_META: Record<TrafficSourceKey, TrafficSourceMeta> = {
  tiktok: {
    key: 'tiktok',
    labelAr: 'تيك توك',
    labelEn: 'TikTok',
    color: '#FE2C55',
    bgClass: 'bg-[#FE2C55]/12',
    textClass: 'text-[#FE2C55]',
    borderClass: 'border-[#FE2C55]/30',
  },
  facebook: {
    key: 'facebook',
    labelAr: 'فيسبوك',
    labelEn: 'Facebook',
    color: '#1877F2',
    bgClass: 'bg-[#1877F2]/12',
    textClass: 'text-[#1877F2]',
    borderClass: 'border-[#1877F2]/30',
  },
  instagram: {
    key: 'instagram',
    labelAr: 'إنستجرام',
    labelEn: 'Instagram',
    color: '#E1306C',
    bgClass: 'bg-[#E1306C]/12',
    textClass: 'text-[#E1306C]',
    borderClass: 'border-[#E1306C]/30',
  },
  google: {
    key: 'google',
    labelAr: 'جوجل',
    labelEn: 'Google',
    color: '#4285F4',
    bgClass: 'bg-[#4285F4]/12',
    textClass: 'text-[#4285F4]',
    borderClass: 'border-[#4285F4]/30',
  },
  whatsapp: {
    key: 'whatsapp',
    labelAr: 'واتساب',
    labelEn: 'WhatsApp',
    color: '#25D366',
    bgClass: 'bg-[#25D366]/12',
    textClass: 'text-[#1EA952] dark:text-[#25D366]',
    borderClass: 'border-[#25D366]/30',
  },
  app: {
    key: 'app',
    labelAr: 'تطبيق جيفورا',
    labelEn: 'GIVORA App',
    color: '#D4AF37',
    bgClass: 'bg-[#D4AF37]/15',
    textClass: 'text-[#B59224] dark:text-[#E8C868]',
    borderClass: 'border-[#D4AF37]/35',
  },
  direct: {
    key: 'direct',
    labelAr: 'دخول مباشر',
    labelEn: 'Direct',
    color: '#6B7280',
    bgClass: 'bg-neutral-500/12',
    textClass: 'text-neutral-700 dark:text-neutral-300',
    borderClass: 'border-neutral-500/25',
  },
  other: {
    key: 'other',
    labelAr: 'مصادر أخرى',
    labelEn: 'Other',
    color: '#8B5CF6',
    bgClass: 'bg-violet-500/12',
    textClass: 'text-violet-600 dark:text-violet-400',
    borderClass: 'border-violet-500/25',
  },
};

export function getCairoDateString(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '01';
    const d = parts.find((p) => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getCairoHourKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const h = parts.find((p) => p.type === 'hour')?.value || '00';
    return `h${h.padStart(2, '0')}`;
  } catch {
    return `h${String(date.getUTCHours()).padStart(2, '0')}`;
  }
}

export function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function detectTrafficSource(input: {
  utmSource?: string;
  utmMedium?: string;
  referrer?: string;
  search?: string;
  userAgent?: string;
  isApp?: boolean;
}): TrafficSourceKey {
  const ua = (input.userAgent || '').toLowerCase();
  const utm = (input.utmSource || '').trim().toLowerCase();
  const ref = (input.referrer || '').trim().toLowerCase();
  const qs = (input.search || '').toLowerCase();

  // 1. Native GIVORA App / Installed Standalone App
  if (input.isApp || ua.includes('givoraandroidapp') || qs.includes('source=android-apk')) {
    return 'app';
  }

  // 2. Explicit UTM source & ad click IDs (highest accuracy for paid ads!)
  if (utm) {
    if (/tiktok|tt_|^tt$|bytedance|musically/.test(utm)) return 'tiktok';
    if (/instagram|^ig$|ig_|insta/.test(utm)) return 'instagram';
    if (/facebook|^fb$|fb_|meta|messenger/.test(utm)) return 'facebook';
    if (/google|gads|adwords|youtube/.test(utm)) return 'google';
    if (/whatsapp|^wa$|wa_/.test(utm)) return 'whatsapp';
    if (/app|apk|push/.test(utm)) return 'app';
    if (/direct/.test(utm)) return 'direct';
  }

  if (qs.includes('ttclid=')) return 'tiktok';
  if (qs.includes('igshid=') || qs.includes('ig_rid=')) return 'instagram';
  if (qs.includes('fbclid=')) {
    // Instagram in-app browser also appends fbclid sometimes — disambiguate by UA/referrer!
    if (ua.includes('instagram') || ref.includes('instagram')) return 'instagram';
    return 'facebook';
  }
  if (qs.includes('gclid=') || qs.includes('gbraid=') || qs.includes('wbraid=')) return 'google';

  // 3. In-app browser User-Agent detection (TikTok / Instagram / Facebook in-app WebViews!)
  if (ua.includes('musical_ly') || ua.includes('tiktok') || ua.includes('bytedance')) return 'tiktok';
  if (ua.includes('instagram')) return 'instagram';
  if (ua.includes('fban') || ua.includes('fbav') || ua.includes('fb_iab') || ua.includes('messenger')) {
    return 'facebook';
  }

  // 4. HTTP Referrer host detection
  if (ref) {
    try {
      const host = new URL(ref).hostname.toLowerCase();
      if (host.includes('givoraegy.com') || host.includes('localhost')) {
        return 'direct';
      }
      if (host.includes('tiktok.com')) return 'tiktok';
      if (host.includes('instagram.com') || host.includes('instagr.am')) return 'instagram';
      if (host.includes('facebook.com') || host.includes('fb.com') || host.includes('fb.me') || host.includes('messenger.com')) {
        return 'facebook';
      }
      if (host.includes('google.') || host.includes('android-app://com.google')) return 'google';
      if (host.includes('whatsapp.com') || host.includes('wa.me')) return 'whatsapp';
      return 'other';
    } catch {
      if (ref.includes('tiktok')) return 'tiktok';
      if (ref.includes('instagram')) return 'instagram';
      if (ref.includes('facebook') || ref.includes('fb.')) return 'facebook';
      if (ref.includes('google')) return 'google';
      if (ref.includes('whatsapp')) return 'whatsapp';
      return 'other';
    }
  }

  return 'direct';
}

export function detectDeviceCategory(userAgent?: string, isApp?: boolean): DeviceCategory {
  const ua = (userAgent || '').toLowerCase();
  if (isApp || ua.includes('givoraandroidapp')) return 'app';
  if (/android|iphone|ipad|ipod|mobile|blackberry|iemobile|opera mini/i.test(ua)) return 'mobile';
  return 'desktop';
}

export function isLikelyBot(userAgent?: string): boolean {
  const ua = (userAgent || '').toLowerCase();
  if (!ua) return true;
  return /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegrambot|twitterbot|linkedinbot|headlesschrome|lighthouse|pingdom|uptime|vercel-screenshot|gtmetrix|bingpreview/i.test(
    ua
  );
}
