// ============================================================
// GIVORA — SHARED SHIPPING & GOVERNORATES CONFIGURATION
// Merges live Firestore `website_settings/shipping` overrides onto
// the full 27 Egyptian Governorates catalog (with cities & districts).
// ============================================================

import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { EGYPTIAN_GOVERNORATES } from '@/lib/data/egyptian-locations';

export type EgyptianGovernorate = (typeof EGYPTIAN_GOVERNORATES)[number];

export interface StoredGovernorateOverride {
  id: string;
  nameAr?: string;
  nameEn?: string;
  code?: string;
  fee?: number;
  freeThreshold?: number;
  deliveryMin?: number;
  deliveryMax?: number;
  isActive?: boolean;
  cityCount?: number;
}

export interface ShippingSettingsDoc {
  freeShippingEnabled?: boolean;
  appFirstOrderFreeShippingEnabled?: boolean;
  globalThreshold?: number | string;
  governorates?: StoredGovernorateOverride[];
  updatedAt?: string;
}

export interface ResolvedShippingConfig {
  freeShippingEnabled: boolean;
  globalThreshold: number;
  governorates: EgyptianGovernorate[];
  activeGovernorates: EgyptianGovernorate[];
  defaultShippingFee: number;
}

export function resolveShippingConfig(data?: ShippingSettingsDoc | null): ResolvedShippingConfig {
  const freeShippingEnabled = data?.freeShippingEnabled === true;
  const rawThreshold = data?.globalThreshold;
  const parsedThreshold =
    typeof rawThreshold === 'number'
      ? rawThreshold
      : parseFloat(String(rawThreshold ?? ''));
  const globalThreshold = Number.isFinite(parsedThreshold) && parsedThreshold > 0 ? parsedThreshold : 1000;

  const overrideMap = new Map<string, StoredGovernorateOverride>();
  if (Array.isArray(data?.governorates)) {
    for (const ov of data.governorates) {
      if (ov?.id) overrideMap.set(ov.id, ov);
    }
  }

  const governorates: EgyptianGovernorate[] = EGYPTIAN_GOVERNORATES.map((baseGov) => {
    const ov = overrideMap.get(baseGov.id);
    if (!ov) return baseGov;

    const feeNum =
      typeof ov.fee === 'number'
        ? ov.fee
        : ov.fee !== undefined && ov.fee !== null && String(ov.fee).trim() !== ''
        ? Number(ov.fee)
        : baseGov.shippingFee;

    const minDays = Number(ov.deliveryMin);
    const maxDays = Number(ov.deliveryMax);

    return {
      ...baseGov,
      shippingFee: Number.isFinite(feeNum) && feeNum >= 0 ? feeNum : baseGov.shippingFee,
      deliveryEstimateDays: {
        min: Number.isFinite(minDays) && minDays > 0 ? minDays : baseGov.deliveryEstimateDays.min,
        max: Number.isFinite(maxDays) && maxDays > 0 ? maxDays : baseGov.deliveryEstimateDays.max,
      },
      isActive: ov.isActive !== undefined ? Boolean(ov.isActive) : baseGov.isActive,
    };
  });

  const activeGovernorates = governorates.filter((g) => g.isActive !== false);
  const cairo = activeGovernorates.find((g) => g.id === 'cairo') || activeGovernorates[0] || governorates[0];
  const defaultShippingFee = cairo?.shippingFee ?? 50;

  return {
    freeShippingEnabled,
    globalThreshold,
    governorates,
    activeGovernorates: activeGovernorates.length > 0 ? activeGovernorates : governorates,
    defaultShippingFee,
  };
}

export async function getShippingConfig(): Promise<ResolvedShippingConfig> {
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'shipping'));
    if (snap.exists()) {
      return resolveShippingConfig(snap.data() as ShippingSettingsDoc);
    }
  } catch (err) {
    console.warn('Failed to load shipping config from Firestore:', err);
  }
  return resolveShippingConfig(null);
}

export function listenShippingConfig(callback: (config: ResolvedShippingConfig) => void): () => void {
  return onSnapshot(
    doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'shipping'),
    (snap) => {
      if (snap.exists()) {
        callback(resolveShippingConfig(snap.data() as ShippingSettingsDoc));
      } else {
        callback(resolveShippingConfig(null));
      }
    },
    (err) => {
      console.warn('Shipping config listener warning:', err);
    }
  );
}

export async function saveShippingConfig(payload: {
  freeShippingEnabled: boolean;
  appFirstOrderFreeShippingEnabled?: boolean;
  globalThreshold: number;
  governorates: StoredGovernorateOverride[];
}): Promise<void> {
  const cleanShipping = JSON.parse(
    JSON.stringify({
      freeShippingEnabled: payload.freeShippingEnabled,
      ...(typeof payload.appFirstOrderFreeShippingEnabled === 'boolean'
        ? { appFirstOrderFreeShippingEnabled: payload.appFirstOrderFreeShippingEnabled }
        : {}),
      globalThreshold: payload.globalThreshold,
      governorates: payload.governorates,
      updatedAt: new Date().toISOString(),
    })
  );

  const syncGlobal: Record<string, any> = {
    freeShippingEnabled: payload.freeShippingEnabled,
    freeShippingThreshold: payload.globalThreshold,
  };
  if (typeof payload.appFirstOrderFreeShippingEnabled === 'boolean') {
    syncGlobal.appFirstOrderFreeShippingEnabled = payload.appFirstOrderFreeShippingEnabled;
  }

  // 1. Primary path: Authenticated server API (Admin SDK / Firestore REST)
  try {
    const authHeaders = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        docId: 'shipping',
        data: cleanShipping,
        merge: true,
        syncDoc: {
          docId: 'global',
          data: syncGlobal,
        },
      }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) return;
    }
  } catch (apiErr) {
    console.warn('Admin shipping settings API failed, falling back to adminClientDb:', apiErr);
  }

  // 2. Fallback path: authenticated adminClientDb
  const writeDb = adminAuth.currentUser ? adminClientDb : db;
  await setDoc(doc(writeDb, COLLECTIONS.WEBSITE_SETTINGS, 'shipping'), cleanShipping, { merge: true });
  await setDoc(
    doc(writeDb, COLLECTIONS.WEBSITE_SETTINGS, 'global'),
    { ...syncGlobal, updatedAt: new Date().toISOString() },
    { merge: true }
  );
}
