import { getTranslations } from 'next-intl/server';
import { CheckoutClient } from '@/components/store/checkout/checkout-client';
import { getWebsiteSettingRest } from '@/lib/firebase/rest';
import type { PaymentSettings } from '@/lib/payment/config';
import type { ShippingSettingsDoc } from '@/lib/shipping/config';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'checkout' });
  return { title: t('title') };
}

export default async function CheckoutPage({ params }: Props) {
  const { locale } = await params;
  const [initialPaymentDoc, initialShippingDoc, initialGlobalDoc] = await Promise.all([
    getWebsiteSettingRest<Partial<PaymentSettings>>('payment_methods'),
    getWebsiteSettingRest<ShippingSettingsDoc>('shipping'),
    getWebsiteSettingRest<Record<string, any>>('global'),
  ]);

  return (
    <CheckoutClient
      locale={locale as 'ar' | 'en'}
      initialPaymentDoc={initialPaymentDoc}
      initialShippingDoc={initialShippingDoc}
      initialGlobalDoc={initialGlobalDoc}
    />
  );
}
