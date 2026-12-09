import { useState } from "react";

/**
 * useState persisted to localStorage. Layout/order preferences survive reloads.
 */
export function usePersistedState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw != null) return JSON.parse(raw) as T;
    } catch {
      /* corrupted or unavailable storage — fall back */
    }
    return initial;
  });

  const set = (next: T | ((prev: T) => T)) => {
    setValue((prev) => {
      const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      try {
        localStorage.setItem(key, JSON.stringify(resolved));
      } catch {
        /* storage full or blocked — ignore */
      }
      return resolved;
    });
  };

  return [value, set] as const;
}
