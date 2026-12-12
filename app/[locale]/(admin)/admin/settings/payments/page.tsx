'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import {
  CreditCard,
  Save,
  Check,
  Plus,
  Trash2,
  AlertCircle,
  Copy,
  ExternalLink,
  ShieldAlert,
  RefreshCw,
  Wallet,
  Smartphone,
  Info,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  getPaymentSettings,
  savePaymentSettings,
  DEFAULT_PAYMENT_SETTINGS,
  type PaymentSettings,
  type MobileWalletAccount,
} from '@/lib/payment/config';
import type { Locale } from '@/types';

export default function AdminPaymentSettingsPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';

  const [settings, setSettings] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    getPaymentSettings(true)
      .then((data) => {
        setSettings(data);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveError(null);
    setSavedSuccess(false);
    try {
      await savePaymentSettings(settings);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err: any) {
      console.error('Failed to save payment settings:', err);
      setSaveError(
        err?.message ||
          (isAr
            ? 'تعذر حفظ إعدادات طرق الدفع. تأكد من تسجيل دخول الأدمن وحاول مرة أخرى.'
            : 'Failed to save payment settings. Verify your admin session and try again.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  const addWallet = () => {
    const newWallet: MobileWalletAccount = {
      id: `w_${Date.now()}`,
      provider: isAr ? 'فودافون كاش' : 'Vodafone Cash',
      number: '',
      accountHolder: 'Givora Gifts',
      isActive: true,
    };
    setSettings((prev) => ({
      ...prev,
      wallets: {
        ...prev.wallets,
        walletsList: [...prev.wallets.walletsList, newWallet],
      },
    }));
  };

  const removeWallet = (id: string) => {
    setSettings((prev) => ({
      ...prev,
      wallets: {
        ...prev.wallets,
        walletsList: prev.wallets.walletsList.filter((w) => w.id !== id),
      },
    }));
  };

  const updateWallet = (id: string, field: keyof MobileWalletAccount, value: any) => {
    setSettings((prev) => ({
      ...prev,
      wallets: {
        ...prev.wallets,
        walletsList: prev.wallets.walletsList.map((w) =>
          w.id === id ? { ...w, [field]: value } : w
        ),
      },
    }));
  };

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-12 text-center text-neutral-500">
        <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-neutral-900 dark:text-white" />
        <p className="text-xs font-medium">
          {isAr ? 'جاري تحميل إعدادات طرق الدفع من قاعدة البيانات...' : 'Loading payment settings from database...'}
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {isAr ? 'إعدادات طرق الدفع والتحصيل في مصر' : 'Payment & Collection Settings (Egypt)'}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {isAr
              ? 'إدارة الدفع عند الاستلام مع تحويل مصاريف الشحن مسبقاً، حسابات إنستاباي، والمحافظ الإلكترونية'
              : 'Manage Cash on Delivery with advance shipping deposit, InstaPay accounts, and mobile wallets'}
          </p>
        </div>

        {savedSuccess && (
          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-xs border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5">
            <Check className="h-4 w-4" />{' '}
            {isAr ? 'تم حفظ الإعدادات وتطبيقها على الموقع فوراً!' : 'Settings saved and applied live!'}
          </span>
        )}
      </div>

      {saveError && (
        <div className="p-3.5 rounded-sm border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* SECTION 1: Cash on Delivery with Advance Shipping */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-neutral-900 dark:text-white" />
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                {isAr ? 'الدفع عند الاستلام (COD) وتحصيل الشحن المسبق' : 'Cash on Delivery (COD) & Advance Shipping'}
              </h2>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={settings.cod.isEnabled}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    cod: { ...prev.cod, isEnabled: e.target.checked },
                  }))
                }
                className="accent-black dark:accent-white h-4 w-4 rounded-xs"
              />
              <span>{isAr ? 'تفعيل الدفع عند الاستلام' : 'Enable COD'}</span>
            </label>
          </div>

          <div className="space-y-4">
            <label className="flex items-start gap-3 p-3.5 rounded-xs bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.cod.requireAdvanceShipping}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    cod: { ...prev.cod, requireAdvanceShipping: e.target.checked },
                  }))
                }
                className="accent-black dark:accent-white h-4 w-4 rounded-xs mt-0.5"
              />
              <div>
                <span className="text-xs font-bold text-amber-900 dark:text-amber-200 block">
                  {isAr
                    ? 'إلزام العميل بتحويل مصاريف الشحن مسبقاً لتأكيد الحجز (موصى به)'
                    : 'Require advance shipping fee transfer to confirm order (Recommended)'}
                </span>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 mt-0.5 leading-relaxed">
                  {isAr
                    ? 'يضمن جدية العميل ويمنع إلغاء الهدايا المخصصة بالاسم بعد تصنيعها. يدفع العميل الشحن فقط مسبقاً وباقي الطلب كاش عند الاستلام.'
                    : 'Ensures order commitment and prevents cancellations on personalized items. Customers pay only the shipping fee upfront and the remainder in cash on delivery.'}
                </p>
              </div>
            </label>

            <Input
              label={isAr ? 'اسم طريقة الدفع المعروض للعميل' : 'Payment Method Display Name'}
              value={settings.cod.name[locale] || settings.cod.name.ar}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  cod: {
                    ...prev.cod,
                    name: { ...prev.cod.name, [locale]: e.target.value },
                  },
                }))
              }
              required
            />

            <Textarea
              label={isAr ? 'تعليمات الدفع والشحن عند الاستلام' : 'Cash on Delivery & Shipping Instructions'}
              value={settings.cod.instructions[locale] || settings.cod.instructions.ar}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  cod: {
                    ...prev.cod,
                    instructions: { ...prev.cod.instructions, [locale]: e.target.value },
                  },
                }))
              }
              rows={3}
            />
          </div>
        </div>

        {/* SECTION 2: InstaPay */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-neutral-900 dark:text-white" />
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                {isAr ? 'حساب إنستاباي (InstaPay)' : 'InstaPay Account'}
              </h2>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={settings.instapay.isEnabled}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    instapay: { ...prev.instapay, isEnabled: e.target.checked },
                  }))
                }
                className="accent-black dark:accent-white h-4 w-4 rounded-xs"
              />
              <span>{isAr ? 'تفعيل إنستاباي' : 'Enable InstaPay'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={isAr ? 'معرف إنستاباي أو رقم الهاتف (IPA Address)' : 'InstaPay Address or Phone (IPA)'}
              value={settings.instapay.ipa}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  instapay: { ...prev.instapay, ipa: e.target.value },
                }))
              }
              placeholder={isAr ? 'username@instapay أو 01XXXXXXXXX' : 'username@instapay or 01XXXXXXXXX'}
              dir="ltr"
              required={settings.instapay.isEnabled}
            />

            <Input
              label={isAr ? 'اسم صاحب الحساب المسجل في إنستاباي' : 'InstaPay Account Holder Name'}
              value={settings.instapay.accountHolderName}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  instapay: { ...prev.instapay, accountHolderName: e.target.value },
                }))
              }
              placeholder={isAr ? 'مثال: Givora' : 'e.g. Givora'}
              required={settings.instapay.isEnabled}
            />

            <div className="sm:col-span-2">
              <Textarea
                label={isAr ? 'تعليمات التحويل للعميل عبر إنستاباي' : 'InstaPay Transfer Instructions'}
                value={settings.instapay.instructions[locale] || settings.instapay.instructions.ar}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    instapay: {
                      ...prev.instapay,
                      instructions: { ...prev.instapay.instructions, [locale]: e.target.value },
                    },
                  }))
                }
                rows={2}
              />
            </div>
          </div>
        </div>

        {/* SECTION 3: Electronic Wallets */}
        <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-neutral-900 dark:text-white" />
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                {isAr
                  ? 'المحافظ الإلكترونية (فودافون كاش، اتصالات، أورنج، وي)'
                  : 'Mobile Wallets (Vodafone Cash, Etisalat, Orange, WE Pay)'}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.wallets.isEnabled}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      wallets: { ...prev.wallets, isEnabled: e.target.checked },
                    }))
                  }
                  className="accent-black dark:accent-white h-4 w-4 rounded-xs"
                />
                <span>{isAr ? 'تفعيل المحافظ' : 'Enable Wallets'}</span>
              </label>
              <Button type="button" size="sm" variant="outline" onClick={addWallet}>
                <Plus className="h-3.5 w-3.5 me-1" />
                <span>{isAr ? 'إضافة محفظة' : 'Add Wallet'}</span>
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {settings.wallets.walletsList.map((wallet, idx) => (
              <div
                key={wallet.id}
                className="p-4 rounded-xs border border-neutral-200 dark:border-neutral-800 bg-[var(--bg-secondary)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 w-full">
                  <Input
                    label={isAr ? 'نوع المحفظة' : 'Wallet Provider'}
                    value={wallet.provider}
                    onChange={(e) => updateWallet(wallet.id, 'provider', e.target.value)}
                    placeholder={isAr ? 'فودافون كاش' : 'Vodafone Cash'}
                  />
                  <Input
                    label={isAr ? 'رقم المحفظة (موبايل)' : 'Wallet Number'}
                    value={wallet.number}
                    onChange={(e) => updateWallet(wallet.id, 'number', e.target.value)}
                    placeholder="010XXXXXXXX"
                    dir="ltr"
                  />
                  <Input
                    label={isAr ? 'اسم صاحب المحفظة' : 'Account Holder'}
                    value={wallet.accountHolder}
                    onChange={(e) => updateWallet(wallet.id, 'accountHolder', e.target.value)}
                    placeholder="Givora"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => removeWallet(wallet.id)}
                  className="p-2 text-neutral-400 hover:text-red-500 rounded-xs hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors self-end sm:self-center"
                  title={isAr ? 'حذف المحفظة' : 'Remove Wallet'}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Submit */}
        <div className="pt-2">
          <Button type="submit" size="lg" isLoading={isSaving}>
            <Save className="h-4 w-4 me-2" />
            <span>{isAr ? 'حفظ إعدادات طرق الدفع في قاعدة البيانات' : 'Save Payment Settings'}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}
