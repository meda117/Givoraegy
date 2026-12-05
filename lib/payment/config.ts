// ============================================================
// GIVORA — PAYMENT METHODS & VERIFICATION ARCHITECTURE
// Supports Cash on Delivery with Advance Shipping Fee, InstaPay,
// and Egyptian Electronic Wallets.
// ============================================================

import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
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
      ar: 'الدفع عند الاستلام',
      en: 'Cash on Delivery',
    },
    instructions: {
      ar: 'لتأكيد جدية حجز وشحن طلبك، يتم تحويل مصاريف الشحن فقط مسبقاً عبر إنستاباي أو المحفظة الإلكترونية، وباقي قيمة الطلب تدفعه كاش عند الاستلام.',
      en: 'To confirm dispatch, only the shipping fee is transferred in advance via InstaPay or Mobile Wallet. The remaining balance is paid in cash upon delivery.',
    },
  },
  instapay: {
    isEnabled: true,
    name: {
      ar: 'إنستاباي (InstaPay)',
      en: 'InstaPay',
    },
    ipa: 'givora@instapay',
    accountHolderName: 'Givora',
    instructions: {
      ar: 'انسخ معرف إنستاباي وحوّل المبلغ المطلوب من تطبيق إنستاباي، ثم ارفع صورة إيصال التحويل.',
      en: 'Copy the InstaPay address and transfer via InstaPay app, then upload a screenshot of your transfer receipt.',
    },
  },
  wallets: {
    isEnabled: true,
    name: {
      ar: 'محافظ إلكترونية',
      en: 'Mobile Wallets',
    },
    instructions: {
      ar: 'اختر المحفظة وانسخ الرقم وحوّل المبلغ المطلوب، ثم ارفع صورة تأكيد التحويل.',
      en: 'Choose a wallet, copy the number, transfer the amount, and upload your transfer confirmation screenshot.',
    },
    walletsList: [
      {
        id: 'w1',
        provider: 'فودافون كاش (Vodafone Cash)',
        number: '01000000000',
        accountHolder: 'Givora',
        isActive: true,
      },
      {
        id: 'w2',
        provider: 'اتصالات كاش (Etisalat Cash)',
        number: '01100000000',
        accountHolder: 'Givora',
        isActive: true,
      },
      {
        id: 'w3',
        provider: 'أورنج كاش (Orange Cash)',
        number: '01200000000',
        accountHolder: 'Givora',
        isActive: true,
      },
    ],
  },
};

export function mergePaymentSettings(data?: Partial<PaymentSettings> | null): PaymentSettings {
  if (!data || typeof data !== 'object') return DEFAULT_PAYMENT_SETTINGS;
  return {
    cod: {
      ...DEFAULT_PAYMENT_SETTINGS.cod,
      ...(data.cod || {}),
      name: {
        ...DEFAULT_PAYMENT_SETTINGS.cod.name,
        ...(data.cod?.name || {}),
      },
      instructions: {
        ...DEFAULT_PAYMENT_SETTINGS.cod.instructions,
        ...(data.cod?.instructions || {}),
      },
    },
    instapay: {
      ...DEFAULT_PAYMENT_SETTINGS.instapay,
      ...(data.instapay || {}),
      name: {
        ...DEFAULT_PAYMENT_SETTINGS.instapay.name,
        ...(data.instapay?.name || {}),
      },
      instructions: {
        ...DEFAULT_PAYMENT_SETTINGS.instapay.instructions,
        ...(data.instapay?.instructions || {}),
      },
    },
    wallets: {
      ...DEFAULT_PAYMENT_SETTINGS.wallets,
      ...(data.wallets || {}),
      name: {
        ...DEFAULT_PAYMENT_SETTINGS.wallets.name,
        ...(data.wallets?.name || {}),
      },
      instructions: {
        ...DEFAULT_PAYMENT_SETTINGS.wallets.instructions,
        ...(data.wallets?.instructions || {}),
      },
      walletsList: Array.isArray(data.wallets?.walletsList)
        ? data.wallets.walletsList
        : DEFAULT_PAYMENT_SETTINGS.wallets.walletsList,
    },
  };
}

/**
 * Fetch payment settings from Firestore with fallback to defaults.
 */
export async function getPaymentSettings(useAdminDb = false): Promise<PaymentSettings> {
  try {
    const readDb = useAdminDb && adminAuth.currentUser ? adminClientDb : db;
    const snap = await getDoc(doc(readDb, COLLECTIONS.WEBSITE_SETTINGS, 'payment_methods'));
    if (snap.exists()) {
      return mergePaymentSettings(snap.data() as Partial<PaymentSettings>);
    }
  } catch (err) {
    console.warn('Failed to fetch payment settings from Firestore, using defaults:', err);
  }
  return DEFAULT_PAYMENT_SETTINGS;
}

/**
 * Subscribe to real-time payment settings updates from Firestore.
 */
export function listenPaymentSettings(callback: (settings: PaymentSettings) => void): () => void {
  return onSnapshot(
    doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'payment_methods'),
    (snap) => {
      if (snap.exists()) {
        callback(mergePaymentSettings(snap.data() as Partial<PaymentSettings>));
      } else {
        callback(DEFAULT_PAYMENT_SETTINGS);
      }
    },
    (err) => {
      console.warn('Payment settings listener warning:', err);
    }
  );
}

/**
 * Save updated payment settings reliably via Admin SDK API (with authenticated adminClientDb fallback).
 */
export async function savePaymentSettings(settings: PaymentSettings): Promise<void> {
  const cleanPayload = JSON.parse(
    JSON.stringify({
      ...settings,
      updatedAt: new Date().toISOString(),
    })
  );

  // 1. Primary path: Authenticated server API (Admin SDK — immune to client auth token drift)
  try {
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docId: 'payment_methods',
        data: cleanPayload,
        merge: false,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) return;
    }
  } catch (apiErr) {
    console.warn('Admin settings API failed, falling back to adminClientDb:', apiErr);
  }

  // 2. Fallback path: authenticated adminClientDb
  const writeDb = adminAuth.currentUser ? adminClientDb : db;
  await setDoc(doc(writeDb, COLLECTIONS.WEBSITE_SETTINGS, 'payment_methods'), cleanPayload, {
    merge: false,
  });
}
