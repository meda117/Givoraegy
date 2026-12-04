import type { Metadata } from 'next';
import { TrackOrderClient } from '@/components/store/track/track-order-client';
import type { Locale } from '@/types';

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const isAr = locale === 'ar';
  return {
    title: isAr ? 'تتبع طلبك | جيفورا' : 'Track Your Order | Givora',
    description: isAr
      ? 'تتبع حالة طلبك في متجر جيفورا لحظة بلحظة باستخدام كود الطلب أو رقم التليفون.'
      : 'Track your Givora order status in real time using your order code or phone number.',
  };
}

export default async function TrackOrderPage({ params }: Props) {
  const { locale } = await params;
  return <TrackOrderClient locale={locale as Locale} />;
}
