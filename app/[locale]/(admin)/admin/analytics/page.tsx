import { AdminAnalyticsClient } from '@/components/admin/analytics/admin-analytics-client';
import type { Locale } from '@/types';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return {
    title: locale === 'ar' ? 'إحصائيات الزيارات ومصادر العملاء | Givora' : 'Traffic & Sources Analytics | Givora',
  };
}

export default async function AdminAnalyticsPage({ params }: Props) {
  const { locale } = await params;
  return <AdminAnalyticsClient locale={locale as Locale} />;
}
