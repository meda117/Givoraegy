import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { sendLuxuryPushNotification } from '@/lib/push/server';
import { extractBearerToken } from '@/lib/firebase/server-firestore';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const title = String(body?.title || '').trim();
    const message = String(body?.body || '').trim();

    if (!title || !message) {
      return NextResponse.json({ success: false, error: 'Title and body are required' }, { status: 400 });
    }

    const adminIdToken = extractBearerToken(req);

    const result = await sendLuxuryPushNotification({
      title,
      body: message,
      url: typeof body?.url === 'string' && body.url.trim() ? body.url.trim() : '/ar',
      image: typeof body?.image === 'string' ? body.image.trim() : '',
      type: body?.type || 'custom',
      target: body?.target || 'customers',
      customerId: typeof body?.customerId === 'string' ? body.customerId : undefined,
      customerPhone: typeof body?.customerPhone === 'string' ? body.customerPhone : undefined,
      logToHistory: body?.logToHistory !== false,
      adminIdToken,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    console.error('[API /push/send] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to send push notification' },
      { status: 500 }
    );
  }
}
