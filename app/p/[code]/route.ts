import { NextRequest, NextResponse } from 'next/server';
import { getProductBySlugRest } from '@/lib/firebase/rest';
import { getPreferredProductSlug } from '@/lib/utils/short-slug';

export const dynamic = 'force-dynamic';

/**
 * Ultra-short shareable product link: https://www.givoraegy.com/p/da83
 * Preserves all UTM / fbclid / ttclid / gclid attribution params and redirects cleanly
 * to the product's canonical short ASCII page.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const incomingUrl = new URL(request.url);
  const origin = incomingUrl.origin;

  const product = await getProductBySlugRest(code);
  if (!product) {
    return NextResponse.redirect(new URL('/ar', origin), 307);
  }

  const preferredSlug = getPreferredProductSlug(product);
  const target = new URL(`/ar/products/${encodeURIComponent(preferredSlug)}`, origin);

  // Preserve attribution query parameters (utm_source, ttclid, fbclid, gclid, etc.)
  incomingUrl.searchParams.forEach((value, key) => {
    target.searchParams.set(key, value);
  });

  return NextResponse.redirect(target, 307);
}
