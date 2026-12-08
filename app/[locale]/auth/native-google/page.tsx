'use client';
import { Suspense, useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithRedirect,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { Loader2, AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { auth } from '@/lib/firebase/client';

const REDIRECT_FLAG = 'givora_native_google_redirect_started';

function NativeGoogleAuthInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const locale = params?.locale === 'en' ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const rawScheme = searchParams.get('scheme') || 'givora';
  const scheme = rawScheme === 'givora-admin' ? 'givora-admin' : 'givora';

  const [status, setStatus] = useState<'loading' | 'redirecting_back' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState(
    isAr ? 'جاري الاتصال بحساب Google...' : 'Connecting to Google...'
  );
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);
  const startedRef = useRef(false);

  const completeHandoff = useCallback(
    async (user: User) => {
      setStatus('redirecting_back');
      setMessage(isAr ? 'تم تسجيل الدخول! جاري العودة لتطبيق GIVORA...' : 'Signed in! Returning to GIVORA App...');

      try {
        sessionStorage.removeItem(REDIRECT_FLAG);
      } catch {}

      try {
        const idToken = await user.getIdToken(true);
        const res = await fetch('/api/auth/native-handoff', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'create', idToken }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.ok || !data?.code) {
          throw new Error(data?.error || 'Handoff failed');
        }

        const deepLink = `${scheme}://auth-callback?code=${encodeURIComponent(data.code)}`;
        setCallbackUrl(deepLink);
        // Clean up temporary Chrome session so next login can pick another account cleanly
        signOut(auth).catch(() => {});
        window.location.href = deepLink;
      } catch (err: any) {
        setStatus('error');
        setMessage(
          err?.message ||
            (isAr ? 'حدث خطأ أثناء العودة للتطبيق. حاول مرة أخرى.' : 'Failed to return to app. Please retry.')
        );
      }
    },
    [isAr, scheme]
  );

  const startGoogleSignIn = useCallback(async () => {
    setStatus('loading');
    setMessage(isAr ? 'جاري فتح صفحة تسجيل الدخول بحساب Google...' : 'Opening Google Sign-In...');
    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      sessionStorage.setItem(REDIRECT_FLAG, String(Date.now()));
    } catch {}

    try {
      await signInWithRedirect(auth, provider);
    } catch {
      // Fallback to popup inside Chrome Custom Tab if redirect fails
      try {
        const res = await signInWithPopup(auth, provider);
        if (res?.user) {
          await completeHandoff(res.user);
          return;
        }
      } catch (err: any) {
        setStatus('error');
        setMessage(
          err?.code === 'auth/popup-closed-by-user'
            ? isAr
              ? 'تم إغلاق نافذة تسجيل الدخول. اضغط للمحاولة مرة أخرى.'
              : 'Sign-in was cancelled. Tap below to try again.'
            : isAr
            ? 'تعذر فتح تسجيل الدخول عبر Google. حاول مرة أخرى.'
            : 'Could not start Google Sign-In. Please try again.'
        );
      }
    }
  }, [completeHandoff, isAr]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (result?.user) {
          await completeHandoff(result.user);
          return;
        }
      } catch (err: any) {
        console.warn('[NativeGoogleAuth] getRedirectResult error:', err?.code || err);
      }

      // If we just came back from Google without a user (user pressed Back / cancelled), show button instead of looping
      let recentlyStarted = false;
      try {
        const ts = Number(sessionStorage.getItem(REDIRECT_FLAG) || '0');
        if (ts && Date.now() - ts < 90_000) {
          recentlyStarted = true;
          sessionStorage.removeItem(REDIRECT_FLAG);
        }
      } catch {}

      if (recentlyStarted) {
        setStatus('ready');
        setMessage(
          isAr
            ? 'اضغط الزر بالأسفل لإكمال تسجيل الدخول بحساب Google'
            : 'Tap below to continue with Google'
        );
        return;
      }

      await startGoogleSignIn();
    })();
  }, [completeHandoff, isAr, startGoogleSignIn]);

  return (
    <div className="min-h-[100dvh] bg-[#09090B] text-white flex flex-col items-center justify-center px-6 text-center">
      <div className="w-full max-w-sm rounded-2xl bg-[#141417] border border-white/10 p-7 shadow-2xl space-y-5">
        <div className="space-y-1.5">
          <div className="text-xl font-black tracking-[0.28em] uppercase text-white">GIVORA</div>
          <div className="w-10 h-0.5 bg-[#D4AF37] mx-auto rounded-full" />
        </div>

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
            <span>{isAr ? 'العودة لتطبيق GIVORA الآن' : 'Return to GIVORA App'}</span>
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
              onClick={startGoogleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-white text-neutral-950 font-extrabold text-sm cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{isAr ? 'إعادة المحاولة بحساب Google' : 'Retry with Google'}</span>
            </button>
          </div>
        )}

        {status === 'ready' && (
          <div className="space-y-4">
            <p className="text-xs text-neutral-300 leading-relaxed">{message}</p>
            <button
              type="button"
              onClick={startGoogleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-white text-neutral-950 font-extrabold text-sm cursor-pointer"
            >
              <span>{isAr ? 'المتابعة بحساب Google' : 'Continue with Google'}</span>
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
