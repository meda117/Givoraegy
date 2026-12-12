import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { trackPixelAddToCart, trackPixelRemoveFromCart } from '@/lib/marketing/pixels';
import type { CartItem } from '@/types';

interface CartState {
  items: CartItem[];
  giftMessage: string;
  hidePrice: boolean;
  couponCode: string;
  discountAmount: number;

  addItem: (item: CartItem) => void;
  setItems: (items: CartItem[]) => void;
  removeItem: (id: string) => void;
  updateQuantity: (id: string, delta: number) => void;
  clearCart: () => void;
  setGiftMessage: (message: string) => void;
  setHidePrice: (hide: boolean) => void;
  applyCoupon: (code: string, discount: number) => void;
  removeCoupon: () => void;
  getSubtotal: () => number;
  getItemCount: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      giftMessage: '',
      hidePrice: false,
      couponCode: '',
      discountAmount: 0,

      addItem: (newItem) => {
        set((state) => {
          // Check if identical item already exists (same productId and same snapshot)
          const existingIndex = state.items.findIndex(
            (item) =>
              item.productId === newItem.productId &&
              JSON.stringify(item.customizationSnapshot || {}) ===
                JSON.stringify(newItem.customizationSnapshot || {})
          );

          if (existingIndex > -1) {
            const updated = [...state.items];
            updated[existingIndex].quantity += newItem.quantity;
            return { items: updated };
          }

          return { items: [...state.items, newItem] };
        });

        try {
          const itemName =
            typeof newItem.productName === 'object'
              ? newItem.productName?.ar || newItem.productName?.en || 'منتج جيفورا'
              : String(newItem.productName || 'منتج جيفورا');
          trackPixelAddToCart({
            id: newItem.productId,
            name: itemName,
            price: (Number(newItem.unitPrice) || 0) + (Number(newItem.customizationPrice) || 0),
            quantity: Number(newItem.quantity) || 1,
          });
        } catch {}
      },

      setItems: (items) => {
        set({ items: Array.isArray(items) ? items : [] });
      },

      removeItem: (id) => {
        const target = get().items.find((item) => item.id === id);
        set((state) => ({
          items: state.items.filter((item) => item.id !== id),
        }));
        if (target) {
          try {
            const itemName =
              typeof target.productName === 'object'
                ? target.productName?.ar || target.productName?.en || 'منتج جيفورا'
                : String(target.productName || 'منتج جيفورا');
            trackPixelRemoveFromCart({
              id: target.productId,
              name: itemName,
              price: (Number(target.unitPrice) || 0) + (Number(target.customizationPrice) || 0),
              quantity: Number(target.quantity) || 1,
            });
          } catch {}
        }
      },

      updateQuantity: (id, delta) => {
        set((state) => ({
          items: state.items
            .map((item) => {
              if (item.id === id) {
                const newQty = item.quantity + delta;
                return newQty > 0 ? { ...item, quantity: newQty } : null;
              }
              return item;
            })
            .filter(Boolean) as CartItem[],
        }));
      },

      clearCart: () => {
        set({
          items: [],
          giftMessage: '',
          hidePrice: false,
          couponCode: '',
          discountAmount: 0,
        });
      },

      setGiftMessage: (giftMessage) => set({ giftMessage }),
      setHidePrice: (hidePrice) => set({ hidePrice }),

      applyCoupon: (couponCode, discountAmount) =>
        set({ couponCode, discountAmount }),

      removeCoupon: () => set({ couponCode: '', discountAmount: 0 }),

      getSubtotal: () => {
        const state = get();
        return state.items.reduce(
          (sum, item) =>
            sum +
            ((item.unitPrice || 0) + (item.customizationPrice || 0)) *
              item.quantity,
          0
        );
      },

      getItemCount: () => {
        const state = get();
        return state.items.reduce((count, item) => count + item.quantity, 0);
      },
    }),
    {
      name: 'givora_cart_storage',
      storage: createJSONStorage(() => (typeof window !== 'undefined' ? localStorage : {
        getItem: () => null,
        setItem: () => null,
        removeItem: () => null,
      })),
    }
  )
);
