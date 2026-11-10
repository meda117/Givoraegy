// ============================================================
// GIVORA — PAYMENT METHODS & VERIFICATION ARCHITECTURE
// Supports Cash on Delivery with Advance Shipping Fee, InstaPay,
// and Egyptian Electronic Wallets.
// ============================================================

import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import type { LocalizedString } from '@/types';

export type PaymentMethodType =
  | 'cash_on_delivery'
  | 'instapay'
  | 'wallets'
  | 'manual_transfer'
  | 'online';

export type PaymentVerificationStatus =
  | 'awaiting_receipt'
  | 'receipt_submitted'
  | 'under_review'
  | 'verified'
  | 'rejected';

export interface MobileWalletAccount {
  id: string;
  provider: string; // 'فودافون كاش' | 'أورنج كاش' | 'اتصالات كاش' | 'وي باي'
  number: string;
  accountHolder: string;
  isActive: boolean;
}

export interface PaymentSettings {
  cod: {
    isEnabled: boolean;
    requireAdvanceShipping: boolean;
    name: LocalizedString;
    instructions: LocalizedString;
  };
  instapay: {
    isEnabled: boolean;
    name: LocalizedString;
    ipa: string; // InstaPay identifier
    accountHolderName: string;
    instructions: LocalizedString;
    qrCodeUrl?: string;
  };
  wallets: {
    isEnabled: boolean;
    name: LocalizedString;
    instructions: LocalizedString;
    walletsList: MobileWalletAccount[];
  };
}

export interface PaymentReceipt {
  url: string;
  fileId?: string;
  fileName?: string;
  size?: number;
  uploadedAt: string;
  verifiedAt?: string;
  verifiedBy?: string;
  rejectionReason?: string;
  transferMethod?: 'instapay' | 'wallet';
  walletProvider?: string;
  transferReference?: string;
  notes?: string;
}

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  cod: {
    isEnabled: true,
    requireAdvanceShipping: true,
    name: {
      ar: 'الدفع عند الاستلام مع تحويل مصاريف الشحن مسبقاً',
      en: 'Cash on Delivery with Advance Shipping Fee',
    },
    instructions: {
      ar: 'لتأكيد جدية حجز وشحن هديتك، يتم تحويل مصاريف الشحن فقط مسبقاً عبر إنستاباي أو المحفظة الإلكترونية، وباقي قيمة الطلب تدفعه بالكامل كاش عند استلام هديتك مع المندوب.',
      en: 'To confirm your gift dispatch, only the shipping fee is transferred in advance via InstaPay or Mobile Wallet. The remaining balance is paid in cash upon delivery.',
    },
  },
  instapay: {
    isEnabled: true,
    name: {
      ar: 'إنستاباي (InstaPay)',
      en: 'InstaPay',
    },
    ipa: 'givora@instapay',
    accountHolderName: 'Givora Gifts',
    instructions: {
      ar: 'قم بنسخ معرف إنستاباي وحوّل المبلغ المطلوب من تطبيق إنستاباي، ثم ارفع صورة أو سكرين شوت الإيصال لتأكيد الدفع.',
      en: 'Copy the InstaPay address and transfer via InstaPay app, then upload a screenshot of your transfer receipt to confirm.',
    },
  },
  wallets: {
    isEnabled: true,
    name: {
      ar: 'محافظ إلكترونية (فودافون كاش / اتصالات / أورنج / وي)',
      en: 'Electronic Wallets (Vodafone Cash / Etisalat / Orange / WE)',
    },
    instructions: {
      ar: 'قم بنسخ رقم المحفظة وحوّل المبلغ المطلوب من محفظتك، ثم ارفع صورة رسالة تأكيد التحويل لتأكيد الطلب.',
      en: 'Copy the wallet number and transfer via your mobile wallet, then upload a screenshot of your transfer confirmation message.',
    },
    walletsList: [
      {
        id: 'w1',
        provider: 'فودافون كاش (Vodafone Cash)',
        number: '01000000000',
        accountHolder: 'Givora Gifts',
        isActive: true,
      },
      {
        id: 'w2',
        provider: 'اتصالات كاش (Etisalat Cash)',
        number: '01100000000',
        accountHolder: 'Givora Gifts',
        isActive: true,
      },
      {
        id: 'w3',
        provider: 'أورنج كاش (Orange Cash)',
        number: '01200000000',
        accountHolder: 'Givora Gifts',
        isActive: true,
      },
    ],
  },
};

/**
 * Fetch payment settings from Firestore with fallback to defaults.
 */
export async function getPaymentSettings(): Promise<PaymentSettings> {
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'payment_methods'));
    if (snap.exists()) {
      const data = snap.data() as Partial<PaymentSettings>;
      return {
        cod: { ...DEFAULT_PAYMENT_SETTINGS.cod, ...(data.cod || {}) },
        instapay: { ...DEFAULT_PAYMENT_SETTINGS.instapay, ...(data.instapay || {}) },
        wallets: {
          ...DEFAULT_PAYMENT_SETTINGS.wallets,
          ...(data.wallets || {}),
          walletsList: data.wallets?.walletsList || DEFAULT_PAYMENT_SETTINGS.wallets.walletsList,
        },
      };
    }
  } catch (err) {
    console.warn('Failed to fetch payment settings from Firestore, using defaults:', err);
  }
  return DEFAULT_PAYMENT_SETTINGS;
}

/**
 * Save updated payment settings to Firestore.
 */
export async function savePaymentSettings(settings: PaymentSettings): Promise<void> {
  await setDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'payment_methods'), {
    ...settings,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
}
