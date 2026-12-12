import { NextRequest, NextResponse } from 'next/server';
import { getAllProductsRest, getWebsiteSettingRest } from '@/lib/firebase/rest';
import { getPreferredProductSlug } from '@/lib/utils/short-slug';
import {
  mergePixelsConfig,
  type MarketingPixelsConfig,
} from '@/lib/marketing/pixels';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SITE_ORIGIN = (
  process.env.NEXT_PUBLIC_APP_URL && !process.env.NEXT_PUBLIC_APP_URL.includes('localhost')
    ? process.env.NEXT_PUBLIC_APP_URL
    : 'https://www.givoraegy.com'
).replace(/\/$/, '');

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsv(val: string | number | null | undefined): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function stripHtml(raw: string): string {
  return (raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeImageUrl(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return `${SITE_ORIGIN}/icon-512.png`;
  if (s.startsWith('/')) return `${SITE_ORIGIN}${s}`;
  if (/^https?:\/\//i.test(s)) {
    // Convert ImageKit URLs to universal JPEG for 100% Meta/TikTok/Google Merchant approval
    if (s.includes('ik.imagekit.io') && !s.includes('tr=')) {
      const sep = s.includes('?') ? '&' : '?';
      return `${s}${sep}tr=w-1200,h-1200,c-at_max,f-jpg,q-90`;
    }
    return s;
  }
  return `${SITE_ORIGIN}/icon-512.png`;
}

interface FeedProductItem {
  id: string;
  sku: string;
  itemGroupId: string;
  title: string;
  description: string;
  availability: 'in stock' | 'out of stock';
  condition: 'new';
  price: string;
  salePrice: string;
  basePriceNum: number;
  salePriceNum: number | null;
  link: string;
  imageLink: string;
  additionalImageLinks: string[];
  brand: string;
  color: string;
  size: string;
  material: string;
  googleProductCategory: string;
  productType: string;
  stockQuantity: number;
}

/**
 * GET /api/feeds/catalog
 * Live auto-updating product catalog feed for Meta Commerce Manager, TikTok Ads Manager,
 * and Google Merchant Center.
 *
 * Query params:
 *  - platform: 'meta' | 'tiktok' | 'google' (default 'meta')
 *  - format: 'xml' | 'csv' | 'json' (default 'xml' for meta/google, 'csv' for tiktok)
 *  - locale: 'ar' | 'en' (overrides catalogSettings.defaultLocale)
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const platform = (searchParams.get('platform') || 'meta').toLowerCase();
    const defaultFormat = platform === 'tiktok' ? 'csv' : 'xml';
    const format = (searchParams.get('format') || defaultFormat).toLowerCase();

    const [rawProducts, rawPixelSettings] = await Promise.all([
      getAllProductsRest(true),
      getWebsiteSettingRest<MarketingPixelsConfig>('pixels'),
    ]);

    const config = mergePixelsConfig(rawPixelSettings);
    const catalogCfg = config.catalogSettings;
    const locale = (searchParams.get('locale') === 'en' || searchParams.get('locale') === 'ar'
      ? searchParams.get('locale')
      : catalogCfg.defaultLocale) as 'ar' | 'en';
    const currency = (catalogCfg.currency || 'EGP').toUpperCase();
    const brandName = catalogCfg.brandName || 'GIVORA';
    const defaultCategory =
      catalogCfg.googleProductCategory ||
      'Arts & Entertainment > Party & Celebration > Gift Giving';

    const items: FeedProductItem[] = [];
    const seenProductIds = new Set<string>();

    for (const p of rawProducts) {
      if (!p || !p.id) continue;
      if (seenProductIds.has(p.id)) continue;
      seenProductIds.add(p.id);
      if (p.status && p.status !== 'published') continue;

      const stockQty =
        typeof p.inventory === 'number'
          ? p.inventory
          : typeof (p as any).stockQuantity === 'number'
          ? (p as any).stockQuantity
          : typeof (p as any).stock === 'number'
          ? (p as any).stock
          : 10;
      const inStock = stockQty > 0 && (p as any).inStock !== false;
      if (!inStock && !catalogCfg.includeOutOfStock) continue;

      const nameObj = typeof p.name === 'object' && p.name ? p.name : { ar: String(p.name || ''), en: String(p.name || '') };
      const title =
        (locale === 'en' ? nameObj.en || nameObj.ar : nameObj.ar || nameObj.en).trim() ||
        'منتج جيفورا';

      const shortObj = typeof p.shortDescription === 'object' && p.shortDescription ? p.shortDescription : null;
      const fullRaw = (p as any).fullDescription || p.description;
      const fullObj = typeof fullRaw === 'object' && fullRaw ? fullRaw : null;
      const rawDesc =
        (locale === 'en'
          ? shortObj?.en || fullObj?.en || shortObj?.ar || fullObj?.ar
          : shortObj?.ar || fullObj?.ar || shortObj?.en || fullObj?.en) || title;
      const description = stripHtml(rawDesc).slice(0, 4900) || title;

      const basePrice = Number((p as any).basePrice ?? (p as any).price ?? 0);
      const discPrice = Number((p as any).discountedPrice ?? (p as any).salePrice ?? 0);
      if (basePrice <= 0 && discPrice <= 0) continue;

      const effectiveBase = basePrice > 0 ? basePrice : discPrice;
      const hasDiscount = discPrice > 0 && discPrice < effectiveBase;

      const slug = getPreferredProductSlug(p);
      const link = `${SITE_ORIGIN}/${locale}/products/${encodeURIComponent(slug)}`;

      const rawImages: string[] = [];
      if (Array.isArray(p.images)) {
        for (const img of p.images) {
          const url = typeof img === 'string' ? img : (img as any)?.url;
          if (url) rawImages.push(normalizeImageUrl(url));
        }
      }
      if (rawImages.length === 0 && (p as any).image) {
        rawImages.push(normalizeImageUrl((p as any).image));
      }
      const imageLink = rawImages[0] || `${SITE_ORIGIN}/icon-512.png`;
      const additionalImageLinks = rawImages.slice(1, 10);

      const productType =
        (p as any).categoryNameAr ||
        (p as any).categoryName ||
        (p as any).mainCategory ||
        (p as any).categoryId ||
        'GIVORA';

      const colorNames = Array.isArray((p as any).colors)
        ? (p as any).colors.map((c: any) => String(c?.name || '').trim()).filter(Boolean).slice(0, 3).join('/')
        : '';
      const sizeNames = Array.isArray((p as any).sizes)
        ? (p as any).sizes.map((s: any) => String(s?.name || '').trim()).filter(Boolean).slice(0, 3).join('/')
        : '';
      const materialNames = Array.isArray((p as any).materials)
        ? (p as any).materials.map((m: any) => String(m?.name || '').trim()).filter(Boolean).slice(0, 2).join('/')
        : '';
      const sku = String((p as any).sku || (p as any).shortCode || p.id).trim();

      items.push({
        id: p.id,
        sku,
        itemGroupId: p.id,
        title: title.slice(0, 150),
        description,
        availability: inStock ? 'in stock' : 'out of stock',
        condition: 'new',
        price: `${effectiveBase.toFixed(2)} ${currency}`,
        salePrice: hasDiscount ? `${discPrice.toFixed(2)} ${currency}` : '',
        basePriceNum: effectiveBase,
        salePriceNum: hasDiscount ? discPrice : null,
        link,
        imageLink,
        additionalImageLinks,
        brand: brandName,
        color: colorNames,
        size: sizeNames,
        material: materialNames,
        googleProductCategory: defaultCategory,
        productType: String(productType),
        stockQuantity: Math.max(0, stockQty),
      });
    }

    // 1. JSON Preview (for Admin Pixels Dashboard live catalog preview)
    if (format === 'json') {
      const discountedCount = items.filter((i) => i.salePriceNum !== null).length;
      return NextResponse.json(
        {
          success: true,
          platform,
          locale,
          currency,
          totalProducts: items.length,
          discountedProducts: discountedCount,
          generatedAt: new Date().toISOString(),
          items,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 2. CSV Feed (TikTok Ads Manager Catalog & Meta Commerce CSV — UTF-8 with BOM for Arabic!)
    if (format === 'csv') {
      const headers = [
        'sku_id',
        'id',
        'item_group_id',
        'title',
        'description',
        'availability',
        'condition',
        'price',
        'sale_price',
        'link',
        'image_link',
        'additional_image_link',
        'brand',
        'color',
        'size',
        'material',
        'google_product_category',
        'product_type',
      ];
      const rows = [headers.join(',')];
      for (const item of items) {
        rows.push(
          [
            item.sku,
            item.id,
            item.itemGroupId,
            item.title,
            item.description,
            item.availability,
            item.condition,
            item.price,
            item.salePrice,
            item.link,
            item.imageLink,
            item.additionalImageLinks.join(','),
            item.brand,
            item.color,
            item.size,
            item.material,
            item.googleProductCategory,
            item.productType,
          ]
            .map(escapeCsv)
            .join(',')
        );
      }
      const csvBody = '\uFEFF' + rows.join('\r\n');
      return new NextResponse(csvBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `inline; filename="givora-${platform}-catalog.csv"`,
          'Cache-Control': 'no-store, max-age=0',
        },
      });
    }

    // 3. RSS 2.0 XML Feed (Official Google Merchant Center & Meta Commerce Manager Feed Spec)
    const xmlItems = items
      .map((item) => {
        const extraImgs = item.additionalImageLinks
          .map((img) => `      <g:additional_image_link>${escapeXml(img)}</g:additional_image_link>`)
          .join('\n');
        const saleLine = item.salePrice
          ? `\n      <g:sale_price>${escapeXml(item.salePrice)}</g:sale_price>`
          : '';
        const colorLine = item.color ? `\n      <g:color>${escapeXml(item.color)}</g:color>` : '';
        const sizeLine = item.size ? `\n      <g:size>${escapeXml(item.size)}</g:size>` : '';
        const materialLine = item.material ? `\n      <g:material>${escapeXml(item.material)}</g:material>` : '';
        return `    <item>
      <g:id>${escapeXml(item.id)}</g:id>
      <g:mpn>${escapeXml(item.sku)}</g:mpn>
      <g:item_group_id>${escapeXml(item.itemGroupId)}</g:item_group_id>
      <g:title>${escapeXml(item.title)}</g:title>
      <g:description>${escapeXml(item.description)}</g:description>
      <g:link>${escapeXml(item.link)}</g:link>
      <g:image_link>${escapeXml(item.imageLink)}</g:image_link>
${extraImgs ? extraImgs + '\n' : ''}      <g:condition>${item.condition}</g:condition>
      <g:availability>${item.availability}</g:availability>
      <g:price>${escapeXml(item.price)}</g:price>${saleLine}
      <g:brand>${escapeXml(item.brand)}</g:brand>${colorLine}${sizeLine}${materialLine}
      <g:google_product_category>${escapeXml(item.googleProductCategory)}</g:google_product_category>
      <g:product_type>${escapeXml(item.productType)}</g:product_type>
    </item>`;
      })
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>${escapeXml(brandName)} Product Catalog</title>
    <link>${escapeXml(SITE_ORIGIN)}</link>
    <description>Live auto-updating product catalog for ${escapeXml(brandName)} (${platform.toUpperCase()})</description>
${xmlItems}
  </channel>
</rss>`;

    return new NextResponse(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err: any) {
    console.error('[API /feeds/catalog] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to generate product catalog feed' },
      { status: 500 }
    );
  }
}
