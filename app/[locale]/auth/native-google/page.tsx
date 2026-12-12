'use client';
import { Suspense, useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { Loader2, AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { auth } from '@/lib/firebase/client';

function NativeGoogleAuthInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const locale = params?.locale === 'en' ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const rawScheme = searchParams.get('scheme') || 'givora';
  const scheme = rawScheme === 'givora-admin' ? 'givora-admin' : 'givora';

  const [status, setStatus] = useState<'ready' | 'loading' | 'redirecting_back' | 'error'>('ready');
  const [message, setMessage] = useState(
    isAr ? 'اختر حساب Google للمتابعة إلى تطبيق جيفورا' : 'Sign in with Google to continue to GIVORA'
  );
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);
  const handoffRunningRef = useRef(false);

  const completeHandoff = useCallback(
    async (result: UserCredential) => {
      if (handoffRunningRef.current) return;
      handoffRunningRef.current = true;
      setStatus('redirecting_back');
      setMessage(isAr ? 'تم تسجيل الدخول بنجاح، جاري العودة إلى جيفورا...' : 'Signed in! Returning to GIVORA...');

      try {
        // 1. Primary zero-server path: pass verified Google OAuth credential directly back to the app!
        const oauthCred = GoogleAuthProvider.credentialFromResult(result);
        const gAccess = oauthCred?.accessToken || '';
        const gId = oauthCred?.idToken || '';

        if (gAccess || gId) {
          const qs = new URLSearchParams();
          if (gAccess) qs.set('ga', gAccess);
          if (gId) qs.set('gi', gId);
          const deepLink = `${scheme}://auth-callback?${qs.toString()}`;
          setCallbackUrl(deepLink);
          signOut(auth).catch(() => {});
          window.location.href = deepLink;
          return;
        }

        // 2. Fallback: server custom-token handoff if OAuth credential wasn't exposed
        const idToken = await result.user.getIdToken(true);
        const res = await fetch('/api/auth/native-handoff', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'create', idToken }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.ok || !data?.code) {
          throw new Error(data?.error || (isAr ? 'تعذر إتمام تسجيل الدخول' : 'Could not complete sign-in'));
        }

        const deepLink = `${scheme}://auth-callback?code=${encodeURIComponent(data.code)}`;
        setCallbackUrl(deepLink);
        signOut(auth).catch(() => {});
        window.location.href = deepLink;
      } catch (err: any) {
        handoffRunningRef.current = false;
        setStatus('error');
        setMessage(
          err?.message ||
            (isAr ? 'حدث خطأ أثناء تسجيل الدخول. حاول مرة أخرى.' : 'Sign-in failed. Please try again.')
        );
      }
    },
    [isAr, scheme]
  );

  // Check if returning from a redirect fallback
  useEffect(() => {
    getRedirectResult(auth, browserPopupRedirectResolver)
      .then((result) => {
        if (result?.user) {
          completeHandoff(result);
        }
      })
      .catch(() => {});
  }, [completeHandoff]);

  // Trigger signInWithPopup on real user tap inside Chrome Custom Tabs
  const handleGoogleTap = useCallback(async () => {
    setStatus('loading');
    setMessage(isAr ? 'جاري فتح حساب Google...' : 'Opening Google Sign-In...');

    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      const res = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      if (res?.user) {
        await completeHandoff(res);
        return;
      }
      setStatus('ready');
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
          return;
        } catch {}
      }
      setStatus('error');
      setMessage(
        code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
          ? isAr
            ? 'تم إغلاق نافذة تسجيل الدخول. اضغط للمحاولة مرة أخرى.'
            : 'Sign-in window was closed. Tap below to try again.'
          : isAr
          ? 'تعذر تسجيل الدخول بحساب Google. حاول مرة أخرى.'
          : 'Could not sign in with Google. Please try again.'
      );
    }
  }, [completeHandoff, isAr]);

  return (
    <div className="min-h-[100dvh] bg-[#09090B] text-white flex flex-col items-center justify-center px-6 text-center">
      <div className="w-full max-w-sm rounded-2xl bg-[#141417] border border-white/10 p-7 shadow-2xl space-y-5">
        <div className="space-y-1.5">
          <div className="text-xl font-black tracking-[0.28em] uppercase text-white">GIVORA</div>
          <div className="w-10 h-0.5 bg-[#D4AF37] mx-auto rounded-full" />
        </div>

        {status === 'ready' && (
          <div className="space-y-4">
            <p className="text-xs text-neutral-300 leading-relaxed">{message}</p>
            <button
              type="button"
              onClick={handleGoogleTap}
              className="w-full inline-flex items-center justify-center gap-2.5 h-12 px-4 rounded-xl bg-white text-neutral-950 font-extrabold text-sm hover:bg-neutral-100 active:scale-[0.99] transition-all cursor-pointer shadow-md"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>{isAr ? 'المتابعة بحساب Google' : 'Continue with Google'}</span>
            </button>
          </div>
        )}

        {(status === 'loading' || status === 'redirecting_back') && (
          <div className="flex flex-col items-center gap-3 py-2">
            <Loader2 className="h-8 w-8 animate-spin text-[#D4AF37]" />
            <p className="text-sm font-bold text-neutral-200 leading-relaxed">{message}</p>
          </div>
        )}

        {status === 'redirecting_back' && callbackUrl && (
          <a
            href={callbackUrl}
            className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-white text-neutral-950 font-extrabold text-sm hover:bg-neutral-100 transition-colors"
          >
            <ExternalLink className="h-4 w-4" />
            <span>{isAr ? 'العودة إلى تطبيق GIVORA' : 'Return to GIVORA App'}</span>
          </a>
        )}

        {status === 'error' && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-bold flex items-center justify-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{message}</span>
            </div>
            <button
              type="button"
              onClick={handleGoogleTap}
              className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-white text-neutral-950 font-extrabold text-sm cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{isAr ? 'إعادة المحاولة بحساب Google' : 'Try Again with Google'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function NativeGoogleAuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-[#09090B] text-white flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#D4AF37]" />
        </div>
      }
    >
      <NativeGoogleAuthInner />
    </Suspense>
  );
}
