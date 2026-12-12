import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';

const intlMiddleware = createMiddleware({
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
  localePrefix: 'always',
  // ALWAYS default to Arabic (/ar) regardless of Accept-Language header so Egyptian users
  // with English phone UI and all external platforms (Google, Meta, WhatsApp, TikTok, PageSpeed)
  // always land on Arabic first, while /en remains fully accessible via the language switcher.
  localeDetection: false,
});

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = (request.headers.get('host') || '').toLowerCase();
  const isAdminSubdomain = host.startsWith('admin.');

  // Dedicated Admin Subdomain (e.g. admin.givoraegy.com):
  // Automatically serves GIVORA Admin as a 100% separate native PWA app from the Storefront app!
  if (isAdminSubdomain) {
    if (pathname === '/' || pathname === '/ar' || pathname === '/en') {
      const targetLocale = pathname === '/en' ? 'en' : 'ar';
      return NextResponse.redirect(new URL(`/${targetLocale}/admin`, request.url));
    }
  }

  // Skip middleware for API routes, short product links (/p/*), icons, service worker, manifests, and static files
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/p/') ||
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/icon') ||
    pathname.startsWith('/admin-icon') ||
    pathname.startsWith('/apple-icon') ||
    pathname.startsWith('/apple-touch-icon') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/admin-manifest.webmanifest' ||
    pathname === '/sw.js' ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  // Handle admin routes — protect all admin pages except /admin/login
  const isAdminRoute = pathname.startsWith('/ar/admin') || pathname.startsWith('/en/admin');
  const isLoginPage = pathname.includes('/admin/login');

  if (isAdminRoute && !isLoginPage) {
    const sessionCookie = request.cookies.get('givora_admin_session');
    if (!sessionCookie?.value) {
      const locale = pathname.startsWith('/en') ? 'en' : 'ar';
      const loginUrl = new URL(`/${locale}/admin/login`, request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: [
    // Match all pathnames except static files, service worker, and brand icon/manifest routes
    '/((?!_next/static|_next/image|sw\\.js|favicon\\.ico|icon\\.svg|icon-192\\.png|icon-512\\.png|admin-icon-192\\.png|admin-icon-512\\.png|admin-apple-touch-icon\\.png|apple-icon|apple-touch-icon\\.png|manifest\\.webmanifest|admin-manifest\\.webmanifest|robots\\.txt|sitemap\\.xml).*)',
  ],
};
