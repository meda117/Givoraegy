// ============================================================
// GIVORA — TRANSLATION SERVICE (EGYPTIAN LOCALIZATION READY)
// Provider-agnostic translation layer supporting Gemini, OpenAI,
// Google Cloud Translation, and DeepL.
// ============================================================

import type { Locale, TranslationStatus } from '@/types';

export type TranslationProvider = 'gemini' | 'openai' | 'google' | 'deepl' | 'none';

export interface TranslationResult {
  translatedText: string;
  sourceLanguage: Locale;
  targetLanguage: Locale;
  provider: TranslationProvider;
  status: TranslationStatus;
}

// ----------------------------------------------------------------
// System Prompt for Egyptian Dialect & Luxury Brand Tone
// ----------------------------------------------------------------
const EGYPTIAN_ARABIC_PROMPT = `You are an expert modern e-commerce copywriter and translator for Givora (جيفورا), a stylish Egyptian online store offering a wide, ever-evolving collection of trendy products as well as a curated gift boxes department.
When translating to Arabic:
- Always translate into natural, attractive, stylish Egyptian Arabic (العامية المصرية الراقية والودودة).
- Never use Saudi, Gulf, or overly stiff classical corporate Arabic.
- Do NOT use low-end street slang. Maintain a chic, warm, modern tone.
- Examples: 'ضيف للسلة' (not 'أضف إلى السلة'), 'اتسوق دلوقتي' (not 'تسوق الآن'), 'اكتشف المنتجات' (not 'اكتشف منتجاتنا'), 'اطلب دلوقتي' (not 'اطلب الآن'), 'كلمنا' (not 'تواصل معنا').

When translating from Egyptian Arabic to English:
- Translate the marketing intent and elegance accurately into professional, international luxury English.
- Preserve EVERY number, price, currency amount (convert ج.م / جنيه to EGP), discount percentage, minimum order threshold, date, and brand name (جيفورا -> GIVORA, إنستاباي -> InstaPay, فودافون كاش -> Vodafone Cash) EXACTLY as written. NEVER change, omit, or invent numbers or offer terms.
- Do NOT translate Egyptian idioms literally if they sound awkward in English. Preserve the emotional impact and intent.
- Return ONLY the translated string without quotes, explanations, or metadata.`;

// ----------------------------------------------------------------
// PROVIDER: Gemini API (Interactions API + Gemini 4 Hydrogen)
// ----------------------------------------------------------------
async function translateWithGemini(
  text: string,
  from: Locale,
  to: Locale
): Promise<TranslationResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

  const instruction = to === 'ar'
    ? 'Translate into elegant Egyptian Arabic (العامية المصرية الراقية).'
    : 'Translate into elegant international luxury English.';

  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify({
        model: 'gemini-4-hydrogen',
        system_instruction: EGYPTIAN_ARABIC_PROMPT,
        input: `${instruction}\n\n"${text}"`,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
      }),
    }
  );

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Gemini translation error (HTTP ${response.status})`);
  }

  const data = await response.json();

  // Extract trailing model_output text blocks from Interactions steps
  let translatedText = typeof data?.output_text === 'string' ? data.output_text.trim() : '';
  if (!translatedText && Array.isArray(data?.steps)) {
    const outputTexts: string[] = [];
    for (const step of data.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
            outputTexts.push(block.text.trim());
          }
        }
      }
    }
    translatedText = outputTexts.join('\n').trim();
  }

  // Strip surrounding quotes if the model returned quoted text
  translatedText = translatedText.replace(/^["«»"]+|["«»"]+$/g, '').trim();

  if (!translatedText) throw new Error('Empty response from Gemini Translate');

  return {
    translatedText,
    sourceLanguage: from,
    targetLanguage: to,
    provider: 'gemini',
    status: 'auto',
  };
}

// ----------------------------------------------------------------
// PROVIDER: OpenAI API
// ----------------------------------------------------------------
async function translateWithOpenAI(
  text: string,
  from: Locale,
  to: Locale
): Promise<TranslationResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured');

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: EGYPTIAN_ARABIC_PROMPT },
        { role: 'user', content: `Translate from ${from} to ${to}:\n\n"${text}"` }
      ],
      temperature: 0.3,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'OpenAI translation error');
  }

  const data = await response.json();
  const translatedText = data?.choices?.[0]?.message?.content?.trim();

  if (!translatedText) throw new Error('Empty response from OpenAI Translate');

  return {
    translatedText,
    sourceLanguage: from,
    targetLanguage: to,
    provider: 'openai',
    status: 'auto',
  };
}

// ----------------------------------------------------------------
// PROVIDER: Google Cloud Translation API v2
// ----------------------------------------------------------------
async function translateWithGoogle(
  text: string,
  from: Locale,
  to: Locale
): Promise<TranslationResult> {
  const apiKey = process.env.GOOGLE_TRANSLATE_API_KEY;
  if (!apiKey) throw new Error('GOOGLE_TRANSLATE_API_KEY is not configured');

  const langMap: Record<Locale, string> = { ar: 'ar', en: 'en' };

  const response = await fetch(
    `https://translation.googleapis.com/language/translate/v2?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        q: text,
        source: langMap[from],
        target: langMap[to],
        format: 'text',
      }),
    }
  );

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Google Translate API error');
  }

  const data = await response.json();
  const translatedText = data?.data?.translations?.[0]?.translatedText;

  if (!translatedText) throw new Error('Empty response from Google Translate');

  return {
    translatedText,
    sourceLanguage: from,
    targetLanguage: to,
    provider: 'google',
    status: 'auto',
  };
}

// ----------------------------------------------------------------
// PROVIDER: DeepL API
// ----------------------------------------------------------------
async function translateWithDeepL(
  text: string,
  from: Locale,
  to: Locale
): Promise<TranslationResult> {
  const apiKey = process.env.DEEPL_API_KEY;
  const apiUrl = process.env.DEEPL_API_URL || 'https://api-free.deepl.com';
  if (!apiKey) throw new Error('DEEPL_API_KEY is not configured');

  const langMap: Record<Locale, string> = { ar: 'AR', en: 'EN' };

  const response = await fetch(`${apiUrl}/v2/translate`, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: [text],
      source_lang: langMap[from],
      target_lang: langMap[to],
    }),
  });

  if (!response.ok) {
    const err = await response.text().catch(() => '');
    throw new Error(`DeepL API error: ${err}`);
  }

  const data = await response.json();
  const translatedText = data?.translations?.[0]?.text;

  if (!translatedText) throw new Error('Empty response from DeepL');

  return {
    translatedText,
    sourceLanguage: from,
    targetLanguage: to,
    provider: 'deepl',
    status: 'auto',
  };
}

// ----------------------------------------------------------------
// Helpers for HTML entity decoding & Egyptian term preservation
// ----------------------------------------------------------------
function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ');
}

function preNormalizeForMachineTranslate(text: string, from: Locale, to: Locale): string {
  if (from === 'ar' && to === 'en') {
    return text
      .replace(/جيفورا/g, 'GIVORA')
      .replace(/ج\.م\.?|جنيه مصري|جنيه/g, 'EGP')
      .replace(/إنستاباي|انستاباي/g, 'InstaPay')
      .replace(/فودافون كاش/g, 'Vodafone Cash');
  }
  return text;
}

// ----------------------------------------------------------------
// PROVIDER: MyMemory (Free Neural Translation — No API key needed)
// ----------------------------------------------------------------
async function translateWithMyMemory(
  text: string,
  from: Locale,
  to: Locale
): Promise<TranslationResult> {
  const langPair = `${from}|${to}`;
  const normalizedInput = preNormalizeForMachineTranslate(text, from, to);
  // Split into chunks if text is long (> 400 characters) to avoid URL length issues
  const rawChunks = normalizedInput.length > 400
    ? (normalizedInput.match(/[^.!?\n]+[.!?\n]*/g) || [normalizedInput])
    : [normalizedInput];
  const translatedChunks: string[] = [];

  for (const chunk of rawChunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=${langPair}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const json = await res.json();
        const rawOut = typeof json?.responseData?.translatedText === 'string'
          ? decodeHtmlEntities(json.responseData.translatedText).trim()
          : '';
        if (rawOut && !/^MYMEMORY WARNING/i.test(rawOut)) {
          translatedChunks.push(rawOut);
          continue;
        }
      }
    } catch (e) {
      console.warn('MyMemory chunk translation error:', e);
    }
    translatedChunks.push(trimmed);
  }

  const resultText = translatedChunks.join(' ').trim() || text;

  return {
    translatedText: resultText,
    sourceLanguage: from,
    targetLanguage: to,
    provider: 'google',
    status: 'auto',
  };
}

// ----------------------------------------------------------------
// MAIN TRANSLATE FUNCTION — Provider-agnostic entry point
// ----------------------------------------------------------------
export async function translate(
  text: string,
  from: Locale,
  to: Locale
): Promise<TranslationResult> {
  if (!text?.trim()) {
    return {
      translatedText: '',
      sourceLanguage: from,
      targetLanguage: to,
      provider: 'none',
      status: 'auto',
    };
  }

  if (from === to) {
    return {
      translatedText: text,
      sourceLanguage: from,
      targetLanguage: to,
      provider: 'none',
      status: 'auto',
    };
  }

  // 1. If Gemini API Key is available, use Gemini
  if (process.env.GEMINI_API_KEY) {
    try {
      return await translateWithGemini(text, from, to);
    } catch (err) {
      console.warn('Gemini translation failed, trying fallback:', err);
    }
  }

  // 2. If OpenAI API Key is available, use OpenAI
  if (process.env.OPENAI_API_KEY) {
    try {
      return await translateWithOpenAI(text, from, to);
    } catch (err) {
      console.warn('OpenAI translation failed, trying fallback:', err);
    }
  }

  // 3. Fallback to free neural machine translation
  return translateWithMyMemory(text, from, to);
}

/**
 * Translate a LocalizedString field — fills in the missing language version.
 * Only translates if the target is missing or status is 'pending'/'failed'.
 * Never overwrites 'manual' translations unless forced.
 */
export async function autoTranslateField(
  existing: { ar?: string; en?: string; translationStatus?: TranslationStatus },
  sourceLocale: Locale,
  force: boolean = false
): Promise<{ ar: string; en: string; translationStatus: TranslationStatus; translationSource: 'auto' | 'manual' }> {
  const targetLocale: Locale = sourceLocale === 'ar' ? 'en' : 'ar';
  const sourceText = existing[sourceLocale] || '';
  const targetText = existing[targetLocale] || '';

  // Don't overwrite manual translations unless forced
  if (!force && existing.translationStatus === 'manual' && targetText) {
    return {
      ar: existing.ar || '',
      en: existing.en || '',
      translationStatus: 'manual',
      translationSource: 'manual',
    };
  }

  // Nothing to translate
  if (!sourceText) {
    return {
      ar: existing.ar || '',
      en: existing.en || '',
      translationStatus: 'pending',
      translationSource: 'auto',
    };
  }

  try {
    const result = await translate(sourceText, sourceLocale, targetLocale);
    return {
      ar: sourceLocale === 'ar' ? sourceText : result.translatedText,
      en: sourceLocale === 'en' ? sourceText : result.translatedText,
      translationStatus: 'auto',
      translationSource: 'auto',
    };
  } catch {
    return {
      ar: existing.ar || sourceText,
      en: existing.en || sourceText,
      translationStatus: 'failed',
      translationSource: 'auto',
    };
  }
}
