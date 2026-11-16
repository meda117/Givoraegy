import { redirect } from 'next/navigation';

type Props = { params: Promise<{ locale: string }> };

export default async function AdminReceiptsPage({ params }: Props) {
  const { locale } = await params;
  redirect(`/${locale}/admin/orders`);
}
