import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useToast } from "./toastService";

export interface WishlistItem {
  key: string;
  artifactId: string;
  id: string;
  name: string;
  inscription?: string;
  image: string;
  price?: number;
  collectionName?: string;
  specimenId?: string;
  specimenMedium?: string;
  variantId?: string;
  variantName?: string;
  selectedSize?: string;
  selectedFabric?: string;
  selectedColor?: string;
  addedAt: number;
}

export type WishlistToggleInput = Omit<WishlistItem, "key" | "addedAt"> & {
  key?: string;
};

export function buildWishlistKey(item: {
  artifactId: string;
  specimenId?: string;
  variantId?: string;
}): string {
  return [item.artifactId, item.specimenId || "default", item.variantId || "base"].join("::");
}

const WISHLIST_STORAGE_KEY = "sym_wishlist_v1";

interface WishlistContextValue {
  items: WishlistItem[];
  count: number;
  isWishlisted: (keyOrLookup: string | { artifactId: string; specimenId?: string; variantId?: string }) => boolean;
  isArtifactWishlisted: (artifactId: string) => boolean;
  toggleWishlist: (input: WishlistToggleInput) => boolean;
  removeWishlistItem: (key: string) => void;
  clearWishlist: () => void;
}

const WishlistContext = createContext<WishlistContextValue>({
  items: [],
  count: 0,
  isWishlisted: () => false,
  isArtifactWishlisted: () => false,
  toggleWishlist: () => false,
  removeWishlistItem: () => {},
  clearWishlist: () => {},
});

function loadStoredWishlist(): WishlistItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const [items, setItems] = useState<WishlistItem[]>(() => loadStoredWishlist());

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore quota/storage errors
    }
  }, [items]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === WISHLIST_STORAGE_KEY) {
        setItems(loadStoredWishlist());
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const isWishlisted = useCallback(
    (keyOrLookup: string | { artifactId: string; specimenId?: string; variantId?: string }) => {
      const targetKey =
        typeof keyOrLookup === "string" ? keyOrLookup : buildWishlistKey(keyOrLookup);
      return items.some((entry) => entry.key === targetKey);
    },
    [items]
  );

  const isArtifactWishlisted = useCallback(
    (artifactId: string) => items.some((entry) => entry.artifactId === artifactId || entry.id === artifactId),
    [items]
  );

  const removeWishlistItem = useCallback(
    (key: string) => {
      setItems((prev) => {
        const target = prev.find((i) => i.key === key);
        if (target) {
          showToast({
            title: "Removed from Saved",
            description: target.name,
            tone: "neutral",
          });
        }
        return prev.filter((i) => i.key !== key);
      });
    },
    [showToast]
  );

  const clearWishlist = useCallback(() => {
    setItems([]);
    showToast({
      title: "Saved Archive Cleared",
      tone: "neutral",
    });
  }, [showToast]);

  const toggleWishlist = useCallback(
    (input: WishlistToggleInput): boolean => {
      const resolvedKey =
        input.key ||
        buildWishlistKey({
          artifactId: input.artifactId,
          specimenId: input.specimenId,
          variantId: input.variantId,
        });

      const alreadySaved = items.some((entry) => entry.key === resolvedKey);

      if (alreadySaved) {
        setItems((prev) => prev.filter((entry) => entry.key !== resolvedKey));
        showToast({
          title: "Removed from Saved",
          description: input.name,
          tone: "neutral",
        });
        return false;
      }

      const nextRecord: WishlistItem = {
        ...input,
        key: resolvedKey,
        addedAt: Date.now(),
      };

      setItems((prev) => [nextRecord, ...prev]);
      showToast({
        title: "Saved to Archive List",
        description: input.variantName ? `${input.name} — ${input.variantName}` : input.name,
        tone: "accent",
      });
      return true;
    },
    [items, showToast]
  );

  return (
    <WishlistContext.Provider
      value={{
        items,
        count: items.length,
        isWishlisted,
        isArtifactWishlisted,
        toggleWishlist,
        removeWishlistItem,
        clearWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  return useContext(WishlistContext);
}
