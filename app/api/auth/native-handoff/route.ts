import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const HANDOFF_TTL_MS = 2 * 60 * 1000; // 2 minutes

function getHandoffSecret(): string {
  const seed =
    process.env.NATIVE_AUTH_HANDOFF_SECRET ||
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    process.env.FIREBASE_ADMIN_PRIVATE_KEY ||
    process.env.VAPID_PRIVATE_KEY ||
    '';
  if (!seed) {
    throw new Error('Missing server secret for native auth handoff');
  }
  return crypto.createHash('sha256').update(`givora-native-handoff:${seed}`).digest('hex');
}

function signCode(payload: { uid: string; exp: number; nonce: string }): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getHandoffSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyCode(code: string): { uid: string } | null {
  const parts = String(code || '').trim().split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getHandoffSecret())
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.uid || typeof parsed.uid !== 'string') return null;
    if (!parsed?.exp || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    if (action === 'create') {
      const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : '';
      if (!idToken) {
        return NextResponse.json({ ok: false, error: 'Missing idToken' }, { status: 400 });
      }

      const { adminAuth } = await import('@/lib/firebase/admin');
      const decoded = await adminAuth.verifyIdToken(idToken);
      const code = signCode({
        uid: decoded.uid,
        exp: Date.now() + HANDOFF_TTL_MS,
        nonce: crypto.randomBytes(12).toString('hex'),
      });

      return NextResponse.json({ ok: true, code });
    }

    if (action === 'exchange') {
      const code = typeof body?.code === 'string' ? body.code.trim() : '';
      const verified = verifyCode(code);
      if (!verified) {
        return NextResponse.json(
          { ok: false, error: 'انتهت صلاحية رابط الدخول، حاول مرة أخرى.' },
          { status: 401 }
        );
      }

      const { adminAuth } = await import('@/lib/firebase/admin');
      const customToken = await adminAuth.createCustomToken(verified.uid);
      return NextResponse.json({ ok: true, customToken });
    }

    return NextResponse.json({ ok: false, error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Native Auth Handoff] Error:', err?.message || err);
    return NextResponse.json(
      { ok: false, error: 'تعذر إتمام تسجيل الدخول عبر Google. حاول مرة أخرى.' },
      { status: 500 }
    );
  }
}
