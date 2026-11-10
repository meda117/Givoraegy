import { NextRequest, NextResponse } from 'next/server';
import { generateOrderNumber } from '@/lib/utils';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { items, shippingAddress, paymentMethod, total } = body;

    if (!items?.length || !shippingAddress || !paymentMethod || total === undefined) {
      return NextResponse.json(
        { error: 'Missing required order fields' },
        { status: 400 }
      );
    }

    const orderNumber = generateOrderNumber();
    const orderId = `order_${Date.now()}`;

    const order = {
      id: orderId,
      orderNumber,
      ...body,
      status: 'new',
      paymentStatus: body.paymentStatus || 'pending',
      paymentVerificationStatus: body.paymentReceipt?.url ? 'receipt_submitted' : (body.advanceShippingRequired ? 'awaiting_receipt' : 'pending'),
      advanceShippingRequired: Boolean(body.advanceShippingRequired),
      advanceShippingAmount: Number(body.advanceShippingAmount) || 0,
      remainingAmountDue: Number(body.remainingAmountDue) || (Number(total) - (Number(body.advanceShippingAmount) || 0)),
      paymentReceipt: body.paymentReceipt || null,
      timeline: [
        {
          id: `evt_${Date.now()}`,
          status: 'new',
          note: body.paymentReceipt?.url
            ? 'Order placed with payment receipt attached - awaiting admin review'
            : 'Order placed - awaiting confirmation',
          isInternal: false,
          createdAt: new Date().toISOString(),
          createdBy: 'customer',
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Save directly to Firestore orders collection
    await setDoc(doc(db, COLLECTIONS.ORDERS, orderId), order);

    return NextResponse.json({
      success: true,
      orderId,
      orderNumber,
      order,
    });
  } catch (error) {
    console.error('Order creation error:', error);
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
  }
}
