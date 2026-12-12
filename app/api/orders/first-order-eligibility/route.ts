import { NextRequest, NextResponse } from 'next/server';
import { extractBearerToken } from '@/lib/firebase/server-firestore';
import {
  normalizeEgyptianPhone,
  verifyAppFreeShippingEligibilityServer,
} from '@/lib/orders/free-shipping-claims';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const uid = (searchParams.get('uid') || '').trim();
    const email = (searchParams.get('email') || '').trim().toLowerCase();
    const phone = normalizeEgyptianPhone(searchParams.get('phone'));
    const whatsapp = normalizeEgyptianPhone(searchParams.get('whatsapp'));
    const deviceId = (searchParams.get('deviceId') || '').trim();
    const governorateId = (searchParams.get('governorateId') || '').trim();
    const cityId = (searchParams.get('cityId') || '').trim();
    const street = (searchParams.get('street') || '').trim();
    const buildingNumber = (searchParams.get('buildingNumber') || '').trim();

    const callerIdToken = extractBearerToken(req);

    const result = await verifyAppFreeShippingEligibilityServer(
      {
        uid,
        email,
        phone,
        whatsapp,
        deviceId,
        governorateId,
        cityId,
        street,
        buildingNumber,
      },
      callerIdToken
    );

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err: any) {
    console.error('[API /orders/first-order-eligibility] Error:', err);
    return NextResponse.json(
      { eligible: false, promoEnabled: false, previousOrdersCount: 0, error: 'check_failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}
