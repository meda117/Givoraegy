import { AdminFinanceClient } from '@/components/admin/finance/admin-finance-client';
import type { Locale } from '@/types';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return {
    title:
      locale === 'ar'
        ? 'نظام الجرد الذكي والمالية وحسابات الشركاء | Givora'
        : 'Smart Monthly Accounting & Partner Ledger | Givora',
  };
}

export default async function AdminFinancePage({ params }: Props) {
  const { locale } = await params;
  return <AdminFinanceClient locale={locale as Locale} />;
}
