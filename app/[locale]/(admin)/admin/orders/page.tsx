import { AdminOrdersClient } from '@/components/admin/orders/admin-orders-client';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string; order?: string }>;
};

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return { title: locale === 'ar' ? 'إدارة الطلبات | Givora' : 'Orders Management | Givora' };
}

export default async function AdminOrdersPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { tab, order } = await searchParams;
  const defaultTab =
    tab === 'today' || tab === 'history' || tab === 'new' ? tab : 'all';
  return (
    <AdminOrdersClient
      locale={locale as 'ar' | 'en'}
      defaultTab={defaultTab}
      initialOrderNumber={order || ''}
    />
  );
}
