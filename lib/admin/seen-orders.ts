'use client';

const SEEN_ORDERS_KEY = 'givora_admin_seen_orders_v1';
export const SEEN_ORDERS_EVENT = 'givora-seen-orders-updated';

export function getSeenOrderIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(SEEN_ORDERS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markOrderAsSeen(orderId: string): void {
  if (typeof window === 'undefined' || !orderId) return;
  try {
    const current = getSeenOrderIds();
    if (current.has(orderId)) return;
    current.add(orderId);
    // Keep last 500 seen order IDs to stay compact
    const list = Array.from(current).slice(-500);
    localStorage.setItem(SEEN_ORDERS_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent(SEEN_ORDERS_EVENT));
  } catch {}
}

export function isSameLocalDay(isoDate?: string): boolean {
  if (!isoDate) return false;
  try {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  } catch {
    return false;
  }
}
