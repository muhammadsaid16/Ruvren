"use client";

import { useCallback, useState } from "react";

/**
 * Persists a Set<string> of pending deletes in localStorage so a refresh
 * before the undo toast commits keeps the item hidden. Used by bundles
 * and deck (subjects) pages.
 */
export function usePendingDeletes(storageKey: string) {
  const [pending, setPending] = useState<Set<string>>(() => {
    if (typeof window === "undefined" || typeof localStorage === "undefined") {
      return new Set<string>();
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          return new Set(arr.filter((x: unknown): x is string => typeof x === "string"));
        }
      }
    } catch {}
    return new Set<string>();
  });

  const persist = useCallback((currentSet: Set<string>) => {
    if (typeof window === "undefined" || typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(storageKey, JSON.stringify([...currentSet]));
    } catch {}
  }, [storageKey]);

  const add = useCallback((id: string) => {
    setPending((prev) => {
      const next = new Set(prev);
      next.add(id);
      persist(next);
      return next;
    });
  }, [persist]);

  const remove = useCallback((id: string) => {
    setPending((prev) => {
      const next = new Set(prev);
      next.delete(id);
      persist(next);
      return next;
    });
  }, [persist]);

  const has = useCallback((id: string) => pending.has(id), [pending]);
  const getAll = useCallback(() => [...pending], [pending]);
  const size = () => pending.size;

  const persistPending = useCallback((arg?: Set<string>) => {
    if (arg instanceof Set) {
      setPending(new Set(arg));
      persist(arg);
    } else {
      setPending((prev) => {
        persist(prev);
        return prev;
      });
    }
  }, [persist]);

  return {
    pending,
    pendingRef: pending,
    add,
    remove,
    has,
    getAll,
    size,
    persist: () => persist(pending),
    persistPending,
  };
}
