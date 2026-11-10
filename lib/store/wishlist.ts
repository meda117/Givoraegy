import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

interface WishlistState {
  itemIds: string[];
  toggleWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;
  removeItem: (productId: string) => void;
  clearWishlist: () => void;
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set, get) => ({
      itemIds: [],

      toggleWishlist: (productId) => {
        set((state) => {
          const exists = state.itemIds.includes(productId);
          return {
            itemIds: exists
              ? state.itemIds.filter((id) => id !== productId)
              : [...state.itemIds, productId],
          };
        });
      },

      isInWishlist: (productId) => {
        return get().itemIds.includes(productId);
      },

      removeItem: (productId) => {
        set((state) => ({
          itemIds: state.itemIds.filter((id) => id !== productId),
        }));
      },

      clearWishlist: () => set({ itemIds: [] }),
    }),
    {
      name: 'givora_wishlist_storage',
      storage: createJSONStorage(() => (typeof window !== 'undefined' ? localStorage : {
        getItem: () => null,
        setItem: () => null,
        removeItem: () => null,
      })),
    }
  )
);
