import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n.ts');

const nextConfig: NextConfig = {
  reactStrictMode: false,
  poweredByHeader: false,
  compress: true,
  productionBrowserSourceMaps: true,
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns'],
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 31536000,
    deviceSizes: [360, 480, 640, 750, 828, 1080, 1200, 1920],
    imageSizes: [48, 64, 96, 128, 256, 384],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'ik.imagekit.io',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh4.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh5.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh6.googleusercontent.com',
        pathname: '/**',
      },
    ],
  },
  serverExternalPackages: ['firebase-admin', 'web-push'],
  devIndicators: false,
  async headers() {
    const securityHeaders = [
      {
        key: 'Strict-Transport-Security',
        value: 'max-age=63072000; includeSubDomains; preload',
      },
      {
        key: 'X-Content-Type-Options',
        value: 'nosniff',
      },
      {
        key: 'X-Frame-Options',
        value: 'SAMEORIGIN',
      },
      {
        key: 'Referrer-Policy',
        value: 'strict-origin-when-cross-origin',
      },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
      },
      {
        key: 'Cross-Origin-Opener-Policy',
        value: 'same-origin-allow-popups',
      },
    ];
    const publicSwrHeaders = [
      {
        key: 'Cache-Control',
        value: 'public, max-age=0, s-maxage=120, stale-while-revalidate=300',
      },
    ];
    const privateNoCacheHeaders = [
      {
        key: 'Cache-Control',
        value: 'private, no-cache, must-revalidate',
      },
    ];
    const noStoreHeaders = [
      {
        key: 'Cache-Control',
        value: 'no-store, max-age=0',
      },
    ];
    const immutableAssetHeaders = [
      {
        key: 'Cache-Control',
        value: 'public, max-age=31536000, immutable',
      },
    ];

    return [
      // Global security headers across all routes
      { source: '/:path*', headers: securityHeaders },
      // Long-term immutable cache for static icons, fonts, images & banners
      { source: '/fonts/:path*', headers: immutableAssetHeaders },
      { source: '/icon-:size.png', headers: immutableAssetHeaders },
      { source: '/apple-touch-icon.png', headers: immutableAssetHeaders },
      { source: '/icon.svg', headers: immutableAssetHeaders },
      { source: '/favicon.ico', headers: immutableAssetHeaders },
      { source: '/banners/:path*', headers: immutableAssetHeaders },
      // Default storefront pages: fast Edge CDN + SWR for public pages (overridden below for personal/cart/admin routes)
      { source: '/:locale(ar|en)/:path*', headers: publicSwrHeaders },
      { source: '/:locale(ar|en)', headers: publicSwrHeaders },
      // Personal / transactional storefront routes: strictly private no-cache
      { source: '/:locale(ar|en)/cart', headers: privateNoCacheHeaders },
      { source: '/:locale(ar|en)/checkout', headers: privateNoCacheHeaders },
      { source: '/:locale(ar|en)/account', headers: privateNoCacheHeaders },
      { source: '/:locale(ar|en)/account/:path*', headers: privateNoCacheHeaders },
      { source: '/:locale(ar|en)/track-order', headers: privateNoCacheHeaders },
      // Sensitive / dynamic routes: strictly no-store
      { source: '/:locale(ar|en)/admin', headers: noStoreHeaders },
      { source: '/:locale(ar|en)/admin/:path*', headers: noStoreHeaders },
      { source: '/:locale(ar|en)/auth/:path*', headers: noStoreHeaders },
      { source: '/api/:path*', headers: noStoreHeaders },
      // Cached lightweight public social proof endpoint
      { source: '/api/store/social-proof', headers: publicSwrHeaders },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
