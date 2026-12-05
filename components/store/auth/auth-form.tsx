'use client';
import { useState, useEffect } from 'react';
import {
  User,
  AtSign,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  MessageCircle,
} from 'lucide-react';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { isValidEgyptianPhone } from '@/lib/utils';

interface GivoraAuthFormProps {
  locale?: 'ar' | 'en';
  defaultTab?: 'login' | 'register';
  fromApp?: boolean;
  onSuccess?: () => void;
  compact?: boolean;
}

export function GivoraAuthForm({
  locale = 'ar',
  defaultTab = 'login',
  fromApp = false,
  onSuccess,
  compact = false,
}: GivoraAuthFormProps) {
  const isAr = locale === 'ar';
  const { loginWithGoogle, loginWithCredentials, registerWithEmail } = useCustomerAuth();

  const [tab, setTab] = useState<'login' | 'register'>(defaultTab);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields (ordered cleanly like world-class luxury apps)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [sameWhatsApp, setSameWhatsApp] = useState(true);
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');

  // Debounced live username availability check
  useEffect(() => {
    if (tab !== 'register') return;
    const clean = username.trim().toLowerCase().replace(/^@+/, '');
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (clean.length < 3 || !/^[a-z0-9._-]+$/.test(clean)) {
      setUsernameStatus('invalid');
      return;
    }

    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/resolve-username?check=${encodeURIComponent(clean)}`);
        if (res.ok) {
          const data = await res.json();
          setUsernameStatus(data.available ? 'available' : 'taken');
        } else {
          setUsernameStatus('idle');
        }
      } catch {
        setUsernameStatus('idle');
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [username, tab]);

  const handleGoogle = async () => {
    setIsGoogleLoading(true);
    setErrorMessage(null);
    const res = await loginWithGoogle(fromApp);
    if (res.success) {
      onSuccess?.();
    } else if (res.error) {
      setErrorMessage(res.error);
    }
    setIsGoogleLoading(false);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);
    const res = await loginWithCredentials(identifier, loginPassword);
    if (res.success) {
      onSuccess?.();
    } else if (res.error) {
      setErrorMessage(res.error);
    }
    setIsSubmitting(false);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!firstName.trim() || !lastName.trim()) {
      setErrorMessage(isAr ? 'يرجى إدخال الاسم الأول واسم العائلة.' : 'Please enter first & last name.');
      return;
    }
    const cleanUser = username.trim().toLowerCase().replace(/^@+/, '');
    if (cleanUser.length < 3 || !/^[a-z0-9._-]+$/.test(cleanUser)) {
      setErrorMessage(
        isAr
          ? 'اسم المستخدم يجب أن يحتوي على 3 أحرف إنجليزية أو أرقام على الأقل بدون مسافات.'
          : 'Username must be at least 3 English letters/numbers with no spaces.'
      );
      return;
    }
    if (usernameStatus === 'taken') {
      setErrorMessage(isAr ? 'اسم المستخدم محجوز بالفعل، اختر اسماً آخر.' : 'Username is already taken.');
      return;
    }
    if (!isValidEgyptianPhone(phone)) {
      setErrorMessage(isAr ? 'رقم الهاتف يجب أن يكون رقم موبايل مصري صحيح (010 / 011 / 012 / 015).' : 'Please enter a valid Egyptian mobile number.');
      return;
    }
    const finalWa = sameWhatsApp ? phone : whatsapp;
    if (!sameWhatsApp && !isValidEgyptianPhone(finalWa)) {
      setErrorMessage(isAr ? 'رقم الواتساب غير صحيح.' : 'Please enter a valid WhatsApp number.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage(isAr ? 'كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل.' : 'Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    const res = await registerWithEmail({
      firstName,
      lastName,
      username: cleanUser,
      email,
      phone,
      whatsappNumber: finalWa,
      password,
      registeredFromApp: fromApp,
    });

    if (res.success) {
      onSuccess?.();
    } else if (res.error) {
      setErrorMessage(res.error);
    }
    setIsSubmitting(false);
  };

  const inputBase =
    'w-full h-11 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/90 text-sm text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 dark:focus:border-white focus:bg-white dark:focus:bg-neutral-950 transition-all';

  return (
    <div className="w-full space-y-5">
      {/* Luxury Segmented Tabs */}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => {
            setTab('login');
            setErrorMessage(null);
          }}
          className={`py-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
            tab === 'login'
              ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
          }`}
        >
          {isAr ? 'تسجيل الدخول' : 'Sign In'}
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('register');
            setErrorMessage(null);
          }}
          className={`py-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
            tab === 'register'
              ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-xs'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
          }`}
        >
          {isAr ? 'إنشاء حساب جديد' : 'Create Account'}
        </button>
      </div>

      {/* Google Quick Sign-In */}
      <button
        type="button"
        onClick={handleGoogle}
        disabled={isGoogleLoading || isSubmitting}
        className="w-full flex items-center justify-center gap-3 h-11 px-4 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-900 dark:text-white font-bold text-xs sm:text-sm shadow-xs transition-all disabled:opacity-60 cursor-pointer"
      >
        {isGoogleLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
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
        )}
        <span>
          {isGoogleLoading
            ? isAr
              ? 'جاري الاتصال بـ Google...'
              : 'Connecting...'
            : isAr
            ? 'المتابعة السريعة بحساب Google'
            : 'Continue with Google'}
        </span>
      </button>

      {/* Subtle Divider */}
      <div className="relative flex items-center justify-center">
        <div className="border-t border-neutral-200 dark:border-neutral-800 w-full" />
        <span className="bg-white dark:bg-[#141414] px-3 text-[11px] font-semibold text-neutral-400 shrink-0">
          {tab === 'login'
            ? isAr
              ? 'أو الدخول بحساب جيفورا'
              : 'or sign in with credentials'
            : isAr
            ? 'أو أنشئ حسابك الجديد'
            : 'or create your account'}
        </span>
        <div className="border-t border-neutral-200 dark:border-neutral-800 w-full" />
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 flex items-start gap-2 text-red-600 dark:text-red-400 text-xs text-start font-medium">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* TAB 1: LOGIN FORM */}
      {tab === 'login' && (
        <form onSubmit={handleLoginSubmit} className="space-y-3.5 text-start">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
              {isAr ? 'اسم المستخدم أو البريد الإلكتروني' : 'Username or Email'}
            </label>
            <div className="relative">
              <AtSign className="h-4 w-4 text-neutral-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={isAr ? 'ahmed_ali أو name@email.com' : 'username or email'}
                dir="ltr"
                required
                className={`${inputBase} ps-10 pe-3.5 text-start`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
              {isAr ? 'كلمة المرور' : 'Password'}
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-neutral-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                dir="ltr"
                required
                className={`${inputBase} ps-10 pe-10 text-start`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white p-1 cursor-pointer"
                aria-label="Toggle password"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isGoogleLoading}
            className="w-full h-12 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 font-extrabold text-sm hover:opacity-92 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shadow-sm mt-1"
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            <span>{isSubmitting ? (isAr ? 'جاري الدخول...' : 'Signing in...') : (isAr ? 'تسجيل الدخول' : 'Sign In')}</span>
          </button>
        </form>
      )}

      {/* TAB 2: REGISTER FORM */}
      {tab === 'register' && (
        <form onSubmit={handleRegisterSubmit} className="space-y-3 text-start">
          {/* 1. First & Last Name */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block">
                {isAr ? 'الاسم الأول' : 'First Name'} <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <User className="h-3.5 w-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder={isAr ? 'أحمد' : 'Ahmed'}
                  required
                  className={`${inputBase} h-10.5 ps-9 pe-3 text-xs sm:text-sm`}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block">
                {isAr ? 'اسم العائلة' : 'Last Name'} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder={isAr ? 'محمد' : 'Mohamed'}
                required
                className={`${inputBase} h-10.5 px-3 text-xs sm:text-sm`}
              />
            </div>
          </div>

          {/* 2. Username */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
                {isAr ? 'اسم المستخدم (للدخول لاحقاً)' : 'Username'} <span className="text-red-500">*</span>
              </label>
              {usernameStatus === 'checking' && (
                <span className="text-[10px] text-neutral-400">{isAr ? 'جاري التحقق...' : 'Checking...'}</span>
              )}
              {usernameStatus === 'available' && (
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                  <CheckCircle2 className="h-3 w-3" /> {isAr ? 'متاح' : 'Available'}
                </span>
              )}
              {usernameStatus === 'taken' && (
                <span className="text-[10px] font-bold text-red-500">{isAr ? 'مستخدم بالفعل' : 'Taken'}</span>
              )}
              {usernameStatus === 'invalid' && (
                <span className="text-[10px] font-semibold text-amber-600">
                  {isAr ? 'حروف إنجليزية وأرقام فقط (3+)' : 'English letters/numbers (3+)'}
                </span>
              )}
            </div>
            <div className="relative">
              <AtSign className="h-3.5 w-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                placeholder="ahmed_ali"
                dir="ltr"
                required
                className={`${inputBase} h-10.5 ps-9 pe-3 font-mono text-xs sm:text-sm text-start`}
              />
            </div>
          </div>

          {/* 3. Email */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block">
              {isAr ? 'البريد الإلكتروني' : 'Email Address'} <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Mail className="h-3.5 w-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                dir="ltr"
                required
                className={`${inputBase} h-10.5 ps-9 pe-3 text-xs sm:text-sm text-start`}
              />
            </div>
          </div>

          {/* 4. Phone & WhatsApp */}
          <div className="space-y-2">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block">
                {isAr ? 'رقم الهاتف (موبايل مصري)' : 'Mobile Phone'} <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Phone className="h-3.5 w-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="010XXXXXXXX"
                  dir="ltr"
                  required
                  className={`${inputBase} h-10.5 ps-9 pe-3 font-mono text-xs sm:text-sm text-start`}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sameWhatsApp}
                onChange={(e) => setSameWhatsApp(e.target.checked)}
                className="accent-neutral-950 dark:accent-white h-3.5 w-3.5 rounded-xs"
              />
              <span>{isAr ? 'رقم الواتساب هو نفس رقم الهاتف' : 'WhatsApp is the same as mobile number'}</span>
            </label>

            {!sameWhatsApp && (
              <div className="space-y-1 animate-in fade-in duration-150">
                <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block">
                  {isAr ? 'رقم الواتساب' : 'WhatsApp Number'} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-500 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    dir="ltr"
                    required
                    className={`${inputBase} h-10.5 ps-9 pe-3 font-mono text-xs sm:text-sm text-start`}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 5. Password */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 block">
              {isAr ? 'كلمة المرور' : 'Password'} <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Lock className="h-3.5 w-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isAr ? '6 أحرف أو أرقام على الأقل' : 'At least 6 characters'}
                dir="ltr"
                required
                minLength={6}
                className={`${inputBase} h-10.5 ps-9 pe-10 text-xs sm:text-sm text-start`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white p-1 cursor-pointer"
                aria-label="Toggle password"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isGoogleLoading}
            className="w-full h-12 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 font-extrabold text-sm hover:opacity-92 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shadow-sm mt-2"
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            <span>
              {isSubmitting
                ? isAr
                  ? 'جاري إنشاء الحساب...'
                  : 'Creating Account...'
                : isAr
                ? 'إنشاء حسابي في جيفورا'
                : 'Create My Givora Account'}
            </span>
          </button>
        </form>
      )}

      {!compact && (
        <div className="flex items-center justify-center gap-1.5 text-[11px] text-neutral-400 pt-1">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{isAr ? 'بياناتك مشفرة ومحمية بالكامل في جيفورا' : 'Your account is encrypted and protected'}</span>
        </div>
      )}
    </div>
  );
}
