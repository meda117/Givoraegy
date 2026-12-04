import { StoreHeader } from '@/components/store/layout/header';
import { StoreFooter } from '@/components/store/layout/footer';
import { AnnouncementBar, type AnnouncementBarConfig } from '@/components/store/layout/announcement-bar';
import { FloatingConcierge } from '@/components/store/layout/floating-concierge';
import { getWebsiteSettingRest } from '@/lib/firebase/rest';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const initialAnnouncement = await getWebsiteSettingRest<AnnouncementBarConfig>('announcement_bar');

  return (
    <>
      <AnnouncementBar initialConfig={initialAnnouncement} />
      <StoreHeader />
      <main className="min-h-screen">
        {children}
      </main>
      <StoreFooter />
      <FloatingConcierge />
    </>
  );
}
